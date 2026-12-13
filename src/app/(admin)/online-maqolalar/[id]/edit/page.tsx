import { getOnlineArticlePrompt } from "@/lib/articles/import-prompt";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/admin/page-header";
import { hasPermission } from "@/lib/permissions";
import { requirePermission } from "@/lib/auth";
import { isUuid } from "@/lib/profile-editor/evidence-rules";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { OnlineArticleEditWizard } from "../../edit-wizard";

/** Tahrirlash ruxsatini tekshiradi va forma uchun maqolaning joriy versiyasini yuklaydi. */
export default async function MemberArticleEditPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ fromCandidate?: string | string[] }> }) {
  const ctx = await requirePermission("articles.edit");
  const articlePrompt = await getOnlineArticlePrompt();
  const { id } = await params;
  const { fromCandidate } = await searchParams;
  const returnTo = typeof fromCandidate === "string" && isUuid(fromCandidate) ? `/candidates/${fromCandidate}?tab=articles` : "/online-maqolalar/nashrda";
  if (!isUuid(id)) notFound();
  const { data, error } = await createSupabaseAdminClient().from("member_articles")
    .select("id, candidate_id, title, subtitle, excerpt, content, hero_url, state, updated_at, slug")
    .eq("id", id).maybeSingle();
  if (error) throw new Error("Maqola ma’lumotlarini o‘qib bo‘lmadi.");
  if (!data) notFound();
  const { data: candidate, error: candidateError } = await createSupabaseAdminClient().from("candidates")
    .select("id,full_name,avatar_url,slug").eq("id", data.candidate_id).maybeSingle();
  if (candidateError) throw new Error("Nomzod ma’lumotlarini o‘qib bo‘lmadi.");

  if (!candidate) notFound();
  const { data: revision } = data.excerpt === null ? await createSupabaseAdminClient().from("member_article_revisions").select("excerpt").eq("article_id", id).order("revision", { ascending: false }).limit(1).maybeSingle() : { data: null };
  return (
    <>
      <PageHeader title="Online maqolani tahrirlash" description={candidate ? `Muallif: ${candidate.full_name}` : undefined} breadcrumbs={[
        { label: "Nomzod maqolalari", href: `/candidates/${data.candidate_id}?tab=articles` },
        { label: data.title },
      ]} />
      <OnlineArticleEditWizard key={data.id} articlePrompt={articlePrompt} returnTo={returnTo} article={data} author={{ ...candidate, region: null, exact: true }} hiddenSummary={revision?.excerpt} canUpload={hasPermission(ctx.roles, "media.upload")} canPublish={hasPermission(ctx.roles, "articles.publish")} />
    </>
  );
}
