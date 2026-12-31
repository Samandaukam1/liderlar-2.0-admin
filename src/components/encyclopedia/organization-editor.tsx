"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, FormField, Input, Textarea } from "@/components/ui/primitives";
import { approveOnboardingAction, createEncyclopediaAction, updateEncyclopediaAction } from "@/lib/actions/encyclopedias";
import { slugify } from "@/lib/utils";
import { suggestSlug } from "@/lib/encyclopedia/config";
import { ContactFields, emptyContact, emptyOrganization, ModulePicker, OrganizationFields, type ContactValue, type OrganizationValue } from "./organization-fields";
import { useRun } from "./use-run";

type Mode = { kind: "create" } | { kind: "onboarding"; id: string } | { kind: "edit"; id: string };

/** Super admin formasi: yangi tashkilot, anketani tasdiqlash yoki mavjudini tahrirlash. */
export function OrganizationEditor({ mode, types, modules, initial, contact: initialContact, slug: initialSlug = "", note: initialNote = "", selectedModules }: {
  mode: Mode; types: { slug: string; name: string }[]; modules: { key: string; name: string; description: string; default_state: string }[];
  initial?: Partial<OrganizationValue>; contact?: Partial<ContactValue>; slug?: string; note?: string; selectedModules?: string[];
}) {
  const router = useRouter();
  const { pending, run } = useRun();
  const [organization, setOrganization] = useState<OrganizationValue>({ ...emptyOrganization(), ...initial });
  const [contact, setContact] = useState<ContactValue>({ ...emptyContact(), ...initialContact });
  const [slug, setSlug] = useState(initialSlug || suggestSlug(slugify(initial?.short_name || initial?.name || "")));
  const [slugTouched, setSlugTouched] = useState(Boolean(initialSlug));
  const [picked, setPicked] = useState<string[]>(selectedModules ?? modules.filter((m) => m.default_state === "enabled").map((m) => m.key));
  const [note, setNote] = useState(initialNote);

  const changeOrganization = (next: OrganizationValue) => {
    setOrganization(next);
    if (!slugTouched) setSlug(suggestSlug(slugify(next.short_name.trim().length > 2 ? next.short_name : next.name)));
  };
  const submit = () => {
    if (mode.kind === "edit") return run(() => updateEncyclopediaAction(mode.id, { ...organization, slug, contact, internal_note: note }));
    const payload = { ...organization, slug, contact, modules: picked };
    run(() => (mode.kind === "create" ? createEncyclopediaAction(payload) : approveOnboardingAction(mode.id, payload)), (result) => router.push(`/ensiklopediyalar/nazorat/${result.id}`));
  };

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Card><h2 className="mb-4 text-base font-bold text-ink">Tashkilot</h2><OrganizationFields value={organization} onChange={changeOrganization} types={types} /></Card>
      <Card>
        <h2 className="mb-4 text-base font-bold text-ink">Manzil</h2>
        <FormField label="Qisqa manzil (slug)" htmlFor="org-slug" hint={mode.kind === "edit" ? "O‘zgartirilsa eski havolalar ishlamay qoladi." : "Sayt manzili va subdomen shu nomdan boshlanadi."}>
          <div className="flex items-center gap-2">
            <span className="shrink-0 text-sm text-ink-soft">liderlar.uz/e/</span>
            <Input id="org-slug" value={slug} maxLength={40} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase()); }} />
          </div>
        </FormField>
      </Card>
      <Card>
        <h2 className="mb-1 text-base font-bold text-ink">Mas’ul shaxs</h2>
        <p className="mb-4 text-sm text-ink-soft">Bu ma’lumot saytda ko‘rinmaydi.</p>
        <ContactFields value={contact} onChange={setContact} />
        {mode.kind === "edit" && (
          <FormField label="Ichki izoh" htmlFor="org-note" className="mt-4" hint="Faqat super admin va tashkilot egasi ko‘radi"><Textarea id="org-note" rows={3} maxLength={4000} value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
        )}
      </Card>
      {mode.kind !== "edit" && (
        <Card><h2 className="mb-4 text-base font-bold text-ink">Modullar</h2><ModulePicker modules={modules} value={picked} onChange={setPicked} /></Card>
      )}
      <div className="flex flex-wrap items-center justify-end gap-3">
        {mode.kind !== "edit" && <p className="mr-auto text-sm text-ink-soft">{mode.kind === "create" ? "Qoralama bo‘lib yaratiladi. Sayt faollashtirilgandan keyin ochiladi." : "“Tekshiruvda” holatida yaratiladi. Faollashtirish alohida qadam."}</p>}
        <Button type="submit" disabled={pending}>{pending ? "Saqlanmoqda…" : mode.kind === "edit" ? "Saqlash" : "Ensiklopediyani yaratish"}</Button>
      </div>
    </form>
  );
}
