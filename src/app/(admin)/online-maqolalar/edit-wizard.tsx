"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, LoaderCircle } from "lucide-react";
import { Modal } from "@/components/ui/overlays";
import { Button, Input, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { uploadToBucket } from "@/lib/upload-client";
import { validateUpload } from "@/lib/upload-rules";
import { articleEditDocument, editDocumentSchema, type EditableArticle } from "@/lib/articles/edit-document";
import { ONLINE_ARTICLE_IMPORT_PROMPT, isWideBanner, type ImportAuthor } from "@/lib/articles/import-document";
import { findImportAuthors } from "./import-actions";
import { applyArticleEdits } from "./edit-actions";
import { ArticlePublicationButton } from "./article-publication-button";
import { ArticleImages } from "./article-images";
import { mediaDocumentError } from "@/lib/articles/media-document";
import { BannerUpload } from "./banner-upload";
import { EditArticlePreview } from "./edit-preview";

const tabs = ["Ko‘rish va tahrirlash", "Muallif", "JSON bilan to‘liq tahrirlash"];
type Banner = { file: File; url: string; width: number; height: number };

export function OnlineArticleEditWizard({ article, author: initialAuthor, hiddenSummary, canUpload, canPublish, returnTo, articlePrompt = ONLINE_ARTICLE_IMPORT_PROMPT }: {
  article: EditableArticle; author: ImportAuthor; hiddenSummary?: string | null; canUpload: boolean; canPublish: boolean; returnTo: string; articlePrompt?: string;
}) {
  const { toast } = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(true), [tab, setTab] = useState(1);
  const [document, setDocument] = useState(() => articleEditDocument(article, initialAuthor.full_name, hiddenSummary));
  const [subtitle, setSubtitle] = useState(article.subtitle ?? "");
  const [showSummary, setShowSummary] = useState(article.excerpt !== null);
  const [linkSubtitle, setLinkSubtitle] = useState((article.subtitle ?? "") === (article.excerpt ?? ""));
  const [author, setAuthor] = useState(initialAuthor), [query, setQuery] = useState(initialAuthor.full_name);
  const [authors, setAuthors] = useState<ImportAuthor[]>([]), [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false), [banner, setBanner] = useState<Banner | null>(null);
  const [reading, setReading] = useState(false), [pending, setPending] = useState(false), [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null), [json, setJson] = useState("");
  const [publicationBusy, setPublicationBusy] = useState(false);
  const [bannerEditor, setBannerEditor] = useState(false);
  const [mediaBusy, setMediaBusy] = useState(false);
  const [jsonDirty, setJsonDirty] = useState(false);
  const [version, setVersion] = useState(article.updated_at);
  const [done, setDone] = useState<{ url: string | null; warning?: string } | null>(null);
  const inFlight = useRef(false), searchVersion = useRef(0);
  const uploaded = useRef<{ file: File; author: string; url: string } | null>(null);
  const [originalBanner, setOriginalBanner] = useState(article.hero_url);
  useEffect(() => () => { if (banner) URL.revokeObjectURL(banner.url); }, [banner]);
  function close() {
    if (pending || publicationBusy || reading || mediaBusy) return;
    if (editing) { toast("error", "Avval matn bo‘lagini qo‘llang yoki bekor qiling"); return; }
    router.replace(returnTo);
  }
  async function copy(text: string) {
    try { await navigator.clipboard.writeText(text); toast("success", "Nusxalandi"); }
    catch { toast("error", "Nusxalab bo‘lmadi"); }
  }
  async function chooseBanner(file?: File) {
    if (!file) return;
    const check = validateUpload("candidate-gallery", file.type, file.size);
    if ("error" in check) { setError(check.error); return; }
    setReading(true); setError(null);
    try {
      const bitmap = await createImageBitmap(file);
      const { width, height } = bitmap; bitmap.close();
      if (width > 12000 || height > 12000 || width * height > 40_000_000) throw new Error("Large image");
      setBanner({ file, url: URL.createObjectURL(file), width, height }); uploaded.current = null;
    } catch { setError("Rasmni o‘qib bo‘lmadi yoki o‘lchami juda katta."); }
    finally { setReading(false); }
  }
  async function crop() {
    if (!banner || reading) return;
    setReading(true);
    try {
      const bitmap = await createImageBitmap(banner.file);
      const canvas = window.document.createElement("canvas"); canvas.width = 1600; canvas.height = 900;
      const ctx = canvas.getContext("2d"); if (!ctx) throw new Error("Canvas unavailable");
      const w = Math.min(bitmap.width, bitmap.height * 16 / 9), h = w * 9 / 16;
      ctx.drawImage(bitmap, (bitmap.width - w) / 2, (bitmap.height - h) / 2, w, h, 0, 0, 1600, 900); bitmap.close();
      const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error("Crop failed")), "image/jpeg", .93));
      setBanner({ file: new File([blob], "online-banner.jpg", { type: "image/jpeg" }), url: URL.createObjectURL(blob), width: 1600, height: 900 });
      uploaded.current = null; setError(null);
    } catch { setError("Bannerni moslab bo‘lmadi."); } finally { setReading(false); }
  }
  async function search() {
    const current = ++searchVersion.current;
    if (query.trim().length < 2) { setError("Kamida 2 harf yozing."); return; }
    setSearching(true); setError(null); setSearched(false);
    try {
      const result = await findImportAuthors(query);
      if (current !== searchVersion.current) return;
      if (result.ok) { setAuthors(result.authors); setSearched(true); } else setError(result.error);
    } catch { if (current === searchVersion.current) setError("Mualliflarni yuklab bo‘lmadi."); }
    finally { if (current === searchVersion.current) setSearching(false); }
  }
  function selectTab(value: number) {
    if (pending || publicationBusy || reading || mediaBusy || editing) return;
    if (value === 3 && !jsonDirty) setJson(JSON.stringify(document, null, 2));
    setTab(value); setError(null);
  }
  async function save() {
    if (inFlight.current || publicationBusy || editing || reading || mediaBusy || jsonDirty) return;
    const mediaError = mediaDocumentError(document, true);
    if (mediaBusy || mediaError) { setError(mediaError); return; }
    const checked = editDocumentSchema.safeParse(document);
    if (!checked.success) { setError(checked.error.issues[0]?.message ?? "Maydonlarni tekshiring."); return; }
    if (banner && !isWideBanner(banner.width, banner.height)) { setTab(1); setBannerEditor(true); setError("Yangi bannerni 16:9 qilib moslang."); return; }
    inFlight.current = true; setPending(true); setError(null);
    try {
      let heroUrl = originalBanner;
      if (banner) {
        heroUrl = uploaded.current?.file === banner.file && uploaded.current.author === author.id ? uploaded.current.url : await uploadToBucket(banner.file, "candidate-gallery", author.id);
        uploaded.current = { file: banner.file, author: author.id, url: heroUrl };
      }
      const result = await applyArticleEdits({ id: article.id, updatedAt: version, candidateId: author.id, document, subtitle, showSummary, linkSubtitle, heroUrl });
      if (!result.ok) { setError(result.error); return; }
      setVersion(result.updatedAt); setOriginalBanner(heroUrl);
      setDone({ url: result.url, warning: result.warning }); toast("success", "O‘zgarishlar tatbiq etildi");
    } catch { setError("Saqlab bo‘lmadi. Tahrirlaringiz oynada saqlanib turibdi."); }
    finally { inFlight.current = false; setPending(false); }
  }
  const navigation = !done ? <div role="tablist" aria-label="Maqola tahrirlash bo‘limlari" className="grid grid-cols-3 gap-2 bg-card">{tabs.map((label, i) => <button type="button" role="tab" key={label} id={`article-edit-tab-${i + 1}`} aria-controls="article-edit-panel" aria-selected={tab === i + 1} disabled={pending || publicationBusy || reading || mediaBusy || editing} onClick={() => selectTab(i + 1)} onKeyDown={event => { if (["ArrowRight", "ArrowLeft", "Home", "End"].includes(event.key)) { event.preventDefault(); const next = event.key === "Home" ? 1 : event.key === "End" ? 3 : (tab - 1 + (event.key === "ArrowRight" ? 1 : 2)) % 3 + 1; selectTab(next); window.document.getElementById(`article-edit-tab-${next}`)?.focus(); } }} className={`rounded-xl border p-3 text-left text-xs font-bold ${tab === i + 1 ? "border-brand text-brand" : "border-line text-ink-soft"}`}>{i + 1}. {label}</button>)}</div> : undefined;
  const footer = !done ? <div className="space-y-3">
    {error && <p role="alert" className="text-sm text-coral">{error}</p>}
    {editing && <p className="text-xs text-ink-soft">Avval ochilgan matn bo‘lagini qo‘llang yoki bekor qiling.</p>}
    {jsonDirty && <p className="text-xs text-ink-soft">JSON’dagi o‘zgarishlarni qo‘llang yoki bekor qiling.</p>}
    <div className="flex flex-wrap items-center justify-between gap-3">{article.state === "published" && canPublish ? <ArticlePublicationButton id={article.id} title={article.title} action="unpublish" disabled={pending || editing || reading || jsonDirty} onBusyChange={setPublicationBusy} onSuccess={() => router.replace(returnTo)} /> : <span />}<Button type="button" disabled={pending || publicationBusy || editing || reading || mediaBusy || jsonDirty} onClick={save}>{pending && <LoaderCircle className="h-4 w-4 animate-spin" />}{pending ? "Saqlanmoqda…" : "O‘zgarishlarni tatbiq etish"}</Button></div>
  </div> : undefined;
  const bannerControls = bannerEditor ? <div className="space-y-3 border-y border-line bg-surface p-4 text-sm text-ink">
    {canUpload ? <BannerUpload onSelect={file => { void chooseBanner(file); }} busy={reading} disabled={pending} filename={banner?.file.name} /> : <p>Banner yuklash uchun ruxsat kerak.</p>}
    {banner && <p>{banner.width} × {banner.height} px · {banner.file.name}</p>}
    {banner && !isWideBanner(banner.width, banner.height) && <Button type="button" variant="secondary" disabled={reading || pending} onClick={crop}>16:9 qilib moslash</Button>}
    {banner && <Button type="button" variant="secondary" disabled={reading || pending} onClick={() => { setBanner(null); uploaded.current = null; }}>Mavjud bannerni qoldirish</Button>}
    {reading && <p role="status">Banner tayyorlanmoqda…</p>}
    <Button type="button" variant="secondary" disabled={reading || pending} onClick={() => setBannerEditor(false)}>Rasm tahririni yopish</Button>
  </div> : undefined;
  return <>
    <Button type="button" onClick={() => { setOpen(true); setDone(null); }}>Maqolani tahrirlash</Button>
    <Modal open={open} onClose={close} title="Liderlar Online maqolasini tahrirlash" wide footer={footer} headerContent={navigation}>
      {done ? <div className="space-y-4"><p role="status" className="text-brand">O‘zgarishlar tatbiq etildi.</p>{done.warning && <p role="alert" className="text-sm text-coral">{done.warning}</p>}{done.url && <p className="break-all text-sm text-ink-soft">{done.url}</p>}<div className="flex justify-end gap-2">{done.url && <Button type="button" variant="secondary" onClick={() => copy(done.url!)}>Maqola havolasini nusxalash</Button>}<Button type="button" onClick={close}>Yopish</Button></div></div> : <div className="space-y-5 pb-4">

        <fieldset id="article-edit-panel" role="tabpanel" aria-labelledby={`article-edit-tab-${tab}`} disabled={pending || publicationBusy} className="space-y-4">
          {tab === 1 && <>
            <p className="text-sm text-ink-soft">Sarlavha, matn, muallif yoki rasm ustiga bosib tahrirlang.</p>
            <div className="space-y-2 text-sm"><label className="flex items-center gap-2"><input type="checkbox" disabled={editing} checked={showSummary} onChange={e => setShowSummary(e.target.checked)} />Maqolalar ro‘yxatida qisqa tavsifni ko‘rsatish</label><label className="flex items-center gap-2"><input type="checkbox" disabled={editing} checked={linkSubtitle} onChange={e => setLinkSubtitle(e.target.checked)} />Maqola ochilganda sarlavha ostida ham ko‘rsatish (500 belgigacha)</label><p className="text-xs leading-5 text-ink-soft">Maqolalar ro‘yxati — saytda maqolalar rasm va sarlavha bilan ko‘rinadigan joy. Ikkalasi yoqilsa, bir xil tavsif ro‘yxatda ham, maqola ichida ham chiqadi.</p></div>
            <ArticleImages images={document.images} candidateId={author.id} disabled={pending || editing} canUpload={canUpload} onBusy={setMediaBusy} onChange={images => setDocument({ ...document, images })} />
            <EditArticlePreview document={document} subtitle={subtitle} showSummary={showSummary} linkSubtitle={linkSubtitle} author={author} banner={banner?.url ?? originalBanner} disabled={pending || reading || mediaBusy} onDocument={setDocument} onSubtitle={setSubtitle} onAuthor={() => selectTab(2)} onBanner={() => setBannerEditor(value => !value)} onEditing={setEditing} bannerEditor={bannerControls} />
          </>}
          {tab === 2 && <><p className="text-sm text-ink-soft">Matndagi muallif: {document.author_name}. Tanlangan profil: <b>{author.full_name}</b>. Muallifni faqat kerak bo‘lsa almashtiring.</p><div className="flex gap-2"><Input aria-label="Muallifni qidirish" value={query} onChange={e => { setQuery(e.target.value); searchVersion.current++; setSearching(false); setSearched(false); setAuthors([]); }} /><Button type="button" variant="secondary" onClick={search} disabled={searching}>Qidirish</Button></div>{searching && <p role="status">Qidirilmoqda…</p>}{searched && !authors.length && <p>Nomzod topilmadi. Ismni tekshiring.</p>}{authors.map(item => <button type="button" key={item.id} aria-pressed={author.id === item.id} className={`block w-full rounded-xl border p-3 text-left text-sm ${author.id === item.id ? "border-brand text-brand" : "border-line"}`} onClick={() => setAuthor(item)}>{item.full_name} · /{item.slug}</button>)}</>}
          {tab === 3 && <>
            <p className="text-sm text-ink-soft">JSON orqali sarlavha, qisqa tavsif va maqola matnini to‘liq almashtiring. Muallif profilini “Muallif” bo‘limida alohida tanlang.</p>
            <div className="flex flex-wrap gap-2"><Button type="button" variant="secondary" onClick={() => copy(JSON.stringify(document, null, 2))}><Copy className="h-4 w-4" />Maqola JSON’ini nusxalash</Button><Button type="button" variant="secondary" onClick={() => copy(articlePrompt)}>Promptni nusxalash</Button></div>
            <label className="block text-sm font-bold">Maqola JSON’i<Textarea className="my-3 font-mono text-xs" rows={18} value={json} maxLength={1000000} onChange={e => { setJson(e.target.value); setJsonDirty(true); }} /></label>
            <div className="flex flex-wrap gap-2"><Button type="button" onClick={() => { try { const result = editDocumentSchema.safeParse(JSON.parse(json.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, ""))); if (!result.success) { setError(result.error.issues[0]?.message ?? "JSON noto‘g‘ri."); return; } setDocument(result.data); setJsonDirty(false); setQuery(result.data.author_name); setError(null); toast("success", "JSON yuklandi. Muallif profilini alohida tekshiring."); } catch { setError("JSON formatini tekshiring."); } }}>JSON’ni qo‘llash</Button><Button type="button" variant="secondary" onClick={() => { setJson(JSON.stringify(document, null, 2)); setJsonDirty(false); setError(null); }}>JSON o‘zgarishlarini bekor qilish</Button></div>
          </>}
        </fieldset>
      </div>}
    </Modal>
  </>;
}
