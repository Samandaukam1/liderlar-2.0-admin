"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ClipboardList, Copy, LoaderCircle } from "lucide-react";
import { Modal } from "@/components/ui/overlays";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

export function RankingExportButton({ href }: { href: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<{ text: string; count: number } | null>(null);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const { toast } = useToast();
  useEffect(() => () => controller.current?.abort(), []);

  function close() {
    controller.current?.abort();
    controller.current = null;
    setOpen(false);
    setLoading(false);
  }

  async function showList() {
    if (controller.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setOpen(true);
    setLoading(true);
    setFailed(false);
    setPreview(null);
    setCopied(false);
    try {
      const response = await fetch(href, { cache: "no-store", signal: abort.signal });
      if (!response.ok || !response.headers.get("Content-Type")?.includes("text/plain")) throw new Error("List unavailable");
      // Wait for all chunks so copying never silently omits the remaining candidates.
      const text = await response.text();
      if (abort.signal.aborted) return;
      setPreview({ text, count: text.trim() ? text.trimEnd().split(/\r?\n/).length : 0 });
    } catch {
      if (!abort.signal.aborted) setFailed(true);
    } finally {
      // Closing and reopening may start a newer request before this one settles.
      if (controller.current === abort) {
        setLoading(false);
        controller.current = null;
      }
    }
  }

  async function copyList() {
    if (!preview || !preview.count || copying) return;
    setCopying(true);
    try {
      await navigator.clipboard.writeText(preview.text);
      setCopied(true);
      toast("success", `${preview.count} ta nomzod nusxalandi`);
    } catch {
      toast("error", "Nusxalab bo‘lmadi", "Matnni belgilab, qo‘lda nusxalashingiz mumkin.");
    } finally { setCopying(false); }
  }

  return <>
    <Button type="button" variant="secondary" onClick={showList} disabled={loading} aria-busy={loading}>
      {loading ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ClipboardList className="h-4 w-4" aria-hidden="true" />}
      {loading ? "Tayyorlanmoqda…" : "Ro‘yxatni ko‘rish"}
    </Button>
    <Modal open={open} onClose={close} title="Nomzodlar reytingi ro‘yxati" wide>
      <div className="space-y-4">
        {loading && <div role="status" className="flex items-center gap-3 rounded-field border border-line bg-surface p-5 text-sm text-ink-soft">
          <LoaderCircle className="h-5 w-5 animate-spin text-brand" aria-hidden="true" />
          Filtrlangan nomzodlar tayyorlanmoqda…
        </div>}
        {failed && <div role="alert" className="rounded-field border border-line bg-surface p-4 text-sm text-ink-soft">Ro‘yxatni tayyorlab bo‘lmadi. Qayta urinib ko‘ring.</div>}
        {preview && <>
          <p className="text-sm text-ink-soft"><b className="text-ink">{preview.count} ta nomzod</b> · Tanlangan filtr va saralash bo‘yicha barcha natijalar.</p>
          <p className="text-xs text-ink-soft">Ism -- Telegram -- Profil ko‘rishlari soni</p>
          {preview.count ? <pre tabIndex={0} aria-label="Nomzodlar reytingi matni" className="max-h-[50vh] select-text overflow-y-auto whitespace-pre-wrap break-words rounded-field border border-line bg-surface p-4 font-mono text-xs leading-6 text-ink">{preview.text}</pre> : <p className="rounded-field border border-line bg-surface p-4 text-sm text-ink-soft">Tanlangan filtrlarga mos nomzodlar topilmadi.</p>}
          {copied && <p role="status" className="flex items-center gap-2 text-xs font-semibold text-brand"><Check className="h-4 w-4" aria-hidden="true" />Ro‘yxat nusxalandi.</p>}
        </>}
        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="secondary" onClick={close}>{loading ? "Bekor qilish" : "Yopish"}</Button>
          {failed && <Button type="button" onClick={showList}>Qayta urinish</Button>}
          {preview && <Button type="button" disabled={!preview.count || copying} onClick={copyList}>
            {copying ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
            {copying ? "Nusxalanmoqda…" : copied ? "Qayta nusxalash" : "Nusxalash"}
          </Button>}
        </div>
      </div>
    </Modal>
  </>;
}
