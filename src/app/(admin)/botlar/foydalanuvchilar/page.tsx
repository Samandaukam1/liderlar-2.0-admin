import Link from "next/link";
import { Users, UserCheck, Clock, UserX } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Avatar } from "@/components/admin/badges";
import { Card } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import { MemberActions } from "./member-actions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Bot foydalanuvchilarini boshqarish" };
const PAGE_SIZE = 20;
const GROUPS = [
  { status: "approved", title: "Bot foydalanuvchilari", icon: UserCheck, pageKey: "members_page" },
  { status: "pending", title: "Yangi so‘rovlar", icon: Clock, pageKey: "requests_page" },
  { status: "rejected", title: "Rad etilganlar", icon: UserX, pageKey: "rejected_page" },
] as const;

export default async function BotMembersPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  await requirePermission("settings.manage");
  const params = await searchParams;
  const db = createSupabaseAdminClient();
  const groups = await Promise.all(GROUPS.map(async (group) => {
    const page = Math.max(1, Math.min(1000000, Number.parseInt(String(params[group.pageKey] ?? "1"), 10) || 1));
    const result = await db.from("telegram_post_subscribers")
      .select("id,telegram_user_id,chat_id,username,first_name,last_name,language_code,is_active,approval_status,requested_at,started_at,stopped_at,last_sent_at,reviewed_at", { count: "exact" })
      .eq("approval_status", group.status).order("requested_at", { ascending: false }).order("id")
      .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
    return { ...result, ...group, page };
  }));
  function pageHref(key: string, page: number) {
    const next = new URLSearchParams();
    for (const group of GROUPS) {
      const value = params[group.pageKey];
      if (typeof value === "string") next.set(group.pageKey, value);
    }
    next.set(key, String(page));
    return `/botlar/foydalanuvchilar?${next}`;
  }
  return (
    <>
      <PageHeader title="Bot foydalanuvchilarini boshqarish" description="Post Studio botiga a’zolik va yangi so‘rovlar. Faqat tasdiqlangan faol a’zolar postlarni oladi."
        breadcrumbs={[{ label: "Botlar boshqaruvi", href: "/botlar" }, { label: "Bot foydalanuvchilari" }]} />
      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        {groups.map(({ status, title, count, icon: Icon, error }) => <Card key={status}><div className="flex items-center gap-3"><span className="rounded-xl bg-brand/10 p-3 text-brand"><Icon className="h-5 w-5" aria-hidden="true" /></span><div><p className="text-xs text-ink-soft">{title}</p><p className="text-2xl font-bold tabular-nums text-ink">{error ? "—" : count ?? 0}</p></div></div></Card>)}
      </div>
      <div className="space-y-6">
        {groups.map(({ status, title, data, count, error, page, pageKey }) => (
          <section key={status} className="rounded-card border border-line bg-card p-4 shadow-card sm:p-5">
            <h2 className="mb-4 flex items-center gap-2 text-base font-bold text-ink"><Users className="h-5 w-5 text-brand" aria-hidden="true" /> {title} <span className="rounded-full bg-surface px-2 py-0.5 text-xs tabular-nums">{error ? "—" : count ?? 0}</span></h2>
            {error ? <p role="alert" className="text-sm text-coral">Ro‘yxat yuklanmadi. Bot a’zoligi migratsiyasi qo‘llanganini tekshiring.</p>
              : !data?.length ? <p className="py-5 text-center text-sm text-ink-soft">{status === "pending" ? "Hozircha yangi so‘rov yo‘q" : "Bu bo‘limda foydalanuvchi yo‘q"}</p>
              : <ul className="grid gap-3 lg:grid-cols-2">{data.map((member) => {
                const name = [member.first_name, member.last_name].filter(Boolean).join(" ") || "Ism ko‘rsatilmagan";
                return <li key={member.id} className="min-w-0 rounded-[16px] border border-line bg-surface/40 p-4">
                  <div className="flex items-start gap-3"><Avatar name={name} size={42} /><div className="min-w-0 flex-1"><p className="break-words text-sm font-bold text-ink">{name}</p>
                    {member.username ? <a href={`https://t.me/${encodeURIComponent(member.username)}`} target="_blank" rel="noreferrer" className="break-all text-xs font-semibold text-brand hover:underline">@{member.username}</a> : <p className="text-xs text-ink-soft">Username yo‘q</p>}
                  </div><span className={`shrink-0 rounded-full px-2 py-1 text-[11px] font-bold ${status === "pending" ? "bg-brand/10 text-brand" : "bg-surface text-ink-soft"}`}>{status === "approved" ? member.is_active ? "Faol" : "To‘xtatilgan" : status === "pending" ? "Kutilmoqda" : "Rad etilgan"}</span></div>
                  <dl className="my-4 grid gap-1.5 text-xs text-ink-soft">
                    <div>Telegram ID: <span className="font-mono text-ink">{member.telegram_user_id}</span></div>
                    <div>Chat ID: <span className="font-mono text-ink">{member.chat_id}</span></div>
                    <div>So‘rov vaqti: <span className="text-ink">{formatDate(member.requested_at, true)}</span></div>
                    {member.reviewed_at && <div>Ko‘rib chiqilgan: {formatDate(member.reviewed_at, true)}</div>}
                    {member.last_sent_at && <div>Oxirgi post: {formatDate(member.last_sent_at, true)}</div>}
                    {member.language_code && <div>Til: {member.language_code}</div>}
                  </dl>
                  <MemberActions id={member.id} name={name} status={status} active={member.is_active} />
                </li>;
              })}</ul>}
            {!error && (page > 1 || (count ?? 0) > page * PAGE_SIZE) && <div className="mt-4 flex items-center justify-between text-sm font-semibold text-brand">
              {page > 1 ? <Link href={pageHref(pageKey, page - 1)} prefetch={false}>← Oldingi</Link> : <span />}
              <span className="text-xs text-ink-soft">{page}-sahifa</span>
              {(count ?? 0) > page * PAGE_SIZE ? <Link href={pageHref(pageKey, page + 1)} prefetch={false}>Keyingi →</Link> : <span />}
            </div>}
          </section>
        ))}
      </div>
    </>
  );
}
