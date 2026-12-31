import { Award } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Badge } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";
import { CertificateForm, RevokeCertificate } from "@/components/encyclopedia/org-forms";
import { CERTIFICATE_STATUS } from "@/lib/encyclopedia/config";
import { requireOrg } from "@/lib/encyclopedia/context";
import { memberNames } from "@/lib/encyclopedia/org-data";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { likeTerm } from "@/lib/encyclopedia/platform-data";
import { must } from "@/lib/encyclopedia/result";
import { publicUrl } from "@/lib/encyclopedia/site";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatTashkentDate, tashkentToday } from "@/lib/tashkent-day";

export const metadata = { title: "Sertifikatlar" };
interface Row { id: string; code: string; title: string; issued_on: string; status: string; revoked_reason: string | null; membership_id: string }

export default async function CertificatesPage({ params, searchParams }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "certificates.view", "certificates");
  const { page, q, filters } = parseListParams(await searchParams, ["holat"]);
  let query = ctx.db.from("encyclopedia_certificates").select("id, code, title, issued_on, status, revoked_reason, membership_id", { count: "exact" }).eq("encyclopedia_id", ctx.org.id).order("created_at", { ascending: false }).range(...listRange(page));
  if (filters.holat in CERTIFICATE_STATUS) query = query.eq("status", filters.holat);
  if (q) query = query.or(`title.ilike."${likeTerm(q)}",code.ilike."${likeTerm(q)}"`);
  const result = await query;
  const rows = (must(result) ?? []) as Row[];
  const names = await memberNames(ctx, rows.map((r) => r.membership_id));
  const columns: Column<Row>[] = [
    { key: "title", header: "Sertifikat", render: (r) => <span><b className="block text-ink">{r.title}</b><span className="text-xs text-ink-soft">{names.get(r.membership_id)}</span></span> },
    { key: "code", header: "Kod", render: (r) => ctx.org.status === "active" ? <a className="font-mono text-xs font-bold text-brand hover:underline" href={publicUrl(ctx.org, `/sertifikatlar?kod=${r.code}`)} target="_blank" rel="noopener noreferrer">{r.code}</a> : <code className="text-xs">{r.code}</code> },
    { key: "date", header: "Berilgan", render: (r) => <span className="text-ink-soft">{formatTashkentDate(r.issued_on)}</span> },
    { key: "status", header: "Holat", render: (r) => <span title={r.revoked_reason ?? undefined}><Badge accent={CERTIFICATE_STATUS[r.status].accent}>{CERTIFICATE_STATUS[r.status].label}</Badge></span> },
    ...(ctx.can("certificates.manage") ? [{ key: "actions", header: "", action: true, className: "text-right", render: (r: Row) => r.status === "active" ? <RevokeCertificate slug={ctx.org.slug} id={r.id} code={r.code} /> : null }] : []),
  ];
  return (
    <>
      <PageHeader title="Sertifikatlar" description="Har sertifikatning kodi bor. Kod saytda tekshiriladi." actions={ctx.can("certificates.manage") ? <CertificateForm slug={ctx.org.slug} today={tashkentToday()} /> : null} />
      <DataTableToolbar searchPlaceholder="Nomi yoki kodi…" filters={[{ key: "holat", label: "Holat", options: Object.entries(CERTIFICATE_STATUS).map(([value, m]) => ({ value, label: m.label })) }]} />
      <DataTable columns={columns} rows={rows} empty={<EmptyState icon={<Award className="h-7 w-7" />} title={q || filters.holat ? "Mos sertifikat yo‘q" : "Hali sertifikat berilmagan"} description="Sertifikat faqat tasdiqlangan a’zoga beriladi." />} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={result.count ?? 0} />
    </>
  );
}
