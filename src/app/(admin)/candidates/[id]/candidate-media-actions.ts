"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { refreshPublicProfiles } from "@/lib/public-profile-refresh";
import { logAudit } from "@/lib/audit";

export async function removeCandidateGalleryImage(candidateId: string, mediaId: string) {
  const ctx = await requirePermission("candidates.edit");
  await requirePermission("media.delete");
  if (!z.uuid().safeParse(candidateId).success || !z.uuid().safeParse(mediaId).success) {
    return { ok: false, error: "Noto‘g‘ri so‘rov" };
  }
  const db = createSupabaseAdminClient();
  const [{ data: asset, error: assetError }, { data: candidate, error: candidateError }] = await Promise.all([
    db.from("candidate_media").select("id,bucket,path,file_name").eq("id", mediaId)
      .eq("candidate_id", candidateId).in("bucket", ["candidate-gallery", "candidate-avatars"])
      .is("deleted_at", null).maybeSingle(),
    db.from("candidates").select("avatar_url").eq("id", candidateId).maybeSingle(),
  ]);
  if (assetError || candidateError) return { ok: false, error: "Rasmni tekshirib bo‘lmadi" };
  if (!asset || !candidate) return { ok: false, error: "Bu nomzodning galereyasida rasm topilmadi" };
  const url = db.storage.from(asset.bucket).getPublicUrl(asset.path).data.publicUrl;
  const cleanUrl = (value: string) => { try { return decodeURIComponent(value.split(/[?#]/)[0]); } catch { return value.split(/[?#]/)[0]; } };
  if (candidate.avatar_url && cleanUrl(candidate.avatar_url) === cleanUrl(url)) {
    return { ok: false, error: "Bu asosiy profil rasmi. Avval Profil bo‘limida boshqa rasm tanlang." };
  }
  // Removing the library entry keeps shared file URLs intact (e.g. article banners).
  const { data, error } = await db.from("candidate_media")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", mediaId).eq("candidate_id", candidateId)
    .in("bucket", ["candidate-gallery", "candidate-avatars"]).is("deleted_at", null)
    .select("id,file_name").maybeSingle();
  if (error) return { ok: false, error: "Rasmni o‘chirib bo‘lmadi" };
  if (!data) return { ok: false, error: "Bu nomzodning galereyasida rasm topilmadi" };
  // Public profile cache keys include candidates.updated_at. Related media edits
  // must advance that key as well, including when the refresh webhook is delayed.
  const { error: refreshError } = await db.from("candidates")
    .update({ updated_at: new Date().toISOString() }).eq("id", candidateId);
  revalidatePath(`/candidates/${candidateId}`);
  revalidatePath("/media");
  refreshPublicProfiles([candidateId]);
  if (refreshError) return { ok: false, error: "Rasm galereyadan olindi, lekin sayt keshi yangilanmadi. Sahifani yangilab tekshiring." };
  await logAudit({ actorId: ctx.userId, action: "media.delete", entityType: "media", entityId: mediaId,
    oldValue: { candidate_id: candidateId, file_name: data.file_name, bucket: asset.bucket }, severity: "warning" });
  return { ok: true };
}
