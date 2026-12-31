import Link from "next/link";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Pagination } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Badge } from "@/components/admin/badges";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { ModuleGrant } from "@/components/encyclopedia/platform-controls";
import { MODULE_STATE } from "@/lib/encyclopedia/config";
import type { SearchParams } from "@/lib/encyclopedia/page-types";
import { likeTerm, listModules } from "@/lib/encyclopedia/platform-data";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";

export const metadata = { title: "Modullar" };
export const dynamic = "force-dynamic";

const AVAILABILITY = { ready: { label: "Tayyor", accent: "mint" }, planned: { label: "Rejada", accent: "lavender" }, locked: { label: "Qulflangan", accent: "neutral" } } as const;

export default async function ModulesPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("encyclopedias.view");
  const editable = ctx.permissions.has("encyclopedias.manage");
  const { page, q } = parseListParams(await searchParams);
  const modules = await listModules();
  let query = createSupabaseAdminClient().from("encyclopedias").select("id, slug, name, encyclopedia_modules(module_key, state, is_granted)", { count: "exact" }).eq("is_primary", false).neq("status", "archived").order("name").range(...listRange(page));
  if (q) query = query.ilike("name", likeTerm(q));
  const { data, count, error } = await query;
  const rows = (data ?? []) as unknown as { id: string; slug: string; name: string; encyclopedia_modules: { module_key: string; state: string; is_granted: boolean }[] }[];

  return (
    <>
      <PageHeader title="Modullar" description="Kalit modulni tashkilotga ochadi yoki yopadi. Ostidagi yozuv tashkilotning o‘z tanlovi: ochiq modulni u o‘zi yoqadi yoki o‘chiradi." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Modullar" }]} />
      <section className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {modules.map((m) => (
          <div key={m.key} className="rounded-[18px] border border-line bg-card p-4"><div className="flex items-start justify-between gap-2"><h2 className="text-sm font-bold text-ink">{m.name}</h2><Badge accent={AVAILABILITY[m.availability].accent}>{AVAILABILITY[m.availability].label}</Badge></div><p className="mt-1 text-xs leading-relaxed text-ink-soft">{m.description}</p></div>
        ))}
      </section>
      <DataTableToolbar searchPlaceholder="Tashkilot nomi…" />
      {error ? <ErrorState title="Modullar olinmadi" description={error.message} /> : rows.length ? (
        <div className="overflow-x-auto rounded-table border border-line bg-card shadow-card">
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b border-line bg-surface/90"><th className="sticky left-0 z-10 bg-surface px-4 py-3 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">Ensiklopediya</th>
              {modules.map((m) => <th key={m.key} className="min-w-[108px] px-2 py-3 text-center text-xs font-bold text-ink">{m.name}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => {
                const states = new Map(r.encyclopedia_modules.map((m) => [m.module_key, m]));
                return (
                  <tr key={r.id} className="border-b border-line/60 last:border-0">
                    <td className="sticky left-0 z-10 max-w-[260px] bg-card px-4 py-3 font-bold text-ink">{editable ? <Link href={`/tashkilot/${r.slug}/modullar`} prefetch={false} className="hover:text-brand">{r.name}</Link> : r.name}</td>
                    {modules.map((m) => {
                      const s = states.get(m.key);
                      return <td key={m.key} className="px-2 py-3 text-center"><span className="flex flex-col items-center gap-1"><ModuleGrant id={r.id} moduleKey={m.key} granted={Boolean(s?.is_granted)} locked={m.availability === "locked" || !s} editable={editable} label={`${r.name}: ${m.name}`} />{s && m.availability !== "locked" ? <span className="text-[10px] text-ink-soft">{s.is_granted ? `Tashkilotda ${MODULE_STATE[s.state].label.toLowerCase()}` : "Yopiq"}</span> : null}</span></td>;
                    })}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : <EmptyState title="Ensiklopediya yo‘q" description="Tashkilot qo‘shilgach, modullarini shu yerdan ochasiz." />}
      <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
    </>
  );
}
