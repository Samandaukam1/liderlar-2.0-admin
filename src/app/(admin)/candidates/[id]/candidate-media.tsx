import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { Pagination } from "@/components/admin/pagination";
import { CandidateMediaPanel, type GalleryImage } from "./candidate-media-panel";

import { formatDate } from "@/lib/utils";

const PAGE_SIZE = 24;
export async function CandidateMedia({ candidateId, page, canUpload, canDelete }: {
  candidateId: string; page: number; canUpload: boolean; canDelete: boolean;
}) {
  const db = createSupabaseAdminClient();
  const { data, count, error } = await db.from("candidate_media")
    .select("id,bucket,path,file_name,size_bytes,created_at,alt_text", { count: "exact" })
    .eq("candidate_id", candidateId).in("bucket", ["candidate-gallery", "candidate-avatars"])
    .is("deleted_at", null)
    .order("created_at", { ascending: false }).order("id")
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const images: GalleryImage[] = (data ?? []).map((row) => ({ ...row,
    created_label: formatDate(row.created_at),
    url: db.storage.from(row.bucket).getPublicUrl(row.path).data.publicUrl,
  }));
  return <>
    <CandidateMediaPanel candidateId={candidateId} images={images} total={count ?? 0} error={Boolean(error)} canUpload={canUpload} canDelete={canDelete} />
    {!error && <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} />}
  </>;
}
