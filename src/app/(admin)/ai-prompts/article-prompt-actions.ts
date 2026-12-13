"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { ONLINE_ARTICLE_PROMPT_KEY } from "@/lib/articles/import-prompt";

export async function saveArticlePrompt(text: string) {
  const ctx = await requirePermission("ai_prompts.edit");
  const parsed = z.string().min(1).max(30000).refine(value => !!value.trim()).safeParse(text);
  if (!parsed.success) return { ok: false, error: "Prompt bo‘sh bo‘lmasin va 30 000 belgidan oshmasin." };
  const { error } = await createSupabaseAdminClient().from("site_settings").upsert({ key: ONLINE_ARTICLE_PROMPT_KEY, value: parsed.data, updated_by: ctx.userId, updated_at: new Date().toISOString() });
  if (error) return { ok: false, error: "Promptni saqlab bo‘lmadi." };
  await logAudit({ actorId: ctx.userId, action: "ai_prompt.update", entityType: "site_setting", metadata: { key: ONLINE_ARTICLE_PROMPT_KEY, chars: text.length } });
  for (const path of ["/ai-prompts", "/online-maqolalar", "/online-maqolalar/nashrda", "/online-maqolalar/qoralamada"]) revalidatePath(path);
  revalidatePath("/online-maqolalar/[id]/edit", "page");
  revalidatePath("/candidates/[id]", "page");
  return { ok: true };
}
