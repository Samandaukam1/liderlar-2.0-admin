import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { EVIDENCE_BUCKET } from "@/lib/profile-editor/evidence-rules";

type EvidenceRequest =
  | { step: "sign"; mimeType: string; size: number }
  | { step: "confirm"; receipt: string };

type EvidenceReply = {
  ok?: boolean;
  error?: string;
  path?: string;
  token?: string;
  receipt?: string;
};

async function postEvidence(endpoint: string, body: EvidenceRequest) {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const reply = await response.json().catch(() => null) as EvidenceReply | null;
  if (!response.ok || !reply?.ok) {
    throw new Error(reply?.error || "Dalilni yuklab bo‘lmadi.");
  }
  return reply;
}

/** Upload an already prepared image, using the same signed/confirmed flow everywhere. */
export async function uploadCertificateEvidenceImage(candidateId: string, certificateId: string, image: File) {
  const endpoint = `/api/admin/candidates/${candidateId}/certificates/${certificateId}/evidence`;
  const { path, token, receipt } = await postEvidence(endpoint, { step: "sign", mimeType: image.type, size: image.size });
  if (!path || !token || !receipt) throw new Error("Dalil uchun yuklash havolasi olinmadi.");
  const storage = createSupabaseBrowserClient().storage.from(EVIDENCE_BUCKET);
  const { error } = await storage.uploadToSignedUrl(path, token, image, { contentType: image.type, cacheControl: "0" });
  if (error) throw new Error("Faylni yuklab bo‘lmadi. Qayta urinib ko‘ring.");
  await postEvidence(endpoint, { step: "confirm", receipt });
}
