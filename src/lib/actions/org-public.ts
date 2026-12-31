"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getPanelUser, logOrg, OrgError } from "@/lib/encyclopedia/context";
import { must, run, type ActionResult } from "@/lib/encyclopedia/result";
import { onboardingDraftSchema, onboardingSubmitSchema } from "@/lib/encyclopedia/schemas";
import { limitPublic, requireEditableOnboarding, resolveInvite } from "@/lib/encyclopedia/public-links";
import { hashToken } from "@/lib/tokens";

/** Havola bilan ochiladigan sahifalar amallari: vakil anketasi va admin taklifi. */

export async function saveOnboardingAction(token: string, input: unknown, submit: boolean): Promise<ActionResult> {
  return run(async () => {
    await limitPublic("onboarding", submit ? 10 : 60);
    const link = await requireEditableOnboarding(token);
    const draft = onboardingDraftSchema.parse(input);
    if (submit) onboardingSubmitSchema.parse(draft);
    const now = new Date().toISOString();
    const updated = must(await createSupabaseAdminClient().from("encyclopedia_onboarding_links").update({ payload: draft, last_used_at: now, ...(submit ? { status: "submitted", submitted_at: now } : {}) })
      .eq("id", link.id).in("status", ["active", "needs_info"]).select("id"));
    if (!updated?.length) throw new OrgError("Anketa allaqachon yuborilgan");
    if (submit) await logOrg(null, null, "onboarding.submit", "onboarding_link", link.id, { name: draft.name });
    return { message: submit ? "Anketa yuborildi" : "Saqlandi" };
  });
}

export async function acceptInviteAction(token: string): Promise<ActionResult> {
  return run(async () => {
    await limitPublic("invite", 10);
    const { db, user } = await getPanelUser();
    if (!user) throw new OrgError("Avval akkauntingizga kiring");
    const slug = must(await db.rpc("encyclopedia_accept_invite", { p_token_hash: hashToken(token) })) as string;
    redirect(`/tashkilot/${slug}`);
  });
}

/** Yangi akkaunt: faqat super admin bergan amaldagi taklif bilan va aynan taklifdagi email uchun. */
export async function registerInviteAction(token: string, input: unknown): Promise<ActionResult> {
  return run(async () => {
    await limitPublic("invite", 10);
    const invite = await resolveInvite(token);
    if (!invite || invite.accepted) throw new OrgError("Taklif yaroqsiz yoki muddati tugagan");
    if (!invite.selfRegister) throw new OrgError("Avval Liderlar.uz saytida shu email bilan ro‘yxatdan o‘ting, keyin havolani qayta oching");
    const value = z.object({
      full_name: z.string().trim().min(3, "Ism-familiyangizni yozing").max(160),
      password: z.string().min(10, "Parol kamida 10 belgidan iborat bo‘lsin").max(200),
    }).parse(input);
    const { error } = await createSupabaseAdminClient().auth.admin.createUser({ email: invite.email, password: value.password, email_confirm: true, user_metadata: { full_name: value.full_name } });
    if (error) throw new OrgError(/registered|exists/i.test(error.message) ? "Bu email bilan akkaunt bor. “Kirish” tugmasini bosing." : "Akkaunt ochilmadi. Birozdan keyin qayta urinib ko‘ring.");
    const { db } = await getPanelUser();
    const signedIn = await db.auth.signInWithPassword({ email: invite.email, password: value.password });
    if (signedIn.error) throw new OrgError("Akkaunt ochildi. Endi tizimga kiring.");
    const slug = must(await db.rpc("encyclopedia_accept_invite", { p_token_hash: hashToken(token) })) as string;
    redirect(`/tashkilot/${slug}`);
  });
}
