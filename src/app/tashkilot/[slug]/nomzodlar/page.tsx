import { Users } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Badge, CandidateMiniCard } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";
import { ApplicationLinkForm } from "@/components/encyclopedia/org-forms";
import { MEMBERSHIP_STATUS } from "@/lib/encyclopedia/config";
import { requireOrg } from "@/lib/encyclopedia/context";
import { loadMembers, type MemberRow } from "@/lib/encyclopedia/org-data";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatTashkentDate } from "@/lib/tashkent-day";
import { formatNumber } from "@/lib/utils";

export const metadata = { title: "Nomzodlar" };
const SORTS = [{ value: "points", label: "Ball bo‘yicha" }, { value: "name", label: "Alifbo bo‘yicha" }];

export default async function MembersPage({ params, searchParams }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "members.view", "candidates");
  const { page, q, filters } = parseListParams(await searchParams, ["holat", "tartib"]);
  const { rows, total } = await loadMembers(ctx, { q: q.slice(0, 80), status: filters.holat in MEMBERSHIP_STATUS ? filters.holat : "", sort: SORTS.some((s) => s.value === filters.tartib) ? filters.tartib : "recent", page });
  const columns: Column<MemberRow>[] = [
    { key: "name", header: "A’zo", render: (r) => <CandidateMiniCard name={r.full_name ?? "Ism yo‘q"} avatarUrl={r.avatar_url} meta={r.position_title ?? r.headline} /> },
    { key: "faculty", header: "Yo‘nalish", render: (r) => <span className="text-ink-soft">{[r.faculty, r.course, r.study_group].filter(Boolean).join(", ") || "—"}</span> },
    ...(ctx.moduleOn("rankings") ? [{ key: "points", header: "Ball", render: (r: MemberRow) => <b className="text-ink">{formatNumber(r.points)}</b> }] : []),
    { key: "status", header: "Holat", render: (r) => <span className="flex flex-wrap justify-end gap-1.5 md:justify-start"><Badge accent={MEMBERSHIP_STATUS[r.status].accent}>{MEMBERSHIP_STATUS[r.status].label}</Badge>{r.is_published ? <Badge accent="cyan">Saytda</Badge> : null}</span> },
    { key: "joined", header: "Qo‘shilgan", desktopOnly: true, render: (r) => <span className="text-xs text-ink-soft">{formatTashkentDate(r.joined_at)}</span> },
  ];
  return (
    <>
      <PageHeader title="Nomzodlar" description="Shu ensiklopediya a’zolari. Bir odam boshqa ensiklopediyalarda ham bo‘lishi mumkin, u yerdagi ma’lumot bu yerda ko‘rinmaydi." actions={ctx.can("applications.link") && ctx.moduleOn("applications") && ctx.org.status === "active" ? <ApplicationLinkForm slug={ctx.org.slug} /> : null} />
      <DataTableToolbar searchPlaceholder="Ism, fakultet yoki lavozim…" filters={[{ key: "holat", label: "Holat", options: Object.entries(MEMBERSHIP_STATUS).map(([value, m]) => ({ value, label: m.label })) }, { key: "tartib", label: "Tartib", options: SORTS }]} />
      <DataTable rowPrefetch={false} columns={columns} rows={rows} rowHref={(r) => `/tashkilot/${ctx.org.slug}/nomzodlar/${r.id}`} empty={<EmptyState icon={<Users className="h-7 w-7" />} title={q || filters.holat ? "Mos a’zo topilmadi" : "Hali a’zo yo‘q"} description={q || filters.holat ? "Qidiruv yoki filtrni o‘zgartirib ko‘ring." : "Nomzodga anketa havolasini yuboring yoki saytdan kelgan arizani tasdiqlang."} />} />
      <Pagination page={page} pageSize={PAGE_SIZE} total={total} />
    </>
  );
}
