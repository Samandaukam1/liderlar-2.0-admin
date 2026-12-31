"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Link2, Pencil, Plus, Send } from "lucide-react";
import { Button, Card, FormField, Input, Select, Textarea } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";
import {
  addPointsAction, createApplicationLinkAction, createTelegramLinkAction, issueCertificateAction, reissueApplicationLinkAction, reviewApplicationAction, revokeCertificateAction,
  saveEventAction, saveMemberAction, saveSettingsAction, searchMembersAction, setMembershipAction, setModuleAction,
} from "@/lib/actions/org";
import { MEMBERSHIP_STATUS, MODULE_STATE, type MembershipStatus } from "@/lib/encyclopedia/config";
import { cn } from "@/lib/utils";
import { ImageField } from "./image-field";
import { OrganizationFields, type OrganizationValue } from "./organization-fields";
import { ActionButton, LinkDialog, ReasonDialog } from "./parts";
import { useRun } from "./use-run";

const actions = (pending: boolean, close: () => void, label = "Saqlash", disabled = false) => (
  <div className="flex justify-end gap-2 pt-1"><Button variant="secondary" onClick={close}>Bekor qilish</Button><Button type="submit" disabled={pending || disabled}>{pending ? "Saqlanmoqda…" : label}</Button></div>
);

/* ------------------------------- Telegram ------------------------------- */

export function TelegramConnect({ slug, connected }: { slug: string; connected: boolean }) {
  const { pending, run } = useRun();
  const [link, setLink] = useState<string | null>(null);
  return (
    <Card>
      <h2 className="flex items-center gap-2 text-base font-bold text-ink"><Send className="h-4 w-4 text-brand" />Telegram bot</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">{connected ? "Akkauntingiz ulangan. Botda /tashkilot buyrug‘i bilan nomzodga anketa havolasi yaratasiz, yangi arizalar haqida xabar olasiz." : "Botni ulasangiz, nomzodga havolani Telegramdan yaratasiz va yangi arizalar haqida xabar olasiz."}</p>
      <Button size="sm" variant="secondary" className="mt-4" disabled={pending} onClick={() => run(() => createTelegramLinkAction(slug), (r) => setLink(r.link ?? null))}>{pending ? "Tayyorlanmoqda…" : connected ? "Boshqa Telegram ulash" : "Botni ulash"}</Button>
      <LinkDialog link={link} title="Telegramni ulash" note="Havolani o‘z telefoningizda oching va “Start” ni bosing. U 15 daqiqa va bir marta ishlaydi, boshqa odamga yubormang." onClose={() => setLink(null)} />
    </Card>
  );
}

/* ------------------------------- A'zo ------------------------------- */

export interface MemberValue { position_title: string; faculty: string; course: string; study_group: string; org_bio: string; achievements: string }

export function MemberEditor({ slug, id, value: initial, readOnly }: { slug: string; id: string; value: MemberValue; readOnly: boolean }) {
  const { pending, run } = useRun();
  const [value, setValue] = useState(initial);
  const set = (key: keyof MemberValue) => (e: { target: { value: string } }) => setValue({ ...value, [key]: e.target.value });
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(() => saveMemberAction(slug, id, { ...value, achievements: value.achievements.split("\n") })); }}>
      <fieldset disabled={readOnly} className="grid gap-4 md:grid-cols-2">
        <FormField label="Lavozim yoki maqom" htmlFor="m-position"><Input id="m-position" maxLength={160} value={value.position_title} onChange={set("position_title")} placeholder="Talabalar kengashi raisi" /></FormField>
        <FormField label="Fakultet yoki yo‘nalish" htmlFor="m-faculty"><Input id="m-faculty" maxLength={160} value={value.faculty} onChange={set("faculty")} /></FormField>
        <FormField label="Kurs yoki sinf" htmlFor="m-course"><Input id="m-course" maxLength={60} value={value.course} onChange={set("course")} /></FormField>
        <FormField label="Guruh" htmlFor="m-group"><Input id="m-group" maxLength={60} value={value.study_group} onChange={set("study_group")} /></FormField>
        <FormField label="Tashkilotdagi faoliyati" htmlFor="m-bio" className="md:col-span-2" hint="Faqat shu ensiklopediyada ko‘rinadi, global biografiyani o‘zgartirmaydi"><Textarea id="m-bio" rows={5} maxLength={3000} value={value.org_bio} onChange={set("org_bio")} /></FormField>
        <FormField label="Tashkilotdagi yutuqlari" htmlFor="m-ach" className="md:col-span-2" hint="Har qatorga bittadan"><Textarea id="m-ach" rows={5} value={value.achievements} onChange={set("achievements")} /></FormField>
      </fieldset>
      {readOnly ? null : <div className="mt-5 flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Saqlanmoqda…" : "Saqlash"}</Button></div>}
    </form>
  );
}

