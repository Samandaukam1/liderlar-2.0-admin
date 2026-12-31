import Link from "next/link";
import { FileText, Plus } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Badge } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";
import { CONTENT_STATUS } from "@/lib/encyclopedia/config";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { likeTerm } from "@/lib/encyclopedia/platform-data";
import { must } from "@/lib/encyclopedia/result";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatTashkentDate } from "@/lib/tashkent-day";

export const metadata = { title: "Maqolalar" };
interface Row { id: string; title: string; status: string; author_name: string | null; published_at: string | null; updated_at: string }

export default async function OrganizationArticlesPage({ params, searchParams }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "articles.view", "articles");
  const { page, q, filters } = parseListParams(await searchParams, ["holat"]);
  const base = `/tashkilot/${ctx.org.slug}/maqolalar`;
  let query = ctx.db.from("encyclopedia_articles").select("id, title, status, author_name, published_at, updated_at", { count: "exact" }).eq("encyclopedia_id", ctx.org.id).order("updated_at", { ascending: false }).range(...listRange(page));
  if (["draft", "published", "archived"].includes(filters.holat)) query = query.eq("status", filters.holat);
  if (q) query = query.ilike("title", likeTerm(q));
  const result = await query;
  const columns: Column<Row>[] = [
    { key: "title", header: "Maqola", render: (r) => <span className="font-bold text-ink">{r.title}</span> },
    { key: "author", header: "Muallif", render: (r) => <span className="text-ink-soft">{r.author_name ?? "—"}</span> },
    { key: "status", header: "Holat", render: (r) => <Badge accent={CONTENT_STATUS[r.status].accent}>{CONTENT_STATUS[r.status].label}</Badge> },
    { key: "date", header: "Nashr sanasi", render: (r) => <span className="text-xs text-ink-soft">{formatTashkentDate(r.published_at)}</span> },
  ];
  return (
    <>
      <PageHeader title="Maqolalar" description="Tashkilot saytidagi maqola va yangiliklar." actions={ctx.can("articles.manage") ? <Link href={`${base}/yangi`} className="inline-flex h-10 items-center gap-2 rounded-[14px] bg-brand px-4 text-sm font-bold text-white"><Plus className="h-4 w-4" />Yangi maqola</Link> : null} />
      <DataTableToolbar searchPlaceholder="Sarlavha…" filters={[{ key: "holat", label: "Holat", options: ["draft", "published", "archived"].map((value) => ({ value, label: CONTENT_STATUS[value].label })) }]} />
      <DataTable rowPrefetch={false} columns={columns} rows={(must(result) ?? []) as Row[]} rowHref={(r) => `${base}/${r.id}`} empty={<EmptyState icon={<FileText className="h-7 w-7" />} title={q || filters.holat ? "Mos maqola yo‘q" : "Hali maqola yo‘q"} description={q || filters.holat ? "Filtrni o‘zgartirib ko‘ring." : "Birinchi maqolani yozing, tayyor bo‘lgach nashr qilasiz."} />} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={result.count ?? 0} />
    </>
  );
}
