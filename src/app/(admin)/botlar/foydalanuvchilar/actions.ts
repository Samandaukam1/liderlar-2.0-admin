"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";

export async function reviewBotMember(id: string, decision: "approved" | "rejected") {
  const ctx = await requirePermission("settings.manage");
  if (!z.uuid().safeParse(id).success || !["approved", "rejected"].includes(decision)) {
    return { ok: false, error: "Noto‘g‘ri so‘rov" };
  }
  const db = createSupabaseAdminClient();
  const { data: before, error: readError } = await db.from("telegram_post_subscribers")
    .select("approval_status,is_active").eq("id", id).maybeSingle();
  if (readError || !before) return { ok: false, error: "Foydalanuvchi topilmadi" };
  const changes = {
    approval_status: decision, is_active: decision === "approved",
    reviewed_by: ctx.userId, reviewed_at: new Date().toISOString(),
    stopped_at: decision === "rejected" ? new Date().toISOString() : null,
  };
  const { data, error } = await db.from("telegram_post_subscribers").update(changes)
    .eq("id", id).eq("approval_status", before.approval_status).select("id").maybeSingle();
  if (error) return { ok: false, error: "A’zolikni yangilab bo‘lmadi" };
  if (!data) return { ok: false, error: "Holat o‘zgargan. Sahifani yangilang." };
  await logAudit({ actorId: ctx.userId, action: `post_bot.member.${decision}`,
    entityType: "telegram_post_subscriber", entityId: id, oldValue: before, newValue: changes });
  revalidatePath("/botlar/foydalanuvchilar");
  revalidatePath("/postlar");
  return { ok: true };
}