export function MembershipControls({ slug, id, status, published, publishable }: { slug: string; id: string; status: MembershipStatus; published: boolean; publishable: boolean }) {
  const [target, setTarget] = useState<MembershipStatus | null>(null);
  const moves: Record<MembershipStatus, { to: MembershipStatus; label: string; danger?: boolean }[]> = {
    pending: [{ to: "approved", label: "Tasdiqlash" }, { to: "rejected", label: "Rad etish", danger: true }],
    approved: [{ to: "suspended", label: "Vaqtincha to‘xtatish", danger: true }, { to: "former_member", label: "Sobiq a’zo qilish", danger: true }],
    suspended: [{ to: "approved", label: "Qayta tiklash" }, { to: "former_member", label: "Sobiq a’zo qilish", danger: true }],
    rejected: [{ to: "approved", label: "Tasdiqlash" }],
    former_member: [{ to: "approved", label: "Qayta a’zo qilish" }],
  };
  return (
    <div className="mt-4 grid gap-2">
      {status === "approved" ? (
        <ActionButton variant={published ? "secondary" : "primary"} disabled={!published && !publishable} action={() => setMembershipAction(slug, id, "approved", !published, "")}
          confirm={published ? { title: "Nashrdan olish", description: "Sahifa saytdan yashiriladi. A’zolik va ma’lumotlar saqlanadi.", label: "Nashrdan olish" } : undefined}>{published ? "Nashrdan olish" : "Saytda nashr qilish"}</ActionButton>
      ) : null}
      {moves[status].map((m) => <Button key={m.to} variant={m.danger ? "danger" : "secondary"} onClick={() => setTarget(m.to)}>{m.label}</Button>)}
      {target ? <ReasonDialog open onClose={() => setTarget(null)} title={`A’zolik: ${MEMBERSHIP_STATUS[target].label.toLowerCase()}`} label={["suspended", "former_member", "rejected"].includes(target) ? "Sabab" : "Izoh (ixtiyoriy)"}
        description={["suspended", "former_member", "rejected"].includes(target) ? "Sahifa shu ensiklopediya saytidan yashiriladi. Boshqa ensiklopediyalardagi a’zoligi o‘zgarmaydi." : "A’zolik tiklanadi. Saytda ko‘rsatish uchun keyin alohida nashr qilasiz."}
        required={["suspended", "former_member", "rejected"].includes(target)} danger={target !== "approved"} confirmLabel="Tasdiqlash" onSubmit={(reason) => setMembershipAction(slug, id, target, false, reason)} /> : null}
    </div>
  );
}

/* ------------------------------- Ariza havolasi ------------------------------- */

const LINK_NOTE = "Havolani faqat shu nomzodga yuboring. U anketani to‘ldirib yuborgach, ariza shu ro‘yxatda “Yangi” bo‘lib chiqadi.";

export function ApplicationLinkForm({ slug }: { slug: string }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [link, setLink] = useState<string | null>(null);
  const empty = { full_name: "", gender: "", position_title: "", faculty: "", course: "", study_group: "", contact_telegram: "" };
  const [value, setValue] = useState(empty);
  const set = (key: keyof typeof empty) => (e: { target: { value: string } }) => setValue({ ...value, [key]: e.target.value });
  return (
    <>
      <Button onClick={() => setOpen(true)}><Link2 className="h-4 w-4" />Nomzodga havola</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Nomzodga anketa havolasi">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => createApplicationLinkAction(slug, value), (r) => { setOpen(false); setValue(empty); setLink(r.link ?? null); }); }}>
          <FormField label="Ism-familiya" htmlFor="l-name"><Input id="l-name" required maxLength={160} value={value.full_name} onChange={set("full_name")} /></FormField>
          <FormField label="Jinsi" htmlFor="l-gender"><Select id="l-gender" required value={value.gender} onChange={set("gender")}><option value="">Tanlang</option><option value="female">Ayol</option><option value="male">Erkak</option></Select></FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Fakultet yoki yo‘nalish" htmlFor="l-faculty"><Input id="l-faculty" maxLength={160} value={value.faculty} onChange={set("faculty")} /></FormField>
            <FormField label="Kurs yoki sinf" htmlFor="l-course"><Input id="l-course" maxLength={60} value={value.course} onChange={set("course")} /></FormField>
            <FormField label="Lavozim" htmlFor="l-position"><Input id="l-position" maxLength={160} value={value.position_title} onChange={set("position_title")} /></FormField>
            <FormField label="Telegram" htmlFor="l-tg"><Input id="l-tg" maxLength={64} value={value.contact_telegram} onChange={set("contact_telegram")} placeholder="@username" /></FormField>
          </div>
          {actions(pending, () => setOpen(false), "Havola yaratish")}
        </form>
      </Modal>
      <LinkDialog link={link} title="Anketa havolasi tayyor" note={LINK_NOTE} onClose={() => setLink(null)} />
    </>
  );
}

