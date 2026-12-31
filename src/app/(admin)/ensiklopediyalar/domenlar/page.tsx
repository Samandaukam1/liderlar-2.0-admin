import { Globe } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { DomainCard } from "@/components/encyclopedia/domain-card";
import { ReserveSubdomain } from "@/components/encyclopedia/platform-controls";
import { DOMAIN_STATUS } from "@/lib/encyclopedia/config";
import type { DomainRow } from "@/lib/encyclopedia/domain-service";
import { DOMAIN_VIEW_COLUMNS, domainView } from "@/lib/encyclopedia/domain-view";
import type { SearchParams } from "@/lib/encyclopedia/page-types";
import { likeTerm, organizationOptions } from "@/lib/encyclopedia/platform-data";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";

export const metadata = { title: "Domenlar" };
export const dynamic = "force-dynamic";

export default async function DomainsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("encyclopedias.view");
  const manage = ctx.permissions.has("encyclopedias.manage");
  const { page, q, filters } = parseListParams(await searchParams, ["holat", "turi"]);
  let query = createSupabaseAdminClient().from("encyclopedia_domains").select(`${DOMAIN_VIEW_COLUMNS}, encyclopedias!inner(slug, name, encyclopedia_domains(is_primary))`, { count: "exact" }).order("created_at", { ascending: false }).range(...listRange(page));
  if (filters.holat && DOMAIN_STATUS[filters.holat]) query = query.eq("status", filters.holat);
  if (["subdomain", "custom"].includes(filters.turi)) query = query.eq("kind", filters.turi);
  if (q) query = query.ilike("hostname", likeTerm(q));
  const [{ data, count, error }, organizations] = await Promise.all([query, organizationOptions()]);
  const rows = (data ?? []) as unknown as (DomainRow & { encyclopedias: { slug: string; name: string; encyclopedia_domains: { is_primary: boolean }[] } })[];

  return (
    <>
      <PageHeader title="Domenlar" description="Subdomenni faqat platforma beradi. Tashkilotning o‘z domeni egaligi tasdiqlanmaguncha ishlamaydi." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Domenlar" }]}
        actions={manage && organizations.length ? <ReserveSubdomain organizations={organizations} /> : null} />
      <DataTableToolbar searchPlaceholder="Domen…" filters={[
        { key: "holat", label: "Holat", options: Object.entries(DOMAIN_STATUS).map(([value, m]) => ({ value, label: m.label })) },
        { key: "turi", label: "Turi", options: [{ value: "subdomain", label: "Liderlar subdomeni" }, { value: "custom", label: "Tashkilot domeni" }] },
      ]} />
      {error ? <ErrorState title="Domenlar olinmadi" description={error.message} /> : rows.length ? (
        <div className="grid gap-4 xl:grid-cols-2">
          {rows.map(({ encyclopedias: org, ...row }) => <DomainCard key={row.id} manage={manage} hasPrimary={org.encyclopedia_domains.some((d) => d.is_primary)} domain={domainView(row, org.slug, org.name)} />)}
        </div>
      ) : <EmptyState icon={<Globe className="h-7 w-7" />} title="Domen yo‘q" description="Domen ulanmagan ensiklopediya liderlar.uz/e/manzil ko‘rinishida ochiladi." />}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
    </>
  );
}
