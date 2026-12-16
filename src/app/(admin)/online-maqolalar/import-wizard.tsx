"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, LoaderCircle, Plus, Search } from "lucide-react";
import { Modal } from "@/components/ui/overlays";
import { Button, Input, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { uploadToBucket } from "@/lib/upload-client";
import { validateUpload } from "@/lib/upload-rules";
import { IMPORT_DRAFT_KEY, ONLINE_ARTICLE_IMPORT_PROMPT, importDocumentSchema, parseImportDocument, isWideBanner, type ImportAuthor, type ImportDocument } from "@/lib/articles/import-document";
import { findImportAuthors, publishImportedArticle } from "./import-actions";
import { ArticleImages } from "./article-images";
import { mediaDocumentError } from "@/lib/articles/media-document";
import { BannerUpload } from "./banner-upload";
import { ImportArticlePreview } from "./import-preview";

type Banner = { file: File; url: string; width: number; height: number };
const steps = ["Prompt", "JSON va banner", "Muallif", "Ko‘rish va nashr"];

export function OnlineArticleImportWizard({ canPublish, articlePrompt = ONLINE_ARTICLE_IMPORT_PROMPT, initialAuthor, returnTo = "/online-maqolalar/nashrda", buttonLabel = "Yangi maqola qo‘shish", autoOpen = false }: { canPublish: boolean; articlePrompt?: string; initialAuthor?: ImportAuthor; returnTo?: string; buttonLabel?: string; autoOpen?: boolean }) {
  const { toast } = useToast();
  const router = useRouter();
  const draftKey = initialAuthor ? `${IMPORT_DRAFT_KEY}:${initialAuthor.id}` : IMPORT_DRAFT_KEY;
  const [open, setOpen] = useState(autoOpen);
  const [step, setStep] = useState(1);
  const [rawJson, setRawJson] = useState("");
  const parsedDraft = useMemo(() => parseImportDocument(rawJson), [rawJson]);
  const [summary, setSummary] = useState<string | null>(null);
  const [showSummary, setShowSummary] = useState(true);
  const [document, setDocument] = useState<ImportDocument | null>(null);
  const [banner, setBanner] = useState<Banner | null>(null);
  const [author, setAuthor] = useState<ImportAuthor | null>(initialAuthor ?? null);
  const [authors, setAuthors] = useState<ImportAuthor[]>([]);
  const [query, setQuery] = useState("");
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [pending, setPending] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [readingBanner, setReadingBanner] = useState(false);
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [requestId, setRequestId] = useState("");
  const [published, setPublished] = useState<{ id: string; slug: string; url: string } | null>(null);
  const uploaded = useRef<{ file: File; author: string; url: string } | null>(null);
  const copying = useRef(false);
  const inFlight = useRef(false);
  const searchVersion = useRef(0);
  const bannerVersion = useRef(0);

  useEffect(() => {
    // Browser draft hydration runs after mount; files stay in memory while the dialog is closed.
    const timer = setTimeout(() => {
      try {
        const saved = JSON.parse(sessionStorage.getItem(draftKey) ?? "null");
        if (saved && typeof saved.rawJson === "string" && saved.rawJson.length <= 1_000_000) {
          setRawJson(saved.rawJson);
          setSummary(typeof saved.summary === "string" ? saved.summary : null);
          setShowSummary(saved.showSummary !== false);
          if (typeof saved.requestId === "string" && /^[0-9a-f-]{36}$/i.test(saved.requestId)) setRequestId(saved.requestId);
        }
      } catch { /* Private browsing can disable session storage. The open dialog still retains its draft. */ }
      setReady(true);
    }, 0);
    return () => clearTimeout(timer);
  }, [draftKey]);
  useEffect(() => {
    if (!ready || published) return;
    const timer = setTimeout(() => {
      try { sessionStorage.setItem(draftKey, JSON.stringify({ rawJson, summary, showSummary, requestId })); } catch { /* In-memory draft remains available. */ }
    }, 300);
    return () => clearTimeout(timer);
  }, [ready, rawJson, summary, showSummary, requestId, published, draftKey]);
  useEffect(() => () => { if (banner) URL.revokeObjectURL(banner.url); }, [banner]);

  function start() {
    if (!requestId) setRequestId(crypto.randomUUID());
    setOpen(true);
  }
  function close() {
    if (pending || mediaBusy) return;
    if (published) {
      fresh();
      router.replace(returnTo);
    }
    setOpen(false);
    if (autoOpen && !published) router.replace(returnTo);
  }
  async function copyArticleUrl() {
    if (!published || copying.current) return;
    copying.current = true;
    try {
      await navigator.clipboard.writeText(published.url);
      toast("success", "Maqola havolasi nusxalandi");
    } catch { toast("error", "Havolani nusxalab bo‘lmadi", "Havolani qo‘lda belgilab nusxalashingiz mumkin."); }
    finally { copying.current = false; }
  }
  async function copyPrompt() {
    if (copying.current) return;
    copying.current = true;
    try { await navigator.clipboard.writeText(articlePrompt); toast("success", "Prompt nusxalandi"); }
    catch { toast("error", "Promptni nusxalab bo‘lmadi", "Matnni qo‘lda belgilab nusxalashingiz mumkin."); }
    finally { copying.current = false; }
  }
  async function chooseBanner(file: File | undefined) {
    if (!file) return;
    const check = validateUpload("candidate-gallery", file.type, file.size);
    if ("error" in check) { setError(check.error); return; }
    const version = ++bannerVersion.current;
    setReadingBanner(true);
    setError(null);
    try {
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap;
      bitmap.close();
      if (width > 12000 || height > 12000 || width * height > 40_000_000) throw new Error("Banner o‘lchami juda katta.");
      if (version !== bannerVersion.current) return;
      setBanner({ file, url: URL.createObjectURL(file), width, height });
      uploaded.current = null;
      setReviewed(false);
    } catch { setError("Rasmni o‘qib bo‘lmadi yoki o‘lchami juda katta. Boshqa JPG, PNG yoki WebP tanlang."); }
    finally { if (version === bannerVersion.current) setReadingBanner(false); }
  }
  async function cropBanner() {
    if (!banner || readingBanner) return;
    setReadingBanner(true);
    try {
      const bitmap = await createImageBitmap(banner.file);
      const canvas = window.document.createElement("canvas");
      canvas.width = 1600; canvas.height = 900;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");
      const width = Math.min(bitmap.width, bitmap.height * 16 / 9), height = width * 9 / 16;
      ctx.drawImage(bitmap, (bitmap.width - width) / 2, (bitmap.height - height) / 2, width, height, 0, 0, 1600, 900);
      bitmap.close();
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Crop failed")), "image/jpeg", 0.93));
      const file = new File([blob], "online-banner-1600x900.jpg", { type: "image/jpeg" });
      setBanner({ file, url: URL.createObjectURL(file), width: 1600, height: 900 });
      uploaded.current = null;
      setReviewed(false);
      setError(null);
    } catch { setError("Bannerni moslab bo‘lmadi. 1600×900 rasm yuklang."); }
    finally { setReadingBanner(false); }
  }
  async function searchAuthors(value: string) {
    if (value.trim().length < 2) { setError("Qidirish uchun kamida 2 harf yozing."); return; }
    const version = ++searchVersion.current;
    setSearching(true); setError(null); setSearched(false);
    try {
      const result = await findImportAuthors(value);
      if (version !== searchVersion.current) return;
      if (!result.ok) { setError(result.error); return; }
      setAuthors(result.authors); setSearched(true);
    } catch { if (version === searchVersion.current) setError("Mualliflarni yuklab bo‘lmadi."); }
    finally { if (version === searchVersion.current) setSearching(false); }
  }
  function next() {
    if (mediaBusy) return;
    setError(null);
    if (step === 1) { setStep(2); return; }
    if (step === 2) {
      const parsed = parseImportDocument(rawJson);
      if (!parsed.ok) { setError(parsed.error); return; }
      const checked = importDocumentSchema.safeParse({ ...parsed.document, summary: summary ?? parsed.document.summary });
      if (!checked.success) { setError(checked.error.issues[0]?.message ?? "JSON’ni tekshiring."); return; }
      if (!banner || !isWideBanner(banner.width, banner.height) || readingBanner) { setError("16:9 banner yuklang yoki “16:9 qilib moslash”ni bosing."); return; }
      setDocument(checked.data); setReviewed(false);
      setAuthor(initialAuthor ?? null); setQuery(checked.data.author_name); setStep(3);
      if (initialAuthor) { setAuthors([initialAuthor]); setSearched(false); }
      else void searchAuthors(checked.data.author_name);
      return;
    }
    if (step === 3) {
      if (!author) { setError("Muallif nomzodni tanlang va tasdiqlang."); return; }
      setReviewed(false); setStep(4);
    }
  }
  async function publish() {
    if (inFlight.current || !document || !author || !banner || !reviewed || !canPublish) return;
    const mediaError = mediaDocumentError(document, true);
    if (mediaError || mediaBusy) { setError(mediaError); return; }
    inFlight.current = true; setPending(true); setError(null);
    try {
      let url = uploaded.current?.file === banner.file && uploaded.current.author === author.id ? uploaded.current.url : null;
      if (!url) {
        url = await uploadToBucket(banner.file, "candidate-gallery", author.id);
        uploaded.current = { file: banner.file, author: author.id, url };
      }
      const stableRequestId = requestId || crypto.randomUUID();
      if (!requestId) setRequestId(stableRequestId);
      const result = await publishImportedArticle({ requestId: stableRequestId, candidateId: author.id, document, showSummary, heroUrl: url, reviewed: true });
      if (!result.ok) { setError(result.error); return; }
      setPublished({ id: result.id, slug: result.slug, url: result.url });
      try { sessionStorage.removeItem(draftKey); } catch { /* Optional browser draft. */ }
      toast("success", "Maqola Liderlar Online’da nashr qilindi");
    } catch { setError("Nashr qilib bo‘lmadi. Ma’lumotlar saqlandi; qayta urinib ko‘ring."); }
    finally { inFlight.current = false; setPending(false); }
  }
  function fresh() {
    setStep(1); setRawJson(""); setSummary(null); setShowSummary(true); setDocument(null); setBanner(null); setAuthor(initialAuthor ?? null); setAuthors([]);
    setQuery(""); setSearched(false); setReviewed(false); setError(null); setPublished(null); setRequestId(crypto.randomUUID()); uploaded.current = null;
  }

  const footer = !published ? <div className="space-y-3">
        {error && <p role="alert" className="rounded-xl border border-coral/40 bg-coral/5 p-3 text-sm text-coral">{error}</p>}
        <div className="flex flex-wrap justify-between gap-3">
          <Button type="button" variant="secondary" disabled={pending || mediaBusy || step === 1} onClick={() => { setStep(step - 1); setError(null); }}>Orqaga</Button>
          {step < 4 ? <Button type="button" onClick={next} disabled={pending || readingBanner || mediaBusy || (step === 3 && (!author || searching))}>Keyingi bosqich</Button> : <Button type="button" variant="success" onClick={publish} disabled={pending || mediaBusy || !reviewed || !canPublish}>{pending && <LoaderCircle className="h-4 w-4 animate-spin" />}{pending ? "Nashr qilinmoqda…" : "Nashr qilish"}</Button>}
        </div>
  </div> : undefined;

  return <>
    <Button type="button" size="sm" onClick={start} disabled={!ready}><Plus className="h-4 w-4" aria-hidden="true" />{buttonLabel}</Button>
    <Modal open={open} onClose={close} title="Yangi Liderlar Online maqolasi" wide footer={footer}>
      {published ? <div className="space-y-5">
        <p role="status" className="flex items-center gap-2 text-brand"><Check className="h-5 w-5" />Maqola muvaffaqiyatli nashr qilindi.</p>
        <p className="select-text break-all rounded-xl border border-line bg-surface p-3 text-sm text-ink-soft">{published.url}</p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={close}>Yopish</Button>
          <Button type="button" onClick={copyArticleUrl}><Copy className="h-4 w-4" aria-hidden="true" />Maqola havolasini nusxalash</Button>
        </div>
      </div> : <div className="space-y-5 pb-4">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Maqola qo‘shish bosqichlari">{steps.map((label, index) => <li key={label} aria-current={step === index + 1 ? "step" : undefined} className={`rounded-xl border px-3 py-2 text-xs font-semibold ${step === index + 1 ? "border-brand bg-brand/10 text-brand" : "border-line text-ink-soft"}`}>{index + 1}. {label}</li>)}</ol>
        <fieldset disabled={pending || mediaBusy} className="space-y-5">
          {step === 1 && <>
            <p className="text-sm leading-6 text-ink-soft">Promptni nusxalang va nomzodning DOCX maqolasi bilan birga AI chatga bering. Tayyor JSON va alohida 16:9 bannerni 2-bosqichga olib o‘ting.</p>
            <div className="flex justify-end"><Button type="button" variant="secondary" size="sm" onClick={copyPrompt}><Copy className="h-4 w-4" />Nusxa olish</Button></div>
            <pre tabIndex={0} className="max-h-[40vh] select-text overflow-y-auto whitespace-pre-wrap break-words rounded-field border border-line bg-surface p-4 text-xs leading-6 text-ink">{articlePrompt}</pre>
            <p className="text-xs text-ink-soft">Oynani yopib ochganda qoralama saqlanadi. Sahifani yangilasangiz, bannerni qayta tanlash kerak.</p>
          </>}
          {step === 2 && <>
            <label className="block text-sm font-bold text-ink">AI tayyorlagan JSON<Textarea className="mt-2 font-mono text-xs" rows={10} value={rawJson} maxLength={1_000_000} placeholder={'{ "author_name": "...", "title": "...", "summary": "...", "content_markdown": "..." }'} onChange={event => { setRawJson(event.target.value); setDocument(null); const parsed = parseImportDocument(event.target.value); if (parsed.ok) setSummary(parsed.document.summary); }} /></label>
            <>{parsedDraft.ok && <ArticleImages images={parsedDraft.document.images} candidateId={initialAuthor?.id ?? ""} canUpload={canPublish} disabled={pending} onBusy={setMediaBusy} onChange={images => { setRawJson(JSON.stringify({ ...parsedDraft.document, images }, null, 2)); setReviewed(false); }} />}</>
            <label className="block text-sm font-bold text-ink">Annotatsiya<Textarea className="mt-2" value={summary ?? ""} onChange={event => setSummary(event.target.value)} rows={3} maxLength={400} placeholder="JSON joylangach annotatsiya shu yerda ko‘rinadi" /><span className="mt-1 block text-xs font-normal text-ink-soft">{(summary ?? "").length}/400 belgi · Asosiy maqola matniga qo‘shilmaydi.</span></label>
            <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={showSummary} onChange={event => setShowSummary(event.target.checked)} className="h-4 w-4 accent-brand" />Annotatsiyani ko‘rsatish</label>
            {!showSummary && <p className="text-xs text-ink-soft">Annotatsiya nashr va preview’da ko‘rinmaydi. She’r va boshqa mos materiallar uchun o‘chirishingiz mumkin.</p>}
            <BannerUpload onSelect={file => { void chooseBanner(file); }} busy={readingBanner} disabled={pending} filename={banner?.file.name} />
            {readingBanner && <p role="status" className="text-sm text-brand">Banner tayyorlanmoqda…</p>}
            {banner && <div className="space-y-3"><Image src={banner.url} alt="Yuklangan banner" width={banner.width} height={banner.height} unoptimized className="max-h-72 w-full rounded-xl border border-line object-contain" /><p className="text-xs text-ink-soft">{banner.width} × {banner.height} px · {banner.file.name}</p>{!isWideBanner(banner.width, banner.height) && <><p className="text-xs text-amber-700">Rasm 16:9 emas. Markazidan qirqilsa sarlavha chetlari kesilmaganini tekshiring.</p><Button type="button" variant="secondary" onClick={cropBanner} disabled={readingBanner}>16:9 qilib moslash</Button></>}</div>}
          </>}
          {step === 3 && <>
            <p className="text-sm text-ink-soft">JSON’dagi muallif: <b className="text-ink">{document?.author_name}</b>. O‘xshash ismlar faqat taklif; nomzodni o‘zingiz tanlab tasdiqlang.</p>
            <div className="flex gap-2"><Input aria-label="Muallifni qidirish" value={query} maxLength={200} onChange={event => { setQuery(event.target.value); setAuthor(null); setAuthors([]); setSearched(false); searchVersion.current++; setSearching(false); }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); void searchAuthors(query); } }} placeholder="Ism yoki uning bir qismini yozing" /><Button type="button" variant="secondary" disabled={searching} onClick={() => searchAuthors(query)}><Search className="h-4 w-4" />Qidirish</Button></div>
            {searching && <p role="status" className="flex items-center gap-2 text-sm text-brand"><LoaderCircle className="h-4 w-4 animate-spin" />Nomzodlar qidirilmoqda…</p>}
            {searched && !authors.length && <p role="status" className="rounded-xl border border-line bg-surface p-4 text-sm text-ink-soft">Muallif topilmadi. Ismdagi xatoni tekshiring yoki familiyaning bir qismini qidiring. Faqat nashr etilgan nomzodlar ko‘rsatiladi.</p>}
            <div className="space-y-2">{authors.map(item => <button type="button" key={item.id} onClick={() => setAuthor(item)} aria-pressed={author?.id === item.id} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left ${author?.id === item.id ? "border-brand bg-brand/5" : "border-line hover:border-brand/50"}`}>
              {item.avatar_url ? <Image src={item.avatar_url} alt="" width={44} height={44} unoptimized className="h-11 w-11 rounded-full object-cover" /> : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-surface text-brand">{item.full_name.slice(0, 1)}</span>}
              <span className="min-w-0 flex-1"><span className="block text-sm font-bold text-ink">{item.full_name}</span><span className="block text-xs text-ink-soft">{item.region ?? "Hudud ko‘rsatilmagan"} · /{item.slug}</span><span className="block text-xs text-brand">{item.exact ? "Ism mos" : "O‘xshash ism — tekshiring"}</span></span>{author?.id === item.id && <Check className="h-5 w-5 text-brand" />}
            </button>)}</div>
            {author && <p className="text-sm font-semibold text-brand">Muallif sifatida tanlandi: {author.full_name}</p>}
          </>}
          {step === 4 && document && author && banner && <>
            <ArticleImages images={document.images} candidateId={author.id} disabled={pending} onBusy={setMediaBusy} onChange={images => { setDocument({ ...document, images }); setRawJson(JSON.stringify({ ...document, images }, null, 2)); setReviewed(false); }} />
            <ImportArticlePreview document={document} author={author} banner={banner.url} showSummary={showSummary} />
            <label className="flex items-start gap-3 rounded-xl border border-line bg-surface p-4 text-sm leading-6 text-ink"><input type="checkbox" className="mt-1 h-4 w-4 shrink-0 accent-brand" checked={reviewed} onChange={event => setReviewed(event.target.checked)} />Muallif, banner va maqola matnini asl DOCX bilan solishtirib tekshirdim. Nashrni tasdiqlayman.</label>
            {!canPublish && <p className="text-sm text-ink-soft">Nashr qilish uchun maqolani tasdiqlash, nashr va rasm yuklash vakolatlari kerak.</p>}
          </>}
        </fieldset>

      </div>}
    </Modal>
  </>;
}