export function ReissueApplicationLink({ slug, id }: { slug: string; id: string }) {
  const { pending, run } = useRun();
  const [link, setLink] = useState<string | null>(null);
  return <><Button variant="secondary" disabled={pending} onClick={() => run(() => reissueApplicationLinkAction(slug, id), (r) => setLink(r.link ?? null))}>{pending ? "Yaratilmoqda…" : "Yangi havola berish"}</Button><LinkDialog link={link} title="Yangi havola" note={LINK_NOTE} onClose={() => setLink(null)} /></>;
}

export function ApplicationReview({ slug, id, canPublish }: { slug: string; id: string; canPublish: boolean }) {
  const { pending, run } = useRun();
  const router = useRouter();
  const [dialog, setDialog] = useState<"rejected" | "needs_info" | null>(null);
  const [publish, setPublish] = useState(canPublish);
  return (
    <Card>
      <h2 className="text-base font-bold text-ink">Qaror</h2>
      <p className="mt-1 text-sm leading-relaxed text-ink-soft">Tasdiqlansa, a’zolik ochiladi. Anketa bo‘lsa, undan biografik sahifa tayyorlanadi — bu bir daqiqagacha davom etishi mumkin.</p>
      {canPublish ? <label className="mt-4 flex items-start gap-2.5 text-sm text-ink"><input type="checkbox" checked={publish} onChange={(e) => setPublish(e.target.checked)} className="mt-0.5 h-4.5 w-4.5 accent-[var(--color-brand)]" /><span>Sahifani saytda darhol nashr qilish</span></label> : null}
      <div className="mt-4 grid gap-2">
        <Button disabled={pending} onClick={() => run(() => reviewApplicationAction(slug, id, "approved", "", publish), () => router.push(`/tashkilot/${slug}/arizalar`))}>{pending ? "Tasdiqlanmoqda…" : "Tasdiqlash"}</Button>
        <Button variant="secondary" disabled={pending} onClick={() => setDialog("needs_info")}>Ma’lumot so‘rash</Button>
        <Button variant="danger" disabled={pending} onClick={() => setDialog("rejected")}>Rad etish</Button>
      </div>
      <ReasonDialog open={dialog === "needs_info"} onClose={() => setDialog(null)} title="Qo‘shimcha ma’lumot so‘rash" description="Izohingiz arizachiga ko‘rinadi." label="Nima kerak" required confirmLabel="Yuborish" onSubmit={(note) => reviewApplicationAction(slug, id, "needs_info", note, false)} />
      <ReasonDialog open={dialog === "rejected"} onClose={() => setDialog(null)} title="Arizani rad etish" description="Sabab arizachiga ko‘rinadi. Boshqa ensiklopediyalardagi a’zoligiga ta’sir qilmaydi." label="Sabab" required danger confirmLabel="Rad etish" onSubmit={(note) => reviewApplicationAction(slug, id, "rejected", note, false)} />
    </Card>
  );
}

/* ------------------------------- A'zo tanlash ------------------------------- */

type Found = { id: string; name: string; meta: string };

