"use client";

import { useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { ChevronDown, ExternalLink, FileUp, PencilLine, Plus, Trash2, X } from "lucide-react";
import { Badge } from "@/components/admin/badges";
import { ConfirmDialog, Modal } from "@/components/ui/overlays";
import { Button, FormField, Input, Textarea } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import type { TrustChoice } from "@/lib/profile-editor/certificate-trust";
import type { Accent } from "@/lib/statuses";
import { formatDate } from "@/lib/utils";
import { addActivityCertificateAction, deleteActivityCertificateAction, updateActivityCertificateAction } from "./activity-certificate-actions";
import { EVIDENCE_ACCEPT, EVIDENCE_TYPE_ERROR, validEvidenceMeta } from "@/lib/profile-editor/evidence-rules";
import { prepareEvidenceImage } from "@/lib/candidates/evidence-image-client";
import { uploadCertificateEvidenceImage } from "@/lib/candidates/evidence-upload-client";
import { ActivityCertificateEvidence } from "./activity-certificate-evidence";

export interface ActivityCertificate {
  id: string;
  title: string;
  issuer: string | null;
  issued_on: string | null;
  expires_on: string | null;
  credential_number: string | null;
  credential_url: string | null;
  description?: string | null;
  evidence_url?: string | null;
  trust: TrustChoice | "pending_review";
  hasEvidence: boolean;
  evidenceMimeType?: string | null;
  updated_at: string;
}

const CERTIFICATE_STATUS: Record<ActivityCertificate["trust"], { label: string; accent: Accent }> = {
  pending_review: { label: "Tekshiruvda", accent: "amber" },
  user_entered: { label: "Foydalanuvchi kiritgan", accent: "brand" },
  verified: { label: "Tasdiqlangan", accent: "green" },
  rejected: { label: "Qaytarilgan", accent: "coral" },
};

export function ActivityCertificates({
  candidateId,
  canEdit,
  certificates,
}: {
  candidateId: string;
  canEdit: boolean;
  certificates: ActivityCertificate[];
}) {
  const router = useRouter();
  const { toast } = useToast();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<ActivityCertificate | null>(null);
  const [deleting, setDeleting] = useState<ActivityCertificate | null>(null);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [saveLabel, setSaveLabel] = useState("Saqlanmoqda…");
  const evidenceInput = useRef<HTMLInputElement>(null);
  const saving = useRef(false);

  function closeForm() {
    if (!pending) setOpen(false);
  }

  function saveCertificate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending || saving.current) return;
    saving.current = true;
    const formData = new FormData(event.currentTarget);
    setError(null);
    startTransition(async () => {
      let metadataSaved = false;
      try {
        const image = evidenceFile ? await prepareEvidenceImage(evidenceFile, setSaveLabel) : null;
        setSaveLabel("Sertifikat saqlanmoqda…");
        const result = editing
          ? await updateActivityCertificateAction(candidateId, editing.id, editing.updated_at, formData)
          : await addActivityCertificateAction(candidateId, formData);
        if (!result.ok) {
          setError(result.error ?? "Sertifikatni saqlab bo‘lmadi.");
          return;
        }
        metadataSaved = true;
        const certificateId = editing?.id ?? ("id" in result ? result.id : "");
        if (!certificateId) throw new Error("Sertifikat topilmadi.");
        const value = (name: string) => String(formData.get(name) ?? "") || null;
        // Keep the persisted ID/version so a failed evidence upload can be retried without creating a duplicate.
        setEditing({ id: certificateId, title: String(formData.get("title")), issuer: value("issuer"), issued_on: value("issued_on"), expires_on: value("expires_on"), credential_number: value("credential_number"), credential_url: value("credential_url"), description: value("description"), trust: "verified", hasEvidence: editing?.hasEvidence ?? false, updated_at: result.updatedAt });
        if (image) {
          setSaveLabel("Dalil yuklanmoqda…");
          await uploadCertificateEvidenceImage(candidateId, certificateId, image);
        }
        setEvidenceFile(null);
        setOpen(false);
        toast("success", editing ? "Sertifikat saqlandi" : "Sertifikat qo‘shildi");
        router.refresh();
      } catch (cause) {
        const message = cause instanceof Error ? cause.message : "Sertifikatni saqlab bo‘lmadi.";
        setError(metadataSaved ? `Sertifikat saqlandi, lekin dalil yuklanmadi. ${message} Qayta saqlab ko‘ring.` : message);
      } finally { saving.current = false; }
    });
  }

  function deleteCertificate() {
    if (!deleting || pending) return;
    startTransition(async () => {
      try {
        const result = await deleteActivityCertificateAction(candidateId, deleting.id, deleting.updated_at);
        if (!result.ok) {
          toast("error", "Sertifikat o‘chirilmadi", result.error);
          return;
        }
        setDeleting(null);
        toast("success", "Sertifikat o‘chirildi");
        router.refresh();
      } catch {
        toast("error", "Sertifikatni o‘chirib bo‘lmadi");
      }
    });
  }

  return (
    <section className="rounded-card border border-line bg-card p-5 shadow-card">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-bold text-ink">Sertifikatlar</h3>
        {canEdit && (
          <Button variant="ghost" size="sm" type="button" onClick={() => { setError(null); setEvidenceFile(null); setSaveLabel("Saqlanmoqda…"); setEditing(null); setOpen(true); }}>
            <Plus className="h-4 w-4" aria-hidden="true" /> Qo‘shish
          </Button>
        )}
      </div>

      {certificates.length === 0 ? (
        <p className="py-3 text-sm text-ink-soft">Hozircha sertifikat yo‘q</p>
      ) : (
        <ul className="space-y-3">
          {certificates.map((certificate) => {
            const status = CERTIFICATE_STATUS[certificate.trust];
            return (
              <li key={certificate.id} className="rounded-[14px] border border-line/70 p-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm font-bold text-ink">{certificate.title}</p>
                    {certificate.issuer && <p className="break-words text-xs text-ink-soft">{certificate.issuer}</p>}
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <Badge accent={status.accent}>{status.label}</Badge>
                  </div>
                </div>
                {(certificate.issued_on || certificate.expires_on || certificate.credential_number) && (
                  <dl className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    {certificate.issued_on && (
                      <div>
                        <dt className="text-ink-soft">Berilgan sana</dt>
                        <dd className="font-semibold text-ink">{formatDate(certificate.issued_on)}</dd>
                      </div>
                    )}
                    {certificate.expires_on && (
                      <div>
                        <dt className="text-ink-soft">Amal qilish muddati</dt>
                        <dd className="font-semibold text-ink">{formatDate(certificate.expires_on)}</dd>
                      </div>
                    )}
                    {certificate.credential_number && (
                      <div className="min-w-0">
                        <dt className="text-ink-soft">Sertifikat raqami</dt>
                        <dd className="break-words font-semibold text-ink">{certificate.credential_number}</dd>
                      </div>
                    )}
                  </dl>
                )}
                {certificate.description && (
                  <p className="mt-2 whitespace-pre-wrap break-words text-xs text-ink-soft">{certificate.description}</p>
                )}
                {certificate.credential_url && /^https?:\/\//i.test(certificate.credential_url) && (
                  <a
                    href={certificate.credential_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand hover:underline"
                  >
                    Tekshirish havolasi <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                )}
                {canEdit && (
                  <div className="mt-2">
                    <div className="flex flex-wrap gap-2">
                      <Button type="button" variant="primary" size="sm" onClick={() => {
                        setError(null);
                        setEvidenceFile(null);
                        setSaveLabel("Saqlanmoqda…");
                        setEditing(certificate);
                        setOpen(true);
                      }}><PencilLine className="h-3.5 w-3.5" aria-hidden="true" />Tahrirlash</Button>
                      <Button type="button" variant="danger" size="sm" onClick={() => setDeleting(certificate)}><Trash2 className="h-3.5 w-3.5" aria-hidden="true" />O‘chirish</Button>
                    </div>
                    <ActivityCertificateEvidence
                      candidateId={candidateId}
                      certificateId={certificate.id}
                      key={`${certificate.id}-${certificate.updated_at}`}
                      hasEvidence={certificate.hasEvidence}
                      evidenceMimeType={certificate.evidenceMimeType}
                      legacyEvidenceUrl={certificate.evidence_url}
                    />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {canEdit && (
        <Modal open={open} onClose={closeForm} title={editing ? "Sertifikatni tahrirlash" : "Sertifikat qo‘shish"}>
          <form key={editing?.id ?? "new"} onSubmit={saveCertificate} onInvalidCapture={event => { (event.target as HTMLElement).closest("details")?.setAttribute("open", ""); }} className="space-y-4">
            <fieldset disabled={pending} className="space-y-4">
              <FormField label="Sertifikat nomi" htmlFor="activity-certificate-title">
                <Input id="activity-certificate-title" name="title" defaultValue={editing?.title ?? ""} required minLength={2} maxLength={300} />
              </FormField>
              <div className="space-y-2">
                <label htmlFor="activity-certificate-evidence" className="block text-[11px] font-bold uppercase tracking-wide text-ink-soft">Dalil fayli</label>
                <input ref={evidenceInput} id="activity-certificate-evidence" type="file" accept={EVIDENCE_ACCEPT} className="sr-only" onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = "";
                  if (!file) return;
                  if (!validEvidenceMeta(file.type, file.size)) { setError(EVIDENCE_TYPE_ERROR); return; }
                  setError(null); setEvidenceFile(file);
                }} />
                <div className="flex items-center gap-2 rounded-[14px] border border-dashed border-brand/35 bg-brand/5 p-3">
                  <button type="button" onClick={() => evidenceInput.current?.click()} className="flex min-w-0 flex-1 items-center gap-3 rounded-lg text-left focus-visible:outline-2 focus-visible:outline-brand">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand/10 text-brand"><FileUp className="h-5 w-5" aria-hidden="true" /></span>
                    <span className="min-w-0"><span className="block truncate text-sm font-semibold text-ink">{evidenceFile?.name ?? "PDF yoki rasm tanlash"}</span><span className="mt-0.5 block text-[11px] text-ink-soft">PDF, JPG, PNG, WebP · 10 MB gacha</span></span>
                  </button>
                  {evidenceFile && <button type="button" onClick={() => setEvidenceFile(null)} aria-label="Tanlangan dalilni olib tashlash" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-ink-soft hover:bg-coral/10 hover:text-coral"><X className="h-4 w-4" aria-hidden="true" /></button>}
                </div>
                <p className="text-[11px] text-ink-soft">{editing?.hasEvidence ? "Yangi fayl tanlasangiz, mavjud dalil almashtiriladi." : "Dalil sertifikat bilan birga saqlanadi. PDF avtomatik rasmga aylanadi."}</p>
              </div>
              <details className="group rounded-[14px] border border-line bg-surface/40 p-3">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-semibold text-brand focus-visible:outline-2 focus-visible:outline-brand [&::-webkit-details-marker]:hidden">
                  <span>Ko‘proq<span className="mt-0.5 block text-[11px] font-normal text-ink-soft">Qo‘shimcha ma’lumotlar · ixtiyoriy</span></span>
                  <ChevronDown className="h-4 w-4 shrink-0 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
                </summary>
                <div className="mt-4 space-y-4 border-t border-line pt-4">
              <FormField label="Beruvchi tashkilot" htmlFor="activity-certificate-issuer">
                <Input id="activity-certificate-issuer" name="issuer" defaultValue={editing?.issuer ?? ""} maxLength={300} />
              </FormField>
              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Berilgan sana" htmlFor="activity-certificate-issued">
                  <Input id="activity-certificate-issued" name="issued_on" defaultValue={editing?.issued_on ?? ""} type="date" />
                </FormField>
                <FormField label="Amal qilish muddati" htmlFor="activity-certificate-expires">
                  <Input id="activity-certificate-expires" name="expires_on" defaultValue={editing?.expires_on ?? ""} type="date" />
                </FormField>
              </div>
              <FormField label="Sertifikat raqami" htmlFor="activity-certificate-number">
                <Input id="activity-certificate-number" name="credential_number" defaultValue={editing?.credential_number ?? ""} maxLength={160} />
              </FormField>
              <FormField label="Tekshirish havolasi" htmlFor="activity-certificate-url">
                <Input id="activity-certificate-url" name="credential_url" defaultValue={editing?.credential_url ?? ""} type="url" maxLength={1000} placeholder="https://" />
              </FormField>
              <FormField label="Izoh" htmlFor="activity-certificate-description">
                <Textarea id="activity-certificate-description" name="description" defaultValue={editing?.description ?? ""} maxLength={2000} rows={3} />
              </FormField>
                </div>
              </details>
            </fieldset>
            {editing && <p className="text-xs text-ink-soft">Admin saqlagan ma’lumot va dalil saytda avtomatik ko‘rinadi.</p>}
            {error && <p role="alert" className="text-xs font-semibold text-[#a33232]">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="secondary" disabled={pending} onClick={closeForm}>
                Bekor qilish
              </Button>
              <Button type="submit" disabled={pending}>
                {pending ? saveLabel : "Saqlash"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
      <ConfirmDialog
        open={canEdit && deleting !== null}
        onClose={() => { if (!pending) setDeleting(null); }}
        onConfirm={deleteCertificate}
        title="Sertifikatni o‘chirish"
        description={`“${deleting?.title ?? ""}” sertifikati va unga biriktirilgan dalil o‘chiriladi.`}
        confirmLabel="O‘chirish"
        loading={pending}
        danger
      />
    </section>
  );
}
