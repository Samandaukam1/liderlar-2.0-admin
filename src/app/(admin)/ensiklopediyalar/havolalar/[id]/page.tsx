import Link from "next/link";
import { notFound } from "next/navigation";
import { FileText } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/admin/badges";
import { Card } from "@/components/ui/primitives";
import { OrganizationEditor } from "@/components/encyclopedia/organization-editor";
import { OnboardingDecision } from "@/components/encyclopedia/onboarding-admin";
import { ONBOARDING_STATUS } from "@/lib/encyclopedia/config";
import { activeTypes, readyModules } from "@/lib/encyclopedia/platform-data";
import { signPrivateFile } from "@/lib/encyclopedia/storage";
import { isUuid, type IdPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import type { OnboardingDraft } from "@/lib/encyclopedia/schemas";
import { formatTashkent } from "@/lib/tashkent-day";
import { formatBytes } from "@/lib/utils";

export const metadata = { title: "Tashkilot anketasi" };
export const dynamic = "force-dynamic";

const FILE_KIND: Record<string, string> = { logo: "Logotip", banner: "Banner", document: "Hujjat" };

export default async function OnboardingReviewPage({ params }: IdPage) {
  await requirePermission("encyclopedias.manage");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = createSupabaseAdminClient();
  const row = must(await db.from("encyclopedia_onboarding_links").select("id, label, status, payload, submitted_at, expires_at, review_note, encyclopedia_id").eq("id", id).maybeSingle());
  if (!row) notFound();
  const [types, modules, filesResult] = await Promise.all([
    activeTypes(), readyModules(),
    db.from("encyclopedia_files").select("id, kind, bucket, path, file_name, mime_type, size_bytes").eq("onboarding_link_id", id).order("created_at", { ascending: false }),
  ]);
  const files = await Promise.all((must(filesResult) ?? []).map(async (f) => ({ ...f, url: f.bucket === "encyclopedia-private" ? await signPrivateFile(f.path as string) : null })));
  const draft = row.payload as OnboardingDraft;
  const meta = ONBOARDING_STATUS[row.status as string];
  const text = (value: string | null | undefined) => value ?? "";

  return (
    <>
      <PageHeader title={draft.name || (row.label as string)} description={`Anketa: ${row.label}`} breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Havolalar", href: "/ensiklopediyalar/havolalar" }, { label: "Anketa" }]}
        actions={<Badge accent={meta.accent}>{meta.label}</Badge>} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {row.status === "submitted" ? (
            <OrganizationEditor mode={{ kind: "onboarding", id }} types={types} modules={modules}
              initial={{ name: text(draft.name), short_name: text(draft.short_name), type_slug: types.some((t) => t.slug === draft.type_slug) ? draft.type_slug : "", country_code: draft.country_code || "UZ", region: text(draft.region), description: text(draft.description), website_url: text(draft.website_url), public_email: text(draft.public_email), public_phone: text(draft.public_phone), address: text(draft.address), socials: Object.fromEntries(Object.entries(draft.socials ?? {}).map(([k, v]) => [k, v ?? ""])) }}
              contact={{ name: text(draft.contact?.name), position: text(draft.contact?.position), email: text(draft.contact?.email), phone: text(draft.contact?.phone), telegram: text(draft.contact?.telegram) }}
              selectedModules={draft.modules?.length ? draft.modules.filter((key) => modules.some((m) => m.key === key)) : undefined} />
          ) : (
            <Card>
              <h2 className="text-base font-bold text-ink">{row.status === "approved" ? "Bu anketadan ensiklopediya yaratilgan" : "Anketa hozir tekshiruvda emas"}</h2>
              <p className="mt-1 text-sm leading-relaxed text-ink-soft">{row.status === "active" || row.status === "needs_info" ? `Vakil to‘ldirmoqda. Havola ${formatTashkent(row.expires_at as string)} gacha amal qiladi.` : "Qo‘shimcha amal talab qilinmaydi."}</p>
              {row.encyclopedia_id ? <Link href={`/ensiklopediyalar/nazorat/${row.encyclopedia_id}`} className="mt-4 inline-flex text-sm font-bold text-brand hover:underline">Ensiklopediyani ochish</Link> : null}
            </Card>
          )}
        </div>
        <aside className="space-y-4">
          {row.status === "submitted" ? <OnboardingDecision id={id} /> : null}
          <Card>
            <h2 className="mb-3 text-base font-bold text-ink">Vakil yuborgan qo‘shimcha</h2>
            <dl className="space-y-3 text-sm">
              <Item label="Yuborilgan vaqti" value={formatTashkent(row.submitted_at as string | null)} />
              <Item label="Istalgan domen" value={draft.desired_domain} />
              <Item label="Uslub" value={draft.brand?.style} />
              {draft.brand?.primary ? <div><dt className="text-xs text-ink-soft">Brend ranglari</dt><dd className="mt-1 flex gap-2">{[draft.brand.primary, draft.brand.secondary, draft.brand.accent].filter((c) => c && /^#[0-9a-f]{6}$/i.test(c)).map((c) => <span key={c} title={c} className="h-8 w-8 rounded-lg border border-line" style={{ background: c }} />)}</dd></div> : null}
              <Item label="Izoh" value={draft.note} />
              <Item label="Oxirgi izohingiz" value={row.review_note as string | null} />
            </dl>
          </Card>
          <Card>
            <h2 className="mb-3 text-base font-bold text-ink">Fayllar</h2>
            {files.length ? <ul className="space-y-2">{files.map((f) => (
              <li key={f.id as string}>
                {f.url ? <a href={f.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-[14px] border border-line p-2.5 text-sm transition hover:border-brand/50">
                  {(f.mime_type as string).startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element -- imzolangan vaqtinchalik havola
                    <img src={f.url} alt="" className="h-11 w-11 rounded-lg bg-surface object-contain" />
                  ) : <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-surface text-ink-soft"><FileText className="h-5 w-5" /></span>}
                  <span className="min-w-0"><span className="block truncate font-semibold text-ink">{f.file_name as string}</span><span className="text-xs text-ink-soft">{FILE_KIND[f.kind as string] ?? (f.kind as string)}, {formatBytes(f.size_bytes as number)}</span></span>
                </a> : null}
              </li>
            ))}</ul> : <p className="text-sm text-ink-soft">Fayl yuklanmagan.</p>}
          </Card>
        </aside>
      </div>
    </>
  );
}

function Item({ label, value }: { label: string; value: string | null | undefined }) {
  return value ? <div><dt className="text-xs text-ink-soft">{label}</dt><dd className="mt-0.5 whitespace-pre-line break-words font-semibold text-ink">{value}</dd></div> : null;
}
