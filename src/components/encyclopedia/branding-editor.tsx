"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, ExternalLink, History, Monitor, Moon, RefreshCw, Smartphone, Sun, Tablet, TriangleAlert } from "lucide-react";
import { Button, Card, FormField, Input, Textarea } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { createPreviewAction, publishBrandingAction, resetBrandingAction, restoreBrandingAction, saveBrandingDraftAction } from "@/lib/actions/org";
import {
  BLOCKS, contrastReport, CUSTOM_PALETTE, derivePalette, FONT_PAIRS, FOOTER_LAYOUTS, HEADER_LAYOUTS, MENU_ITEMS, MODES, moduleEnabled, MOTION_PRESETS, normalizeHex, normalizeTheme, PALETTES, RADIUS_MAX, RADIUS_PILL,
  SOCIAL_STYLES, STYLES, themeForStyle, type ModuleStates, type PaletteSeed, type ThemeConfig,
} from "@/lib/encyclopedia/theme";
import { formatTashkent } from "@/lib/tashkent-day";
import { cn } from "@/lib/utils";
import { ImageField } from "./image-field";
import { Toggle } from "./parts";
import { useRun } from "./use-run";

const TABS = [["style", "Uslub"], ["colors", "Ranglar"], ["type", "Shrift"], ["shape", "Burchaklar"], ["motion", "Harakat"], ["identity", "Logotip va matn"], ["layout", "Menyu va footer"], ["home", "Bosh sahifa"], ["history", "Versiyalar"]] as const;
type Tab = (typeof TABS)[number][0];
const DEVICES = { desktop: { label: "Kompyuter", width: 1280, height: 860, icon: Monitor }, tablet: { label: "Planshet", width: 820, height: 1080, icon: Tablet }, mobile: { label: "Telefon", width: 390, height: 844, icon: Smartphone } } as const;

export interface BrandingVersion { version: number; published_at: string; restored_from: number | null }

