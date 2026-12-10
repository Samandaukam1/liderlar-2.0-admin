"use client";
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
export function PreviewBlock({ block, first = false }: { block: RichBlock; first?: boolean }) {
  if (block.type === "heading") return block.level === 2 ? <h2 className="mb-3 mt-8 font-display text-[1.55em] font-bold leading-tight"><PreviewInline nodes={block.children} /></h2> : <h3 className="mb-3 mt-6 font-display text-[1.28em] font-bold leading-tight"><PreviewInline nodes={block.children} /></h3>;
  if (block.type === "quote") return <blockquote className="my-6 whitespace-pre-line border-l-[3px] border-brand pl-5 text-xl italic"><PreviewInline nodes={block.children} /></blockquote>;
  if (block.type === "list") return <ul className="my-5 list-disc space-y-2 pl-6">{block.items.map((item, i) => <li key={i}><PreviewInline nodes={item} /></li>)}</ul>;
  const text = block.children.map(node => node.text).join("");
  const drop = first && text.length >= 160 && /^\p{L}/u.test(text);
  return <p className={`my-[1.15em] break-words ${drop ? "first-letter:float-left first-letter:mr-2 first-letter:font-display first-letter:text-6xl first-letter:leading-none" : ""}`}><PreviewInline nodes={block.children} /></p>;
}
