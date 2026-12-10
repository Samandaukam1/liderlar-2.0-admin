"use server";
import { z } from "zod";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { loadAuditActors } from "@/lib/audit-actors";
import { auditChangeRows } from "@/lib/audit-view";
import { auditEventLabel } from "@/lib/vip/audit-events";

export async function loadArticleLog(id: string, page = 1) {
  await requirePermission("articles.view");
  await requirePermission("audit.view");
  if (!z.uuid().safeParse(id).success || !Number.isInteger(page) || page < 1 || page > 10000) return { ok: false as const, error: "Maqola topilmadi." };
  const { data, error } = await createSupabaseAdminClient().from("audit_logs")
    .select("id,actor_id,action,created_at,reason,old_value,new_value,metadata")
    .eq("entity_type", "member_article").eq("entity_id", id)
    .order("created_at", { ascending: false }).order("id", { ascending: false }).range((page - 1) * 50, page * 50);
  if (error) return { ok: false as const, error: "Logni yuklab bo‘lmadi." };
  const rows = (data ?? []).slice(0, 50);
  const actors = await loadAuditActors(rows);
  return { ok: true as const, more: (data?.length ?? 0) > 50, rows: rows.map(row => ({
    id: row.id as string, at: row.created_at as string, actor: actors.actorOf(row.actor_id).name,
    action: row.action === "article.updated" ? "Maqola tahrirlandi" : row.action === "article.created" ? "Maqola yaratildi" : auditEventLabel(row.action),
    reason: row.reason as string | null,
    changes: (auditChangeRows(row.old_value, row.new_value) ?? []).filter(item => item.before !== item.after),
    fields: Array.isArray(row.metadata?.changed_fields) ? row.metadata.changed_fields.filter((field: unknown): field is string => typeof field === "string") : [],
  })) };
}
