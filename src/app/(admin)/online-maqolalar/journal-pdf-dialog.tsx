"use client";
import { useEffect, useRef, useState } from "react";
import { Download, FileText, LoaderCircle, Plus, RefreshCw, X } from "lucide-react";
import { Modal } from "@/components/ui/overlays";
import { Button, Input, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { journalFilename } from "@/lib/articles/journal-document";
import { journalExportDetailsSchema, type JournalExportDetails, type PublishedPdfSource } from "@/lib/articles/journal-export";
import { parseRichText } from "@/lib/articles/rich-text";
import { PreviewBlock } from "./preview-parts";

type Person = NonNullable<JournalExportDetails["author"]>;
export function JournalPdfDialog({ articleId, title }: { articleId: string; title: string }) {
  const [open, setOpen] = useState(false), [loading, setLoading] = useState(false), [busy, setBusy] = useState(false);
  const [source, setSource] = useState<PublishedPdfSource | null>(null);
  const [details, setDetails] = useState<JournalExportDetails | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; filename: string } | null>(null);
  const inFlight = useRef(false), loadRequest = useRef<AbortController | null>(null), exportRequest = useRef<AbortController | null>(null);
  const { toast } = useToast();
  useEffect(() => () => { if (result) URL.revokeObjectURL(result.url); }, [result]);
  useEffect(() => () => { loadRequest.current?.abort(); exportRequest.current?.abort(); }, []);
  function change(next: JournalExportDetails) { setDetails(next); setResult(null); setError(null); }
  async function load(preserve: boolean) {
    loadRequest.current?.abort(); const controller = new AbortController(); loadRequest.current = controller;
    setLoading(true); setError(null); setResult(null);
    try {
      const response = await fetch(`/api/admin/articles/journal-pdf?articleId=${encodeURIComponent(articleId)}`, { cache: "no-store", signal: controller.signal });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.source || !payload?.details) throw new Error(payload?.error ?? "Maqola yuklanmadi.");
      if (controller.signal.aborted) return;
      setSource(payload.source);
      setDetails(previous => preserve && previous ? previous : payload.details);
    } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "Maqolani yuklab bo‘lmadi."); }
    finally { if (!controller.signal.aborted) setLoading(false); }
  }
  async function generate() {
    if (inFlight.current || loading || !source || !details) return;
    const parsed = journalExportDetailsSchema.safeParse(details);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? "Maydonlarni tekshiring."); return; }
    const controller = new AbortController(); exportRequest.current = controller;
    inFlight.current = true; setBusy(true); setError(null); setResult(null);
    try {
      const response = await fetch("/api/admin/articles/journal-pdf", { method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({ articleId, updatedAt: source.updatedAt, details: parsed.data }) });
      if (!response.ok) { const payload = await response.json().catch(() => null); throw new Error(payload?.error ?? "PDF yaratilmadi."); }
      if (!response.headers.get("Content-Type")?.includes("application/pdf")) throw new Error("PDF javobi olinmadi.");
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const ready = { url: URL.createObjectURL(blob), filename: journalFilename(source.title) };
      setResult(ready);
      const link = document.createElement("a"); link.href = ready.url; link.download = ready.filename; document.body.appendChild(link); link.click(); link.remove();
      toast("success", "PDF tayyor, yuklab olish boshlandi");
    } catch (error) { if (!controller.signal.aborted) setError(error instanceof Error ? error.message : "PDF yuklanmadi."); }
    finally { inFlight.current = false; if (!controller.signal.aborted) setBusy(false); }
  }
  function personEditor(key: "author" | "scientific_supervisor", label: string) {
    if (!details) return null;
    const person = details[key];
    const update = (next: Person | null) => change({ ...details, [key]: next });
    return <section className="space-y-3 rounded-xl border border-line bg-card p-4">
      <div className="flex items-center justify-between gap-2"><h3 className="text-sm font-bold">{label}</h3>{person && <button type="button" aria-label={`${label} blokini olib tashlash`} title="PDF’dan olib tashlash" onClick={() => update(null)} className="rounded-lg p-1 text-ink-soft hover:bg-surface hover:text-coral"><X className="h-4 w-4" /></button>}</div>
      {person ? <>
        <label className="block text-xs font-semibold">Ism-familiya<Input className="mt-1" aria-label={`${label} ism-familiyasi`} value={person.full_name} maxLength={300} onChange={event => update({ ...person, full_name: event.target.value })} /></label>
        <label className="block text-xs font-semibold">Universitet, fakultet, yo‘nalish, guruh yoki ilmiy unvon<Textarea className="mt-1 text-sm" aria-label={`${label} haqida ma’lumot`} value={person.affiliation_lines.join("\n")} rows={5} maxLength={12000} placeholder={'Universitet nomi\nFakultet va yo‘nalish\nBosqich, guruh yoki ilmiy unvon'} onChange={event => update({ ...person, affiliation_lines: event.target.value.split("\n") })} /></label>
        <p className="text-xs leading-5 text-ink-soft">Har bir ma’lumotni alohida qatorda yozing. Bo‘sh qoldirish mumkin.</p>
      </> : <Button type="button" variant="secondary" size="sm" onClick={() => update({ full_name: key === "author" ? source?.authorName ?? "" : "", affiliation_lines: [] })}><Plus className="h-4 w-4" />{label} qo‘shish</Button>}
    </section>;
  }
  const footer = <div className="space-y-3">{error && <p role="alert" className="text-sm text-coral">{error}</p>}
    <div className="flex flex-wrap items-center justify-between gap-2"><Button type="button" variant="secondary" disabled={busy || loading} onClick={() => void load(true)}><RefreshCw className="h-4 w-4" />Maqolani yangilash</Button><div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" disabled={busy} onClick={() => setOpen(false)}>Yopish</Button><Button type="button" disabled={busy || loading || !source || !details} onClick={generate}>{busy ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}{busy ? "PDF tayyorlanmoqda…" : "PDF yaratish va yuklab olish"}</Button></div></div>
  </div>;
  return <><Button type="button" variant="secondary" size="sm" onClick={() => { setOpen(true); void load(Boolean(source)); }}><FileText className="h-4 w-4" />PDF yuklab olish</Button>
    <Modal open={open} onClose={() => { if (!busy) setOpen(false); }} title="Nashrdagi maqolani PDF olish" wide className="max-w-6xl" footer={footer}>
      {loading ? <p role="status" className="flex items-center gap-2 py-10 text-sm text-brand"><LoaderCircle className="h-5 w-5 animate-spin" />Nashrdagi maqola yuklanmoqda…</p> : source && details ? <div className="grid min-w-0 gap-5 pb-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="order-2 min-w-0 lg:order-1">
          {result ? <div className="space-y-3"><p role="status" className="text-sm font-bold text-brand">PDF tayyor</p><a href={result.url} download={result.filename} className="inline-flex items-center gap-2 text-sm font-bold text-brand underline"><Download className="h-4 w-4" />Qayta yuklab olish</a><iframe src={result.url} title="Tayyor jurnal PDF ko‘rinishi" className="hidden h-[65vh] w-full rounded-xl border border-line bg-white sm:block" /><p className="text-xs text-ink-soft">Telefonda yuklangan PDF’ni ochib ko‘ring.</p></div> : <article className="min-w-0 overflow-hidden rounded-xl border border-line bg-card p-5 text-sm leading-relaxed">
            <p className="mb-4 text-xs font-bold uppercase tracking-wider text-brand">Nashrdagi maqoladan olindi</p>
            <h2 className="break-words text-center font-display text-xl font-bold">{source.title}</h2>
            {details.author && <div className="my-5 whitespace-pre-wrap text-right text-sm">{details.author.affiliation_lines.filter(line => line.trim()).map((line, i) => <p key={i}>{line}</p>)}<p className="font-bold">{details.author.full_name}</p></div>}
            {details.scientific_supervisor && <div className="my-4 whitespace-pre-wrap text-right text-sm">{details.scientific_supervisor.affiliation_lines.filter(line => line.trim()).map((line, i) => <p key={i}>{line}</p>)}<p className="font-bold">Ilmiy rahbar: {details.scientific_supervisor.full_name}</p></div>}
            {details.abstract && <p className="my-4 whitespace-pre-wrap"><b>Annotatsiya: </b>{details.abstract}</p>}
            {details.keywords && <p className="my-4 whitespace-pre-wrap"><b>Kalit so‘zlar: </b>{details.keywords}</p>}
            {parseRichText(source.content).map((block, i) => <PreviewBlock key={i} block={block} />)}
          </article>}
        </div>
        <fieldset disabled={busy} className="order-1 min-w-0 space-y-3 lg:order-2">
          <p className="text-xs leading-5 text-ink-soft">Maqola matni, jadvallar va rasmlar avtomatik olinadi. Quyidagi qo‘shimchalar faqat shu PDF uchun; nashrdagi maqola o‘zgarmaydi.</p>
          {personEditor("author", "Muallif")}
          {personEditor("scientific_supervisor", "Ilmiy rahbar")}
          <details className="rounded-xl border border-line bg-card p-4"><summary className="cursor-pointer text-sm font-bold">Annotatsiya va kalit so‘zlar</summary><div className="mt-3 space-y-3">
            <p className="text-xs leading-5 text-ink-soft">Annotatsiya mavjud tavsifdan olindi. To‘liq matnni kiriting yoki kerak bo‘lmasa tozalang.</p>
            <label className="block text-xs font-semibold">Annotatsiya — ixtiyoriy<Textarea className="mt-1 text-sm" rows={5} value={details.abstract ?? ""} maxLength={20000} onChange={event => change({ ...details, abstract: event.target.value || null })} /></label>
            <label className="block text-xs font-semibold">Kalit so‘zlar — ixtiyoriy<Textarea className="mt-1 text-sm" rows={3} value={details.keywords ?? ""} maxLength={6000} onChange={event => change({ ...details, keywords: event.target.value || null })} /></label>
          </div></details>
        </fieldset>
      </div> : <p className="py-6 text-sm text-ink-soft">{title}. Ma’lumotni olish uchun “Maqolani yangilash”ni bosing.</p>}
    </Modal>
  </>;
}
