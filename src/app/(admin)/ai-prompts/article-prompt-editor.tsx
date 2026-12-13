"use client";
import { useRef, useState, useTransition } from "react";
import { Check, Copy, FileText, LoaderCircle, Save } from "lucide-react";
import { Button, Card, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { saveArticlePrompt } from "./article-prompt-actions";

export function ArticlePromptEditor({ initialPrompt, canEdit }: { initialPrompt: string; canEdit: boolean }) {
  const [text, setText] = useState(initialPrompt), [saved, setSaved] = useState(initialPrompt);
  const [pending, startTransition] = useTransition();
  const copying = useRef(false);
  const { toast } = useToast();
  const dirty = text !== saved;
  async function copy() {
    if (copying.current) return;
    copying.current = true;
    try { await navigator.clipboard.writeText(text); toast("success", "Prompt nusxalandi"); }
    catch { toast("error", "Nusxalab bo‘lmadi"); } finally { copying.current = false; }
  }
  function save() {
    const value = text;
    startTransition(async () => {
      try {
        const result = await saveArticlePrompt(value);
        if (!result.ok) { toast("error", result.error ?? "Saqlab bo‘lmadi"); return; }
        setSaved(value); toast("success", "Maqola prompti saqlandi");
      } catch { toast("error", "Promptni saqlab bo‘lmadi"); }
    });
  }
  return <section className="mb-8"><h2 className="mb-3 flex items-center gap-2 font-display text-lg font-semibold uppercase tracking-wide text-ink"><FileText className="h-5 w-5" />Liderlar Online maqola yaratish prompti</h2><Card>
    <p className="mb-3 text-sm leading-6 text-ink-soft">DOCX maqoladan JSON va banner tayyorlash uchun AI chatga beriladigan prompt. Saqlangan matn yangi maqola qo‘shish va tahrirlash oynalarida ishlatiladi. Oldin ochilgan oynani yangilab oching.</p>
    <label className="block text-sm font-bold text-ink">Maqola yaratish prompti<Textarea rows={16} maxLength={30000} value={text} disabled={!canEdit || pending} onChange={event => setText(event.target.value)} className="mt-2 font-mono text-xs font-normal leading-6" /></label>
    <p className="mt-2 text-xs text-ink-soft">{text.length.toLocaleString("uz-UZ")} / 30 000 belgi. JSON maydonlari: author_name, title, summary, content_markdown.</p>
    <div className="mt-3 flex flex-wrap justify-end gap-2"><Button type="button" size="sm" variant="secondary" disabled={!text.trim()} onClick={copy}><Copy className="h-3.5 w-3.5" />Nusxa olish</Button>{canEdit && <Button type="button" size="sm" onClick={save} disabled={pending || !dirty || !text.trim()}>{pending ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : dirty ? <Save className="h-3.5 w-3.5" /> : <Check className="h-3.5 w-3.5" />}{pending ? "Saqlanmoqda…" : dirty ? "Saqlash" : "Saqlangan"}</Button>}</div>
  </Card></section>;
}
