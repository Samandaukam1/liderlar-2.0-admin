import Link from "next/link";
import { Palette } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Avatar, Badge } from "@/components/admin/badges";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import type { SearchParams } from "@/lib/encyclopedia/page-types";
import { likeTerm } from "@/lib/encyclopedia/platform-data";
import { FONT_PAIRS, normalizeTheme, PALETTES, STYLES, themeColors } from "@/lib/encyclopedia/theme";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Ensiklopediyalar brendi" };
export const dynamic = "force-dynamic";

export default async function BrandingOverviewPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("encyclopedias.view");
  const { page, q } = parseListParams(await searchParams);
  let query = createSupabaseAdminClient().from("encyclopedias").select("id, slug, name, encyclopedia_branding(draft, draft_updated_at, published, published_version, published_at)", { count: "exact" }).eq("is_primary", false).neq("status", "archived").order("created_at", { ascending: false }).range(...listRange(page));
  if (q) query = query.ilike("name", likeTerm(q));
  const { data, count, error } = await query;
  const rows = (data ?? []) as unknown as { id: string; slug: string; name: string; encyclopedia_branding: { draft: unknown; draft_updated_at: string; published: unknown; published_version: number; published_at: string | null } | null }[];

  return (
    <>
      <PageHeader title="Brendlash" description={`Har tashkilotning o‘z ko‘rinishi bor: ${STYLES.length} uslub, ${PALETTES.length} palitra, ${FONT_PAIRS.length} shrift juftligi. Bittasidagi o‘zgarish boshqasiga ta’sir qilmaydi.`} breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Brendlash" }]} />
      <DataTableToolbar searchPlaceholder="Tashkilot nomi…" />
      {error ? <ErrorState title="Ro‘yxat olinmadi" description={error.message} /> : rows.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {rows.map((r) => {
            const b = r.encyclopedia_branding;
            const theme = normalizeTheme(b?.published ?? b?.draft ?? {});
            const colors = themeColors(theme, "light");
            const pendingDraft = Boolean(b && (!b.published_at || new Date(b.draft_updated_at) > new Date(b.published_at)));
            return (
              <article key={r.id} className="overflow-hidden rounded-card border border-line bg-card shadow-card">
                <div className="flex h-20" aria-hidden>{[colors.primary, colors.secondary, colors.accent, colors.background].map((c, i) => <span key={i} className="flex-1" style={{ background: c }} />)}</div>
                <div className="p-5">
                  <div className="flex items-center gap-3"><Avatar name={r.name} src={theme.identity.logoUrl} size={40} /><h2 className="min-w-0 flex-1 text-base font-bold leading-tight text-ink">{r.name}</h2></div>
                  <p className="mt-3 text-sm text-ink-soft">{STYLES.find((s) => s.id === theme.style)?.label}, {b?.published_version ? `${b.published_version}-versiya, ${timeAgo(b.published_at)}` : "hali nashr qilinmagan"}</p>
                  <div className="mt-3 flex items-center justify-between gap-3">
                    <Badge accent={!b?.published_version ? "lavender" : pendingDraft ? "amber" : "mint"}>{!b?.published_version ? "Qoralama" : pendingDraft ? "Nashr qilinmagan o‘zgarish bor" : "Nashr qilingan"}</Badge>
                    {ctx.permissions.has("encyclopedias.manage") ? <Link href={`/tashkilot/${r.slug}/brendlash`} prefetch={false} className="text-sm font-bold text-brand hover:underline">Tahrirlash</Link> : null}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : <EmptyState icon={<Palette className="h-7 w-7" />} title="Ensiklopediya topilmadi" description="Tashkilot yaratilgach, uning brendi shu yerda ko‘rinadi." />}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
    </>
  );
}
