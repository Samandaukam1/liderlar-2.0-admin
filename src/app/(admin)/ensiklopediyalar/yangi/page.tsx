import Link from "next/link";
import { ArrowRight, Link2, PencilLine } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/admin/badges";
import { ENCYCLOPEDIA_STATUS, type EncyclopediaStatus } from "@/lib/encyclopedia/config";
import { must } from "@/lib/encyclopedia/result";
import { timeAgo } from "@/lib/utils";

export const metadata = { title: "Yangi ensiklopediya" };
export const dynamic = "force-dynamic";

const WAYS = [
  { href: "/ensiklopediyalar/havolalar?yangi=1", icon: Link2, title: "Tashkilot vakiliga havola", text: "Vakil nomi, logotip, ranglar, aloqa va hujjatlarni o‘zi kiritadi. Siz tekshirib, tasdiqlaysiz." },
  { href: "/ensiklopediyalar/qolda", icon: PencilLine, title: "Qo‘lda qo‘shish", text: "Ma’lumotlar qo‘lingizda bo‘lsa, formani o‘zingiz to‘ldirasiz. Qoralama darhol yaratiladi." },
];

export default async function NewEncyclopediaPage() {
  await requirePermission("encyclopedias.manage");
  const db = createSupabaseAdminClient();
  const [waiting, unfinished] = await Promise.all([
    db.from("encyclopedia_onboarding_links").select("id, label, submitted_at").eq("status", "submitted").order("submitted_at").limit(10),
    db.from("encyclopedias").select("id, name, status, created_at").in("status", ["draft", "pending_review"]).order("created_at", { ascending: false }).limit(10),
  ]);
  const requests = must(waiting) ?? [];
  const drafts = must(unfinished) ?? [];

  return (
    <>
      <PageHeader title="Yangi ensiklopediya" description="Ikki yo‘l bor. Ikkalasida ham sayt siz faollashtirmaguningizcha ochilmaydi." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Yangi" }]} />
      <div className="grid gap-4 md:grid-cols-2">
        {WAYS.map((way) => (
          <Link key={way.href} href={way.href} className="group flex items-start gap-4 rounded-card border border-line bg-card p-6 shadow-card transition hover:border-brand/50">
            <span className="rounded-2xl bg-brand/10 p-3 text-brand"><way.icon className="h-6 w-6" /></span>
            <span className="min-w-0 flex-1"><span className="block text-lg font-bold text-ink">{way.title}</span><span className="mt-1 block text-sm leading-relaxed text-ink-soft">{way.text}</span></span>
            <ArrowRight className="mt-1 h-5 w-5 shrink-0 text-ink-soft transition group-hover:translate-x-1 group-hover:text-brand" />
          </Link>
        ))}
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <Queue title="Ko‘rib chiqishni kutayotgan anketalar" empty="Hozir yangi anketa yo‘q." items={requests.map((r) => ({ id: r.id as string, href: `/ensiklopediyalar/havolalar/${r.id}`, title: r.label as string, meta: timeAgo(r.submitted_at as string) }))} />
        <Queue title="Hali faollashtirilmaganlar" empty="Qoralama yoki tekshiruvdagi ensiklopediya yo‘q." items={drafts.map((d) => ({ id: d.id as string, href: `/ensiklopediyalar/nazorat/${d.id}`, title: d.name as string, meta: timeAgo(d.created_at as string), status: d.status as EncyclopediaStatus }))} />
      </div>
    </>
  );
}

function Queue({ title, empty, items }: { title: string; empty: string; items: { id: string; href: string; title: string; meta: string; status?: EncyclopediaStatus }[] }) {
  return (
    <section className="rounded-card border border-line bg-card p-5 shadow-card">
      <h2 className="mb-3 text-base font-bold text-ink">{title}</h2>
      {items.length ? (
        <ul className="divide-y divide-line">
          {items.map((item) => (
            <li key={item.id}><Link href={item.href} className="flex items-center gap-3 py-3 text-sm transition hover:text-brand">
              <span className="min-w-0 flex-1 truncate font-semibold text-ink">{item.title}</span>
              {item.status ? <Badge accent={ENCYCLOPEDIA_STATUS[item.status].accent}>{ENCYCLOPEDIA_STATUS[item.status].label}</Badge> : null}
              <span className="shrink-0 text-xs text-ink-soft">{item.meta}</span>
            </Link></li>
          ))}
        </ul>
      ) : <p className="text-sm text-ink-soft">{empty}</p>}
    </section>
  );
}