function MemberPicker({ slug, value, onChange }: { slug: string; value: Found | null; onChange: (value: Found | null) => void }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Found[] | null>(null);
  const [error, setError] = useState("");
  const latest = useRef(0);
  useEffect(() => {
    if (value) return;
    const run = ++latest.current;
    const timer = setTimeout(async () => {
      const result = await searchMembersAction(slug, query).catch(() => null);
      if (run !== latest.current) return;
      if (!result?.ok) { setError(result?.error ?? "Qidiruv ishlamadi"); setItems([]); return; }
      setError(""); setItems(result.items ?? []);
    }, query ? 300 : 0);
    return () => clearTimeout(timer);
  }, [query, slug, value]);
  if (value) return <div className="flex items-center justify-between gap-3 rounded-[14px] border border-brand/40 bg-brand/5 px-3.5 py-2.5"><span className="min-w-0"><b className="block truncate text-sm text-ink">{value.name}</b>{value.meta ? <span className="text-xs text-ink-soft">{value.meta}</span> : null}</span><Button size="sm" variant="ghost" onClick={() => onChange(null)}>Almashtirish</Button></div>;
  return (
    <div>
      <Input aria-label="A’zoni qidirish" placeholder="Ism, fakultet yoki lavozim…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <ul className="mt-2 max-h-52 overflow-y-auto rounded-[14px] border border-line" aria-live="polite">
        {items === null ? <li className="px-3.5 py-3 text-sm text-ink-soft">Qidirilmoqda…</li> : items.length ? items.map((m) => (
          <li key={m.id}><button type="button" onClick={() => onChange(m)} className="block w-full px-3.5 py-2.5 text-left transition hover:bg-brand/5"><b className="block text-sm text-ink">{m.name}</b>{m.meta ? <span className="text-xs text-ink-soft">{m.meta}</span> : null}</button></li>
        )) : <li className="px-3.5 py-3 text-sm text-ink-soft">{error || "Tasdiqlangan a’zo topilmadi"}</li>}
      </ul>
    </div>
  );
}

/* ------------------------------- Ball va sertifikat ------------------------------- */

export function PointsForm({ slug, member, label = "Ball berish" }: { slug: string; member?: Found; label?: string }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Found | null>(member ?? null);
  const [points, setPoints] = useState("");
  const [reason, setReason] = useState("");
  return (
    <>
      <Button variant={member ? "secondary" : "primary"} size={member ? "sm" : "md"} onClick={() => setOpen(true)}>{member ? null : <Plus className="h-4 w-4" />}{label}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Ball berish">
        <form className="space-y-4 text-left" onSubmit={(e) => { e.preventDefault(); run(() => addPointsAction(slug, { membership_id: target?.id ?? "", points, reason }), () => { setOpen(false); setPoints(""); setReason(""); if (!member) setTarget(null); }); }}>
          <div><p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">A’zo</p><MemberPicker slug={slug} value={target} onChange={setTarget} /></div>
          <FormField label="Ball" htmlFor="p-points" hint="Ayirish uchun manfiy son yozing"><Input id="p-points" type="number" required min={-10000} max={10000} step={1} value={points} onChange={(e) => setPoints(e.target.value)} /></FormField>
          <FormField label="Nima uchun" htmlFor="p-reason"><Input id="p-reason" required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Respublika olimpiadasida 1-o‘rin" /></FormField>
          {actions(pending, () => setOpen(false), "Yozish", !target)}
        </form>
      </Modal>
    </>
  );
}

export function CertificateForm({ slug, today }: { slug: string; today: string }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<Found | null>(null);
  const [value, setValue] = useState({ title: "", description: "", issued_on: today });
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Sertifikat berish</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Sertifikat berish">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => issueCertificateAction(slug, { ...value, membership_id: target?.id ?? "" }), () => { setOpen(false); setTarget(null); setValue({ title: "", description: "", issued_on: today }); }); }}>
          <div><p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">Kimga</p><MemberPicker slug={slug} value={target} onChange={setTarget} /></div>
          <FormField label="Sertifikat nomi" htmlFor="c-title"><Input id="c-title" required minLength={3} maxLength={200} value={value.title} onChange={(e) => setValue({ ...value, title: e.target.value })} /></FormField>
          <FormField label="Izoh" htmlFor="c-desc"><Textarea id="c-desc" rows={3} maxLength={1000} value={value.description} onChange={(e) => setValue({ ...value, description: e.target.value })} /></FormField>
          <FormField label="Berilgan sana" htmlFor="c-date"><Input id="c-date" type="date" required value={value.issued_on} onChange={(e) => setValue({ ...value, issued_on: e.target.value })} /></FormField>
          {actions(pending, () => setOpen(false), "Berish", !target)}
        </form>
      </Modal>
    </>
  );
}

export function RevokeCertificate({ slug, id, code }: { slug: string; id: string; code: string }) {
  const [open, setOpen] = useState(false);
  return <><Button size="sm" variant="ghost" onClick={() => setOpen(true)}>Bekor qilish</Button><ReasonDialog open={open} onClose={() => setOpen(false)} title="Sertifikatni bekor qilish" description={`${code} kodi tekshirilganda “bekor qilingan” deb chiqadi. Yozuv o‘chmaydi.`} label="Sabab" required danger confirmLabel="Bekor qilish" onSubmit={(reason) => revokeCertificateAction(slug, id, reason)} /></>;
}

