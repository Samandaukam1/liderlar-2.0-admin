import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, FileText, LayoutDashboard } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/admin/badges";
import { Card } from "@/components/ui/primitives";
import { OrganizationEditor } from "@/components/encyclopedia/organization-editor";
import { StatusControl } from "@/components/encyclopedia/platform-controls";
import { countryName, ENCYCLOPEDIA_STATUS, type EncyclopediaStatus } from "@/lib/encyclopedia/config";
import { activeTypes, readyModules } from "@/lib/encyclopedia/platform-data";
import { isUuid, type IdPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import { publicUrl } from "@/lib/encyclopedia/site";
import { signPrivateFile } from "@/lib/encyclopedia/storage";
import { formatTashkent } from "@/lib/tashkent-day";
import { formatNumber } from "@/lib/utils";

export const metadata = { title: "Ensiklopediya kartasi" };
export const dynamic = "force-dynamic";

export default async function EncyclopediaDetailPage({ params }: IdPage) {
  const ctx = await requirePermission("encyclopedias.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const db = createSupabaseAdminClient();
  const row = must(await db.from("encyclopedias").select("*, encyclopedia_types(name), encyclopedia_private_details(*), encyclopedia_branding(published_version, published_at), encyclopedia_domains(hostname, status, is_primary)").eq("id", id).maybeSingle());
  if (!row) notFound();
  const countOf = (table: string, column: string, value: string) => db.from(table).select("id", { count: "exact", head: true }).eq("encyclopedia_id", id).eq(column, value);
  const [types, modules, members, applications, admins, documents] = await Promise.all([
    activeTypes(), readyModules(), countOf("encyclopedia_memberships", "status", "approved"), countOf("encyclopedia_applications", "status", "submitted"), countOf("encyclopedia_admins", "status", "active"),
    db.from("encyclopedia_files").select("id, path, file_name").eq("encyclopedia_id", id).eq("kind", "document").limit(20),
  ]);
  const status = row.status as EncyclopediaStatus;
  const primary = row.is_primary as boolean;
  const manage = ctx.permissions.has("encyclopedias.manage") && !primary;
  const domains = (row.encyclopedia_domains ?? []) as { hostname: string; status: string; is_primary: boolean }[];
  const host = domains.find((d) => d.is_primary)?.hostname;
  const site = primary ? "https://liderlar.uz" : publicUrl({ slug: row.slug as string, host });
  const contact = row.encyclopedia_private_details as Record<string, string | null> | null;
  const branding = row.encyclopedia_branding as { published_version: number; published_at: string | null } | null;
  const files = manage ? await Promise.all((documents.data ?? []).map(async (f) => ({ id: f.id as string, name: f.file_name as string, url: await signPrivateFile(f.path as string) }))) : [];
  const text = (key: string) => (row[key] as string | null) ?? "";

  return (
    <>
      <PageHeader title={row.name as string} breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Nazorat", href: "/ensiklopediyalar/nazorat" }, { label: row.short_name as string }]}
        description={[(row.encyclopedia_types as unknown as { name: string } | null)?.name, countryName(row.country_code as string), row.region as string | null].filter(Boolean).join(", ")}
        actions={<>
          {status === "active" ? <a href={site} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-[14px] border border-line bg-card px-4 text-sm font-bold text-ink transition hover:border-brand/50"><ExternalLink className="h-4 w-4" />Sayt</a> : null}
          {manage ? <Link href={`/tashkilot/${row.slug}`} className="inline-flex h-10 items-center gap-2 rounded-[14px] bg-brand px-4 text-sm font-bold text-white"><LayoutDashboard className="h-4 w-4" />Tashkilot paneli</Link> : null}
        </>} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {manage ? (
            <OrganizationEditor mode={{ kind: "edit", id }} types={types} modules={modules} slug={row.slug as string} note={contact?.internal_note ?? ""}
              initial={{ name: text("name"), short_name: text("short_name"), type_slug: text("type_slug"), country_code: text("country_code"), region: text("region"), description: text("description"), website_url: text("website_url"), public_email: text("public_email"), public_phone: text("public_phone"), address: text("address"), socials: (row.socials ?? {}) as Record<string, string> }}
              contact={{ name: contact?.contact_name ?? "", position: contact?.contact_position ?? "", email: contact?.contact_email ?? "", phone: contact?.contact_phone ?? "", telegram: contact?.contact_telegram ?? "" }} />
          ) : (
            <Card>
              <h2 className="text-base font-bold text-ink">{primary ? "Asosiy ensiklopediya" : "Tashkilot haqida"}</h2>
              <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{primary ? "Liderlar.uz odatdagi admin bo‘limlaridan boshqariladi. Uning nomi, manzili va holati bu yerda o‘zgartirilmaydi." : text("description") || "Tavsif kiritilmagan."}</p>
            </Card>
          )}
        </div>
        <aside className="space-y-4">
          <Card>
            <div className="flex items-center justify-between"><h2 className="text-base font-bold text-ink">Holat</h2><Badge accent={ENCYCLOPEDIA_STATUS[status].accent}>{ENCYCLOPEDIA_STATUS[status].label}</Badge></div>
            {row.status_reason ? <p className="mt-2 text-sm text-ink-soft">Sabab: {row.status_reason as string}</p> : null}
            {row.status_changed_at ? <p className="mt-1 text-xs text-ink-soft">{formatTashkent(row.status_changed_at as string)}</p> : null}
            {manage ? <StatusControl id={id} status={status} branded={Boolean(branding?.published_version)} admins={admins.count ?? 0} /> : null}
          </Card>
          <Card>
            <dl className="space-y-2.5 text-sm">
              {([["Tasdiqlangan a’zolar", formatNumber(members.count ?? 0)], ["Kutilayotgan arizalar", formatNumber(applications.count ?? 0)], ["Administratorlar", formatNumber(admins.count ?? 0)],
                ["Brend versiyasi", branding?.published_version ? `${branding.published_version}` : "Nashr qilinmagan"], ["Asosiy domen", host ?? "Yo‘q"]] as const).map(([label, value]) => (
                <div key={label} className="flex items-baseline justify-between gap-3"><dt className="text-ink-soft">{label}</dt><dd className="min-w-0 break-all text-right font-bold text-ink">{value}</dd></div>
              ))}
            </dl>
            {manage ? <Link href={`/ensiklopediyalar/faoliyat?ens=${id}`} className="mt-4 inline-block text-sm font-bold text-brand hover:underline">Faoliyat tarixi</Link> : null}
          </Card>
          {files.length ? <Card><h2 className="mb-3 text-base font-bold text-ink">Hujjatlar</h2><ul className="space-y-2">{files.map((f) => f.url ? <li key={f.id}><a href={f.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-sm font-semibold text-brand hover:underline"><FileText className="h-4 w-4" />{f.name}</a></li> : null)}</ul></Card> : null}
        </aside>
      </div>
    </>
  );
}
