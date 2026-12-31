import type { NextRequest } from "next/server";
import { jsonError, noStoreJson } from "@/lib/intake/http";
import { assertOrg, logOrg } from "@/lib/encyclopedia/context";
import { isImageKind } from "@/lib/encyclopedia/image-rules";
import { uploadOrgImage } from "@/lib/encyclopedia/storage";
import { errorText } from "@/lib/encyclopedia/result";

export const runtime = "nodejs";

/** POST /api/encyclopedia/upload — tashkilot rasmi. Tenant sessiya ruxsatidan aniqlanadi. */
export async function POST(request: NextRequest) {
  // Sessiya cookie bilan ishlaydi: boshqa saytdan kelgan so'rov rad etiladi.
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (!origin || !URL.canParse(origin) || new URL(origin).host !== host) return jsonError(403, "Ruxsat etilmagan manba");
  try {
    const form = await request.formData();
    const kind = form.get("kind");
    const file = form.get("file");
    if (!isImageKind(kind) || !(file instanceof File)) return jsonError(400, "Fayl yoki tur noto‘g‘ri");
    const slug = String(form.get("slug") ?? "");
    const ctx = kind === "cover"
      ? await assertOrg(slug, "dashboard.view").then((c) => (c.can("articles.manage") ? c : assertOrg(slug, "events.manage")))
      : await assertOrg(slug, "branding.manage");
    const saved = await uploadOrgImage(ctx.org.id, kind, file, ctx.userId);
    await logOrg(ctx.org.id, ctx.userId, "file.upload", "file", saved.id, { kind });
    return noStoreJson({ ok: true, url: saved.url });
  } catch (error) {
    if ((error as Error)?.name !== "OrgError") console.error("[encyclopedia-upload]", error);
    return jsonError(400, errorText(error));
  }
}
