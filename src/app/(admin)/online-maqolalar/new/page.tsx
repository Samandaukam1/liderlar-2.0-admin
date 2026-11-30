import { resolvePublicWebUrl } from "@/lib/post-studio/site-origin";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/admin/page-header";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { isUuid } from "@/lib/profile-editor/evidence-rules";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MemberArticleEditForm } from "../[id]/edit/member-article-edit-form";

export const metadata = { title: "Yangi online maqola" };

export default async function NewOnlineArticlePage({ searchParams }: {
  searchParams: Promise<{ candidate?: string }>;
}) {
  const ctx = await requirePermission("articles.create");
  const { candidate } = await searchParams;
  if (!candidate || !isUuid(candidate)) notFound();
  const { data, error } = await createSupabaseAdminClient().from("candidates")
    .select("id,full_name,avatar_url,short_bio").eq("id", candidate).is("deleted_at", null).maybeSingle();
  if (error) throw new Error("Nomzodni yuklab bo‘lmadi.");
  if (!data) notFound();
  const publicSiteUrl = await resolvePublicWebUrl();
  return <>
    <PageHeader title="Yangi online maqola qo‘shish" description={`Muallif: ${data.full_name}`} breadcrumbs={[
      { label: "Nomzod maqolalari", href: `/candidates/${data.id}?tab=articles` },
      { label: "Yangi online maqola" },
    ]} />
    <MemberArticleEditForm candidateName={data.full_name} publicSiteUrl={publicSiteUrl} candidateAvatarUrl={data.avatar_url} candidateBio={data.short_bio} creating canSubmit={hasPermission(ctx.roles, "articles.submit")} article={{
      id: "", candidate_id: data.id, title: "", subtitle: null, excerpt: null,
      content: "", hero_url: null, state: "draft", updated_at: "",
    }} />
  </>;
}
