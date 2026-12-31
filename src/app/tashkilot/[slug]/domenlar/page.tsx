import { Globe } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { EmptyState } from "@/components/ui/feedback";
import { AddDomain, DomainCard } from "@/components/encyclopedia/domain-card";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { DomainRow } from "@/lib/encyclopedia/domain-service";
import { DOMAIN_VIEW_COLUMNS, domainView } from "@/lib/encyclopedia/domain-view";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";

export const metadata = { title: "Domen sozlamalari" };
/** DNS va HTTPS tekshiruvi javob kutadi. */
export const maxDuration = 60;

export default async function OrganizationDomainsPage({ params }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "domains.view");
  const rows = (must(await ctx.db.from("encyclopedia_domains").select(DOMAIN_VIEW_COLUMNS).eq("encyclopedia_id", ctx.org.id).order("is_primary", { ascending: false }).order("created_at").limit(20)) ?? []) as unknown as DomainRow[];
  const manage = ctx.can("domains.manage");
  return (
    <>
      <PageHeader title="Domen sozlamalari" description={`Sayt har doim liderlar.uz/e/${ctx.org.slug} manzilida ham ochiladi. liderlar.uz subdomenini platforma administratori beradi.`} />
      <div className="space-y-4">
        {manage ? <AddDomain slug={ctx.org.slug} /> : null}
        {rows.length ? rows.map((row) => <DomainCard key={row.id} manage={manage} hasPrimary={rows.some((r) => r.is_primary)} domain={domainView(row, ctx.org.slug)} />) : <EmptyState icon={<Globe className="h-7 w-7" />} title="Domen ulanmagan" description="O‘z domeningizni qo‘shing yoki platforma administratoridan subdomen so‘rang." />}
      </div>
    </>
  );
}
