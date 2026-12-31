import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/admin/badges";
import { ApplicationReview, Panelled, ReissueApplicationLink } from "@/components/encyclopedia/org-forms";
import { APPLICATION_SOURCE, APPLICATION_STATUS, type ApplicationStatus } from "@/lib/encyclopedia/config";
import { requireOrg } from "@/lib/encyclopedia/context";
import { loadIntakeForOrg } from "@/lib/encyclopedia/org-data";
import { isUuid, type SlugIdPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import { formatTashkent } from "@/lib/tashkent-day";

export const metadata = { title: "Ariza" };
/** Tasdiqlash anketadan biografiya tayyorlaydi (AI) — bu bir daqiqagacha cho'zilishi mumkin. */
export const maxDuration = 300;

/** Global moslik (`count`, `public`) bazadan faqat platforma administratoriga keladi. */
interface Matches { already_member: boolean; count?: number; public?: { name: string; slug: string }[] }

export default async function ApplicationPage({ params }: SlugIdPage) {
  const { slug, id } = await params;
  const ctx = await requireOrg(slug, "applications.view", "applications");
  if (!isUuid(id)) notFound();
  const app = must(await ctx.db.from("encyclopedia_applications").select("*").eq("id", id).eq("encyclopedia_id", ctx.org.id).maybeSingle());
  if (!app) notFound();
  const status = app.status as ApplicationStatus;
  const open = ["submitted", "needs_info"].includes(status);
  const [intake, matches] = await Promise.all([
    app.intake_id ? loadIntakeForOrg(ctx.org.id, app.intake_id as string) : Promise.resolve(null),
    open && ctx.can("applications.review") ? ctx.db.rpc("encyclopedia_application_matches", { p_application: id }) : Promise.resolve({ data: null }),
  ]);
  const found = matches.data as Matches | null;
  const facts: [string, string | null][] = [
    ["Lavozim", app.position_title], ["Fakultet yoki yo‘nalish", app.faculty], ["Kurs yoki sinf", app.course], ["Guruh", app.study_group], ["Telefon", intake?.phone ?? app.contact_phone], ["Telegram", intake?.telegram ?? app.contact_telegram],
    ["Manba", APPLICATION_SOURCE[app.source as string]], ["Yuborilgan", app.submitted_at ? formatTashkent(app.submitted_at as string) : null], ["Rozilik berilgan", app.consent_at ? formatTashkent(app.consent_at as string) : null],
    ...(app.is_minor ? [["Vasiy", [app.guardian_name, app.guardian_phone].filter(Boolean).join(", ") || "Ko‘rsatilmagan"], ["Vasiy roziligi", app.guardian_consent_at ? formatTashkent(app.guardian_consent_at as string) : "Yo‘q"]] as [string, string | null][] : []),
  ];

  return (
    <>
      <Link href={`/tashkilot/${ctx.org.slug}/arizalar`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-brand"><ArrowLeft className="h-4 w-4" />Arizalar</Link>
      <PageHeader title={app.full_name as string} actions={<><Badge accent={APPLICATION_STATUS[status].accent}>{APPLICATION_STATUS[status].label}</Badge>{app.is_minor ? <Badge accent="peach">Voyaga yetmagan</Badge> : null}</>} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Panelled title="Ariza">
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">{facts.filter(([, v]) => v).map(([label, v]) => <div key={label}><dt className="text-xs text-ink-soft">{label}</dt><dd className="mt-0.5 break-words text-sm font-semibold text-ink">{v}</dd></div>)}</dl>
            {app.message ? <p className="mt-5 whitespace-pre-line rounded-[14px] bg-surface p-4 text-sm leading-relaxed text-ink">{app.message as string}</p> : null}
          </Panelled>
          {intake ? (
            <Panelled title="Anketa javoblari">
              {intake.answers.length ? (
                <>
                  {intake.photoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element -- imzolangan vaqtinchalik havola
                    <img src={intake.photoUrl} alt={app.full_name as string} className="mb-6 max-h-80 rounded-[18px] border border-line object-contain" />
                  ) : null}
                  <ol className="space-y-5">{intake.answers.map((a, i) => <li key={i}><p className="text-sm font-bold text-ink">{a.prompt}</p><p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-soft">{a.text}</p></li>)}</ol>
                </>
              ) : <p className="text-sm text-ink-soft">Nomzod anketani hali yubormagan. Javoblar faqat yuborilgandan keyin ko‘rinadi.</p>}
            </Panelled>
          ) : null}
        </div>
        <aside className="space-y-4">
          {found?.already_member ? <Notice tone="amber">Bu odam shu ensiklopediyada allaqachon a’zo bo‘lishi mumkin: aloqa ma’lumoti mavjud a’zoniki bilan bir xil. Tasdiqlashdan oldin tekshiring.</Notice>
            : found?.count ? <Notice tone="sky">Liderlar tizimida shu telefon yoki Telegram bilan {found.count} ta profil bor{found.public?.length ? <>: {found.public.map((p, i) => <span key={p.slug}>{i ? ", " : ""}<a className="font-bold underline" href={`https://liderlar.uz/liderlar/${p.slug}`} target="_blank" rel="noopener noreferrer">{p.name}</a></span>)}</> : null}. Akkauntlar avtomatik birlashtirilmaydi: arizachi Liderlar kabinetidan o‘zi ariza bersa, mavjud profili ulanadi.</Notice> : null}
          {open && ctx.can("applications.review") ? <ApplicationReview slug={ctx.org.slug} id={id} canPublish={ctx.can("members.publish")} /> : null}
          {["link_sent", "needs_info"].includes(status) && app.intake_id && ctx.can("applications.link") ? <Panelled title="Anketa havolasi"><p className="mb-4 text-sm leading-relaxed text-ink-soft">Havola yo‘qolgan yoki muddati tugagan bo‘lsa, yangisini bering. Kiritilgan javoblar saqlanadi.</p><ReissueApplicationLink slug={ctx.org.slug} id={id} /></Panelled> : null}
          {app.review_note ? <Panelled title="Qaror izohi"><p className="whitespace-pre-line text-sm leading-relaxed text-ink">{app.review_note as string}</p><p className="mt-2 text-xs text-ink-soft">{formatTashkent(app.reviewed_at as string | null)}</p></Panelled> : null}
          {status === "approved" && app.membership_id && ctx.can("members.view") ? <Link href={`/tashkilot/${ctx.org.slug}/nomzodlar/${app.membership_id}`} className="block rounded-card border border-line bg-card p-5 text-sm font-bold text-brand shadow-card hover:border-brand/50">A’zo sahifasini ochish</Link> : null}
        </aside>
      </div>
    </>
  );
}

function Notice({ tone, children }: { tone: "amber" | "sky"; children: React.ReactNode }) {
  return <div className={`rounded-card border p-4 text-sm leading-relaxed text-ink ${tone === "amber" ? "border-amber/50 bg-amber/12" : "border-sky/40 bg-sky/10"}`}>{children}</div>;
}
