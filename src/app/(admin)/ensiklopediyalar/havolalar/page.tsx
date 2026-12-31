import { Link2 } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Badge } from "@/components/admin/badges";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { CreateOnboardingLink, OnboardingRowActions } from "@/components/encyclopedia/onboarding-admin";
import { ONBOARDING_STATUS } from "@/lib/encyclopedia/config";
import { likeTerm } from "@/lib/encyclopedia/platform-data";
import type { SearchParams } from "@/lib/encyclopedia/page-types";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatTashkent } from "@/lib/tashkent-day";

export const metadata = { title: "Havola orqali ma’lumot olish" };
export const dynamic = "force-dynamic";

interface Row { id: string; label: string; status: string; expires_at: string; submitted_at: string | null; created_at: string; use_count: number }

export default async function OnboardingLinksPage({ searchParams }: { searchParams: SearchParams }) {
  await requirePermission("encyclopedias.manage");
  const sp = await searchParams;
  const { page, q, filters } = parseListParams(sp, ["holat"]);
  const db = createSupabaseAdminClient();
  // Muddati o'tgan havola ro'yxatda "to'ldirilmoqda" bo'lib turmasin.
  await db.from("encyclopedia_onboarding_links").update({ status: "expired" }).eq("status", "active").lt("expires_at", new Date().toISOString());
  let query = db.from("encyclopedia_onboarding_links").select("id, label, status, expires_at, submitted_at, created_at, use_count", { count: "exact" }).order("created_at", { ascending: false }).range(...listRange(page));
  if (filters.holat && ONBOARDING_STATUS[filters.holat]) query = query.eq("status", filters.holat);
  if (q) query = query.ilike("label", likeTerm(q));
  const { data, count, error } = await query;

  const columns: Column<Row>[] = [
    { key: "label", header: "Tashkilot", render: (r) => <span className="font-bold text-ink">{r.label}</span> },
    { key: "status", header: "Holat", render: (r) => <Badge accent={ONBOARDING_STATUS[r.status].accent}>{ONBOARDING_STATUS[r.status].label}</Badge> },
    { key: "submitted", header: "Yuborilgan", render: (r) => <span className="text-xs text-ink-soft">{formatTashkent(r.submitted_at)}</span> },
    { key: "expires", header: "Amal qiladi", render: (r) => <span className="text-xs text-ink-soft">{["active", "needs_info"].includes(r.status) ? formatTashkent(r.expires_at) : "—"}</span> },
    { key: "actions", header: "", action: true, className: "text-right", render: (r) => <OnboardingRowActions id={r.id} label={r.label} status={r.status} /> },
  ];

  return (
    <>
      <PageHeader title="Havola orqali ma’lumot olish" description="Tashkilot vakiliga bir martalik xavfsiz anketa yuboring. U yuborgach, siz tekshirasiz — sayt o‘z-o‘zidan ochilmaydi."
        breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Havolalar" }]} actions={<CreateOnboardingLink startOpen={sp.yangi === "1"} />} />
      <DataTableToolbar searchPlaceholder="Tashkilot nomi…" filters={[{ key: "holat", label: "Holat", options: Object.entries(ONBOARDING_STATUS).map(([value, m]) => ({ value, label: m.label })) }]} />
      {error ? <ErrorState title="Ro‘yxat olinmadi" description={error.message} /> : (
        <>
          <DataTable rowPrefetch={false} columns={columns} rows={(data ?? []) as Row[]} rowHref={(r) => `/ensiklopediyalar/havolalar/${r.id}`}
            empty={<EmptyState icon={<Link2 className="h-7 w-7" />} title={q || filters.holat ? "Mos havola topilmadi" : "Hali havola yaratilmagan"} description="“Havola yaratish” tugmasi orqali tashkilot vakiliga anketa yuboring." />} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
        </>
      )}
    </>
  );
}
