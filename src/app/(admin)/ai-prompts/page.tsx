import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/admin/page-header";
import { listPhotoPromptFragments } from "@/lib/intake/photo-prompt";
import { getOnlineArticlePrompt } from "@/lib/articles/import-prompt";
import { ArticlePromptEditor } from "./article-prompt-editor";
import { AiPromptsEditor } from "./prompts-editor";

export const metadata = { title: "AI Promptlar" };
export const dynamic = "force-dynamic";

export default async function AiPromptsPage() {
  const ctx = await requirePermission("ai_prompts.view");
  const canEdit = ctx.permissions.has("ai_prompts.edit");
  const [fragments, articlePrompt] = await Promise.all([listPhotoPromptFragments(), getOnlineArticlePrompt()]);

  return (
    <>
      <PageHeader
        title="AI Promptlar"
        description="Nomzod rasmlari va Liderlar Online maqolalari uchun AI promptlarini boshqarish"
        breadcrumbs={[{ label: "AI Promtlar" }, { label: "Rasm yaratish promtlari" }]}
      />
      <AiPromptsEditor fragments={fragments} canEdit={canEdit} />
      <ArticlePromptEditor initialPrompt={articlePrompt} canEdit={canEdit} />
    </>
  );
}
