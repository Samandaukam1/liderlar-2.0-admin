"use client";

import { useRouter } from "next/navigation";
import { getCandidateReviewBatch, markCandidateReviewBatch } from "@/lib/actions/candidate-ranking-review";
import { useEffect, useRef, useState } from "react";
import { Check, ClipboardList, Copy, LoaderCircle } from "lucide-react";
import { Modal } from "@/components/ui/overlays";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

export function RankingExportButton({ href }: { href: string }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [preview, setPreview] = useState<{ text: string; count: number; ids: string[] } | null>(null);
  const [copying, setCopying] = useState(false);
  const [copied, setCopied] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const { toast } = useToast();
  const router = useRouter();
  const copyBusy = useRef(false);
  useEffect(() => () => controller.current?.abort(), []);

  function close() {
    if (copyBusy.current) return;
    controller.current?.abort();
    controller.current = null;
    setOpen(false);
    setLoading(false);
  }

  async function showList() {
    if (controller.current || copyBusy.current) return;
    const abort = new AbortController();
    controller.current = abort;
    setOpen(true);
    setLoading(true);
    setFailed(false);
    setPreview(null);
    setCopied(false);
    try {
      const result = await getCandidateReviewBatch(href.split("?")[1] ?? "");
      if (abort.signal.aborted) return;
      if (!result.ok) throw new Error(result.error);
      setPreview({ text: result.text, count: result.ids.length, ids: result.ids });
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
    if (!preview || !preview.count || copyBusy.current) return;
    copyBusy.current = true;
    setCopying(true);
    let clipboardWritten = false;
    try {
      await navigator.clipboard.writeText(preview.text);
      clipboardWritten = true;
      const result = await markCandidateReviewBatch(preview.ids);
      if (!result.ok) { toast("error", result.error ?? "Holatlar saqlanmadi"); return; }
      setCopied(true);
      router.refresh();
      toast("success", `${preview.count} ta nomzod nusxalandi`);
    } catch {
      toast("error", clipboardWritten ? "Matn nusxalandi, lekin holatlar saqlanmadi. Qayta urinib ko‘ring." : "Nusxalab bo‘lmadi. Holatlar o‘zgarmadi. Qayta urinib ko‘ring.");
    } finally { copyBusy.current = false; setCopying(false); }
  }

  return <>
    <Button type="button" variant="secondary" onClick={showList} disabled={loading || copying} aria-busy={loading || copying}>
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
          <p className="text-sm text-ink-soft"><b className="text-ink">{preview.count} ta nomzod</b> · Filtrga mos, tekshiruvni kutayotgan eng eski 50 tagacha nomzod.</p>
          <p className="text-xs text-ink-soft">Ism -- Telegram -- Profil ko‘rishlari soni</p>
          {preview.count ? <pre tabIndex={0} aria-label="Nomzodlar reytingi matni" className="max-h-[50vh] select-text overflow-y-auto whitespace-pre-wrap break-words rounded-field border border-line bg-surface p-4 font-mono text-xs leading-6 text-ink">{preview.text}</pre> : <p className="rounded-field border border-line bg-surface p-4 text-sm text-ink-soft">Tanlangan filtrlarga mos nomzodlar topilmadi.</p>}
          {copied && <p role="status" className="flex items-center gap-2 text-xs font-semibold text-brand"><Check className="h-4 w-4" aria-hidden="true" />Ro‘yxat nusxalandi va nomzodlar “Ko‘rilmoqda”ga o‘tkazildi.</p>}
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
