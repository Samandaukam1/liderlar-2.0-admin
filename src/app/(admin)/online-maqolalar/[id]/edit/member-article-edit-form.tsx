"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import { slugify } from "@/lib/articles/state";
import { Copy, ImageIcon, Save, Send, UploadCloud } from "lucide-react";
import { useEffect, useRef, useState, useTransition, type ChangeEvent, type FormEvent } from "react";
import { Button, Card, FormField, Input, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { uploadToBucket } from "@/lib/upload-client";
import { validateUpload } from "@/lib/upload-rules";
import { createMemberArticleAction, updateMemberArticleAction } from "../../actions";

/** Maqolaning matni, sarlavhasi va bannerini tahrirlash formasi. */
export function MemberArticleEditForm({ article, candidateName, publicSiteUrl, candidateAvatarUrl, candidateBio, creating = false, canSubmit = false }: {
  creating?: boolean; canSubmit?: boolean; candidateName?: string; publicSiteUrl: string; candidateAvatarUrl?: string | null; candidateBio?: string | null;
  article: {
    id: string; candidate_id: string; title: string; subtitle: string | null;
    excerpt: string | null; content: string; hero_url: string | null; state: string; updated_at: string; slug?: string | null;
  };
}) {
  const { toast } = useToast();
  const router = useRouter();
  const [title, setTitle] = useState(article.title);
  const [subtitle, setSubtitle] = useState(article.subtitle ?? "");
  const [excerpt, setExcerpt] = useState(article.excerpt ?? "");
  const [content, setContent] = useState(article.content);
  const articleSlug = article.slug || (title.trim() ? slugify(title) : "");
  const articleUrl = articleSlug ? `${publicSiteUrl}/liderlar-online/${encodeURIComponent(articleSlug)}` : "";
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const bannerInput = useRef<HTMLInputElement>(null);
  const [selectedBanner, setSelectedBanner] = useState<{ url: string; name: string } | null>(null);
  const previewUrl = selectedBanner?.url ?? (article.hero_url && /^https?:\/\//i.test(article.hero_url) ? article.hero_url : null);

  useEffect(() => {
    return () => {
      if (selectedBanner) URL.revokeObjectURL(selectedBanner.url);
    };
  }, [selectedBanner]);

  function selectBanner(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0];
    if (!file) {
      setSelectedBanner(null);
      return;
    }
    const check = validateUpload("candidate-gallery", file.type, file.size);
    if ("error" in check) {
      event.currentTarget.value = "";
      setSelectedBanner(null);
      setError(check.error);
      return;
    }
    setError(null);
    setSelectedBanner({ url: URL.createObjectURL(file), name: file.name });
  }

  /** Banner tanlansa, uni bevosita Storage’ga yuklaydi va forma bilan faqat manzilini yuboradi. */
  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const sendForReview = submitter instanceof HTMLButtonElement && submitter.value === "review";
    const form = new FormData(event.currentTarget);
    if (sendForReview) form.set("submit_review", "on");
    const banner = form.get("banner");
    form.delete("banner");
    setError(null);
    startTransition(async () => {
      try {
        if (banner instanceof File && banner.size > 0) {
          const check = validateUpload("candidate-gallery", banner.type, banner.size);
          if ("error" in check) {
            setError(check.error);
            return;
          }
          const bitmap = await createImageBitmap(banner);
          const { width, height } = bitmap;
          bitmap.close();
          form.set("hero_url", await uploadToBucket(banner, "candidate-gallery", article.candidate_id));
          form.set("hero_width", String(width));
          form.set("hero_height", String(height));
        }
        const result = creating
          ? await createMemberArticleAction(article.candidate_id, form)
          : await updateMemberArticleAction(article.id, article.updated_at, form);
        if (!result.ok) {
          setError(result.error);
          return;
        }
        toast("success", sendForReview ? "Maqola tahririyatga yuborildi" : "Maqola saqlandi");
        if (creating && "id" in result) router.replace(`/online-maqolalar/${result.id}/edit`);
      } catch {
        setError("Maqolani saqlab bo‘lmadi. Qayta urinib ko‘ring.");
      }
    });
  }

  return (
    <Card>
      <form onSubmit={save} className="space-y-4">
        {candidateName && <div className="flex items-center gap-4 rounded-2xl border border-brand/20 bg-gradient-to-r from-card to-brand/5 px-4 py-4 sm:px-5">
          <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-brand/15 bg-brand/10 text-xl font-bold text-brand sm:h-20 sm:w-20">
            {candidateAvatarUrl ? <Image src={candidateAvatarUrl} alt={candidateName} width={80} height={80} unoptimized className="h-full w-full object-cover" /> : candidateName.trim().slice(0, 1)}
          </div>
          <div className="min-w-0">
            <p className="mb-1 text-[10px] font-bold uppercase tracking-[0.2em] text-brand">Muallif</p>
            <Link href={`/candidates/${article.candidate_id}?tab=articles`} className="text-base font-bold leading-snug text-ink hover:text-brand sm:text-lg">
              {candidateName}
            </Link>
            {candidateBio && <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-ink-soft sm:text-sm">{candidateBio}</p>}
          </div>
        </div>}
        <fieldset disabled={pending} className="space-y-4">
          <FormField label="Banner rasmi" htmlFor="member-article-banner">
            <div className="mb-3 flex aspect-video w-full max-w-md items-center justify-center overflow-hidden rounded-field border border-line bg-surface">
              {previewUrl ? (
                <Image src={previewUrl} alt="Banner rasmi preview" width={640} height={360} unoptimized className="h-full w-full object-contain" />
              ) : (
                <div className="flex flex-col items-center gap-2 text-ink-soft">
                  <ImageIcon className="h-8 w-8" aria-hidden="true" />
                  <span className="text-xs">Banner rasmini tanlang</span>
                </div>
              )}
            </div>
            <input ref={bannerInput} id="member-article-banner" name="banner" type="file" accept="image/jpeg,image/png,image/webp" onChange={selectBanner} className="sr-only" tabIndex={-1} />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" variant="secondary" size="sm" onClick={() => bannerInput.current?.click()}>
                <UploadCloud className="h-4 w-4" aria-hidden="true" />
                {previewUrl ? "Rasmni almashtirish" : "Rasm yuklash"}
              </Button>
              {selectedBanner && <span className="max-w-full truncate text-xs text-ink-soft" role="status">{selectedBanner.name}</span>}
            </div>
            <div className="mt-3 flex w-fit max-w-full items-center gap-3 rounded-field border border-line bg-surface px-3 py-2">
              <code className="min-w-0 break-words text-xs text-ink-soft">Make a  banner with the size of 1600x900 px:</code>
              <button type="button" aria-label="Promptni nusxa olish" title="Nusxa olish" onClick={async () => {
                try {
                  await navigator.clipboard.writeText("Make a  banner with the size of 1600x900 px:\n\n");
                  toast("success", "Prompt nusxalandi");
                } catch { toast("error", "Promptni nusxalab bo‘lmadi"); }
              }} className="shrink-0 rounded-md p-1.5 text-brand transition hover:bg-brand/10 focus-visible:outline-2 focus-visible:outline-brand">
                <Copy className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
            <p className="mt-2 text-xs text-ink-soft">Tavsiya etilgan banner o‘lchami: 1600 × 900 px · JPG, PNG yoki WebP · 8 MB gacha</p>
            {selectedBanner && <p className="mt-1 text-xs text-brand">Yangi banner tanlandi. Saqlash bosilganda yuklanadi.</p>}
          </FormField>
          <FormField label="Sarlavha" htmlFor="member-article-title">
            <Input id="member-article-title" name="title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Maqola sarlavhasi" minLength={5} maxLength={300} required />
            <p className="mt-1 text-xs text-ink-soft">{title.length}/300 belgi · Kamida 5 belgi</p>
          </FormField>
          <FormField label="Maqola slugi" htmlFor="member-article-slug">
            <Input id="member-article-slug" value={articleSlug} readOnly placeholder="Sarlavha yozilganda avtomatik hosil bo‘ladi" />
            {articleUrl && <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="min-w-0 flex-1 break-all text-xs text-brand">{articleUrl}</span>
              <button type="button" disabled={!articleSlug} onClick={async () => {
                try {
                  await navigator.clipboard.writeText(articleUrl);
                  toast("success", "Maqola havolasi nusxalandi");
                } catch { toast("error", "Havolani nusxalab bo‘lmadi"); }
              }} className="inline-flex items-center gap-1 rounded-md border border-line px-2 py-1 text-xs font-semibold text-brand hover:bg-brand/10">
                <Copy className="h-3.5 w-3.5" aria-hidden="true" /> Nusxa olish
              </button>
            </div>}
            {!article.slug && <p className="mt-1 text-xs text-ink-soft">Taxminiy manzil. Yakuniy slug nashr paytida belgilanadi; band bo‘lsa raqam qo‘shiladi.</p>}
          </FormField>
          <FormField label="Kichik sarlavha (ixtiyoriy)" htmlFor="member-article-subtitle">
            <Input id="member-article-subtitle" name="subtitle" placeholder="Bir qatorli izoh" value={subtitle} onChange={(event) => setSubtitle(event.target.value)} maxLength={500} />
            <p className="mt-1 text-xs text-ink-soft">{subtitle.length}/500 belgi</p>
          </FormField>
          <FormField label="Qisqa tavsif (ixtiyoriy)" htmlFor="member-article-excerpt">
            <Textarea id="member-article-excerpt" name="excerpt" placeholder="Ro‘yxatda ko‘rinadigan qisqa matn" value={excerpt} onChange={(event) => setExcerpt(event.target.value)} maxLength={600} rows={3} />
            <p className="mt-1 text-xs text-ink-soft">{excerpt.length}/600 belgi</p>
          </FormField>
          <FormField label="Maqola matni" htmlFor="member-article-content">
            <Textarea id="member-article-content" name="content" value={content} onChange={(event) => setContent(event.target.value)} placeholder="Matnni shu yerga yozing. Abzatslarni bo‘sh qator bilan ajrating." maxLength={200_000} rows={16} />
            <p className={`mt-2 text-xs ${content.trim().length < 200 ? "text-amber-700" : "text-ink-soft"}`}>Kamida 200 belgi (hozir {content.trim().length}) · Ko‘pi bilan 200 000 belgi</p>
            <details className="mt-2 text-xs text-ink-soft">
              <summary className="cursor-pointer font-semibold">Belgilar haqida</summary>
              <pre className="mt-2 whitespace-pre-wrap break-words leading-6">{'**qalin** · *kursiv* · [matn](https://manzil)\n> iqtibos · ## sarlavha · - ro‘yxat\n\\* — yulduzchaning o‘zi'}</pre>
            </details>
          </FormField>
        </fieldset>
        {article.state === "published" && <p className="text-sm text-ink-soft">Saqlangan o‘zgarishlar saytdagi nashrda ham ko‘rinadi.</p>}
        {error && <p role="alert" className="text-sm text-coral">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-3">
          <Link href={`/candidates/${article.candidate_id}?tab=articles`} className="inline-flex h-10 items-center justify-center rounded-[14px] border border-line-strong bg-card px-4 text-sm font-bold text-ink transition hover:bg-surface">
            Nomzod maqolalariga qaytish
          </Link>
          <Button type="submit" name="intent" value="draft" variant="secondary" disabled={pending}>
            <Save className="h-4 w-4" aria-hidden="true" />
            {pending ? "Bajarilmoqda…" : creating || ["draft", "changes_requested"].includes(article.state) ? "Qoralamaga saqlash" : "O‘zgarishlarni saqlash"}
          </Button>
          {canSubmit && (creating || ["draft", "changes_requested"].includes(article.state)) && <Button type="submit" name="intent" value="review" disabled={pending}>
            <Send className="h-4 w-4" aria-hidden="true" />
            {pending ? "Bajarilmoqda…" : "Tahririyatga yuborish"}
          </Button>}
        </div>
      </form>
    </Card>
  );
}
