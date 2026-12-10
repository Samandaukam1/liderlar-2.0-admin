"use client";

import { useRef } from "react";
import { ImagePlus, LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/primitives";

export function BannerUpload({ onSelect, disabled = false, busy = false, filename }: {
  onSelect: (file: File | undefined) => void; disabled?: boolean; busy?: boolean; filename?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  return <div className="rounded-xl border border-dashed border-line-strong bg-surface p-4 text-ink">
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand"><ImagePlus className="h-5 w-5" aria-hidden="true" /></span>
      <div className="min-w-0 flex-1"><p className="text-sm font-bold">Maqola banneri</p><p className="mt-1 text-xs text-ink-soft">16:9 · JPG, PNG, WebP · 8 MB gacha</p></div>
      <Button type="button" variant="secondary" disabled={disabled || busy} onClick={() => input.current?.click()}>{busy ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}{busy ? "Tayyorlanmoqda…" : filename ? "Rasmni almashtirish" : "Rasm tanlash"}</Button>
    </div>
    <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" disabled={disabled || busy} aria-label="Maqola bannerini tanlash" className="hidden" onChange={event => { onSelect(event.target.files?.[0]); event.target.value = ""; }} />
    {filename && <p className="mt-3 break-all text-xs text-ink-soft">{filename}</p>}
  </div>;
}
