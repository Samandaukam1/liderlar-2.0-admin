"use client";

import { useDeferredValue, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bold, Heading2, Italic, Link2, List, Quote, type LucideIcon } from "lucide-react";
import { Button, Card, FormField, Input, Select, Textarea } from "@/components/ui/primitives";
import { PreviewBlock } from "@/app/(admin)/online-maqolalar/preview-parts";
import { saveArticleAction } from "@/lib/actions/org";
import { parseRichText } from "@/lib/articles/rich-text";
import { cn } from "@/lib/utils";
import { ImageField } from "./image-field";
import { useRun } from "./use-run";

export interface ArticleValue { title: string; slug: string; excerpt: string; content: string; cover_url: string; author_name: string; status: "draft" | "published" | "archived" }

const TOOLS: { icon: LucideIcon; label: string; before: string; after?: string; line?: boolean; sample: string }[] = [
  { icon: Heading2, label: "Sarlavha", before: "## ", line: true, sample: "Sarlavha" }, { icon: Bold, label: "Qalin", before: "**", after: "**", sample: "matn" }, { icon: Italic, label: "Kursiv", before: "*", after: "*", sample: "matn" },
  { icon: List, label: "Ro‘yxat", before: "- ", line: true, sample: "Band" }, { icon: Quote, label: "Iqtibos", before: "> ", line: true, sample: "Iqtibos" }, { icon: Link2, label: "Havola", before: "[", after: "](https://)", sample: "havola matni" },
];

export function OrgArticleEditor({ slug, id, initial, canEdit, canPublish }: { slug: string; id: string | null; initial: ArticleValue; canEdit: boolean; canPublish: boolean }) {
  const { pending, run } = useRun();
  const router = useRouter();
  const [value, setValue] = useState(initial);
  const [preview, setPreview] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const deferred = useDeferredValue(value.content);
  const blocks = useMemo(() => (preview ? parseRichText(deferred) : []), [deferred, preview]);
  const set = (key: keyof ArticleValue) => (e: { target: { value: string } }) => setValue({ ...value, [key]: e.target.value });

  function insert(tool: (typeof TOOLS)[number]) {
    const field = area.current;
    if (!field) return;
    const { selectionStart: start, selectionEnd: end, value: text } = field;
    const chosen = text.slice(start, end) || tool.sample;
    const lead = tool.line && start > 0 && text[start - 1] !== "\n" ? "\n" : "";
    const next = `${text.slice(0, start)}${lead}${tool.before}${chosen}${tool.after ?? ""}${text.slice(end)}`;
    setValue((v) => ({ ...v, content: next }));
    requestAnimationFrame(() => { field.focus(); const from = start + lead.length + tool.before.length; field.setSelectionRange(from, from + chosen.length); });
  }
  const save = () => run(() => saveArticleAction(slug, id, value), (r) => { if (!id && r.id) router.replace(`/tashkilot/${slug}/maqolalar/${r.id}`); });

  return (
    <form className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]" onSubmit={(e) => { e.preventDefault(); save(); }}>
      <Card className="min-w-0">
        <fieldset disabled={!canEdit} className="space-y-4">
          <FormField label="Sarlavha" htmlFor="a-title"><Input id="a-title" required minLength={3} maxLength={200} value={value.title} onChange={set("title")} className="text-lg font-bold" /></FormField>
          <FormField label="Qisqa izoh" htmlFor="a-excerpt" hint={`Ro‘yxatda va ulashganda chiqadi, ${value.excerpt.length} / 400`}><Textarea id="a-excerpt" rows={2} maxLength={400} value={value.excerpt} onChange={set("excerpt")} /></FormField>
          <div>
            <div className="mb-2 flex flex-wrap items-center gap-1">
              {TOOLS.map((tool) => <button key={tool.label} type="button" disabled={preview || !canEdit} onClick={() => insert(tool)} aria-label={tool.label} title={tool.label} className="flex h-9 w-9 items-center justify-center rounded-[10px] text-ink-soft transition hover:bg-brand/10 hover:text-brand disabled:opacity-40"><tool.icon className="h-4 w-4" /></button>)}
              <div className="ml-auto flex rounded-[12px] border border-line p-0.5" role="tablist" aria-label="Matn ko‘rinishi">
                {[[false, "Yozish"], [true, "Ko‘rish"]].map(([mode, label]) => <button key={String(label)} type="button" role="tab" aria-selected={preview === mode} onClick={() => setPreview(mode as boolean)} className={cn("rounded-[10px] px-3 py-1.5 text-xs font-bold transition", preview === mode ? "bg-brand text-white" : "text-ink-soft")}>{label}</button>)}
              </div>
            </div>
            {preview ? (
              <div className="min-h-[420px] rounded-[14px] border border-line p-5 text-[17px] leading-relaxed text-ink">{blocks.length ? blocks.map((block, i) => <PreviewBlock key={i} block={block} first={i === 0} />) : <p className="text-sm text-ink-soft">Matn yozilmagan.</p>}</div>
            ) : <textarea ref={area} aria-label="Maqola matni" rows={20} maxLength={60000} value={value.content} onChange={set("content")} className="min-h-[420px] w-full rounded-[14px] border border-line bg-card px-3.5 py-3 text-[15px] leading-relaxed text-ink placeholder:text-ink-soft/60 focus:border-brand/60 focus:outline-2 focus:outline-brand/25" placeholder="Matnni shu yerga yozing yoki joylang…" />}
            <p className="mt-1 text-xs text-ink-soft">{value.content.length.toLocaleString("ru-RU")} / 60 000 belgi</p>
          </div>
        </fieldset>
      </Card>
      <Card className="xl:sticky xl:top-20">
        <fieldset disabled={!canEdit} className="space-y-4">
          <FormField label="Holat" htmlFor="a-status" hint={canPublish ? undefined : "Nashr qilishni muharrir yoki admin bajaradi"}>
            <Select id="a-status" value={value.status} onChange={set("status")}><option value="draft">Qoralama</option><option value="published" disabled={!canPublish}>Nashr etilgan</option><option value="archived">Arxivlangan</option></Select>
          </FormField>
          <FormField label="Muallif" htmlFor="a-author"><Input id="a-author" maxLength={160} value={value.author_name} onChange={set("author_name")} /></FormField>
          <FormField label="Manzil" htmlFor="a-slug" hint="Bo‘sh qoldirilsa sarlavhadan olinadi"><Input id="a-slug" maxLength={120} value={value.slug} onChange={set("slug")} /></FormField>
          <ImageField slug={slug} kind="cover" label="Muqova rasmi" value={value.cover_url || null} disabled={!canEdit} onChange={(url) => setValue((v) => ({ ...v, cover_url: url ?? "" }))} />
        </fieldset>
        {canEdit ? <Button type="submit" disabled={pending} className="mt-5 w-full">{pending ? "Saqlanmoqda…" : value.status === "published" ? "Saqlash va nashr qilish" : "Saqlash"}</Button> : null}
      </Card>
    </form>
  );
}
