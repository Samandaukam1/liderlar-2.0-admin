import { ClipboardList } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Badge } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";
import { ApplicationLinkForm } from "@/components/encyclopedia/org-forms";
import { APPLICATION_SOURCE, APPLICATION_STATUS, type ApplicationStatus } from "@/lib/encyclopedia/config";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { likeTerm } from "@/lib/encyclopedia/platform-data";
import { must } from "@/lib/encyclopedia/result";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatTashkent } from "@/lib/tashkent-day";

export const metadata = { title: "Arizalar" };
interface Row { id: string; full_name: string; status: ApplicationStatus; source: string; faculty: string | null; course: string | null; is_minor: boolean; submitted_at: string | null; created_at: string }

export default async function ApplicationsPage({ params, searchParams }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "applications.view", "applications");
  const { page, q, filters } = parseListParams(await searchParams, ["holat", "manba"]);
  let query = ctx.db.from("encyclopedia_applications").select("id, full_name, status, source, faculty, course, is_minor, submitted_at, created_at", { count: "exact" }).eq("encyclopedia_id", ctx.org.id)
    .order("submitted_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }).range(...listRange(page));
  if (filters.holat in APPLICATION_STATUS) query = query.eq("status", filters.holat);
  if (filters.manba in APPLICATION_SOURCE) query = query.eq("source", filters.manba);
  if (q) query = query.ilike("full_name", likeTerm(q));
  const result = await query;
  const rows = (must(result) ?? []) as Row[];
  const columns: Column<Row>[] = [
    { key: "name", header: "Arizachi", render: (r) => <span className="font-bold text-ink">{r.full_name}{r.is_minor ? <span className="ml-2 align-middle"><Badge accent="peach">Voyaga yetmagan</Badge></span> : null}</span> },
    { key: "faculty", header: "Yo‘nalish", render: (r) => <span className="text-ink-soft">{[r.faculty, r.course].filter(Boolean).join(", ") || "—"}</span> },
    { key: "source", header: "Manba", render: (r) => APPLICATION_SOURCE[r.source] ?? r.source },
    { key: "status", header: "Holat", render: (r) => <Badge accent={APPLICATION_STATUS[r.status].accent}>{APPLICATION_STATUS[r.status].label}</Badge> },
    { key: "date", header: "Sana", render: (r) => <span className="text-xs text-ink-soft">{formatTashkent(r.submitted_at ?? r.created_at)}</span> },
  ];
  return (
    <>
      <PageHeader title="Arizalar" description="Havola, sayt, Telegram va Liderlar kabinetidan kelgan arizalar." actions={ctx.can("applications.link") && ctx.org.status === "active" ? <ApplicationLinkForm slug={ctx.org.slug} /> : null} />
      <DataTableToolbar searchPlaceholder="Ism-familiya…" filters={[{ key: "holat", label: "Holat", options: Object.entries(APPLICATION_STATUS).map(([value, m]) => ({ value, label: m.label })) }, { key: "manba", label: "Manba", options: Object.entries(APPLICATION_SOURCE).map(([value, label]) => ({ value, label })) }]} />
      <DataTable rowPrefetch={false} columns={columns} rows={rows} rowHref={(r) => `/tashkilot/${ctx.org.slug}/arizalar/${r.id}`} empty={<EmptyState icon={<ClipboardList className="h-7 w-7" />} title={q || filters.holat || filters.manba ? "Mos ariza topilmadi" : "Hali ariza yo‘q"} description={q || filters.holat || filters.manba ? "Filtrni o‘zgartirib ko‘ring." : "Nomzodga havola yuboring yoki saytdagi “Ariza qoldirish” sahifasini tarqating."} />} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={result.count ?? 0} />
    </>
  );
}
