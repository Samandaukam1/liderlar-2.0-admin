"use client";

import Image from "next/image";
import { useRef, useState, useTransition, type ChangeEvent } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Images, Loader2, Trash2, ZoomIn } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { Modal } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { uploadToBucket } from "@/lib/upload-client";
import { validateUpload } from "@/lib/upload-rules";
import { formatBytes } from "@/lib/utils";
import { removeCandidateGalleryImage } from "./candidate-media-actions";

export interface GalleryImage {
  id: string; url: string; file_name: string; size_bytes: number | null; created_at: string; created_label: string; alt_text: string | null;
}

export function CandidateMediaPanel({ candidateId, images, total, error, canUpload, canDelete }: {
  candidateId: string; images: GalleryImage[]; total: number; error: boolean; canUpload: boolean; canDelete: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState("");
  const [pending, startTransition] = useTransition();
  const [preview, setPreview] = useState<GalleryImage | null>(null);
  const [deleting, setDeleting] = useState<GalleryImage | null>(null);

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!files.length || busy.current) return;
    if (files.length > 20) { toast("error", "Bir martada 20 tagacha rasm tanlang"); return; }
    for (const file of files) {
      const check = validateUpload("candidate-gallery", file.type, file.size);
      if ("error" in check) { toast("error", file.name, check.error); return; }
    }
    busy.current = true;
    setUploading(true);
    let completed = 0;
    try {
      for (const file of files) {
        setProgress(`${completed + 1} / ${files.length}`);
        await uploadToBucket(file, "candidate-gallery", candidateId);
        completed++;
      }
      toast("success", `${completed} ta rasm qo‘shildi`);
    } catch (err) {
      toast("error", `${completed} ta rasm qo‘shildi, yuklash yakunlanmadi`, err instanceof Error ? err.message : "Qayta urinib ko‘ring");
    } finally {
      busy.current = false;
      setUploading(false);
      router.refresh();
    }
  }

  function remove() {
    if (!deleting) return;
    const target = deleting;
    startTransition(async () => {
      try {
        const result = await removeCandidateGalleryImage(candidateId, target.id);
        if (!result.ok) { toast("error", "Xatolik", result.error); return; }
        setDeleting(null);
        setPreview(null);
        toast("success", "Rasm galereyadan o‘chirildi");
        router.refresh();
      } catch { toast("error", "Rasmni o‘chirib bo‘lmadi. Qayta urinib ko‘ring."); }
    });
  }

  return (
    <section className="rounded-card border border-line bg-card p-4 shadow-card sm:p-5">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="flex items-center gap-2 text-base font-bold text-ink"><Images className="h-5 w-5 text-brand" aria-hidden="true" /> Nomzod galereyasi <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs text-brand">{error ? "—" : total}</span></h2><p className="mt-1 text-xs text-ink-soft">Shu nomzodga tegishli galereya rasmlari. Rasm ustiga bosib kattalashtiring.</p></div>
        {canUpload && <><input ref={input} type="file" multiple accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-label="Galereya rasmlarini tanlash" onChange={(event) => void upload(event)} disabled={uploading || pending} /><Button type="button" size="sm" disabled={uploading || pending} onClick={() => input.current?.click()}>{uploading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ImagePlus className="h-4 w-4" aria-hidden="true" />}{uploading ? `Yuklanmoqda… ${progress}` : "Rasm qo‘shish"}</Button><span className="sr-only" role="status">{uploading ? `Yuklanmoqda ${progress}` : ""}</span></>}
      </div>
      {error ? <p role="alert" className="py-6 text-sm text-coral">Rasmlarni yuklab bo‘lmadi. Sahifani yangilang.</p> : !images.length ? <div className="flex flex-col items-center gap-3 rounded-[16px] border border-dashed border-line py-12 text-ink-soft"><Images className="h-9 w-9" aria-hidden="true" /><p className="text-sm">Hozircha galereyada rasm yo‘q</p></div> : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {images.map((image) => <li key={image.id} className="min-w-0 overflow-hidden rounded-[16px] border border-line bg-surface/40">
            <button type="button" onClick={() => setPreview(image)} aria-label={`${image.file_name} — kattalashtirish`} className="group relative block aspect-square w-full overflow-hidden bg-surface focus-visible:outline-2 focus-visible:outline-brand"><Image src={image.url} alt={image.alt_text ?? image.file_name} width={320} height={320} unoptimized loading="lazy" className="h-full w-full object-cover transition duration-200 group-hover:scale-105" /><span className="absolute bottom-2 right-2 rounded-full bg-card/90 p-1.5 text-brand"><ZoomIn className="h-4 w-4" aria-hidden="true" /></span></button>
            <div className="p-3"><p title={image.file_name} className="truncate text-xs font-bold text-ink">{image.file_name}</p><p className="mt-1 text-[11px] text-ink-soft">{formatBytes(image.size_bytes)} · {image.created_label}</p>{canDelete && <Button type="button" variant="ghost" size="sm" className="mt-2 !text-coral" disabled={pending || uploading} onClick={() => setDeleting(image)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" /> O‘chirish</Button>}</div>
          </li>)}
        </ul>
      )}
      {canUpload && <p className="mt-4 text-xs text-ink-soft">JPG, PNG yoki WebP · har biri 8 MB gacha · bir martada 20 tagacha rasm</p>}
      <Modal open={Boolean(preview)} onClose={() => setPreview(null)} title={preview?.file_name ?? "Rasm"} wide>
        {preview && <Image src={preview.url} alt={preview.alt_text ?? preview.file_name} width={1200} height={900} unoptimized className="max-h-[70vh] w-full rounded-xl object-contain" />}
      </Modal>
      <Modal open={Boolean(deleting)} onClose={() => { if (!pending) setDeleting(null); }} title="Rasmni galereyadan o‘chirish">
        {deleting && <div className="space-y-4"><Image src={deleting.url} alt={deleting.file_name} width={400} height={300} unoptimized className="max-h-56 w-full rounded-xl object-contain" /><p className="break-words text-sm text-ink">“{deleting.file_name}” galereyadan o‘chirilsinmi? Saytdagi nomzod galereyasidan ham olib tashlanadi.</p><div className="flex justify-end gap-2"><Button type="button" variant="secondary" disabled={pending} onClick={() => setDeleting(null)}>Bekor qilish</Button><Button type="button" disabled={pending} onClick={remove} className="!bg-coral !text-white"><Trash2 className="h-4 w-4" aria-hidden="true" />{pending ? "O‘chirilmoqda…" : "Ha, o‘chirish"}</Button></div></div>}
      </Modal>
    </section>
  );
}
