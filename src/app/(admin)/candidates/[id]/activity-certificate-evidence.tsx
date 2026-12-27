"use client";

import Image from "next/image";
import { CertificatePdfPreview } from "./certificate-pdf-preview";
import { prepareEvidenceImage } from "@/lib/candidates/evidence-image-client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, FileUp } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import {
  EVIDENCE_ACCEPT,
  EVIDENCE_TYPE_ERROR,
  validEvidenceMeta,
} from "@/lib/profile-editor/evidence-rules";
import { uploadCertificateEvidenceImage } from "@/lib/candidates/evidence-upload-client";

export function ActivityCertificateEvidence({
  candidateId,
  certificateId,
  hasEvidence,
  legacyEvidenceUrl,
  evidenceMimeType,
}: {
  candidateId: string;
  certificateId: string;
  hasEvidence: boolean;
  legacyEvidenceUrl?: string | null;
  evidenceMimeType?: string | null;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState("Dalil yuklanmoqda…");
  const [previewFailed, setPreviewFailed] = useState(false);
  const busyRef = useRef(false);
  const busy = uploading || refreshing;
  const legacyHref = legacyEvidenceUrl && /^https:\/\//i.test(legacyEvidenceUrl) ? legacyEvidenceUrl : null;
  const evidenceHref = hasEvidence
    ? `/api/profile/certificate-evidence/${certificateId}`
    : legacyHref;

  const imagePreview = hasEvidence && evidenceMimeType?.startsWith("image/")
    ? `/api/profile/certificate-evidence/${certificateId}?inline=1`
    : !hasEvidence && legacyHref && /\.(jpe?g|png|webp)(?:[?#]|$)/i.test(legacyHref) ? legacyHref : null;

  async function upload(file: File) {
    if (busy || busyRef.current) return;
    setError(null);
    if (!validEvidenceMeta(file.type, file.size)) {
      setError(EVIDENCE_TYPE_ERROR);
      return;
    }

    busyRef.current = true;
    setUploading(true);
    setProgress("Dalil tayyorlanmoqda…");
    try {
      const image = await prepareEvidenceImage(file, setProgress);
      setProgress("Rasm yuklanmoqda…");
      await uploadCertificateEvidenceImage(candidateId, certificateId, image);
      toast("success", "Dalil saqlandi");
      startRefresh(() => router.refresh());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Dalilni yuklab bo‘lmadi.");
    } finally {
      busyRef.current = false;
      setUploading(false);
    }
  }

  return (
    <div className="mt-2">
      {hasEvidence && evidenceMimeType === "application/pdf" && evidenceHref && <CertificatePdfPreview href={evidenceHref} />}
      {imagePreview && !previewFailed && <a href={imagePreview} target="_blank" rel="noopener noreferrer" className="mb-3 block w-full max-w-sm overflow-hidden rounded-xl border border-line bg-white focus-visible:outline-2 focus-visible:outline-brand" aria-label="Dalil rasmini kattalashtirish">
        <Image src={imagePreview} alt="Sertifikat dalili" width={640} height={450} unoptimized loading="lazy" className="h-44 w-full object-contain p-2" onError={() => setPreviewFailed(true)} />
      </a>}
      {imagePreview && previewFailed && <p className="mb-2 text-xs text-ink-soft">Dalil rasmi yuklanmadi. “Dalilni ochish” orqali ko‘ring.</p>}
      <input
        ref={inputRef}
        type="file"
        accept={EVIDENCE_ACCEPT}
        className="hidden"
        disabled={busy}
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void upload(file);
        }}
      />
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-semibold text-brand">
        {evidenceHref && (
          <a
            href={evidenceHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
          >
            Dalilni ochish <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
        <button
          type="button"
          disabled={busy}
          aria-busy={busy}
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-1 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
        >
          <FileUp className="h-3.5 w-3.5" aria-hidden="true" />
          {busy ? progress : evidenceHref ? "Dalilni almashtirish" : "Dalil yuklash (PDF yoki rasm)"}
        </button>
      </div>
      <p className="mt-1 text-[11px] text-ink-soft">PDF → rasm (1–10 sahifa); JPG, PNG, WebP · 10 MB gacha</p>
      {error && <p role="alert" className="mt-1 text-xs font-semibold text-[#a33232]">{error}</p>}
    </div>
  );
}