/* ------------------------------- Tadbir ------------------------------- */

export interface EventValue { title: string; description: string; location: string; starts_at: string; ends_at: string; cover_url: string; registration_url: string; status: string }

export function EventForm({ slug, id, initial }: { slug: string; id?: string; initial?: EventValue }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const empty: EventValue = { title: "", description: "", location: "", starts_at: "", ends_at: "", cover_url: "", registration_url: "", status: "draft" };
  const [value, setValue] = useState(initial ?? empty);
  const set = (key: keyof EventValue) => (e: { target: { value: string } }) => setValue({ ...value, [key]: e.target.value });
  return (
    <>
      <Button size={id ? "sm" : "md"} variant={id ? "secondary" : "primary"} onClick={() => { setValue(initial ?? empty); setOpen(true); }}>{id ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}{id ? "Tahrirlash" : "Yangi tadbir"}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={id ? "Tadbirni tahrirlash" : "Yangi tadbir"} wide>
        <form className="space-y-4 text-left" onSubmit={(e) => { e.preventDefault(); run(() => saveEventAction(slug, id ?? null, value), () => setOpen(false)); }}>
          <FormField label="Nomi" htmlFor="e-title"><Input id="e-title" required minLength={3} maxLength={200} value={value.title} onChange={set("title")} /></FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Boshlanishi (Toshkent vaqti)" htmlFor="e-start"><Input id="e-start" type="datetime-local" required value={value.starts_at} onChange={set("starts_at")} /></FormField>
            <FormField label="Tugashi" htmlFor="e-end"><Input id="e-end" type="datetime-local" value={value.ends_at} onChange={set("ends_at")} /></FormField>
            <FormField label="Manzil" htmlFor="e-place"><Input id="e-place" maxLength={300} value={value.location} onChange={set("location")} /></FormField>
            <FormField label="Ro‘yxatdan o‘tish havolasi" htmlFor="e-reg"><Input id="e-reg" inputMode="url" value={value.registration_url} onChange={set("registration_url")} placeholder="https://" /></FormField>
          </div>
          <FormField label="Tavsif" htmlFor="e-desc"><Textarea id="e-desc" rows={5} maxLength={10000} value={value.description} onChange={set("description")} /></FormField>
          <ImageField slug={slug} kind="cover" label="Muqova rasmi" value={value.cover_url || null} onChange={(url) => setValue((v) => ({ ...v, cover_url: url ?? "" }))} />
          <FormField label="Holat" htmlFor="e-status"><Select id="e-status" value={value.status} onChange={set("status")}><option value="draft">Qoralama</option><option value="published">Nashr etilgan</option><option value="cancelled">Bekor qilingan</option><option value="archived">Arxivlangan</option></Select></FormField>
          {actions(pending, () => setOpen(false))}
        </form>
      </Modal>
    </>
  );
}

/* ------------------------------- Sozlamalar va modullar ------------------------------- */

export function SettingsForm({ slug, initial }: { slug: string; initial: OrganizationValue }) {
  const { pending, run } = useRun();
  const [value, setValue] = useState(initial);
  return (
    <form onSubmit={(e) => { e.preventDefault(); run(() => saveSettingsAction(slug, value)); }}>
      <Card><OrganizationFields value={value} onChange={setValue} types={[]} locked /></Card>
      <div className="mt-5 flex justify-end"><Button type="submit" disabled={pending}>{pending ? "Saqlanmoqda…" : "Saqlash"}</Button></div>
    </form>
  );
}

export function ModuleSwitch({ slug, moduleKey, name, state, options, disabled }: { slug: string; moduleKey: string; name: string; state: string; options: string[]; disabled: boolean }) {
  const { pending, run } = useRun();
  return (
    <div role="radiogroup" aria-label={`${name} holati`} className="flex rounded-[14px] border border-line bg-surface/60 p-1">
      {options.map((option) => (
        <button key={option} type="button" role="radio" aria-checked={state === option} disabled={disabled || pending} onClick={() => state !== option && run(() => setModuleAction(slug, moduleKey, option))}
          className={cn("flex-1 rounded-[10px] px-2.5 py-1.5 text-xs font-bold transition disabled:cursor-not-allowed", state === option ? "bg-card text-ink shadow-card" : "text-ink-soft hover:text-ink", disabled && "opacity-60")}>{MODULE_STATE[option].label}</button>
      ))}
    </div>
  );
}

export function Panelled({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return <Card><div className="mb-4 flex items-center justify-between gap-3"><h2 className="text-base font-bold text-ink">{title}</h2>{action}</div>{children}</Card>;
}
