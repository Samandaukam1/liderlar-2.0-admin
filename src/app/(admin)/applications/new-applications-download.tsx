"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Check, ClipboardList, Copy } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Modal } from "@/components/ui/overlays";
import { Button, Input, Label } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { completeNewApplicationsExport, prepareNewApplicationsExport } from "./new-applications-actions";

type Download = Extract<Awaited<ReturnType<typeof prepareNewApplicationsExport>>, { status: "ready" }>;

export function NewApplicationsDownload() {
  const params = useSearchParams();
  const hiddenPromo = params.get("hide_promo") === "1" ? params.get("hidden_promo") ?? "" : "";
  return <FilteredApplicationsDownload key={hiddenPromo} hiddenPromo={hiddenPromo} />;
}

function FilteredApplicationsDownload({ hiddenPromo }: { hiddenPromo: string }) {
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [chooseStart, setChooseStart] = useState(false);
  const [startAt, setStartAt] = useState("");
  const [preview, setPreview] = useState<Download | null>(null);
  const [completed, setCompleted] = useState(false);
  const [showPromoCode, setShowPromoCode] = useState(false);

  function run(start?: string) {
    if (pending) return;
    startTransition(async () => {
      try {
        const file = await prepareNewApplicationsExport(start, hiddenPromo);
        if (file.status === "start_required") {
          if (start) toast("warning", "Toshkent vaqti bo‘yicha o‘tgan sana va vaqtni tanlang");
          setChooseStart(true);
          return;
        }
        if (file.status === "error") {
          toast("error", "Eksport xatosi", file.message);
          return;
        }
        setChooseStart(false);
        if (file.status === "empty") {
          toast("info", "Yangi arizalar yo‘q");
          return;
        }

        setCompleted(false);
        setPreview(file);
      } catch {
        toast("error", "Ro‘yxatni tayyorlab bo‘lmadi", "Qayta urinib ko‘ring.");
      }
    });
  }

  function copyAndReview() {
    if (!preview || pending) return;
    const file = preview;
    startTransition(async () => {
      try {
        // Copy first: clipboard failure must never advance the export marker.
        await navigator.clipboard.writeText(showPromoCode ? file.textWithPromo : file.text);
      } catch {
        toast("error", "Nusxalab bo‘lmadi", "Ariza holati o‘zgarmadi. Qayta urinib ko‘ring.");
        return;
      }
      if (completed) {
        toast("success", "Matn qayta nusxalandi");
        return;
      }
      try {
        const result = await completeNewApplicationsExport(file.receipt);
        if (result.status === "error") {
          toast("warning", "Matn nusxalandi, lekin status yangilanmadi", "Shu tugmani yana bosib qayta urinib ko‘ring.");
          return;
        }
        if (result.status === "superseded") {
          setPreview(null);
          toast("warning", "Arizalar holati o‘zgargan", "Matn nusxalandi, ammo status o‘zgarmadi. Yangi ro‘yxatni qayta oching.");
          return;
        }
        setCompleted(true);
        toast("success", `${file.count} ta ariza nusxalandi`, "Oxirgi ariza «Ko‘rilmoqda» holatiga o‘tkazildi.");
      } catch {
        toast("warning", "Matn nusxalandi, lekin statusni tasdiqlab bo‘lmadi", "Shu tugmani yana bosib qayta urinib ko‘ring.");
      }
    });
  }

  function submitStart(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(startAt);
  }

  return (
    <>
      <Button type="button" size="sm" onClick={() => run()} disabled={pending} aria-busy={pending}>
        <ClipboardList className="h-4 w-4" aria-hidden />
        {pending ? "Tayyorlanmoqda…" : "Yangi arizalarni ko‘rish"}
      </Button>

      <Modal open={chooseStart} onClose={() => { if (!pending) setChooseStart(false); }} title="Ro‘yxat boshlanishi">
        <form onSubmit={submitStart} className="space-y-4">
          <p className="text-sm text-ink-soft">
            Hozircha «Ko‘rilmoqda» ariza yo‘q. Ro‘yxat qaysi sana va vaqtdan boshlanishini belgilang.
          </p>
          <div>
            <Label htmlFor="new-applications-start">Boshlanish vaqti (Toshkent)</Label>
            <Input
              id="new-applications-start"
              type="datetime-local"
              value={startAt}
              onChange={(event) => setStartAt(event.target.value)}
              required
            />
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setChooseStart(false)}>
              Bekor qilish
            </Button>
            <Button type="submit" disabled={pending}>Ro‘yxatni ko‘rish</Button>
          </div>
        </form>
      </Modal>
      <Modal open={preview !== null} onClose={() => { if (!pending) setPreview(null); }} title="Yangi arizalar">
        {preview && <div className="space-y-4">
          <p className="text-xs text-ink-soft">{preview.count} ta ariza. {preview.duplicateCount > 0 && `${preview.duplicateCount} ta takroriy username chiqarildi. `}Faqat oynani ochish ariza holatini o‘zgartirmaydi.</p>
          <pre tabIndex={0} aria-label="Yangi arizalar matni" className="max-h-[45vh] select-text overflow-y-auto whitespace-pre-wrap break-words rounded-field border border-line bg-surface p-3 font-mono text-xs leading-6 text-ink">{showPromoCode ? preview.textWithPromo : preview.text}</pre>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-semibold text-ink"><input type="checkbox" checked={showPromoCode} disabled={pending} onChange={(event) => setShowPromoCode(event.target.checked)} className="h-4 w-4 accent-brand" /> Promo kodi bilan ko‘rsatish</label>
          {completed && <p role="status" className="flex items-center gap-2 text-xs font-semibold text-brand"><Check className="h-4 w-4" aria-hidden="true" /> Nusxalandi. Oxirgi ariza «Ko‘rilmoqda» holatida.</p>}
          <div className="flex flex-wrap justify-end gap-2">
            <Button type="button" variant="secondary" disabled={pending} onClick={() => setPreview(null)}>Yopish</Button>
            <Button type="button" disabled={pending} onClick={copyAndReview}>
              <Copy className="h-4 w-4" aria-hidden="true" />
              {pending ? "Bajarilmoqda…" : completed ? "Qayta nusxa olish" : "Nusxa olish va oxirgisini ko‘rilmoqda qilish"}
            </Button>
          </div>
        </div>}
      </Modal>
    </>
  );
}
