import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { ONLINE_ARTICLE_IMPORT_PROMPT } from "./import-document";

export const ONLINE_ARTICLE_PROMPT_KEY = "online_article_import_prompt";

/** Existing deployments work without a seed/migration; saved text takes precedence. */
export async function getOnlineArticlePrompt(): Promise<string> {
  const { data, error } = await createSupabaseAdminClient().from("site_settings").select("value").eq("key", ONLINE_ARTICLE_PROMPT_KEY).maybeSingle();
  if (error) throw new Error("Maqola promptini yuklab bo‘lmadi.");
  return data?.value?.trim() ? data.value : ONLINE_ARTICLE_IMPORT_PROMPT;
}
