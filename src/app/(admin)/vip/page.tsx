import Link from "next/link";
import { Pagination } from "@/components/admin/pagination";
import { parseListParams, PAGE_SIZE, listRange } from "@/lib/list";
import { SUBSCRIPTION_STATES } from "@/lib/vip/subscription-rules";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { PageHeader } from "@/components/admin/page-header";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { VipManager, type FlagRow, type VipRow } from "./vip-manager";

export const metadata = { title: "VIP obunalar" };
export const dynamic = "force-dynamic";

/**
 * LIDERLAR VIP — OBUNALARNI NAZORAT QILISH.
 *
 * Bu bo'lim TIJORIY qatlam: kim to'lagan, qachongacha, qaysi huquqlar
 * ochilgan. Reyting bu yerda YO'Q — §70 bo'yicha pul va xizmat
 * ko'rsatkichi aralashtirilmaydi: "VIP sotib olish o'zi ball bermaydi".
 */

/**
 * Obunalarni yuklaydi va "muddati o'tganmi" ni SERVERDA hisoblaydi.
 *
 * KOMPONENTDAN TASHQARIDA: soatni render ichida o'qish React
 * qoidasini buzadi. Brauzerda hisoblanmasligi ham muhim — soati
 * noto'g'ri qo'yilgan kompyuter huquq holatini boshqacha ko'rsatardi
 * va panel serverga zid javob berardi.
 */
async function loadVipRows(requestedPage: number, stateFilter = "", search = "") {
  const emptyCounts = { active: 0, grace_period: 0, pending: 0, suspended: 0, expired: 0, cancelled: 0 };
  const db = createSupabaseAdminClient();

  const term = search.replace(/^@/, "").replace(/[^\p{L}\p{N}\s_-]/gu, " ").trim().slice(0, 100);
  const pattern = `%${term.replace(/_/g, "\\_")}%`;
  const applySearch = <T extends { or: (filters: string, options: { referencedTable: string }) => T }>(query: T): T =>
    term ? query.or(`full_name.ilike.${pattern},username.ilike.${pattern}`, { referencedTable: "profiles" }) : query;

  // Exact database counts are independent of the displayed page and API row limits.
  const summaries = await Promise.all(SUBSCRIPTION_STATES.map(async (state) => {
    const result = await applySearch(db.from("vip_subscriptions")
      .select("id,profiles!inner(full_name,username)", { count: "exact", head: true }).eq("state", state));
    return { state, ...result };
  }));
  if (summaries.some((result) => result.error || result.count === null)) {
    console.error("[vip] sonlar o‘qilmadi:", summaries.find((result) => result.error)?.error);
    return { rows: [], failed: true, counts: emptyCounts, total: 0, filteredTotal: 0, page: 1 };
  }
  const counts = { ...emptyCounts };
  for (const result of summaries) counts[result.state] = result.count!;
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  const filteredTotal = stateFilter ? counts[stateFilter as VipRow["state"]] : total;
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(filteredTotal / PAGE_SIZE)));
  const [from, to] = listRange(page);
  let query = db
    .from("vip_subscriptions")
    .select(
      "id, profile_id, plan_code, state, started_at, current_period_end, grace_until, created_at, profiles!inner(full_name, username)",
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, to);
  query = applySearch(query);
  if (stateFilter) query = query.eq("state", stateFilter);
  const { data, error } = await query;

  /*
   * XATO "OBUNA YO'Q" EMAS.
   *
   * Avval xato jim bo'sh ro'yxatga aylanardi va panel "Faol: 0"
   * ko'rsatardi — admin obunalar yo'qolgan deb o'ylashi mumkin edi.
   */
  if (error) {
    console.error("[vip] obunalar o'qilmadi:", error.message);
    return { rows: [], failed: true, counts, total, filteredTotal, page };
  }

  const now = Date.now();

  const rows = (data ?? []).map((row) => {
    const periodEnd = (row.current_period_end as string | null) ?? null;
    const graceUntil = (row.grace_until as string | null) ?? null;
    const profile = row.profiles as { full_name?: string; username?: string } | null;

    /*
     * HUQUQ BERYAPTIMI — holat VA sana bo'yicha.
     *
     * Aynan `entitlements.ts` dagi qoida. Takrorlanishi xunuk, lekin
     * admin repo web repodan import qila olmaydi (ikki alohida
     * deploy). Shu sababli bu yerda faqat KO'RSATISH uchun hisob:
     * haqiqiy to'siq har doim server tomonda.
     */
    const until = graceUntil ?? periodEnd;
    const state = row.state as VipRow["state"];
    const granting =
      (state === "active" || state === "grace_period") &&
      (until === null || now <= new Date(until).getTime());

    return {
      id: row.id as string,
      profileId: row.profile_id as string,
      fullName: profile?.full_name?.trim() || "(ism yo'q)",
      username: profile?.username ?? null,
      planCode: row.plan_code as string,
      state,
      startedAt: (row.started_at as string | null) ?? null,
      currentPeriodEnd: periodEnd,
      graceUntil,
      granting,
      /*
       * Fon vazifasi kechikkanini ko'rsatish uchun: holat hali
       * `active`, lekin sana o'tgan. Admin buni ko'rishi kerak —
       * aks holda "nega huquq ishlamayapti" degan savol javobsiz
       * qolardi.
       */
      stale:
        (state === "active" || state === "grace_period") &&
        until !== null &&
        now > new Date(until).getTime(),
    };
  });

  return { rows, failed: false, counts, total, filteredTotal, page };
}

