"use client";

import { useState } from "react";
import { Lock, Pencil, Plus } from "lucide-react";
import { Button, FormField, Input } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";
import { grantModuleAction, reserveSubdomainAction, saveTypeAction, setEncyclopediaStatusAction, setRolePermissionAction } from "@/lib/actions/encyclopedias";
import { ENCYCLOPEDIA_STATUS, STATUS_TRANSITIONS, type EncyclopediaStatus } from "@/lib/encyclopedia/config";
import { ReasonDialog, Toggle } from "./parts";
import { useRun } from "./use-run";

/* ------------------------------- Holat ------------------------------- */

const MOVE: Record<EncyclopediaStatus, { label: string; description: string; danger?: boolean; reason?: boolean }> = {
  active: { label: "Faollashtirish", description: "Sayt hammaga ochiladi va arizalar qabul qilina boshlaydi." },
  pending_review: { label: "Tekshiruvga o‘tkazish", description: "Panel ishlaydi, sayt yopiq turadi." },
  draft: { label: "Qoralamaga qaytarish", description: "Sayt yopiq turadi." },
  suspended: { label: "To‘xtatish", description: "Sayt yopiladi, panel faqat o‘qish rejimiga o‘tadi. Hech qanday ma’lumot o‘chmaydi.", danger: true, reason: true },
  archived: { label: "Arxivlash", description: "Sayt va panel yopiladi. Hech qanday ma’lumot o‘chmaydi, arxivdan qaytarish mumkin.", danger: true, reason: true },
};

export function StatusControl({ id, status, branded, admins }: { id: string; status: EncyclopediaStatus; branded: boolean; admins: number }) {
  const [target, setTarget] = useState<EncyclopediaStatus | null>(null);
  const move = target ? MOVE[target] : null;
  const warnings = target === "active" ? [!branded && "Brend hali nashr qilinmagan: sayt standart ko‘rinishda ochiladi.", !admins && "Administrator yo‘q: arizalarni faqat siz ko‘rasiz."].filter(Boolean) : [];
  return (
    <div className="mt-4 grid gap-2">
      {STATUS_TRANSITIONS[status].map((next) => <Button key={next} variant={MOVE[next].danger ? "danger" : next === "active" ? "primary" : "secondary"} onClick={() => setTarget(next)}>{MOVE[next].label}</Button>)}
      {target && move ? (
        <ReasonDialog open onClose={() => setTarget(null)} title={`${move.label}: ${ENCYCLOPEDIA_STATUS[status].label} → ${ENCYCLOPEDIA_STATUS[target].label}`} description={move.description}
          label={move.reason ? "Sabab" : "Izoh (ixtiyoriy)"} required={move.reason} danger={move.danger} confirmLabel={move.label} onSubmit={(reason) => setEncyclopediaStatusAction(id, target, reason)}>
          {warnings.length ? <ul className="mb-4 space-y-1 rounded-[14px] bg-amber/12 p-3 text-sm text-[#946a10]">{warnings.map((w) => <li key={String(w)}>{w}</li>)}</ul> : null}
        </ReasonDialog>
      ) : null}
    </div>
  );
}

/* ------------------------------- Turlar ------------------------------- */

export function TypeForm({ type, nextOrder = 100 }: { type?: { slug: string; name: string; sort_order: number; is_active: boolean }; nextOrder?: number }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(type?.name ?? "");
  const [order, setOrder] = useState(String(type?.sort_order ?? nextOrder));
  const [active, setActive] = useState(type?.is_active ?? true);
  return (
    <>
      <Button size={type ? "sm" : "md"} variant={type ? "secondary" : "primary"} onClick={() => setOpen(true)}>{type ? <Pencil className="h-3.5 w-3.5" /> : <Plus className="h-4 w-4" />}{type ? "Tahrirlash" : "Tur qo‘shish"}</Button>
      <Modal open={open} onClose={() => setOpen(false)} title={type ? "Turni tahrirlash" : "Yangi tur"}>
        <form className="space-y-4 text-left" onSubmit={(e) => { e.preventDefault(); run(() => saveTypeAction({ slug: type?.slug, name, sort_order: order, is_active: active }), () => { setOpen(false); if (!type) setName(""); }); }}>
          <FormField label="Nomi" htmlFor="type-name"><Input id="type-name" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></FormField>
          <FormField label="Tartib raqami" htmlFor="type-order" hint="Kichik raqam yuqorida turadi"><Input id="type-order" type="number" min={1} max={9999} value={order} onChange={(e) => setOrder(e.target.value)} /></FormField>
          <div className="flex items-center justify-between rounded-[14px] border border-line p-3"><span className="text-sm font-semibold text-ink">Tanlovda ko‘rsatish</span><Toggle checked={active} onChange={setActive} label="Tanlovda ko‘rsatish" /></div>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Bekor qilish</Button><Button type="submit" disabled={pending}>{pending ? "Saqlanmoqda…" : "Saqlash"}</Button></div>
        </form>
      </Modal>
    </>
  );
}

