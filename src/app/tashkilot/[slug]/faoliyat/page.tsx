import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { AuditTable } from "@/components/encyclopedia/audit-table";
import { auditFilters, auditMatch, toAuditRows } from "@/lib/encyclopedia/audit";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";

export const metadata = { title: "Faoliyat tarixi" };

export default async function OrganizationAuditPage({ params, searchParams }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "audit.view");
  const { page, filters } = parseListParams(await searchParams, ["amal", "kim"]);
  const match = auditMatch(filters);
  const result = await ctx.db.from("encyclopedia_audit_logs").select("id, actor_id, actor_kind, action, entity_type, entity_id, details, created_at", { count: "exact" }).eq("encyclopedia_id", ctx.org.id)
    .like("action", match.action).in("actor_kind", match.kinds).order("id", { ascending: false }).range(...listRange(page));
  return (
    <>
      <PageHeader title="Faoliyat tarixi" description="Panel, sayt va Telegramdagi barcha amallar. Yozuvlarni hech kim o‘zgartira olmaydi." />
      <DataTableToolbar searchable={false} filters={auditFilters()} />
      <AuditTable rows={await toAuditRows(must(result) ?? [], !ctx.org.platform)} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={result.count ?? 0} />
    </>
  );
}