async function loadFlags(): Promise<{ flags: FlagRow[]; failed: boolean }> {
  const db = createSupabaseAdminClient();
  const { data, error } = await db
    .from("feature_flags")
    .select("key, is_enabled, description")
    .order("key", { ascending: true });

  if (error) {
    console.error("[vip] flaglar o'qilmadi:", error.message);
    return { flags: [], failed: true };
  }

  return {
    flags: (data ?? []).map((row) => ({
      key: row.key as string,
      enabled: row.is_enabled === true,
      description: (row.description as string | null) ?? null,
    })),
    failed: false,
  };
}

export default async function VipPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requirePermission("vip.view");
  const canManage = hasPermission(ctx.roles, "vip.manage");
  // Flaglarni yoqish boshqa mas'uliyat: butun tizim chiqarish holati.
  const canManageFlags = hasPermission(ctx.roles, "settings.manage");

  const params = parseListParams(await searchParams, ["state"]);
  const requestedPage = Number.isSafeInteger(params.page) ? params.page : 1;
  const stateFilter = SUBSCRIPTION_STATES.find((state) => state === params.filters.state) ?? "";
  const [vip, flagState] = await Promise.all([loadVipRows(requestedPage, stateFilter, params.q), loadFlags()]);
  const { rows } = vip;
  const { flags } = flagState;

  const { counts } = vip;

  const vipOn = flags.find((f) => f.key === "vip.enabled")?.enabled === true;

  return (
    <div>
      <PageHeader
        title="Liderlar VIP"
        description="Obunalar, huquqlar va chiqarish flaglari"
        breadcrumbs={[{ label: "Liderlar VIP" }]}
      />

      {(vip.failed || flagState.failed) && (
        <p role="alert" className="mb-4 rounded-card border border-coral/40 bg-coral/5 px-4 py-3 text-xs leading-relaxed text-ink">
          <b>Ma’lumotni to‘liq o‘qib bo‘lmadi.</b>{" "}
          {vip.failed ? "Obunalar ro‘yxati va sonlar ko‘rsatilmayapti. " : ""}
          {flagState.failed ? "Flaglar holati noma’lum — ularni hozir o‘zgartirmang. " : ""}
          Sahifani yangilang; takrorlansa, server logidagi “[vip]” yozuvini tekshiring.
        </p>
      )}

      {/* Flaglar o'qilmagan bo'lsa "o'chirilgan" deyilmaydi — bu yolg'on bo'lardi. */}
      {!flagState.failed && !vipOn && (
        <p className="mb-4 rounded-card border border-amber-300 bg-amber-50 px-4 py-3 text-xs leading-relaxed text-amber-900">
          <b>VIP tizimi o‘chirilgan.</b> <code>vip.enabled</code> flagi yoqilmaguncha
          obunalar huquq <b>bermaydi</b> — faol obuna ham. Bu ataylab: nosozlik
          chiqsa, bitta flag bilan hammasi to‘xtatiladi.
        </p>
      )}

      {!vip.failed && <nav aria-label="VIP holati bo‘yicha filtr" className="mb-4 flex flex-wrap gap-2">
        {[
          { state: "", label: "Jami obunalar", count: vip.total },
          { state: "active", label: "Faol", count: counts.active },
          { state: "grace_period", label: "Imtiyoz muddatida", count: counts.grace_period },
          { state: "pending", label: "To‘lov kutilyapti", count: counts.pending },
          { state: "suspended", label: "To‘xtatilgan", count: counts.suspended },
          { state: "expired", label: "Tugagan", count: counts.expired },
          { state: "cancelled", label: "Bekor qilingan", count: counts.cancelled },
        ].map((item) => {
          const query = new URLSearchParams();
          if (params.q) query.set("q", params.q);
          if (item.state) query.set("state", item.state);
          const selected = stateFilter === item.state;
          return <Link key={item.state} href={query.size ? `/vip?${query}` : "/vip"} prefetch={false}
            aria-current={selected ? "page" : undefined}
            className={`rounded-xl border px-3 py-2 text-xs font-semibold transition focus-visible:outline-2 focus-visible:outline-brand ${selected ? "border-brand bg-brand text-white" : "border-line bg-card text-ink-soft hover:border-brand/50 hover:bg-brand/10"}`}>
            {item.label}: {item.count}
          </Link>;
        })}
      </nav>}
      {!vip.failed && (stateFilter || params.q) && <p role="status" className="mb-4 text-xs text-ink-soft">{vip.filteredTotal} ta obuna topildi.</p>}

      <VipManager
        rows={rows}
        flags={flags}
        canManage={canManage}
        canManageFlags={canManageFlags}
      />
      {!vip.failed && <Pagination page={vip.page} pageSize={PAGE_SIZE} total={vip.filteredTotal} prefetch={false} />}
    </div>
  );
}
