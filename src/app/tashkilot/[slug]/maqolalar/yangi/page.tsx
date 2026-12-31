import { PageHeader } from "@/components/admin/page-header";
import { OrgArticleEditor } from "@/components/encyclopedia/article-editor";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";

export const metadata = { title: "Yangi maqola" };

export default async function NewOrganizationArticle({ params }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "articles.manage", "articles");
  return <><PageHeader title="Yangi maqola" /><OrgArticleEditor slug={ctx.org.slug} id={null} canEdit canPublish={ctx.can("articles.publish")} initial={{ title: "", slug: "", excerpt: "", content: "", cover_url: "", author_name: "", status: "draft" }} /></>;
}
