import "server-only";
import { ARTICLE_MEDIA_PROMPT, IMAGE_EXTRACTION_PROMPT, ONLINE_IMPORT_RULES } from "./media-document";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ONLINE_ARTICLE_IMPORT_PROMPT } from "./import-document";

export const ONLINE_ARTICLE_PROMPT_KEY = "online_article_import_prompt";

/** Existing deployments work without a seed/migration; saved text takes precedence. */
export async function getOnlineArticlePrompt(): Promise<string> {
  const { data, error } = await createSupabaseAdminClient().from("site_settings").select("value").eq("key", ONLINE_ARTICLE_PROMPT_KEY).maybeSingle();
  if (error) throw new Error("Maqola promptini yuklab bo‘lmadi.");
  const prompt = data?.value?.trim() ? data.value : ONLINE_ARTICLE_IMPORT_PROMPT;
  const withMedia = prompt.includes("{{image:1}}") && prompt.includes("images") ? prompt : `${prompt}\n\n${ARTICLE_MEDIA_PROMPT}`;
  const withOnlineRules = withMedia.includes("ONLINE IMPORT QOIDALARI") ? withMedia : `${withMedia}\n\n${ONLINE_IMPORT_RULES}`;
  return withOnlineRules.includes("ASL RASMLARNI AJRATISH v1") ? withOnlineRules : `${withOnlineRules}\n\n${IMAGE_EXTRACTION_PROMPT}`;
}
