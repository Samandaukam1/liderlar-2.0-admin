"use client";
import { useState } from "react";
import { History, LoaderCircle } from "lucide-react";
import { Modal } from "@/components/ui/overlays";
import { Button } from "@/components/ui/primitives";
import { formatDate } from "@/lib/utils";
import { loadArticleLog } from "./article-log-actions";

type Result = Extract<Awaited<ReturnType<typeof loadArticleLog>>, { ok: true }>;
const labels: Record<string, string> = { title: "Sarlavha", subtitle: "Kichik sarlavha", excerpt: "Qisqa tavsif", content: "Maqola matni", hero_url: "Banner", candidate_id: "Muallif", state: "Holat" };
export function ArticleLog({ id, title }: { id: string; title: string }) {
  const [open, setOpen] = useState(false), [busy, setBusy] = useState(false);
  const [rows, setRows] = useState<Result["rows"]>([]), [more, setMore] = useState(false), [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  async function load(next: number) {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      const result = await loadArticleLog(id, next);
      if (!result.ok) { setError(result.error); return; }
      setRows(previous => next === 1 ? result.rows : [...previous, ...result.rows]); setPage(next); setMore(result.more);
    } catch { setError("Logni yuklab bo‘lmadi."); } finally { setBusy(false); }
  }
  return <><Button type="button" variant="secondary" size="sm" onClick={() => { setOpen(true); void load(1); }}><History className="h-4 w-4" />Log</Button>
    <Modal open={open} onClose={() => setOpen(false)} title="Maqola logi" wide>
      <p className="mb-4 text-sm font-bold text-ink">{title}</p>
      <ol className="divide-y divide-line">{rows.map(row => <li key={row.id} className="space-y-2 py-4 text-sm"><div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><time className="text-xs text-ink-soft">{formatDate(row.at, true)} · Toshkent</time><b className="text-ink">{row.actor}</b><span className="text-brand">{row.action}</span></div>{row.fields.length > 0 && <p className="text-xs text-ink-soft">O‘zgargan: {row.fields.map((field: string) => labels[field] ?? field).join(", ")}</p>}{row.changes.map(change => <p key={change.field} className="break-words text-xs text-ink-soft"><b>{labels[change.field] ?? change.field}:</b> {change.before} → {change.after}</p>)}{row.reason && <p className="whitespace-pre-wrap text-xs text-ink-soft">{row.reason}</p>}</li>)}</ol>
      {busy && <p role="status" className="flex items-center gap-2 py-4 text-sm text-brand"><LoaderCircle className="h-4 w-4 animate-spin" />Yuklanmoqda…</p>}
      {!busy && !error && !rows.length && <p className="text-sm text-ink-soft">Bu maqola uchun log qayd etilmagan.</p>}
      {error && <p role="alert" className="my-3 text-sm text-coral">{error}</p>}
      <div className="mt-4 flex justify-end gap-2">{error ? <Button variant="secondary" disabled={busy} onClick={() => load(page)}>Qayta urinish</Button> : more && <Button variant="secondary" disabled={busy} onClick={() => load(page + 1)}>Yana ko‘rsatish</Button>}<Button onClick={() => setOpen(false)}>Yopish</Button></div>
    </Modal>
  </>;
}
