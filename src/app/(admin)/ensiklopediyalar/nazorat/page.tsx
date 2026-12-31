import { Landmark } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Avatar, Badge } from "@/components/admin/badges";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { countryName, ENCYCLOPEDIA_STATUS, type EncyclopediaStatus } from "@/lib/encyclopedia/config";
import type { SearchParams } from "@/lib/encyclopedia/page-types";
import { likeTerm, listTypes } from "@/lib/encyclopedia/platform-data";
import { safeAssetUrl } from "@/lib/encyclopedia/theme";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatNumber } from "@/lib/utils";
import { formatTashkentDate } from "@/lib/tashkent-day";

export const metadata = { title: "Ensiklopediyalar nazorati" };
export const dynamic = "force-dynamic";

interface Row {
  id: string; slug: string; name: string; status: EncyclopediaStatus; is_primary: boolean; country_code: string; region: string | null; created_at: string;
  encyclopedia_types: { name: string } | null; encyclopedia_branding: { logo: string | null } | null;
  encyclopedia_memberships: { count: number }[]; encyclopedia_domains: { hostname: string; is_primary: boolean }[];
}

export default async function EncyclopediaControlPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("encyclopedias.view");
  const { page, q, filters } = parseListParams(await searchParams, ["holat", "tur"]);
  const types = await listTypes();
  let query = createSupabaseAdminClient().from("encyclopedias")
    .select("id, slug, name, status, is_primary, country_code, region, created_at, encyclopedia_types(name), encyclopedia_branding(logo:published->identity->>logoUrl), encyclopedia_memberships(count), encyclopedia_domains(hostname, is_primary)", { count: "exact" })
    .eq("encyclopedia_memberships.status", "approved").eq("encyclopedia_domains.status", "active")
    .order("is_primary", { ascending: false }).order("created_at", { ascending: false }).range(...listRange(page));
  if (filters.holat && filters.holat in ENCYCLOPEDIA_STATUS) query = query.eq("status", filters.holat);
  if (filters.tur && types.some((t) => t.slug === filters.tur)) query = query.eq("type_slug", filters.tur);
  if (q) query = query.or(`name.ilike."${likeTerm(q)}",short_name.ilike."${likeTerm(q)}",slug.ilike."${likeTerm(q)}"`);
  const { data, count, error } = await query;

  const columns: Column<Row>[] = [
    { key: "name", header: "Ensiklopediya", render: (r) => <span className="flex items-center gap-3"><Avatar name={r.name} src={safeAssetUrl(r.encyclopedia_branding?.logo)} size={36} /><span className="min-w-0"><span className="block font-bold text-ink">{r.name}</span><span className="block text-xs text-ink-soft">{r.is_primary ? "liderlar.uz" : r.encyclopedia_domains.find((d) => d.is_primary)?.hostname ?? `liderlar.uz/e/${r.slug}`}</span></span></span> },
    { key: "type", header: "Turi", render: (r) => r.encyclopedia_types?.name ?? "—" },
    { key: "place", header: "Joylashuv", desktopOnly: true, render: (r) => <span className="text-ink-soft">{[countryName(r.country_code), r.region].filter(Boolean).join(", ")}</span> },
    { key: "members", header: "A’zolar", render: (r) => <b className="text-ink">{formatNumber(r.encyclopedia_memberships[0]?.count ?? 0)}</b> },
    { key: "status", header: "Holat", render: (r) => <Badge accent={ENCYCLOPEDIA_STATUS[r.status].accent}>{ENCYCLOPEDIA_STATUS[r.status].label}</Badge> },
    { key: "created", header: "Yaratilgan", desktopOnly: true, render: (r) => <span className="text-xs text-ink-soft">{formatTashkentDate(r.created_at)}</span> },
  ];

  return (
    <>
      <PageHeader title="Ensiklopediyalar nazorati" description="Holatni o‘zgartirish, tahrirlash va tashkilot paneliga kirish." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Nazorat" }]} />
      <DataTableToolbar searchPlaceholder="Nomi yoki manzili…" filters={[
        { key: "holat", label: "Holat", options: Object.entries(ENCYCLOPEDIA_STATUS).map(([value, m]) => ({ value, label: m.label })) },
        { key: "tur", label: "Turi", options: types.map((t) => ({ value: t.slug, label: t.name })) },
      ]} />
      {error ? <ErrorState title="Ro‘yxat olinmadi" description={error.message} /> : (
        <>
          <DataTable rowPrefetch={false} columns={columns} rows={(data ?? []) as unknown as Row[]} rowHref={(r) => `/ensiklopediyalar/nazorat/${r.id}`} empty={<EmptyState icon={<Landmark className="h-7 w-7" />} title="Ensiklopediya topilmadi" description="Qidiruv yoki filtrni o‘zgartirib ko‘ring." />} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
        </>
      )}
    </>
  );
}
