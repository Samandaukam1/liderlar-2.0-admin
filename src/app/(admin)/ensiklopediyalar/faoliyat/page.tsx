import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { ErrorState } from "@/components/ui/feedback";
import { AuditTable } from "@/components/encyclopedia/audit-table";
import { auditFilters, auditMatch, toAuditRows } from "@/lib/encyclopedia/audit";
import { isUuid, type SearchParams } from "@/lib/encyclopedia/page-types";
import { organizationOptions } from "@/lib/encyclopedia/platform-data";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";

export const metadata = { title: "Faoliyat tarixi" };
export const dynamic = "force-dynamic";

export default async function PlatformAuditPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("encyclopedias.view");
  const { page, filters } = parseListParams(await searchParams, ["ens", "amal", "kim"]);
  const match = auditMatch(filters);
  let query = createSupabaseAdminClient().from("encyclopedia_audit_logs").select("id, actor_id, actor_kind, action, entity_type, entity_id, details, created_at, encyclopedias(name)", { count: "exact" })
    .like("action", match.action).in("actor_kind", match.kinds).order("id", { ascending: false }).range(...listRange(page));
  if (filters.ens && isUuid(filters.ens)) query = query.eq("encyclopedia_id", filters.ens);
  const [{ data, count, error }, organizations] = await Promise.all([query, organizationOptions()]);
  return (
    <>
      <PageHeader title="Faoliyat tarixi" description="Barcha ensiklopediyalardagi amallar. Jurnalga faqat server yozadi, uni tahrirlab bo‘lmaydi." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Faoliyat tarixi" }]} />
      <DataTableToolbar searchable={false} filters={[{ key: "ens", label: "Ensiklopediya", options: organizations.map((o) => ({ value: o.id, label: o.name })) }, ...auditFilters()]} />
      {error ? <ErrorState title="Jurnal olinmadi" description={error.message} /> : <><AuditTable rows={await toAuditRows(data ?? [])} showOrganization /><Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} /></>}
    </>
  );
}