export function BrandingEditor({ slug, draft, published, versions, modules, canEdit, canPublish, siteUrl }: {
  slug: string; draft: ThemeConfig; published: ThemeConfig | null; versions: BrandingVersion[]; modules: ModuleStates; canEdit: boolean; canPublish: boolean; siteUrl: string | null;
}) {
  const [config, setConfig] = useState(draft);
  const [saved, setSaved] = useState(draft);
  const [tab, setTab] = useState<Tab>("style");
  const [device, setDevice] = useState<keyof typeof DEVICES>("desktop");
  const [previewMode, setPreviewMode] = useState<"light" | "dark">(draft.mode === "dark" ? "dark" : "light");
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; act: () => void } | null>(null);
  const { pending, run } = useRun();
  const router = useRouter();

  // Server yangi qoralama yuborsa (tiklash, qaytarish) forma ham yangilanadi.
  const [source, setSource] = useState(draft);
  if (source !== draft) {
    setSource(draft);
    if (JSON.stringify(source) !== JSON.stringify(draft)) { setConfig(draft); setSaved(draft); }
  }

  const dirty = JSON.stringify(config) !== JSON.stringify(saved);
  const unpublished = dirty || !published || JSON.stringify(saved) !== JSON.stringify(published);
  const failures = useMemo(() => contrastReport(config).filter((c) => !c.pass), [config]);
  const update = useCallback((patch: Partial<ThemeConfig>) => setConfig((c) => ({ ...c, ...patch })), []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = (after?: () => void) => run(() => saveBrandingDraftAction(slug, config), () => { setSaved(normalizeTheme(config)); setConfig(normalizeTheme(config)); after?.(); });
  const publish = () => {
    const act = () => run(async () => {
      if (dirty) { const result = await saveBrandingDraftAction(slug, config); if (!result.ok) return result; }
      return publishBrandingAction(slug);
    }, () => { setConfirm(null); router.refresh(); });
    setConfirm({ title: "Brendni nashr qilish", description: `O‘zgarishlar saytda darhol ko‘rinadi. Avvalgi versiya tarixda qoladi.${failures.length ? ` Diqqat: ${failures.length} ta rang juftligida kontrast past.` : ""}`, label: "Nashr qilish", act });
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-semibold text-ink-soft" role="status">{dirty ? "Saqlanmagan o‘zgarish bor" : unpublished ? "Qoralama saqlangan, hali nashr qilinmagan" : "Nashrdagi holat bilan bir xil"}</p>
        {siteUrl ? <a href={siteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-[14px] px-3 text-sm font-bold text-ink-soft hover:text-brand"><ExternalLink className="h-4 w-4" />Hozirgi sayt</a> : null}
        {canEdit ? <Button variant="ghost" disabled={pending || !published || !unpublished} onClick={() => setConfirm({ title: "O‘zgarishlarni bekor qilish", description: "Qoralama oxirgi nashrdagi holatga qaytadi. Nashr va versiyalar tarixi o‘zgarmaydi.", label: "Qaytarish", act: () => run(() => resetBrandingAction(slug), () => { setConfirm(null); if (published) { setConfig(published); setSaved(published); } }) })}>Bekor qilish</Button> : null}
        {canEdit ? <Button variant="secondary" disabled={pending || !dirty} onClick={() => save()}>{pending ? "Saqlanmoqda…" : "Qoralamani saqlash"}</Button> : null}
        {canPublish ? <Button disabled={pending || !unpublished} onClick={publish}>Nashr qilish</Button> : null}
      </div>

      <div className="grid items-start gap-5 xl:grid-cols-[430px_minmax(0,1fr)]">
        <Card className="min-w-0">
          <div role="tablist" aria-label="Brend sozlamalari" className="mb-5 flex flex-wrap gap-1.5">
            {TABS.map(([key, label]) => <button key={key} type="button" role="tab" id={`tab-${key}`} aria-selected={tab === key} aria-controls="brand-panel" onClick={() => setTab(key)} className={cn("rounded-[11px] px-3 py-1.5 text-[13px] font-bold transition", tab === key ? "bg-ink text-card" : "text-ink-soft hover:bg-surface hover:text-ink")}>{label}</button>)}
          </div>
          <fieldset id="brand-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} disabled={!canEdit && tab !== "history"} className="min-w-0 space-y-5">
            {tab === "style" ? <StylePanel config={config} onPick={(id) => setConfig((c) => ({ ...themeForStyle(id), identity: c.identity, menu: c.menu, blocks: c.blocks, custom: c.custom, mode: c.mode }))} /> : null}
            {tab === "colors" ? <ColorPanel config={config} update={update} failures={failures} /> : null}
            {tab === "type" ? <TypePanel config={config} update={update} /> : null}
            {tab === "shape" ? <ShapePanel config={config} update={update} /> : null}
            {tab === "motion" ? <MotionPanel config={config} update={update} /> : null}
            {tab === "identity" ? <IdentityPanel slug={slug} config={config} setConfig={setConfig} disabled={!canEdit} /> : null}
            {tab === "layout" ? <LayoutPanel config={config} update={update} modules={modules} /> : null}
            {tab === "home" ? <HomePanel config={config} update={update} modules={modules} /> : null}
            {tab === "history" ? (
              versions.length ? <ol className="divide-y divide-line">{versions.map((v, i) => (
                <li key={v.version} className="flex items-center gap-3 py-3"><History className="h-4 w-4 shrink-0 text-ink-soft" /><span className="min-w-0 flex-1 text-sm"><b className="text-ink">{v.version}-versiya</b>{i === 0 ? <span className="ml-2 text-xs font-bold text-[#1d8a6b]">hozir saytda</span> : null}<span className="block text-xs text-ink-soft">{formatTashkent(v.published_at)}{v.restored_from ? `, ${v.restored_from}-versiyadan tiklangan` : ""}</span></span>
                  {i > 0 && canPublish ? <Button size="sm" variant="secondary" disabled={pending} onClick={() => setConfirm({ title: `${v.version}-versiyani tiklash`, description: `Sayt darhol ${v.version}-versiya ko‘rinishiga qaytadi va u yangi versiya bo‘lib yoziladi.${unpublished ? " Nashr qilinmagan qoralama almashtiriladi." : ""}`, label: "Tiklash", act: () => run(() => restoreBrandingAction(slug, v.version), () => setConfirm(null)) })}>Tiklash</Button> : null}</li>
              ))}</ol> : <p className="text-sm leading-relaxed text-ink-soft">Brend hali nashr qilinmagan. Har nashrdan keyin bu yerda versiya paydo bo‘ladi va istalganini qaytarish mumkin.</p>
            ) : null}
          </fieldset>
        </Card>

        <div className="order-first min-w-0 xl:sticky xl:top-20 xl:order-none">
          <div className="mb-3 flex flex-wrap items-center gap-2">
            <div role="radiogroup" aria-label="Qurilma" className="flex rounded-[14px] border border-line bg-card p-1">
              {(Object.keys(DEVICES) as (keyof typeof DEVICES)[]).map((key) => { const D = DEVICES[key]; return <button key={key} type="button" role="radio" aria-checked={device === key} aria-label={D.label} title={D.label} onClick={() => setDevice(key)} className={cn("rounded-[10px] px-3 py-1.5", device === key ? "bg-brand text-white" : "text-ink-soft")}><D.icon className="h-4 w-4" /></button>; })}
            </div>
            <div role="radiogroup" aria-label="Ko‘rish rejimi" className="flex rounded-[14px] border border-line bg-card p-1">
              {([["light", "Yorug‘", Sun], ["dark", "Qorong‘i", Moon]] as const).map(([key, label, Icon]) => <button key={key} type="button" role="radio" aria-checked={previewMode === key} aria-label={label} title={label} onClick={() => setPreviewMode(key)} className={cn("rounded-[10px] px-3 py-1.5", previewMode === key ? "bg-brand text-white" : "text-ink-soft")}><Icon className="h-4 w-4" /></button>)}
            </div>
            <p className="ml-auto text-xs text-ink-soft">Saqlamasdan ham jonli ko‘rinadi</p>
          </div>
          <LivePreview slug={slug} config={config} mode={previewMode} device={DEVICES[device]} />
        </div>
      </div>
      <ConfirmDialog open={confirm !== null} onClose={() => setConfirm(null)} title={confirm?.title ?? ""} description={confirm?.description ?? ""} confirmLabel={confirm?.label} loading={pending} onConfirm={() => confirm?.act()} />
    </div>
  );
}

/* ------------------------------- Jonli ko'rinish ------------------------------- */

/**
 * Haqiqiy sayt iframe ichida. Qoralama `postMessage` bilan, faqat ko'rish
 * sahifasining manziliga yuboriladi; sayt uni o'zi yana tekshirib chizadi.
 */
function LivePreview({ slug, config, mode, device }: { slug: string; config: ThemeConfig; mode: "light" | "dark"; device: { width: number; height: number; label: string } }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [box, setBox] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const latest = useRef({ config, mode });
  const { toast } = useToast();

  useEffect(() => {
    let active = true;
    createPreviewAction(slug).then((r) => { if (!active) return; if (r.ok && r.url) { setFailed(null); setUrl(r.url); } else setFailed(r.ok ? "Ko‘rinish ochilmadi" : r.error); }, () => active && setFailed("Server bilan aloqa yo‘q"));
    return () => { active = false; };
  }, [slug, attempt]);

  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setBox(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const send = useCallback(() => {
    if (url) frame.current?.contentWindow?.postMessage({ type: "liderlar:theme", ...latest.current }, new URL(url).origin);
  }, [url]);
  useEffect(() => {
    latest.current = { config, mode };
    const timer = setTimeout(send, 80);
    return () => clearTimeout(timer);
  }, [config, mode, send]);
  useEffect(() => {
    if (!url) return;
    const origin = new URL(url).origin;
    const onMessage = (event: MessageEvent) => { if (event.origin === origin && event.source === frame.current?.contentWindow && (event.data as { type?: string })?.type === "liderlar:ready") send(); };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [send, url]);

  const scale = box ? Math.min(1, box / device.width) : 1;
  return (
    <div ref={holder} className="overflow-hidden rounded-[20px] border border-line bg-surface shadow-card">
      {failed ? (
        <div className="flex h-80 flex-col items-center justify-center gap-3 p-6 text-center text-sm text-ink-soft"><TriangleAlert className="h-6 w-6 text-amber" /><p>{failed}</p><Button size="sm" variant="secondary" onClick={() => { setUrl(null); setAttempt((n) => n + 1); toast("info", "Ko‘rinish qayta ochilmoqda"); }}><RefreshCw className="h-3.5 w-3.5" />Qayta urinish</Button></div>
      ) : (
        <div className="mx-auto" style={{ width: device.width * scale, height: device.height * scale }}>
          {url ? <iframe ref={frame} src={url} title={`Jonli ko‘rinish: ${device.label}`} referrerPolicy="no-referrer" className="origin-top-left border-0 bg-white" style={{ width: device.width, height: device.height, transform: `scale(${scale})` }} /> : <div className="h-full w-full animate-pulse bg-line/50" />}
        </div>
      )}
    </div>
  );
}

/* ------------------------------- Bo'limlar ------------------------------- */

type PanelProps = { config: ThemeConfig; update: (patch: Partial<ThemeConfig>) => void };

function Choice<T extends string>({ label, options, value, onChange }: { label: string; options: readonly { id: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return (
    <div><p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">{label}</p>
      <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">{options.map((o) => <button key={o.id} type="button" role="radio" aria-checked={value === o.id} onClick={() => onChange(o.id)} className={cn("rounded-[11px] border px-3 py-2 text-xs font-bold transition disabled:opacity-60", value === o.id ? "border-brand bg-brand/10 text-brand" : "border-line text-ink hover:border-line-strong")}>{o.label}</button>)}</div>
    </div>
  );
}

function Slider({ label, value, min, max, step, onChange, format }: { label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void; format: (value: number) => string }) {
  return <label className="block"><span className="mb-1 flex justify-between text-sm font-semibold text-ink"><span>{label}</span><output className="text-ink-soft">{format(value)}</output></span><input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-full accent-[var(--color-brand)]" /></label>;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return <div className="flex items-center justify-between gap-4 rounded-[14px] border border-line px-3.5 py-3"><span className="min-w-0"><span className="block text-sm font-semibold text-ink">{label}</span>{hint ? <span className="block text-xs text-ink-soft">{hint}</span> : null}</span>{children}</div>;
}

function StylePanel({ config, onPick }: { config: ThemeConfig; onPick: (id: ThemeConfig["style"]) => void }) {
  return (
    <>
      <p className="text-sm leading-relaxed text-ink-soft">Uslub kartochka, tugma, menyu, soya, shaffoflik va harakatni birga o‘zgartiradi. Tanlaganda rang va shrift ham shu uslubga moslashadi, logotip va matnlar qoladi.</p>
      <div className="grid gap-2.5 sm:grid-cols-2">
        {STYLES.map((s) => {
          const palette = PALETTES.find((p) => p.id === s.palette) ?? PALETTES[0];
          const c = derivePalette(palette, "light");
          return (
            <button key={s.id} type="button" aria-pressed={config.style === s.id} onClick={() => onPick(s.id)} className={cn("overflow-hidden rounded-[16px] border text-left transition", config.style === s.id ? "border-brand ring-2 ring-brand/25" : "border-line hover:border-line-strong")}>
              <span aria-hidden className="flex h-16 items-center justify-center gap-2" style={{ background: c.background }}><span className="h-9 w-16 border" style={{ background: c.surface, borderColor: c.border, borderRadius: Math.min(s.radius.card, 14) }} /><span className="h-6 w-12" style={{ background: c.primary, borderRadius: Math.min(s.radius.button, 14) }} /></span>
              <span className="block p-3"><span className="block text-sm font-bold text-ink">{s.label}</span><span className="mt-0.5 block text-xs leading-snug text-ink-soft">{s.description}</span></span>
            </button>
          );
        })}
      </div>
    </>
  );
}

const SEEDS: [keyof PaletteSeed, string][] = [["primary", "Asosiy"], ["secondary", "Ikkinchi"], ["accent", "Urg‘u"], ["background", "Fon"], ["surface", "Yuza"], ["text", "Matn"]];

function ColorPanel({ config, update, failures }: PanelProps & { failures: { mode: string; label: string; ratio: number; required: number }[] }) {
  const custom = config.palette === CUSTOM_PALETTE;
  return (
    <>
      <Choice label="Saytning asosiy rejimi" options={MODES} value={config.mode} onChange={(mode) => update({ mode })} />
      <div>
        <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">Tayyor palitralar</p>
        <div className="grid grid-cols-2 gap-2">{PALETTES.map((p) => <button key={p.id} type="button" aria-pressed={config.palette === p.id} onClick={() => update({ palette: p.id })} className={cn("flex items-center gap-2.5 rounded-[12px] border p-2 text-left text-xs font-bold text-ink transition", config.palette === p.id ? "border-brand ring-2 ring-brand/25" : "border-line hover:border-line-strong")}><span aria-hidden className="flex h-7 w-12 shrink-0 overflow-hidden rounded-lg border border-line">{[p.primary, p.secondary, p.accent].map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}</span>{p.label}</button>)}</div>
      </div>
      <div className={cn("rounded-[16px] border p-4", custom ? "border-brand/50" : "border-line")}>
        <Row label="O‘z ranglarimiz" hint="Brendbukdagi aniq ranglar"><Toggle checked={custom} label="O‘z ranglarimiz" onChange={(on) => { const now = PALETTES.find((p) => p.id === config.palette) ?? PALETTES[0]; update(on ? { palette: CUSTOM_PALETTE, custom: { primary: now.primary, secondary: now.secondary, accent: now.accent, ...(config.custom.primary !== PALETTES[0].primary ? config.custom : {}) } } : { palette: PALETTES[0].id }); }} /></Row>
        {custom ? <div className="mt-4 grid grid-cols-2 gap-3">{SEEDS.map(([key, label]) => <HexField key={key} label={label} value={config.custom[key] ?? ""} optional={["background", "surface", "text"].includes(key)} onChange={(value) => update({ custom: { ...config.custom, [key]: value } })} />)}</div> : null}
      </div>
      {failures.length ? <div role="alert" className="rounded-[14px] bg-amber/12 p-3.5 text-sm text-[#946a10]"><b>Kontrast yetarli emas:</b><ul className="mt-1 space-y-0.5">{failures.map((f) => <li key={f.mode + f.label}>{f.label} ({f.mode === "light" ? "yorug‘" : "qorong‘i"}): {f.ratio}, kamida {f.required} bo‘lsin</li>)}</ul></div> : <p className="text-sm font-semibold text-[#1d8a6b]">Barcha matnlar yorug‘ va qorong‘i rejimda o‘qiladi.</p>}
    </>
  );
}

function HexField({ label, value, optional, onChange }: { label: string; value: string; optional: boolean; onChange: (value: string | undefined) => void }) {
  const [text, setText] = useState(value);
  const [previous, setPrevious] = useState(value);
  if (previous !== value) { setPrevious(value); setText(value); }
  return (
    <label className="block text-xs font-semibold text-ink-soft">{label}{optional ? " (avtomatik)" : ""}
      <span className="mt-1 flex items-center gap-1.5 rounded-[12px] border border-line bg-card p-1"><input type="color" aria-label={`${label}: rang tanlash`} value={normalizeHex(value) ?? "#ffffff"} onChange={(e) => onChange(e.target.value)} className="h-8 w-9 shrink-0 cursor-pointer rounded-lg border-0 bg-transparent p-0" />
        <input value={text} placeholder={optional ? "auto" : "#000000"} maxLength={7} onChange={(e) => { setText(e.target.value); const hex = normalizeHex(e.target.value); if (hex) onChange(hex); else if (!e.target.value && optional) onChange(undefined); }} onBlur={() => setText(value)} className="min-w-0 flex-1 bg-transparent font-mono text-xs text-ink outline-none" /></span>
    </label>
  );
}

function TypePanel({ config, update }: PanelProps) {
  return (
    <>
      <p className="text-sm leading-relaxed text-ink-soft">Barcha shriftlar ochiq litsenziyali va o‘zbek (lotin, kirill), rus, ingliz harflarini to‘liq ko‘rsatadi. Tanlaganingiz o‘ngdagi ko‘rinishda chiqadi.</p>
      <div className="grid gap-2">{FONT_PAIRS.map((f) => <button key={f.id} type="button" aria-pressed={config.fonts === f.id} onClick={() => update({ fonts: f.id })} className={cn("rounded-[12px] border px-3.5 py-2.5 text-left text-sm font-bold text-ink transition", config.fonts === f.id ? "border-brand bg-brand/5 ring-2 ring-brand/25" : "border-line hover:border-line-strong")}>{f.label}</button>)}</div>
    </>
  );
}

function ShapePanel({ config, update }: PanelProps) {
  const set = (key: keyof ThemeConfig["radius"], value: number) => update({ radius: { ...config.radius, [key]: value } });
  const pill = (["button", "input"] as const);
  return (
    <>
      <div className="flex flex-wrap gap-1.5">{([["To‘g‘ri", 0, 0], ["Nozik", 6, 8], ["O‘rtacha", 12, 18], ["Yumaloq", 20, 28]] as const).map(([label, small, large]) => <Button key={label} size="sm" variant="secondary" onClick={() => update({ radius: { button: small, input: small, card: large, modal: large, image: large } })}>{label}</Button>)}</div>
      {([["button", "Tugmalar"], ["card", "Kartochkalar"], ["input", "Maydonlar"], ["modal", "Oynalar"], ["image", "Rasmlar"]] as const).map(([key, label]) => (
        <div key={key}>
          <Slider label={label} min={0} max={RADIUS_MAX} step={1} value={Math.min(config.radius[key], RADIUS_MAX)} onChange={(v) => set(key, v)} format={() => (config.radius[key] >= RADIUS_PILL ? "to‘liq yumaloq" : `${config.radius[key]} px`)} />
          {pill.includes(key as "button") ? <label className="mt-1 flex items-center gap-2 text-xs text-ink-soft"><input type="checkbox" checked={config.radius[key] >= RADIUS_PILL} onChange={(e) => set(key, e.target.checked ? RADIUS_PILL : 16)} className="accent-[var(--color-brand)]" />To‘liq yumaloq</label> : null}
        </div>
      ))}
    </>
  );
}

function MotionPanel({ config, update }: PanelProps) {
  const set = (patch: Partial<ThemeConfig["motion"]>) => update({ motion: { ...config.motion, ...patch } });
  const m = config.motion;
  return (
    <>
      <Choice label="Paydo bo‘lish" options={MOTION_PRESETS} value={m.preset} onChange={(preset) => set({ preset })} />
      <Slider label="Tezlik" min={0.5} max={2} step={0.1} value={m.speed} onChange={(speed) => set({ speed })} format={(v) => `${v.toFixed(1)}×`} />
      <Slider label="Kuchi" min={0} max={1} step={0.05} value={m.intensity} onChange={(intensity) => set({ intensity })} format={(v) => `${Math.round(v * 100)}%`} />
      <Row label="Pastga tushganda paydo bo‘lish"><Toggle label="Pastga tushganda paydo bo‘lish" checked={m.scrollReveal} onChange={(scrollReveal) => set({ scrollReveal })} /></Row>
      <Row label="Ketma-ket chiqish" hint="Kartochkalar birin-ketin"><Toggle label="Ketma-ket chiqish" checked={m.stagger} onChange={(stagger) => set({ stagger })} /></Row>
      <Row label="Sichqoncha ustiga borganda"><Toggle label="Sichqoncha ustiga borganda" checked={m.hover} onChange={(hover) => set({ hover })} /></Row>
      <Row label="Shisha effekti"><Toggle label="Shisha effekti" checked={m.glass} onChange={(glass) => set({ glass })} /></Row>
      <p className="text-xs leading-relaxed text-ink-soft">Qurilmasida “harakatni kamaytirish” yoqilgan odamlarga animatsiya ko‘rsatilmaydi.</p>
    </>
  );
}

function IdentityPanel({ slug, config, setConfig, disabled }: { slug: string; config: ThemeConfig; setConfig: (update: (config: ThemeConfig) => ThemeConfig) => void; disabled: boolean }) {
  // Rasm yuklanayotganda boshqa maydon o'zgarishi mumkin — shuning uchun eng oxirgi holat ustiga yoziladi.
  const set = (patch: Partial<ThemeConfig["identity"]>) => setConfig((c) => ({ ...c, identity: { ...c.identity, ...patch } }));
  const i = config.identity;
  return (
    <>
      <ImageField slug={slug} kind="logo" value={i.logoUrl} disabled={disabled} onChange={(logoUrl) => set({ logoUrl })} />
      <ImageField slug={slug} kind="logo_dark" dark value={i.logoDarkUrl} disabled={disabled} onChange={(logoDarkUrl) => set({ logoDarkUrl })} />
      <ImageField slug={slug} kind="favicon" value={i.faviconUrl} disabled={disabled} onChange={(faviconUrl) => set({ faviconUrl })} />
      <ImageField slug={slug} kind="banner" value={i.bannerUrl} disabled={disabled} onChange={(bannerUrl) => set({ bannerUrl })} />
      <FormField label="Bosh sarlavha" htmlFor="b-title" hint="Bo‘sh bo‘lsa tashkilot nomi chiqadi"><Input id="b-title" maxLength={120} value={i.heroTitle} onChange={(e) => set({ heroTitle: e.target.value })} /></FormField>
      <FormField label="Sarlavha ostidagi matn" htmlFor="b-text"><Textarea id="b-text" rows={3} maxLength={400} value={i.heroText} onChange={(e) => set({ heroText: e.target.value })} /></FormField>
      <FormField label="Qidiruvdagi nom (SEO)" htmlFor="b-seo" hint={`${i.seoTitle.length} / 70`}><Input id="b-seo" maxLength={70} value={i.seoTitle} onChange={(e) => set({ seoTitle: e.target.value })} /></FormField>
      <FormField label="Qidiruvdagi tavsif (SEO)" htmlFor="b-desc" hint={`${i.seoDescription.length} / 170`}><Textarea id="b-desc" rows={3} maxLength={170} value={i.seoDescription} onChange={(e) => set({ seoDescription: e.target.value })} /></FormField>
      <ImageField slug={slug} kind="og_image" value={i.ogImageUrl} disabled={disabled} onChange={(ogImageUrl) => set({ ogImageUrl })} />
    </>
  );
}

function Mover({ index, count, name, onMove }: { index: number; count: number; name: string; onMove: (to: number) => void }) {
  return <span className="flex">{([[-1, "yuqoriga", ArrowUp], [1, "pastga", ArrowDown]] as const).map(([step, label, Icon]) => <button key={step} type="button" aria-label={`${name}: ${label}`} disabled={index + step < 0 || index + step >= count} onClick={() => onMove(index + step)} className="rounded-lg p-1.5 text-ink-soft transition hover:bg-surface hover:text-ink disabled:opacity-25"><Icon className="h-4 w-4" /></button>)}</span>;
}
function move<T>(list: T[], from: number, to: number): T[] { const next = [...list]; next.splice(to, 0, ...next.splice(from, 1)); return next; }

function LayoutPanel({ config, update, modules }: PanelProps & { modules: ModuleStates }) {
  return (
    <>
      <Choice label="Header" options={HEADER_LAYOUTS} value={config.header} onChange={(header) => update({ header })} />
      <Choice label="Footer" options={FOOTER_LAYOUTS} value={config.footer} onChange={(footer) => update({ footer })} />
      <Choice label="Ijtimoiy tarmoq belgilari" options={SOCIAL_STYLES} value={config.socials} onChange={(socials) => update({ socials })} />
      <div><p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">Menyu</p>
        <ul className="space-y-2">{config.menu.map((item, i) => {
          const definition = MENU_ITEMS[item.key];
          const on = moduleEnabled(modules, definition.module);
          const patch = (p: Partial<(typeof config.menu)[number]>) => update({ menu: config.menu.map((m) => (m.key === item.key ? { ...m, ...p } : m)) });
          return <li key={item.key} className={cn("flex items-center gap-2 rounded-[14px] border border-line p-2", !on && "opacity-55")}><Mover index={i} count={config.menu.length} name={definition.label} onMove={(to) => update({ menu: move(config.menu, i, to) })} /><span className="min-w-0 flex-1"><Input aria-label={`${definition.label}: menyudagi nomi`} placeholder={definition.label} maxLength={28} value={item.label} onChange={(e) => patch({ label: e.target.value })} />{on ? null : <span className="mt-1 block text-xs text-ink-soft">Modul o‘chiq, menyuda chiqmaydi</span>}</span><Toggle label={`${definition.label}: menyuda ko‘rsatish`} checked={item.visible} onChange={(visible) => patch({ visible })} /></li>;
        })}</ul>
      </div>
    </>
  );
}

function HomePanel({ config, update, modules }: PanelProps & { modules: ModuleStates }) {
  return (
    <>
      <p className="text-sm leading-relaxed text-ink-soft">Bloklar tartibini, ko‘rinishini va ko‘rsatilishini tanlang. Ma’lumoti yo‘q blok saytda bo‘sh joy qoldirmaydi.</p>
      <ul className="space-y-2.5">{config.blocks.map((block, i) => {
        const definition = BLOCKS.find((b) => b.key === block.key)!;
        const on = moduleEnabled(modules, definition.module);
        const patch = (p: Partial<(typeof config.blocks)[number]>) => update({ blocks: config.blocks.map((b) => (b.key === block.key ? { ...b, ...p } : b)) });
        return (
          <li key={block.key} className={cn("rounded-[14px] border border-line p-3", (!on || !block.enabled) && "bg-surface/60")}>
            <div className="flex items-center gap-2"><Mover index={i} count={config.blocks.length} name={definition.label} onMove={(to) => update({ blocks: move(config.blocks, i, to) })} /><span className="min-w-0 flex-1 text-sm font-bold text-ink">{definition.label}{on ? null : <span className="block text-xs font-normal text-ink-soft">Modul o‘chiq</span>}</span><Toggle label={`${definition.label}: ko‘rsatish`} checked={block.enabled} onChange={(enabled) => patch({ enabled })} /></div>
            {block.enabled && on ? <div role="radiogroup" aria-label={`${definition.label}: ko‘rinish`} className="mt-2.5 flex flex-wrap gap-1.5 pl-1">{definition.layouts.map((l) => <button key={l.id} type="button" role="radio" aria-checked={block.layout === l.id} onClick={() => patch({ layout: l.id })} className={cn("rounded-[10px] border px-2.5 py-1.5 text-xs font-bold", block.layout === l.id ? "border-brand bg-brand/10 text-brand" : "border-line text-ink-soft")}>{l.label}</button>)}</div> : null}
          </li>
        );
      })}</ul>
    </>
  );
}
