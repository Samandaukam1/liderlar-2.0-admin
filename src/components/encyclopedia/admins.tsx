"use client";

import { useState } from "react";
import { Mail, UserPlus } from "lucide-react";
import { Button, Card, FormField, Input, Select } from "@/components/ui/primitives";
import { ConfirmDialog, Modal } from "@/components/ui/overlays";
import { inviteOrgAdminAction, revokeInviteAction, updateOrgAdminAction } from "@/lib/actions/org";
import { formatTashkent } from "@/lib/tashkent-day";
import { ActionButton, LinkDialog } from "./parts";
import { useRun } from "./use-run";

interface RoleOption { slug: string; name: string }

/** Platformada tashkilot tanlanadi, tashkilot panelida `slug` oldindan ma'lum. */
export function InviteAdmin({ roles, slug, organizations }: { roles: RoleOption[]; slug?: string; organizations?: { slug: string; name: string }[] }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState(slug ?? organizations?.[0]?.slug ?? "");
  const [email, setEmail] = useState("");
  const [role, setRole] = useState(roles[0]?.slug ?? "");
  const [link, setLink] = useState<string | null>(null);
  return (
    <>
      <Button onClick={() => setOpen(true)}><UserPlus className="h-4 w-4" />Taklif qilish</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Administrator taklif qilish">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => inviteOrgAdminAction(target, { email, role }), (r) => { setOpen(false); setEmail(""); setLink(r.link ?? null); }); }}>
          {organizations ? <FormField label="Ensiklopediya" htmlFor="invite-org"><Select id="invite-org" value={target} onChange={(e) => setTarget(e.target.value)}>{organizations.map((o) => <option key={o.slug} value={o.slug}>{o.name}</option>)}</Select></FormField> : null}
          <FormField label="Email" htmlFor="invite-email" hint="Taklif faqat shu email egasi uchun ishlaydi"><Input id="invite-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></FormField>
          <FormField label="Rol" htmlFor="invite-role"><Select id="invite-role" value={role} onChange={(e) => setRole(e.target.value)}>{roles.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}</Select></FormField>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Bekor qilish</Button><Button type="submit" disabled={pending}>{pending ? "Yaratilmoqda…" : "Havola yaratish"}</Button></div>
        </form>
      </Modal>
      <LinkDialog link={link} title="Taklif havolasi tayyor" note="Tizim xat yubormaydi. Havolani taklif qilinayotgan odamga o‘zingiz yuboring, u 7 kun amal qiladi." onClose={() => setLink(null)} />
    </>
  );
}

export function InviteList({ invites, manage }: { invites: { id: string; email: string; expires: string; role: string; slug: string; organization?: string }[]; manage: boolean }) {
  if (!invites.length) return null;
  return (
    <Card className="mb-5">
      <h2 className="mb-2 text-base font-bold text-ink">Kutilayotgan takliflar</h2>
      <ul className="divide-y divide-line">
        {invites.map((i) => (
          <li key={i.id} className="flex flex-wrap items-center gap-3 py-2.5 text-sm">
            <Mail className="h-4 w-4 shrink-0 text-ink-soft" />
            <span className="min-w-0 flex-1"><b className="break-all text-ink">{i.email}</b><span className="block text-xs text-ink-soft">{[i.organization, i.role, `${formatTashkent(i.expires)} gacha`].filter(Boolean).join(", ")}</span></span>
            {manage ? <ActionButton size="sm" variant="secondary" danger action={() => revokeInviteAction(i.slug, i.id)} confirm={{ title: "Taklifni bekor qilish", description: `${i.email} uchun yaratilgan havola ishlamay qoladi.`, label: "Bekor qilish" }}>Bekor qilish</ActionButton> : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function AdminRowControls({ slug, id, name, role, status, roles }: { slug: string; id: string; name: string; role: string; status: "active" | "disabled"; roles: RoleOption[] }) {
  const { pending, run } = useRun();
  const [next, setNext] = useState<{ role: string; status: "active" | "disabled" } | null>(null);
  const roleName = (value: string) => roles.find((r) => r.slug === value)?.name ?? value;
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-2">
      <select aria-label={`${name}: rol`} value={role} disabled={pending || !roles.some((r) => r.slug === role)} onChange={(e) => setNext({ role: e.target.value, status })} className="h-9 rounded-[12px] border border-line bg-card px-2 text-xs font-semibold text-ink disabled:opacity-50">
        {roles.some((r) => r.slug === role) ? null : <option value={role}>{roleName(role)}</option>}
        {roles.map((r) => <option key={r.slug} value={r.slug}>{r.name}</option>)}
      </select>
      <Button size="sm" variant={status === "active" ? "danger" : "secondary"} disabled={pending} onClick={() => setNext({ role, status: status === "active" ? "disabled" : "active" })}>{status === "active" ? "O‘chirish" : "Yoqish"}</Button>
      <ConfirmDialog open={next !== null} onClose={() => setNext(null)} loading={pending} danger={next?.status === "disabled"}
        title={next?.role !== role ? "Rolni o‘zgartirish" : next?.status === "disabled" ? "Kirishni o‘chirish" : "Kirishni yoqish"}
        description={next?.role !== role ? `${name} endi “${roleName(next?.role ?? role)}” bo‘ladi. Ruxsatlari darhol o‘zgaradi.` : next?.status === "disabled" ? `${name} panelga kira olmaydi. Uning yozgan ma’lumotlari qoladi.` : `${name} avvalgi roli bilan yana panelga kira oladi.`}
        onConfirm={() => next && run(() => updateOrgAdminAction(slug, id, next.role, next.status), () => setNext(null))} />
    </span>
  );
}
