"use client";

import { useId, useRef, useState } from "react";
import { ImagePlus, LoaderCircle, Trash2 } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { BRAND_IMAGE_KINDS, MAX_UPLOAD_BYTES, type ImageKind } from "@/lib/encyclopedia/image-rules";
import { formatBytes } from "@/lib/utils";

/** Rasm tanlash -> server qayta kodlaydi -> URL. Tashqi manzil qo'lda kiritilmaydi. */
export function ImageField({ slug, kind, value, onChange, label, disabled, dark = false }: { slug: string; kind: ImageKind; value: string | null; onChange: (url: string | null) => void; label?: string; disabled?: boolean; dark?: boolean }) {
  const rule = BRAND_IMAGE_KINDS[kind];
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const { toast } = useToast();

  async function upload(file: File | undefined) {
    if (input.current) input.current.value = "";
    if (!file) return;
    if (file.size > MAX_UPLOAD_BYTES) { toast("error", "Fayl katta", `${formatBytes(file.size)}. Ko‘pi bilan 4 MB bo‘lsin.`); return; }
    setBusy(true);
    try {
      const body = new FormData();
      body.set("slug", slug); body.set("kind", kind); body.set("file", file);
      const response = await fetch("/api/encyclopedia/upload", { method: "POST", body });
      const result = (await response.json().catch(() => null)) as { url?: string; error?: string } | null;
      if (!response.ok || !result?.url) throw new Error(result?.error ?? "Rasm yuklanmadi");
      onChange(result.url);
    } catch (error) {
      toast("error", "Rasm yuklanmadi", error instanceof Error ? error.message : undefined);
    } finally { setBusy(false); }
  }

  return (
    <div>
      <p className="mb-1.5 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">{label ?? rule.label}</p>
      <div className="flex items-center gap-3 rounded-[16px] border border-line p-2.5">
        <span className={`flex h-16 w-24 shrink-0 items-center justify-center overflow-hidden rounded-[12px] border border-line ${dark ? "bg-[#0b1522]" : "bg-surface"}`}>
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element -- storage URL
            <img src={value} alt="" className={`h-full w-full ${rule.fit === "cover" || kind === "banner" ? "object-cover" : "object-contain p-1.5"}`} />
          ) : <ImagePlus className="h-5 w-5 text-ink-soft/50" />}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor={id} className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-[10px] border border-line bg-card px-3 text-xs font-bold text-ink transition focus-within:outline-2 focus-within:outline-brand hover:border-brand/50 ${disabled || busy ? "pointer-events-none opacity-50" : ""}`}>
              {busy ? <LoaderCircle className="h-3.5 w-3.5 animate-spin" /> : null}{busy ? "Yuklanmoqda…" : value ? "Almashtirish" : "Rasm tanlash"}
              <input ref={input} id={id} type="file" accept="image/png,image/jpeg,image/webp" disabled={disabled || busy} onChange={(e) => upload(e.target.files?.[0])} className="sr-only" />
            </label>
            {value && !disabled ? <button type="button" onClick={() => onChange(null)} aria-label={`${label ?? rule.label}: olib tashlash`} className="rounded-[10px] p-2 text-ink-soft transition hover:bg-coral/10 hover:text-[#c43d3d]"><Trash2 className="h-4 w-4" /></button> : null}
          </div>
          <p className="mt-1 text-xs text-ink-soft">{rule.hint}</p>
        </div>
      </div>
    </div>
  );
}
