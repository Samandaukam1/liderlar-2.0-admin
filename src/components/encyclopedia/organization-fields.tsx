"use client";

import { FormField, Input, Select, Textarea } from "@/components/ui/primitives";
import { COUNTRIES, SOCIAL_KEYS, SOCIAL_LABELS, UZ_REGIONS } from "@/lib/encyclopedia/config";

export interface OrganizationValue {
  name: string; short_name: string; type_slug: string; country_code: string; region: string; description: string; website_url: string;
  public_email: string; public_phone: string; address: string; socials: Record<string, string>;
}
export interface ContactValue { name: string; position: string; email: string; phone: string; telegram: string }

export const emptyOrganization = (): OrganizationValue => ({ name: "", short_name: "", type_slug: "", country_code: "UZ", region: "", description: "", website_url: "", public_email: "", public_phone: "", address: "", socials: {} });
export const emptyContact = (): ContactValue => ({ name: "", position: "", email: "", phone: "", telegram: "" });

/** Tashkilot maydonlari: qo'lda qo'shish, tahrirlash, vakil anketasi va uni tekshirish — hammasi bitta forma. */
export function OrganizationFields({ value, onChange, types, locked = false, minAbout = 0 }: { value: OrganizationValue; onChange: (value: OrganizationValue) => void; types: { slug: string; name: string }[]; locked?: boolean; minAbout?: number }) {
  const set = <K extends keyof OrganizationValue>(key: K, v: OrganizationValue[K]) => onChange({ ...value, [key]: v });
  const id = (key: string) => `org-${key}`;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {!locked && (
        <>
          <FormField label="Tashkilotning to‘liq nomi" htmlFor={id("name")} className="md:col-span-2">
            <Input id={id("name")} required maxLength={200} value={value.name} onChange={(e) => set("name", e.target.value)} placeholder="Toshkent davlat yuridik universiteti" />
          </FormField>
          <FormField label="Tashkilot turi" htmlFor={id("type")}>
            <Select id={id("type")} value={value.type_slug} onChange={(e) => set("type_slug", e.target.value)}>
              <option value="">Tanlang</option>
              {types.map((t) => <option key={t.slug} value={t.slug}>{t.name}</option>)}
            </Select>
          </FormField>
        </>
      )}
      <FormField label="Qisqa nom" htmlFor={id("short")} hint="Menyu va kartochkalarda ko‘rinadi">
        <Input id={id("short")} maxLength={60} value={value.short_name} onChange={(e) => set("short_name", e.target.value)} placeholder="TDYU" />
      </FormField>
      {!locked && (
        <FormField label="Davlat" htmlFor={id("country")}>
          <Select id={id("country")} value={value.country_code} onChange={(e) => set("country_code", e.target.value)}>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
          </Select>
        </FormField>
      )}
      <FormField label="Hudud" htmlFor={id("region")}>
        <Input id={id("region")} list="uz-regions" maxLength={120} value={value.region} onChange={(e) => set("region", e.target.value)} />
        <datalist id="uz-regions">{UZ_REGIONS.map((r) => <option key={r} value={r} />)}</datalist>
      </FormField>
      <FormField label="Tashkilot haqida" htmlFor={id("about")} className="md:col-span-2" hint={value.description.trim().length < minAbout ? `Kamida ${minAbout} belgi, hozir ${value.description.trim().length}` : `${value.description.length} / 5000`}>
        <Textarea id={id("about")} rows={6} maxLength={5000} value={value.description} onChange={(e) => set("description", e.target.value)} />
      </FormField>
      <FormField label="Rasmiy sayt" htmlFor={id("site")}><Input id={id("site")} inputMode="url" value={value.website_url} onChange={(e) => set("website_url", e.target.value)} placeholder="https://" /></FormField>
      <FormField label="Ochiq email" htmlFor={id("email")}><Input id={id("email")} type="email" value={value.public_email} onChange={(e) => set("public_email", e.target.value)} /></FormField>
      <FormField label="Ochiq telefon" htmlFor={id("phone")}><Input id={id("phone")} inputMode="tel" value={value.public_phone} onChange={(e) => set("public_phone", e.target.value)} placeholder="+998" /></FormField>
      <FormField label="Manzil" htmlFor={id("address")}><Input id={id("address")} maxLength={300} value={value.address} onChange={(e) => set("address", e.target.value)} /></FormField>
      <fieldset className="md:col-span-2">
        <legend className="mb-2 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">Ijtimoiy tarmoqlar</legend>
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {SOCIAL_KEYS.map((key) => (
            <Input key={key} aria-label={SOCIAL_LABELS[key]} placeholder={`${SOCIAL_LABELS[key]} havolasi`} value={value.socials[key] ?? ""} onChange={(e) => set("socials", { ...value.socials, [key]: e.target.value })} />
          ))}
        </div>
      </fieldset>
    </div>
  );
}

export function ContactFields({ value, onChange }: { value: ContactValue; onChange: (value: ContactValue) => void }) {
  const field = (key: keyof ContactValue, label: string, props: Record<string, string> = {}) => (
    <FormField label={label} htmlFor={`contact-${key}`}><Input id={`contact-${key}`} value={value[key]} onChange={(e) => onChange({ ...value, [key]: e.target.value })} {...props} /></FormField>
  );
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {field("name", "Mas’ul shaxs")}
      {field("position", "Lavozimi")}
      {field("phone", "Telefoni", { inputMode: "tel", placeholder: "+998" })}
      {field("email", "Emaili", { type: "email" })}
      {field("telegram", "Telegram", { placeholder: "@username" })}
    </div>
  );
}

export function ModulePicker({ modules, value, onChange }: { modules: { key: string; name: string; description: string }[]; value: string[]; onChange: (value: string[]) => void }) {
  return (
    <div className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3">
      {modules.map((m) => {
        const on = value.includes(m.key);
        return (
          <label key={m.key} className={`flex cursor-pointer items-start gap-3 rounded-[16px] border p-3.5 transition ${on ? "border-brand/50 bg-brand/5" : "border-line bg-card hover:border-line-strong"}`}>
            <input type="checkbox" checked={on} onChange={() => onChange(on ? value.filter((k) => k !== m.key) : [...value, m.key])} className="mt-0.5 h-4.5 w-4.5 accent-[var(--color-brand)]" />
            <span className="min-w-0"><span className="block text-sm font-bold text-ink">{m.name}</span><span className="block text-xs leading-relaxed text-ink-soft">{m.description}</span></span>
          </label>
        );
      })}
    </div>
  );
}
