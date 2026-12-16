"use client";
import Image from "next/image";
import type { ArticleImage } from "@/lib/articles/media-document";
import { Fragment, type ReactNode } from "react";
import type { RichBlock, RichInline } from "@/lib/articles/rich-text";

export function PreviewInline({ nodes }: { nodes: RichInline[] }) {
  return <>{nodes.map((node, i) => {
    let text: ReactNode = node.text;
    if (node.italic) text = <em>{text}</em>;
    if (node.bold) text = <strong>{text}</strong>;
    if (node.href) text = <a href={node.href} target="_blank" rel="noopener noreferrer nofollow ugc" className="text-brand underline">{text}</a>;
    return <Fragment key={i}>{text}</Fragment>;
  })}</>;
}
export function PreviewBlock({ block, first = false, images = [] }: { block: RichBlock; first?: boolean; images?: ArticleImage[] }) {
  if (block.type === "image") {
    const image = images.find(image => image.id === block.id) ?? block;
    return <figure className="my-7">{image.url ? <Image src={image.url} alt={image.alt} width={1200} height={900} unoptimized className="h-auto max-h-[36rem] w-full rounded-xl border border-line object-contain" /> : <div className="flex min-h-40 items-center justify-center rounded-xl border-2 border-dashed border-brand/30 bg-brand/5 p-5 text-sm text-brand">{block.id}-rasmni yuklang</div>}{image.caption && <figcaption className="mt-3 whitespace-pre-wrap text-center text-sm text-ink-soft">{image.caption}</figcaption>}</figure>;
  }
  if (block.type === "table") return <div className="my-6 min-w-0 overflow-hidden rounded-xl border border-line"><div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Jadval — yon tomonga suring"><table className="w-full border-collapse text-sm leading-relaxed"><thead className="bg-brand/10">{<tr>{block.headers.map((cell, i) => <th scope="col" key={i} className="min-w-28 border-b border-line px-4 py-3 font-bold" style={{ textAlign: block.align[i] }}><PreviewInline nodes={cell} /></th>)}</tr>}</thead><tbody>{block.rows.map((row, i) => <tr key={i} className="even:bg-brand/5">{row.map((cell, j) => <td key={j} className="min-w-28 border-b border-line px-4 py-3 align-top [overflow-wrap:anywhere]" style={{ textAlign: block.align[j] }}><PreviewInline nodes={cell} /></td>)}</tr>)}</tbody></table></div><p className="border-t border-line px-3 py-2 text-xs text-ink-soft sm:hidden">↔ Keng jadvalni yon tomonga suring</p></div>;
  if (block.type === "heading") return block.level === 2 ? <h2 className="mb-3 mt-8 font-display text-[1.55em] font-bold leading-tight"><PreviewInline nodes={block.children} /></h2> : <h3 className="mb-3 mt-6 font-display text-[1.28em] font-bold leading-tight"><PreviewInline nodes={block.children} /></h3>;
  if (block.type === "quote") return <blockquote className="my-6 whitespace-pre-line border-l-[3px] border-brand pl-5 text-xl italic"><PreviewInline nodes={block.children} /></blockquote>;
  if (block.type === "list") return <ul className="my-5 list-disc space-y-2 pl-6">{block.items.map((item, i) => <li key={i}><PreviewInline nodes={item} /></li>)}</ul>;
  const text = block.children.map(node => node.text).join("");
  const drop = first && text.length >= 160 && /^\p{L}/u.test(text);
  return <p className={`my-[1.15em] break-words ${drop ? "first-letter:float-left first-letter:mr-2 first-letter:font-display first-letter:text-6xl first-letter:leading-none" : ""}`}><PreviewInline nodes={block.children} /></p>;
}
