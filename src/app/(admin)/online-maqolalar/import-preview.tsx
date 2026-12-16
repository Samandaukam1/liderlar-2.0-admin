"use client";

import Image from "next/image";
import { parseRichText } from "@/lib/articles/rich-text";
import type { ImportAuthor, ImportDocument } from "@/lib/articles/import-document";

import { PreviewInline as Inline, PreviewBlock } from "./preview-parts";

/** Same public rich-text parser and article typography; raw HTML is never executed. */
export function ImportArticlePreview({ document, author, banner, showSummary }: {
  document: ImportDocument; author: ImportAuthor; banner: string; showSummary: boolean;
}) {
  const blocks = parseRichText(document.content_markdown);
  const outline = blocks.filter(block => block.type === "heading");
  return <article className="overflow-hidden rounded-2xl border border-line bg-card text-ink">
    <header className="space-y-4 p-5 sm:p-8">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand">Liderlar Online</p>
      <h1 className="break-words font-display text-3xl font-bold leading-tight sm:text-4xl">{document.title}</h1>
      {showSummary && <p className="whitespace-pre-wrap text-lg leading-relaxed text-ink-soft">{document.summary}</p>}
      <div className="flex items-center gap-3 border-t border-line pt-4">
        {author.avatar_url ? <Image src={author.avatar_url} alt="" width={44} height={44} unoptimized className="h-11 w-11 rounded-full object-cover" /> : <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand/10 font-bold">{author.full_name.slice(0, 1)}</span>}
        <div><p className="text-sm font-bold">{author.full_name}</p><p className="text-xs text-ink-soft">{Math.max(1, Math.round(document.content_markdown.split(/\s+/).length / 180))} daqiqa o‘qish · Nashr oldi ko‘rinishi</p></div>
      </div>
    </header>
    <Image src={banner} alt={document.title} width={1600} height={900} unoptimized className="aspect-video w-full object-cover" />
    <div className="mx-auto max-w-[42rem] p-5 sm:p-8">
      {outline.length >= 2 && <nav className="mb-7 rounded-xl bg-surface p-4" aria-label="Maqola mundarijasi"><p className="mb-2 text-xs font-bold uppercase tracking-wider text-brand">Mundarija</p>{outline.map((block, index) => <p key={index} className="py-1 text-sm"><Inline nodes={block.children} /></p>)}</nav>}
      <div className="text-[1.06rem] leading-[1.85] sm:text-[1.1rem] sm:leading-[1.9]">
        {blocks.map((block, i) => <PreviewBlock key={i} block={block} first={i === 0} images={document.images} />)}
      </div>
    </div>
  </article>;
}
