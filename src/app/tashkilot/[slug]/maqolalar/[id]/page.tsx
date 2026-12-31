import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/admin/page-header";
import { OrgArticleEditor, type ArticleValue } from "@/components/encyclopedia/article-editor";
import { requireOrg } from "@/lib/encyclopedia/context";
import { isUuid, type SlugIdPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import { publicUrl } from "@/lib/encyclopedia/site";

export const metadata = { title: "Maqola" };

export default async function EditOrganizationArticle({ params }: SlugIdPage) {
  const { slug, id } = await params;
  const ctx = await requireOrg(slug, "articles.view", "articles");
  if (!isUuid(id)) notFound();
  const row = must(await ctx.db.from("encyclopedia_articles").select("id, title, slug, excerpt, content, cover_url, author_name, status").eq("id", id).eq("encyclopedia_id", ctx.org.id).maybeSingle());
  if (!row) notFound();
  const canPublish = ctx.can("articles.publish");
  // Nashr etilgan maqolani faqat nashr ruxsati borlar o'zgartira oladi (baza siyosati ham shunday).
  const canEdit = ctx.can("articles.manage") && (row.status !== "published" || canPublish);
  return (
    <>
      <Link href={`/tashkilot/${ctx.org.slug}/maqolalar`} className="mb-3 inline-flex items-center gap-1.5 text-sm font-semibold text-ink-soft hover:text-brand"><ArrowLeft className="h-4 w-4" />Maqolalar</Link>
      <PageHeader title={canEdit ? "Maqolani tahrirlash" : (row.title as string)} actions={row.status === "published" && ctx.org.status === "active" ? <a href={publicUrl(ctx.org, `/maqolalar/${row.slug}`)} target="_blank" rel="noopener noreferrer" className="inline-flex h-10 items-center gap-2 rounded-[14px] border border-line bg-card px-4 text-sm font-bold text-ink hover:border-brand/50"><ExternalLink className="h-4 w-4" />Saytda ochish</a> : null} />
      <OrgArticleEditor slug={ctx.org.slug} id={id} canEdit={canEdit} canPublish={canPublish}
        initial={{ title: row.title as string, slug: row.slug as string, excerpt: (row.excerpt as string | null) ?? "", content: row.content as string, cover_url: (row.cover_url as string | null) ?? "", author_name: (row.author_name as string | null) ?? "", status: row.status as ArticleValue["status"] }} />
    </>
  );
}
