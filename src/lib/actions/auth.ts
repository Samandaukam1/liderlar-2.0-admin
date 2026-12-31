"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { isOrgAdmin } from "@/lib/encyclopedia/context";
import { resolveInvite } from "@/lib/encyclopedia/public-links";

const credentialsSchema = z.object({
  email: z.string().email("Email noto‘g‘ri formatda"),
  password: z.string().min(6, "Parol kamida 6 belgidan iborat bo‘lishi kerak"),
});

export interface LoginState {
  error: string | null;
}

export async function signInAction(
  _prev: LoginState,
  formData: FormData,
): Promise<LoginState> {
  const parsed = credentialsSchema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Ma’lumotlar noto‘g‘ri" };
  }

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error || !data.user) {
    await logAudit({
      actorId: null,
      action: "auth.login_failed",
      entityType: "auth",
      severity: "warning",
      metadata: { email: parsed.data.email },
    });
    return { error: "Email yoki parol noto‘g‘ri" };
  }

  // Admin panel is invite-only: the account must hold at least one role.
  const admin = createSupabaseAdminClient();
  const { data: roleRows } = await admin
    .from("user_roles")
    .select("role_id")
    .eq("user_id", data.user.id)
    .limit(1);

  const rawNext = formData.get("next");
  // Faqat shu saytdagi yo'l: "//boshqa.sayt" tashqariga olib chiqardi.
  const next = typeof rawNext === "string" && /^\/(?![/\\])/.test(rawNext) ? rawNext : null;

  if (!roleRows || roleRows.length === 0) {
    /*
     * TASHKILOT ADMINI. `user_roles` da yo'q va bo'lmasligi ham kerak
     * (`is_admin()` uni platforma admini deb bilardi). U faqat o'z
     * tashkilot paneliga yoki o'z taklifini qabul qilishga kiradi.
     */
    const invite = next?.match(/^\/taklif\/([A-Za-z0-9_-]{43})$/);
    const invited = invite ? (await resolveInvite(invite[1]))?.email === data.user.email?.toLowerCase() : false;
    if (invited || (await isOrgAdmin(data.user.id))) {
      await logAudit({ actorId: data.user.id, action: "auth.login", entityType: "auth", severity: "info", metadata: { scope: "encyclopedia" } });
      redirect(next && /^\/(tashkilot|taklif)(\/|$)/.test(next) ? next : "/tashkilot");
    }
    await supabase.auth.signOut();
    await logAudit({
      actorId: data.user.id,
      action: "auth.login_denied",
      entityType: "auth",
      severity: "warning",
      metadata: { reason: "no_admin_role" },
    });
    return { error: "Bu akkauntga admin panelga kirish huquqi berilmagan" };
  }

  await logAudit({
    actorId: data.user.id,
    action: "auth.login",
    entityType: "auth",
    severity: "info",
  });

  redirect(next ?? "/");
}

export async function signOutAction(): Promise<void> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  await supabase.auth.signOut();
  if (user) {
    await logAudit({
      actorId: user.id,
      action: "auth.logout",
      entityType: "auth",
      severity: "info",
    });
  }
  redirect("/login");
}
