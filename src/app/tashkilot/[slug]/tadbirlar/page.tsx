import { CalendarDays } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Badge } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";
import { EventForm } from "@/components/encyclopedia/org-forms";
import { CONTENT_STATUS } from "@/lib/encyclopedia/config";
import { requireOrg } from "@/lib/encyclopedia/context";
import { toDateTimeInput } from "@/lib/encyclopedia/datetime";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { likeTerm } from "@/lib/encyclopedia/platform-data";
import { must } from "@/lib/encyclopedia/result";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatTashkent } from "@/lib/tashkent-day";

export const metadata = { title: "Tadbirlar" };
interface Row { id: string; title: string; description: string; location: string | null; starts_at: string; ends_at: string | null; cover_url: string | null; registration_url: string | null; status: string }

export default async function OrganizationEventsPage({ params, searchParams }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "events.view", "events");
  const { page, q, filters } = parseListParams(await searchParams, ["holat", "vaqt"]);
  const manage = ctx.can("events.manage");
  const now = new Date().toISOString();
  let query = ctx.db.from("encyclopedia_events").select("id, title, description, location, starts_at, ends_at, cover_url, registration_url, status", { count: "exact" }).eq("encyclopedia_id", ctx.org.id).order("starts_at", { ascending: filters.vaqt === "kelgusi" }).range(...listRange(page));
  if (filters.holat in CONTENT_STATUS) query = query.eq("status", filters.holat);
  if (filters.vaqt === "kelgusi") query = query.gte("starts_at", now);
  if (filters.vaqt === "otgan") query = query.lt("starts_at", now);
  if (q) query = query.ilike("title", likeTerm(q));
  const result = await query;
  const columns: Column<Row>[] = [
    { key: "title", header: "Tadbir", render: (r) => <span><b className="block text-ink">{r.title}</b>{r.location ? <span className="text-xs text-ink-soft">{r.location}</span> : null}</span> },
    { key: "date", header: "Vaqti", render: (r) => <span className="whitespace-nowrap text-ink-soft">{formatTashkent(r.starts_at)}</span> },
    { key: "status", header: "Holat", render: (r) => <Badge accent={CONTENT_STATUS[r.status].accent}>{CONTENT_STATUS[r.status].label}</Badge> },
    ...(manage ? [{ key: "edit", header: "", action: true, className: "text-right", render: (r: Row) => <EventForm slug={ctx.org.slug} id={r.id} initial={{ title: r.title, description: r.description, location: r.location ?? "", starts_at: toDateTimeInput(r.starts_at), ends_at: toDateTimeInput(r.ends_at), cover_url: r.cover_url ?? "", registration_url: r.registration_url ?? "", status: r.status }} /> }] : []),
  ];
  return (
    <>
      <PageHeader title="Tadbirlar" description="Vaqtlar Toshkent bo‘yicha." actions={manage ? <EventForm slug={ctx.org.slug} /> : null} />
      <DataTableToolbar searchPlaceholder="Tadbir nomi…" filters={[{ key: "vaqt", label: "Vaqt", options: [{ value: "kelgusi", label: "Kelgusi" }, { value: "otgan", label: "O‘tgan" }] }, { key: "holat", label: "Holat", options: Object.entries(CONTENT_STATUS).map(([value, m]) => ({ value, label: m.label })) }]} />
      <DataTable columns={columns} rows={(must(result) ?? []) as Row[]} empty={<EmptyState icon={<CalendarDays className="h-7 w-7" />} title={q || filters.holat || filters.vaqt ? "Mos tadbir yo‘q" : "Hali tadbir yo‘q"} description="Tadbir “Nashr etilgan” holatida saytga chiqadi." />} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={result.count ?? 0} />
    </>
  );
}
