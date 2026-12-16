"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import { ImagePlus, LoaderCircle } from "lucide-react";
import { uploadToBucket } from "@/lib/upload-client";
import { validateUpload } from "@/lib/upload-rules";
import type { ArticleImage } from "@/lib/articles/media-document";

export function ArticleImages({ images = [], onChange, candidateId, disabled = false, canUpload = true, onBusy }: {
  images?: ArticleImage[]; onChange: (images: ArticleImage[]) => void; candidateId: string;
  disabled?: boolean; canUpload?: boolean; onBusy?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  if (!images.length) return null;
  async function upload(id: string, file?: File) {
    if (!file || !candidateId || lock.current) return;
    const check = validateUpload("candidate-gallery", file.type, file.size);
    if ("error" in check) { setError(check.error); return; }
    lock.current = true; setBusy(id); onBusy?.(true); setError(null);
    try {
      const bitmap = await createImageBitmap(file);
      const valid = bitmap.width <= 12000 && bitmap.height <= 12000 && bitmap.width * bitmap.height <= 40_000_000; bitmap.close();
      if (!valid) throw new Error("Rasm o‘lchami juda katta.");
      const url = await uploadToBucket(file, "candidate-gallery", candidateId);
      onChange(images.map(image => image.id === id ? { ...image, url } : image));
    } catch (error) { setError(error instanceof Error ? error.message : "Rasm yuklanmadi."); }
    finally { lock.current = false; setBusy(null); onBusy?.(false); }
  }
  return <section aria-label="Maqola ichidagi rasmlar" className="space-y-3 rounded-xl border border-line bg-surface p-4">
    <h3 className="text-sm font-bold">Maqola ichidagi rasmlar · {images.filter(image => image.url).length}/{images.length}</h3>
    <p className="text-xs leading-5 text-ink-soft">Har bir joyga DOCX’dagi mos rasmni yuklang. Ichki rasmlar qirqilmaydi, asl nisbatida chiqadi. JPG, PNG yoki WebP · 8 MB gacha.</p>
    {images.map(image => <div key={image.id} className="space-y-2 rounded-xl border border-line bg-card p-3">
      <p className="text-sm font-semibold">{image.id}-rasm {image.url ? "✓" : "— yuklang"}</p>
      {(image.caption || image.alt) && <p className="break-words text-xs text-ink-soft">{image.caption || image.alt}</p>}
      {image.url && <Image src={image.url} alt={image.alt} width={800} height={600} unoptimized className="max-h-52 w-full rounded-lg object-contain" />}
      <label className={`inline-flex items-center gap-2 rounded-lg border border-line px-3 py-2 text-xs font-bold text-brand ${disabled || busy || !canUpload || !candidateId ? "opacity-50" : "cursor-pointer"}`}>
        {busy === image.id ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}{image.url ? "Rasmni almashtirish" : "Rasm yuklash"}
        <input type="file" className="sr-only" aria-label={`${image.id}-rasmni yuklash`} accept="image/jpeg,image/png,image/webp" disabled={disabled || !!busy || !canUpload || !candidateId} onChange={event => { const file = event.target.files?.[0]; event.target.value = ""; void upload(image.id, file); }} />
      </label>
    </div>)}
    {!candidateId && <p className="text-xs text-ink-soft">Muallifni tanlagach, ko‘rish bosqichida rasmlarni yuklang.</p>}
    {!canUpload && candidateId && <p className="text-xs text-coral">Rasm yuklash uchun media.upload vakolati kerak.</p>}
    {error && <p role="alert" className="text-sm text-coral">{error}</p>}
  </section>;
}
