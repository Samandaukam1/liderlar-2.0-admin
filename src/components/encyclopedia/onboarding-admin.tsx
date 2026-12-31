"use client";

import { useState } from "react";
import { Ban, Plus, RefreshCw } from "lucide-react";
import { Button, Card, FormField, Input, Select } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";
import { createOnboardingLinkAction, reissueOnboardingLinkAction, returnOnboardingAction, revokeOnboardingLinkAction } from "@/lib/actions/encyclopedias";
import { ActionButton, LinkDialog, ReasonDialog } from "./parts";
import { useRun } from "./use-run";

const LINK_NOTE = "Havolani tashkilot vakiliga yuboring. Unda ro‘yxatdan o‘tish shart emas, shuning uchun faqat mas’ul shaxsga bering.";

export function CreateOnboardingLink({ startOpen = false }: { startOpen?: boolean }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(startOpen);
  const [label, setLabel] = useState("");
  const [days, setDays] = useState("7");
  const [link, setLink] = useState<string | null>(null);
  return (
    <>
      <Button onClick={() => setOpen(true)}><Plus className="h-4 w-4" />Havola yaratish</Button>
      <Modal open={open} onClose={() => setOpen(false)} title="Tashkilot anketasi havolasi">
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); run(() => createOnboardingLinkAction({ label, days }), (r) => { setOpen(false); setLabel(""); setLink(r.link ?? null); }); }}>
          <FormField label="Tashkilot nomi" htmlFor="link-label" hint="O‘zingiz ajratib olishingiz uchun"><Input id="link-label" autoFocus required maxLength={160} value={label} onChange={(e) => setLabel(e.target.value)} /></FormField>
          <FormField label="Amal qilish muddati" htmlFor="link-days"><Select id="link-days" value={days} onChange={(e) => setDays(e.target.value)}>{[["1", "1 kun"], ["3", "3 kun"], ["7", "7 kun"], ["14", "14 kun"], ["30", "30 kun"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select></FormField>
          <div className="flex justify-end gap-2"><Button variant="secondary" onClick={() => setOpen(false)}>Bekor qilish</Button><Button type="submit" disabled={pending || label.trim().length < 2}>{pending ? "Yaratilmoqda…" : "Yaratish"}</Button></div>
        </form>
      </Modal>
      <LinkDialog link={link} title="Anketa havolasi tayyor" note={LINK_NOTE} onClose={() => setLink(null)} />
    </>
  );
}

export function OnboardingRowActions({ id, label, status }: { id: string; label: string; status: string }) {
  const { pending, run } = useRun();
  const [link, setLink] = useState<string | null>(null);
  const open = ["active", "needs_info"].includes(status);
  if (!open && status !== "submitted") return null;
  return (
    <span className="inline-flex gap-1.5">
      {open ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => reissueOnboardingLinkAction(id), (r) => setLink(r.link ?? null))}><RefreshCw className="h-3.5 w-3.5" />Yangi havola</Button> : null}
      <ActionButton size="sm" variant="ghost" danger action={() => revokeOnboardingLinkAction(id)} confirm={{ title: "Havolani bekor qilish", description: `“${label}” havolasi darhol ishlamay qoladi. Vakil kiritgan ma’lumotlar saqlanadi.`, label: "Bekor qilish" }} aria-label="Havolani bekor qilish"><Ban className="h-3.5 w-3.5" /></ActionButton>
      <LinkDialog link={link} title="Yangi havola" note={LINK_NOTE} onClose={() => setLink(null)} />
    </span>
  );
}

export function OnboardingDecision({ id }: { id: string }) {
  const [dialog, setDialog] = useState<"needs_info" | "rejected" | null>(null);
  return (
    <Card>
      <h2 className="text-base font-bold text-ink">Qaror</h2>
      <p className="mb-4 mt-1 text-sm leading-relaxed text-ink-soft">Ma’lumotlarni chapda tahrirlab, “Ensiklopediyani yaratish” tugmasini bosing. Yetarli bo‘lmasa, vakildan so‘rang.</p>
      <div className="grid gap-2">
        <Button variant="secondary" onClick={() => setDialog("needs_info")}>Qo‘shimcha ma’lumot so‘rash</Button>
        <Button variant="danger" onClick={() => setDialog("rejected")}>Rad etish</Button>
      </div>
      <ReasonDialog open={dialog === "needs_info"} onClose={() => setDialog(null)} title="Qo‘shimcha ma’lumot so‘rash" description="Vakil o‘sha havolani ochganda izohingizni ko‘radi va anketani tuzatadi." label="Nima yetishmayapti" required confirmLabel="Yuborish" onSubmit={(note) => returnOnboardingAction(id, "needs_info", note)} />
      <ReasonDialog open={dialog === "rejected"} onClose={() => setDialog(null)} title="Anketani rad etish" description="Havola yopiladi. Anketa tarixda qoladi." label="Sabab" required danger confirmLabel="Rad etish" onSubmit={(note) => returnOnboardingAction(id, "rejected", note)} />
    </Card>
  );
}
