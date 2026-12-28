"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Award,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RefreshCw,
  ShieldAlert,
} from "lucide-react";
import { Button, Card } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { checkCandidatePublicationAction, setCandidateStatusAction } from "@/lib/actions/candidates";
import type { CertificateTargetResolution } from "@/lib/certificates/target-url";

type GenerationState = "idle" | "loading" | "success" | "error";

export function CertificatePanel({
  candidateId,
  fullName,
  canPublish,
  target,
}: {
  candidateId: string;
  fullName: string;
  canPublish: boolean;
  target: CertificateTargetResolution;
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [state, setState] = useState<GenerationState>("idle");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [progressMessage, setProgressMessage] = useState("");
  const [pdfBlobUrl, setPdfBlobUrl] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const blobUrlRef = useRef<string | null>(null);

  const [publishPending, startPublishTransition] = useTransition();
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [publishWarnings, setPublishWarnings] = useState<string[]>([]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
    };
  }, []);

  async function generate() {
    if (state === "loading") return; // guards against duplicate clicks
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let progressTimer: ReturnType<typeof setInterval> | null = null;

    setState("loading");
    setErrorMessage(null);
    setProgress(1);
    setProgressMessage("Nomzod ma’lumotlari tekshirilib, sertifikat tayyorlanmoqda…");
    progressTimer = setInterval(() => {
      setProgress((current) => Math.min(72, current + Math.max(1, Math.ceil((72 - current) * 0.045))));
    }, 300);

    try {
      const res = await fetch(`/api/admin/candidates/${candidateId}/certificate`, {
        signal: controller.signal,
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Sertifikat generatsiya qilinmadi.");
      }
      if (progressTimer) clearInterval(progressTimer);
      progressTimer = null;
      setProgressMessage("Sertifikat tayyor. PDF internet orqali yuklab olinmoqda…");
      const totalBytes = Number(res.headers.get("content-length"));
      const reader = res.body?.getReader();
      let blob: Blob;
      if (reader) {
        const chunks: ArrayBuffer[] = [];
        let receivedBytes = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(new Uint8Array(value).buffer);
          receivedBytes += value.byteLength;
          if (totalBytes > 0) {
            setProgress(72 + Math.min(27, Math.floor((receivedBytes / totalBytes) * 27)));
          }
        }
        blob = new Blob(chunks, { type: res.headers.get("content-type") ?? "application/pdf" });
      } else {
        blob = await res.blob();
        setProgress(99);
      }
      if (blobUrlRef.current) URL.revokeObjectURL(blobUrlRef.current);
      const url = URL.createObjectURL(blob);
      blobUrlRef.current = url;
      setPdfBlobUrl(url);
      setProgress(100);
      setProgressMessage("Tayyor! Sertifikatni ko‘rishingiz yoki PDF qilib yuklab olishingiz mumkin.");
      setState("success");
    } catch (err) {
      if (controller.signal.aborted) return;
      const message = err instanceof Error ? err.message : "Sertifikat generatsiya qilinmadi.";
      setErrorMessage(message);
      setState("error");
      toast("error", "Sertifikat xatosi", message);
    } finally {
      if (progressTimer) clearInterval(progressTimer);
    }
  }

  function downloadPdf() {
    if (!pdfBlobUrl) return;
    const a = document.createElement("a");
    a.href = pdfBlobUrl;
    a.download = `${fullName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}-liderlar-sertifikati.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  function preflightPublish() {
    startPublishTransition(async () => {
      const result = await checkCandidatePublicationAction(candidateId);
      if (!result.ok) {
        toast("error", "Profil nashrga tayyor emas", result.error);
        return;
      }
      setPublishWarnings(result.warnings ?? []);
      setConfirmPublish(true);
    });
  }

  function publish() {
    setConfirmPublish(false);
    startPublishTransition(async () => {
      const res = await setCandidateStatusAction(candidateId, "published");
      if (res.ok) {
        toast("success", "Profil nashr etildi", "Sertifikat QR kodi endi tayyor.");
        // Re-runs the server component, which re-resolves the QR target —
        // the block above clears and the generate button unlocks on its own.
        router.refresh();
      } else {
        toast("error", "Xatolik", res.error);
      }
    });
  }

  const blocked = !target.ok;
  const buttonLabel =
    target.ok && target.source === "article"
      ? "Sertifikatni PDF shaklida yuklab olish"
      : "Sertifikatni yaratish";

  return (
    <section>
      <Card className="p-6">
        <div className="mb-5 flex items-center gap-2">
          <Award className="h-5 w-5 text-brand" />
          <h3 className="text-sm font-bold uppercase tracking-wide text-ink">Sertifikat</h3>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1fr_1.4fr]">
          <div className="space-y-4">
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-ink-soft">Nomzod ismi</dt>
                <dd className="font-semibold text-ink">{fullName}</dd>
              </div>
              <div className="flex justify-between gap-3">
                <dt className="shrink-0 text-ink-soft">QR manzili</dt>
                <dd className="min-w-0 truncate text-right font-mono text-xs text-ink">
                  {target.ok ? target.url : "—"}
                </dd>
              </div>
            </dl>

            {target.ok && (
              <a
                href={target.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:underline"
              >
                <ExternalLink className="h-3.5 w-3.5" /> QR manzilini ochib tekshirish
              </a>
            )}

            {!target.ok && target.reason === "not-published" && (
              <div className="flex items-start gap-2 rounded-[12px] border border-coral/30 bg-coral/10 p-3.5 text-xs text-ink">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-coral" />
                <div className="space-y-2">
                  <p>
                    Sertifikat QR kodi uchun nomzodning public maqolasi yoki profili avval nashr
                    qilinishi kerak.
                  </p>
                  {canPublish && (
                    <Button
                      variant="success"
                      size="sm"
                      disabled={publishPending}
                      onClick={preflightPublish}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {publishPending ? "Tekshirilmoqda…" : "Profilni hozir nashr etish"}
                    </Button>
                  )}
                </div>
              </div>
            )}

            {!target.ok && target.reason === "missing-slug" && (
              <div className="flex items-start gap-2 rounded-[12px] border border-coral/30 bg-coral/10 p-3.5 text-xs text-ink">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-coral" />
                <div className="space-y-2">
                  <p>
                    Nomzod nashr qilingan, lekin profilida <b>slug</b> maydoni bo&apos;sh — QR
                    havolasi shu maydonsiz yaratilmaydi.
                  </p>
                  <Link
                    href={`/candidates/${candidateId}?tab=profile`}
                    className="inline-flex items-center gap-1.5 rounded-[10px] bg-ink px-3 py-1.5 text-xs font-bold text-white hover:opacity-90"
                  >
                    Profilni tahrirlab slug kiritish
                  </Link>
                </div>
              </div>
            )}

            {!target.ok && target.reason === "query-failed" && (
              <div className="flex items-start gap-2 rounded-[12px] border border-coral/30 bg-coral/10 p-3.5 text-xs text-ink">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-coral" />
                <div className="space-y-2">
                  <p>Sertifikat manzilini aniqlashda xatolik: {target.message}</p>
                  <Button variant="secondary" size="sm" onClick={() => router.refresh()}>
                    <RefreshCw className="h-3.5 w-3.5" /> Qayta tekshirish
                  </Button>
                </div>
              </div>
            )}

            {errorMessage && (
              <div className="flex items-start gap-2 rounded-[12px] border border-coral/30 bg-coral/10 p-3.5 text-xs text-ink">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-coral" />
                <p>{errorMessage}</p>
              </div>
            )}

            {(state === "loading" || state === "success") && (
              <div className="space-y-2" aria-live="polite">
                <div className="flex items-center justify-between gap-3 text-xs">
                  <p className="text-ink-soft">{progressMessage}</p>
                  <span className="shrink-0 font-bold tabular-nums text-ink">{progress}%</span>
                </div>
                <div
                  role="progressbar"
                  aria-label="Sertifikat tayyorlanish jarayoni"
                  aria-valuemin={1}
                  aria-valuemax={100}
                  aria-valuenow={progress}
                  className="h-2 overflow-hidden rounded-full bg-line"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ease-out ${state === "success" ? "bg-green-500" : "bg-brand"}`}
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              <Button
                variant="ai"
                size="lg"
                className="w-full justify-center sm:w-auto"
                disabled={blocked || state === "loading"}
                onClick={() => void generate()}
              >
                {state === "loading" ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : state === "success" ? (
                  <RefreshCw className="h-4 w-4" />
                ) : (
                  <Award className="h-4 w-4" />
                )}
                {state === "loading"
                  ? "Sertifikat tayyorlanmoqda…"
                  : state === "success"
                    ? "Qayta generatsiya qilish"
                    : buttonLabel}
              </Button>

              {state === "success" && pdfBlobUrl && (
                <Button variant="secondary" size="lg" onClick={downloadPdf}>
                  <Download className="h-4 w-4" /> PDF yuklab olish
                </Button>
              )}
            </div>
          </div>

          <div className="min-h-[16rem] overflow-hidden rounded-[14px] border border-line bg-surface">
            {pdfBlobUrl ? (
              <iframe
                title={`${fullName} — sertifikat preview`}
                src={pdfBlobUrl}
                className="h-full min-h-[16rem] w-full"
              />
            ) : (
              <div className="flex h-full min-h-[16rem] flex-col items-center justify-center gap-2 p-6 text-center text-xs text-ink-soft">
                <Award className="h-8 w-8 text-line-strong" />
                <p>Sertifikat preview generatsiyadan keyin shu yerda ko&apos;rinadi.</p>
              </div>
            )}
          </div>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmPublish}
        onClose={() => setConfirmPublish(false)}
        onConfirm={publish}
        title="Profilni nashr etish"
        description={`Profil liderlar.uz saytida ommaga ko‘rinadi va 30 kunlik yangilanish sikli boshlanadi.${publishWarnings.length ? ` Ogohlantirish: ${publishWarnings.join(" · ")}.` : ""}`}
        confirmLabel="Nashr etish"
      />
    </section>
  );
}