/* ------------------------------- Rollar ------------------------------- */

export function RoleMatrix({ roles, permissions, granted, editable }: { roles: { slug: string; name: string; description: string | null }[]; permissions: { key: string; label: string; group_label: string }[]; granted: string[]; editable: boolean }) {
  const { pending, run } = useRun();
  const set = new Set(granted);
  const groups = [...new Set(permissions.map((p) => p.group_label))];
  return (
    <div className="overflow-x-auto rounded-table border border-line bg-card shadow-card">
      <table className="w-full min-w-[640px] border-collapse text-sm sm:min-w-[860px]">
        <thead><tr className="border-b border-line bg-surface/90">
          <th className="sticky left-0 z-10 bg-surface px-4 py-3 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">Ruxsat</th>
          {roles.map((r) => <th key={r.slug} title={r.description ?? undefined} className="px-3 py-3 text-center text-xs font-bold text-ink">{r.name}</th>)}
        </tr></thead>
        {groups.map((group) => (
          <tbody key={group}>
            <tr><th colSpan={roles.length + 1} className="border-b border-line bg-surface/50 px-4 py-2 text-left text-xs font-bold text-brand">{group}</th></tr>
            {permissions.filter((p) => p.group_label === group).map((p) => (
              <tr key={p.key} className="border-b border-line/60 last:border-0">
                <td className="sticky left-0 z-10 w-[38vw] min-w-[9rem] bg-card px-4 py-2.5 font-semibold text-ink sm:w-auto">{p.label}</td>
                {roles.map((r) => {
                  const on = set.has(`${r.slug}:${p.key}`);
                  const fixed = r.slug === "owner" || (p.key === "admins.manage" && r.slug !== "admin");
                  return <td key={r.slug} className="px-3 py-2.5 text-center"><span className="inline-flex"><Toggle checked={on} disabled={!editable || pending || fixed} hint={r.slug === "owner" ? "Egasi har doim barcha ruxsatga ega" : undefined} label={`${r.name}: ${p.label}`} onChange={(v) => run(() => setRolePermissionAction(r.slug, p.key, v))} /></span></td>;
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

/* ------------------------------- Modul ruxsati ------------------------------- */

export function ModuleGrant({ id, moduleKey, granted, locked, label, editable }: { id: string; moduleKey: string; granted: boolean; locked: boolean; label: string; editable: boolean }) {
  const { pending, run } = useRun();
  if (locked) return <Lock className="mx-auto h-4 w-4 text-ink-soft/60" aria-label="Qulflangan" />;
  return <Toggle checked={granted} disabled={!editable || pending} label={label} onChange={(v) => run(() => grantModuleAction(id, moduleKey, v))} />;
}

/* ------------------------------- Subdomen ------------------------------- */

export function ReserveSubdomain({ organizations }: { organizations: { id: string; slug: string; name: string }[] }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [id, setId] = useState(organizations[0]?.id ?? "");
  const [label, setLabel] = useState(organizations[0]?.slug ?? "");
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Subdomen rezerv qilish</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Subdomen rezerv qilish">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => reserveSubdomainAction(id, label), () => setOpen(false)); }}>
          <FormField label="Ensiklopediya" htmlFor="sub-org">
            <select id="sub-org" value={id} onChange={(e) => { setId(e.target.value); setLabel(organizations.find((o) => o.id === e.target.value)?.slug ?? ""); }} className="h-10 w-full rounded-[14px] border border-line bg-card px-3 text-sm text-ink">
              {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </FormField>
          <FormField label="Subdomen" htmlFor="sub-label" hint="Rezerv qilish DNS yozuvini yaratmaydi. Yozuvni keyin DNS boshqaruvida kiritasiz.">
            <div className="flex items-center gap-2"><Input id="sub-label" value={label} maxLength={40} onChange={(e) => setLabel(e.target.value.toLowerCase())} /><span className="shrink-0 text-sm text-ink-soft">.liderlar.uz</span></div>
          </FormField>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Bekor qilish</Button><Button type="submit" disabled={pending || !id}>{pending ? "Tekshirilmoqda…" : "Rezerv qilish"}</Button></div>
        </form>
      </Modal>
    </>
  );
}
