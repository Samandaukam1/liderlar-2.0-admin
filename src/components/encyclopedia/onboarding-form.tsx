"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { FileText, LoaderCircle } from "lucide-react";
import { Button, Card, FormField, Input, Textarea } from "@/components/ui/primitives";
import { saveOnboardingAction } from "@/lib/actions/org-public";
import { MAX_UPLOAD_BYTES } from "@/lib/encyclopedia/image-rules";
import type { OnboardingDraft } from "@/lib/encyclopedia/schemas";
import { STYLES } from "@/lib/encyclopedia/theme";
import { cn } from "@/lib/utils";
import { ContactFields, emptyContact, emptyOrganization, ModulePicker, OrganizationFields } from "./organization-fields";

export interface OnboardingFile { id: string; kind: string; file_name: string }
const BRAND_COLORS = [["primary", "Asosiy rang", "#1f4e8c"], ["secondary", "Ikkinchi rang", "#0f7b8a"], ["accent", "Urg‘u rangi", "#c9861a"]] as const;

/** Vakil anketasi. Har o'zgarish o'zi saqlanadi: havolani yopib, keyin davom etish mumkin. */
export function OnboardingForm({ token, draft, files: initialFiles, types, modules }: { token: string; draft: OnboardingDraft; files: OnboardingFile[]; types: { slug: string; name: string }[]; modules: { key: string; name: string; description: string; default_state: string }[] }) {
  const [organization, setOrganization] = useState(() => ({ ...emptyOrganization(), ...pick(draft, Object.keys(emptyOrganization())), country_code: draft.country_code || "UZ", socials: (draft.socials ?? {}) as Record<string, string> }));
  const [contact, setContact] = useState({ ...emptyContact(), ...draft.contact });
  const [brand, setBrand] = useState<Record<string, string>>({ ...draft.brand } as Record<string, string>);
  const [domain, setDomain] = useState(draft.desired_domain ?? "");
  const [picked, setPicked] = useState(draft.modules ?? modules.filter((m) => m.default_state === "enabled").map((m) => m.key));
  const [note, setNote] = useState(draft.note ?? "");
  const [files, setFiles] = useState(initialFiles);
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" | "error"; text?: string }>({ kind: "idle" });
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [pending, start] = useTransition();

  const payload = { ...organization, contact, brand, desired_domain: domain, modules: picked, note };
  const serialized = JSON.stringify(payload);
  const lastSaved = useRef(serialized);
  const latest = useRef(serialized);
  useEffect(() => { latest.current = serialized; });

  useEffect(() => {
    if (serialized === lastSaved.current || done) return;
    const timer = setTimeout(async () => {
      setState({ kind: "saving" });
      const result = await saveOnboardingAction(token, JSON.parse(serialized), false).catch(() => ({ ok: false as const, error: "Internet uzildi. Yozganlaringiz shu sahifada turibdi." }));
      if (latest.current !== serialized) return;
      if (result.ok) { lastSaved.current = serialized; setState({ kind: "saved" }); } else setState({ kind: "error", text: result.error });
    }, 1200);
    return () => clearTimeout(timer);
  }, [serialized, token, done]);

  if (done) return <Card className="p-8"><h2 className="text-2xl font-bold text-ink">Anketa yuborildi</h2><p className="mt-2 max-w-[60ch] leading-relaxed text-ink-soft">Liderlar.uz jamoasi ma’lumotlarni tekshiradi. Qo‘shimcha savol bo‘lsa, izoh shu havolada ko‘rinadi, shuning uchun uni saqlab qo‘ying.</p></Card>;

  const submit = () => start(async () => {
    setError("");
    const result = await saveOnboardingAction(token, payload, true).catch(() => ({ ok: false as const, error: "Server bilan aloqa uzildi. Qayta urinib ko‘ring." }));
    if (result.ok) { setDone(true); window.scrollTo({ top: 0 }); } else setError(result.error);
  });

  return (
    <form className="space-y-5" onSubmit={(e) => { e.preventDefault(); submit(); }}>
      <Section title="Tashkilot" text="Bu ma’lumotlar saytingizda ko‘rinadi."><OrganizationFields value={organization} onChange={setOrganization} types={types} minAbout={40} /></Section>
      <Section title="Mas’ul shaxs" text="Faqat Liderlar.uz jamoasi ko‘radi. Ism va telefon majburiy."><ContactFields value={contact} onChange={setContact} /></Section>
      <Section title="Brend" text="Logotip va ranglar bo‘lsa yuklang. Batafsil dizaynni keyin panelda o‘zingiz sozlaysiz.">
        <div className="grid gap-4 md:grid-cols-2">
          <Upload token={token} kind="logo" label="Logotip" files={files} onUploaded={(f) => setFiles((list) => [f, ...list])} accept="image/png,image/jpeg,image/webp" />
          <Upload token={token} kind="banner" label="Banner" files={files} onUploaded={(f) => setFiles((list) => [f, ...list])} accept="image/png,image/jpeg,image/webp" />
        </div>
        <div className="mt-5 flex flex-wrap gap-4">{BRAND_COLORS.map(([key, label, fallback]) => <label key={key} className="flex items-center gap-2.5 text-sm font-semibold text-ink"><input type="color" value={brand[key] || fallback} onChange={(e) => setBrand({ ...brand, [key]: e.target.value })} className="h-10 w-12 cursor-pointer rounded-[10px] border border-line bg-card p-1" />{label}{brand[key] ? null : <span className="text-xs font-normal text-ink-soft">tanlanmagan</span>}</label>)}</div>
        <p className="mb-2 mt-6 text-sm font-semibold text-ink">Qaysi uslub yaqin?</p>
        <div role="radiogroup" aria-label="Uslub" className="grid gap-2 sm:grid-cols-2">{STYLES.map((s) => <button key={s.id} type="button" role="radio" aria-checked={brand.style === s.id} onClick={() => setBrand({ ...brand, style: s.id })} className={cn("rounded-[14px] border p-3 text-left transition", brand.style === s.id ? "border-brand bg-brand/5 ring-2 ring-brand/20" : "border-line hover:border-line-strong")}><span className="block text-sm font-bold text-ink">{s.label}</span><span className="mt-0.5 block text-xs leading-snug text-ink-soft">{s.description}</span></button>)}</div>
      </Section>
      <Section title="Domen va modullar">
        <FormField label="Istalgan domen" htmlFor="o-domain" hint="Masalan: tdyu.liderlar.uz yoki o‘z domeningiz"><Input id="o-domain" maxLength={253} value={domain} onChange={(e) => setDomain(e.target.value)} autoCapitalize="none" spellCheck={false} /></FormField>
        <p className="mb-2 mt-5 text-sm font-semibold text-ink">Saytda nimalar bo‘lsin?</p>
        <ModulePicker modules={modules} value={picked} onChange={setPicked} />
      </Section>
      <Section title="Hujjatlar va izoh" text="Tashkilotni tasdiqlovchi hujjat bo‘lsa PDF yoki rasm ko‘rinishida yuklang. Hujjatlar saytda chiqmaydi.">
        <Upload token={token} kind="document" label="Hujjat" files={files} onUploaded={(f) => setFiles((list) => [f, ...list])} accept="application/pdf,image/png,image/jpeg,image/webp" />
        <FormField label="Qo‘shimcha izoh" htmlFor="o-note" className="mt-5"><Textarea id="o-note" rows={4} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></FormField>
      </Section>
      <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center gap-3 border-t border-line bg-[#f2f6fa]/95 px-4 py-4 pb-[max(1rem,env(safe-area-inset-bottom))] backdrop-blur md:mx-0 md:px-0">
        {error ? <p role="alert" className="w-full rounded-[14px] border border-coral/40 bg-[#fdeeee] px-4 py-2.5 text-sm font-semibold text-[#a33232]">{error}</p> : null}
        <p role="status" className={cn("mr-auto text-sm", state.kind === "error" ? "font-semibold text-[#a33232]" : "text-ink-soft")}>{{ idle: "O‘zgarishlar o‘zi saqlanadi", saving: "Saqlanmoqda…", saved: "Saqlandi", error: state.text }[state.kind]}</p>
        <Button type="submit" size="lg" disabled={pending}>{pending ? "Yuborilmoqda…" : "Anketani yuborish"}</Button>
      </div>
    </form>
  );
}

function pick<T extends object>(source: T, keys: string[]): Record<string, string> {
  return Object.fromEntries(keys.filter((k) => typeof (source as Record<string, unknown>)[k] === "string").map((k) => [k, (source as Record<string, string>)[k]]));
}

function Section({ title, text, children }: { title: string; text?: string; children: React.ReactNode }) {
  return <Card className="p-5 md:p-7"><h2 className="text-xl font-bold text-ink">{title}</h2>{text ? <p className="mt-1 text-sm leading-relaxed text-ink-soft">{text}</p> : null}<div className="mt-5">{children}</div></Card>;
}

function Upload({ token, kind, label, files, onUploaded, accept }: { token: string; kind: "logo" | "banner" | "document"; label: string; files: OnboardingFile[]; onUploaded: (file: OnboardingFile) => void; accept: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const own = files.filter((f) => f.kind === kind);
  async function upload(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) { setError("Fayl 4 MB dan oshmasin"); return; }
    setBusy(true); setError("");
    try {
      const body = new FormData();
      body.set("token", token); body.set("kind", kind); body.set("file", file);
      const response = await fetch("/api/encyclopedia/onboarding-upload", { method: "POST", body });
      const result = (await response.json().catch(() => null)) as { error?: string; file?: { id?: string } } | null;
      if (!response.ok) throw new Error(result?.error ?? "Fayl yuklanmadi");
      onUploaded({ id: result?.file?.id ?? crypto.randomUUID(), kind, file_name: file.name });
    } catch (e) { setError(e instanceof Error ? e.message : "Fayl yuklanmadi"); } finally { setBusy(false); }
  }
  return (
    <div>
      <label className={cn("flex min-h-24 cursor-pointer flex-col items-center justify-center rounded-[16px] border-2 border-dashed border-line-strong bg-card p-4 text-center text-sm transition focus-within:border-brand hover:border-brand/60", busy && "pointer-events-none opacity-60")}>
        {busy ? <LoaderCircle className="mb-1 h-5 w-5 animate-spin text-brand" /> : null}
        <span className="font-bold text-ink">{busy ? "Yuklanmoqda…" : own.length && kind !== "document" ? `${label}ni almashtirish` : `${label} yuklash`}</span>
        <span className="text-xs text-ink-soft">{kind === "document" ? "PDF, PNG, JPG" : "PNG, JPG, WEBP"}, 4 MB gacha</span>
        <input type="file" accept={accept} className="sr-only" disabled={busy} onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      {(kind === "document" ? own : own.slice(0, 1)).map((f) => <p key={f.id} className="mt-2 flex items-center gap-2 text-sm text-ink"><FileText className="h-4 w-4 shrink-0 text-[#1d8a6b]" /><span className="truncate">{f.file_name}</span></p>)}
      {error ? <p role="alert" className="mt-2 text-sm font-semibold text-[#a33232]">{error}</p> : null}
    </div>
  );
}
