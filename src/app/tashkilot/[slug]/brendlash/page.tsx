import { PageHeader } from "@/components/admin/page-header";
import { BrandingEditor, type BrandingVersion } from "@/components/encyclopedia/branding-editor";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import { publicUrl } from "@/lib/encyclopedia/site";
import { normalizeTheme, type ModuleStates } from "@/lib/encyclopedia/theme";

export const metadata = { title: "Brendlash" };

export default async function OrganizationBrandingPage({ params }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "branding.view");
  const [branding, versions] = await Promise.all([
    ctx.db.from("encyclopedia_branding").select("draft, published").eq("encyclopedia_id", ctx.org.id).single(),
    ctx.db.from("encyclopedia_branding_versions").select("version, published_at, restored_from").eq("encyclopedia_id", ctx.org.id).order("version", { ascending: false }).limit(30),
  ]);
  const row = must(branding)!;
  return (
    <>
      <PageHeader title="Brendlash" description="Avval qoralamani sozlang, keyin nashr qiling. Istalgan nashrga qaytish mumkin." />
      <BrandingEditor slug={ctx.org.slug} draft={normalizeTheme(row.draft)} published={row.published ? normalizeTheme(row.published) : null} versions={(must(versions) ?? []) as BrandingVersion[]}
        modules={ctx.org.modules as ModuleStates} canEdit={ctx.can("branding.manage")} canPublish={ctx.can("branding.publish")} siteUrl={ctx.org.status === "active" ? publicUrl(ctx.org) : null} />
    </>
  );
}
