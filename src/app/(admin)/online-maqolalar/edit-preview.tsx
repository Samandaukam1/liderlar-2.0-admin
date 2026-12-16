"use client";

import Image from "next/image";
import { useState, type ReactNode } from "react";
import { Pencil } from "lucide-react";
import { Button, Textarea } from "@/components/ui/primitives";
import { replaceRichEditBlock, richEditBlocks, type EditDocument } from "@/lib/articles/edit-document";
import type { ImportAuthor } from "@/lib/articles/import-document";
import { PreviewBlock } from "./preview-parts";

function EditableField({ id, label, value, maxLength, children, active, begin, finish, apply, disabled }: {
  id: string; label: string; value: string; maxLength?: number; children: ReactNode; active: string | null;
  begin: (id: string) => void; finish: () => void; apply: (text: string) => void; disabled: boolean;
}) {
  const [draft, setDraft] = useState(value);
  if (active === id) return <div className="my-3 rounded-xl border-2 border-brand bg-surface p-3 text-ink">
    <label className="text-xs font-bold">{label}<Textarea autoFocus aria-label={label} value={draft} onChange={event => setDraft(event.target.value)} rows={Math.min(14, Math.max(3, draft.split(/\r?\n/).length + 1))} maxLength={maxLength} className="mt-2 bg-card font-mono text-sm text-ink" /></label>
    <p className="mt-2 text-xs leading-5 text-ink-soft">Belgilash: **qalin**, *kursiv*, ## sarlavha, &gt; iqtibos. Yakuniy tugmagacha bazaga yozilmaydi.</p>
    <div className="mt-3 flex justify-end gap-2"><Button type="button" variant="secondary" size="sm" onClick={finish}>Bekor qilish</Button><Button type="button" size="sm" onClick={() => { apply(draft); finish(); }}>Qo‘llash</Button></div>
  </div>;
  return <div role="button" tabIndex={disabled || active ? -1 : 0} aria-disabled={disabled || active !== null} aria-label={`${label}ni tahrirlash`} title="Tahrirlash uchun bosing"
    onClick={event => { event.preventDefault(); if (!disabled && !active) { setDraft(value); begin(id); } }}
    onKeyDown={event => { if (event.target === event.currentTarget && ["Enter", " "].includes(event.key) && !disabled && !active) { event.preventDefault(); setDraft(value); begin(id); } }}
    className={`group relative rounded-lg outline-offset-4 transition ${!disabled && !active ? "cursor-text hover:bg-brand/10 hover:outline hover:outline-1 hover:outline-brand focus-visible:outline-2 focus-visible:outline-brand" : ""}`}>
    <Pencil aria-hidden="true" className="absolute right-1 top-1 h-3.5 w-3.5 text-brand opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />{children}
  </div>;
}

export function EditArticlePreview({ document, subtitle, showSummary, linkSubtitle, author, banner, disabled, onDocument, onSubtitle, onAuthor, onBanner, onEditing, bannerEditor }: {
  bannerEditor?: ReactNode;
  document: EditDocument; subtitle: string; showSummary: boolean; linkSubtitle: boolean;
  author: ImportAuthor; banner: string | null; disabled: boolean;
  onDocument: (next: EditDocument) => void; onSubtitle: (text: string) => void;
  onAuthor: () => void; onBanner: () => void; onEditing: (editing: boolean) => void;
}) {
  const [active, setActive] = useState<string | null>(null);
  const blocks = richEditBlocks(document.content_markdown);
  const begin = (id: string) => { setActive(id); onEditing(true); };
  const finish = () => { setActive(null); onEditing(false); };
  const shared = { active, begin, finish, disabled };
  const dek = linkSubtitle ? (showSummary ? document.summary : "") : subtitle;
  return <div className="space-y-4">
    {showSummary && !linkSubtitle && <EditableField {...shared} id="excerpt" label="Qisqa tavsif" value={document.summary} maxLength={600} apply={summary => onDocument({ ...document, summary })}><div className="rounded-xl border border-line bg-surface p-4 text-sm text-ink"><p className="mb-1 text-xs font-bold text-brand">Maqolalar ro‘yxatidagi qisqa tavsif</p>{document.summary || "Qisqa tavsif qo‘shish uchun bosing"}</div></EditableField>}
    <article className="overflow-hidden rounded-2xl border border-line bg-card text-ink">
      <header className="space-y-4 p-5 sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">Liderlar Online</p>
        <EditableField {...shared} id="title" label="Sarlavha" value={document.title} maxLength={300} apply={title => onDocument({ ...document, title })}><h1 className="break-words font-display text-3xl font-bold leading-tight sm:text-4xl">{document.title}</h1></EditableField>
        {(dek || linkSubtitle && showSummary) && <EditableField {...shared} id="subtitle" label={linkSubtitle ? "Annotatsiya" : "Kichik sarlavha"} value={dek} maxLength={500} apply={text => linkSubtitle ? onDocument({ ...document, summary: text }) : onSubtitle(text)}><p className="whitespace-pre-wrap text-lg leading-relaxed text-ink-soft">{dek || "Annotatsiya qo‘shish uchun bosing"}</p></EditableField>}
        <button type="button" disabled={disabled || !!active} onClick={onAuthor} title="Muallifni o‘zgartirish" className="flex w-full items-center gap-3 border-t border-line pt-4 text-left hover:text-brand">
          {author.avatar_url ? <Image src={author.avatar_url} alt="" width={44} height={44} unoptimized className="h-11 w-11 rounded-full object-cover" /> : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand/10">{author.full_name.slice(0, 1)}</span>}
          <span className="text-sm font-bold">{author.full_name}</span><Pencil className="h-3 w-3" aria-hidden="true" />
        </button>
      </header>
      <button type="button" className="relative block w-full" onClick={onBanner} disabled={disabled || !!active} aria-label="Bannerni tahrirlash">
        {banner ? <Image src={banner} alt={document.title} width={1600} height={900} unoptimized className="aspect-video w-full object-cover" /> : <span className="flex aspect-video items-center justify-center bg-brand/10 text-brand">Banner yuklash</span>}
        <span className="absolute bottom-3 right-3 rounded-lg bg-card/95 px-3 py-2 text-xs font-semibold text-brand">Bannerni almashtirish</span>
      </button>
      {bannerEditor}
      <div className="mx-auto max-w-[42rem] p-5 text-[1.06rem] leading-[1.85] sm:p-8 sm:text-[1.1rem] sm:leading-[1.9]">
        {blocks.map((block, i) => <EditableField {...shared} key={`${block.start}:${i}`} id={`body-${block.start}`} label="Maqola bo‘lagi" value={block.source} maxLength={200_000} apply={replacement => onDocument({ ...document, content_markdown: replaceRichEditBlock(document.content_markdown, block, replacement) })}><PreviewBlock block={block.block} first={i === 0} images={document.images} /></EditableField>)}
        {!blocks.length && <EditableField {...shared} id="empty-body" label="Maqola matni" value="" maxLength={200_000} apply={content_markdown => onDocument({ ...document, content_markdown })}><p className="text-ink-soft">Maqola matnini qo‘shish uchun bosing.</p></EditableField>}
      </div>
    </article>
  </div>;
}
