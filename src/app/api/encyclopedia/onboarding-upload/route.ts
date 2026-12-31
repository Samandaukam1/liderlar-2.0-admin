import type { NextRequest } from "next/server";
import { jsonError, noStoreJson } from "@/lib/intake/http";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { limitPublic, requireEditableOnboarding } from "@/lib/encyclopedia/public-links";
import { uploadOnboardingFile } from "@/lib/encyclopedia/storage";
import { errorText } from "@/lib/encyclopedia/result";

export const runtime = "nodejs";

/** POST — tashkilot vakili fayli. Huquq: havoladagi bir martalik kalit. */
export async function POST(request: NextRequest) {
  try {
    await limitPublic("onboarding-upload", 20);
    const form = await request.formData();
    const kind = form.get("kind");
    const file = form.get("file");
    if ((kind !== "logo" && kind !== "banner" && kind !== "document") || !(file instanceof File)) return jsonError(400, "Fayl yoki tur noto‘g‘ri");
    const link = await requireEditableOnboarding(String(form.get("token") ?? ""));
    const { count } = await createSupabaseAdminClient().from("encyclopedia_files").select("id", { count: "exact", head: true }).eq("onboarding_link_id", link.id);
    if ((count ?? 0) >= 20) return jsonError(400, "20 tadan ortiq fayl yuklab bo‘lmaydi");
    return noStoreJson({ ok: true, file: { kind, ...(await uploadOnboardingFile(link.id, kind, file)) } });
  } catch (error) {
    if ((error as Error)?.name !== "OrgError") console.error("[onboarding-upload]", error);
    return jsonError(400, errorText(error));
  }
}
