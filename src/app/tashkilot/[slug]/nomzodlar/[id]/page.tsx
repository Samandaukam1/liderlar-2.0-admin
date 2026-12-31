import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { Avatar, Badge } from "@/components/admin/badges";
import { MemberEditor, MembershipControls, Panelled, PointsForm } from "@/components/encyclopedia/org-forms";
import { CERTIFICATE_STATUS, MEMBERSHIP_STATUS, type MembershipStatus } from "@/lib/encyclopedia/config";
import { requireOrg } from "@/lib/encyclopedia/context";
import { isUuid, type SlugIdPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import { publicUrl } from "@/lib/encyclopedia/site";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { formatTashkentDate } from "@/lib/tashkent-day";

export const metadata = { title: "A’zo" };

export default async function MemberPage({ params }: SlugIdPage) {
  const { slug, id } = await params;
  const ctx = await requireOrg(slug, "members.view", "candidates");
  if (!isUuid(id)) notFound();
  // A'zolik RLS bilan o'qiladi: boshqa tashkilot a'zoligi bu yerda "topilmadi".
  const member = must(await ctx.db.from("encyclopedia_memberships").select("*").eq("id", id).eq("encyclopedia_id", ctx.org.id).maybeSingle());
  if (!member) notFound();
  const [person, points, certificates] = await Promise.all([
    member.candidate_id ? createSupabaseAdminClient().from("candidates").select("slug, full_name, avatar_url, short_bio, user_id").eq("id", member.candidate_id).maybeSingle() : Promise.resolve({ data: null }),
    ctx.moduleOn("rankings") && ctx.can("rankings.view") ? ctx.db.from("encyclopedia_point_entries").select("id, points, reason, created_at").eq("membership_id", id).order("created_at", { ascending: false }).limit(20) : Promise.resolve({ data: null }),
    ctx.moduleOn("certificates") && ctx.can("certificates.view") ? ctx.db.from("encyclopedia_certificates").select("id, code, title, issued_on, status").eq("membership_id", id).order("issued_on", { ascending: false }).limit(20) : Promise.resolve({ data: null }),
  ]);
  const name = (person.data?.full_name as string | undefined) ?? "Ism yo‘q";
  const status = member.status as MembershipStatus;
  const published = member.is_published as boolean;
  const live = published && ctx.org.status === "active" && ctx.moduleOn("biographies");
  const text = (key: string) => (member[key] as string | null) ?? "";

  return (
    <>
      <Link href={`/tashkilot/${ctx.org.slug}/nomzodlar`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-brand"><ArrowLeft className="h-4 w-4" />Nomzodlar</Link>
      <PageHeader title={name} actions={live ? <a href={publicUrl(ctx.org, `/yetakchilar/${person.data?.slug}`)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-[14px] border border-line bg-card px-4 text-sm font-bold text-ink hover:border-brand/50"><ExternalLink className="h-4 w-4" />Saytdagi sahifa</a> : null} />
      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0 space-y-5">
          <Panelled title="Tashkilotdagi ma’lumotlar">
            <MemberEditor slug={ctx.org.slug} id={id} readOnly={!ctx.can("members.manage")} value={{ position_title: text("position_title"), faculty: text("faculty"), course: text("course"), study_group: text("study_group"), org_bio: text("org_bio"), achievements: ((member.achievements as string[]) ?? []).join("\n") }} />
          </Panelled>
          {person.data?.short_bio ? <Panelled title="Qisqa biografiya"><p className="whitespace-pre-line text-sm leading-relaxed text-ink">{person.data.short_bio as string}</p><p className="mt-3 text-xs text-ink-soft">Biografiya yagona Liderlar profilidan olinadi va bu yerda tahrirlanmaydi.</p></Panelled> : null}
          {points.data ? (
            <Panelled title={`Ballar: ${member.points}`} action={ctx.can("rankings.manage") && status === "approved" ? <PointsForm slug={ctx.org.slug} member={{ id, name, meta: text("faculty") }} /> : null}>
              {points.data.length ? <ul className="divide-y divide-line">{points.data.map((p) => <li key={p.id as string} className="flex items-baseline gap-4 py-2.5 text-sm"><b className={(p.points as number) > 0 ? "w-14 shrink-0 text-[#1d8a6b]" : "w-14 shrink-0 text-[#c43d3d]"}>{(p.points as number) > 0 ? "+" : ""}{p.points as number}</b><span className="min-w-0 flex-1 text-ink">{p.reason as string}</span><span className="text-xs text-ink-soft">{formatTashkentDate(p.created_at as string)}</span></li>)}</ul> : <p className="text-sm text-ink-soft">Hali ball berilmagan.</p>}
            </Panelled>
          ) : null}
          {certificates.data?.length ? <Panelled title="Sertifikatlar"><ul className="divide-y divide-line">{certificates.data.map((c) => <li key={c.id as string} className="flex flex-wrap items-center gap-3 py-2.5 text-sm"><span className="min-w-0 flex-1 font-semibold text-ink">{c.title as string}</span><code className="text-xs text-ink-soft">{c.code as string}</code><Badge accent={CERTIFICATE_STATUS[c.status as string].accent}>{CERTIFICATE_STATUS[c.status as string].label}</Badge></li>)}</ul></Panelled> : null}
        </div>
        <aside className="rounded-card border border-line bg-card p-5 shadow-card">
          <div className="flex items-center gap-4"><Avatar name={name} src={person.data?.avatar_url as string | null} size={64} /><div><Badge accent={MEMBERSHIP_STATUS[status].accent}>{MEMBERSHIP_STATUS[status].label}</Badge><p className="mt-1.5 text-sm font-semibold text-ink">{published ? "Saytda ko‘rinadi" : "Saytda ko‘rinmaydi"}</p></div></div>
          {member.status_reason ? <p className="mt-3 text-sm text-ink-soft">Sabab: {member.status_reason as string}</p> : null}
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-ink-soft">Qo‘shilgan</dt><dd className="font-semibold text-ink">{formatTashkentDate(member.joined_at as string | null)}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-ink-soft">Liderlar akkaunti</dt><dd className="font-semibold text-ink">{member.profile_id || person.data?.user_id ? "Bor" : "Yo‘q"}</dd></div>
          </dl>
          {ctx.can("members.publish") ? <MembershipControls slug={ctx.org.slug} id={id} status={status} published={published} publishable={Boolean(member.candidate_id)} /> : null}
        </aside>
      </div>
    </>
  );
}
