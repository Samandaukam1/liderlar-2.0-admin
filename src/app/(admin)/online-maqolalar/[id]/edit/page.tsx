import { resolvePublicWebUrl } from "@/lib/post-studio/site-origin";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/admin/page-header";
import { hasPermission } from "@/lib/permissions";
import { requirePermission } from "@/lib/auth";
import { isUuid } from "@/lib/profile-editor/evidence-rules";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MemberArticleEditForm } from "./member-article-edit-form";

/** Tahrirlash ruxsatini tekshiradi va forma uchun maqolaning joriy versiyasini yuklaydi. */
export default async function MemberArticleEditPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requirePermission("articles.edit");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const { data, error } = await createSupabaseAdminClient().from("member_articles")
    .select("id, candidate_id, title, subtitle, excerpt, content, hero_url, state, updated_at, slug")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("Maqola ma’lumotlarini o‘qib bo‘lmadi.");
  if (!data) notFound();
  const { data: candidate, error: candidateError } = await createSupabaseAdminClient().from("candidates")
    .select("full_name,avatar_url,short_bio").eq("id", data.candidate_id).maybeSingle();
  if (candidateError) throw new Error("Nomzod ma’lumotlarini o‘qib bo‘lmadi.");

  const publicSiteUrl = await resolvePublicWebUrl();
  return (
    <>
      <PageHeader title="Online maqolani tahrirlash" description={candidate ? `Muallif: ${candidate.full_name}` : undefined} breadcrumbs={[
        { label: "Nomzod maqolalari", href: `/candidates/${data.candidate_id}?tab=articles` },
        { label: data.title },
      ]} />
      <MemberArticleEditForm candidateName={candidate?.full_name} publicSiteUrl={publicSiteUrl} candidateAvatarUrl={candidate?.avatar_url} candidateBio={candidate?.short_bio} key={data.updated_at} article={data} canSubmit={hasPermission(ctx.roles, "articles.submit")} />
    </>
  );
}
