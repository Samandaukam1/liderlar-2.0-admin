import "server-only";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createIntakeLink, createIntakeRecord } from "@/lib/intake/intake-link-service";
import { promoteIntakeToDraft } from "@/lib/intake/promotion-service";
import { sendTelegramMessage } from "@/lib/post-studio/telegram-api";
import { PRIMARY_ENCYCLOPEDIA_ID } from "./config";
import { logOrg } from "./context";
import type { GuardianDetails } from "./consent";
import { safeAssetUrl } from "./theme";

/**
 * TASHKILOT ANKETASI = mavjud anketa tizimi + tenant belgisi.
 *
 * Havola, forma, rasm, AI va biografiya — Liderlar.uz bilan bitta kod.
 * Farqi: anketa `encyclopedia_id` bilan yaratiladi, asosiy nashr/to'lov
 * quvuriga tushmaydi (baza cheklovi ham bor) va tasdig'ini tashkilot beradi.
 */
export interface OrgIntakeInput {
  encyclopediaId: string;
  fullName: string;
  gender: "male" | "female";
  source: "panel_link" | "telegram_link";
  actorId: string | null;
  telegramId?: number | null;
  baseUrl?: string;
  details?: { position_title?: string | null; faculty?: string | null; course?: string | null; study_group?: string | null; contact_telegram?: string | null };
}

export async function createOrgIntakeLink(input: OrgIntakeInput): Promise<{ ok: true; link: string; expiresAt: string; applicationId: string } | { ok: false; error: string }> {
  const admin = createSupabaseAdminClient();
  const created = await createIntakeRecord({
    fullName: input.fullName, gender: input.gender, method: "secure_link", actorId: input.actorId, creatorTelegramId: input.telegramId ?? null,
    origin: `encyclopedia:${input.source}`, encyclopediaId: input.encyclopediaId,
  });
  if (!created.ok || !created.intakeId) return { ok: false, error: created.error ?? "Anketa yaratilmadi" };
  const { data: application, error } = await admin.from("encyclopedia_applications").insert({
    encyclopedia_id: input.encyclopediaId, source: input.source, status: "link_sent", intake_id: created.intakeId, full_name: input.fullName,
    created_by: input.actorId, created_by_telegram_id: input.telegramId ?? null, ...input.details,
  }).select("id").single();
  if (error) return { ok: false, error: error.message };
  const link = await createIntakeLink(created.intakeId, input.actorId, { baseUrl: input.baseUrl });
  if (!link.ok || !link.link || !link.expiresAt) return { ok: false, error: link.error ?? "Havola yaratilmadi" };
  await logOrg(input.encyclopediaId, input.actorId, "application.link", "application", application.id as string, input.telegramId ? { source: input.source, telegram_id: input.telegramId } : { source: input.source });
  return { ok: true, link: link.link, expiresAt: link.expiresAt, applicationId: application.id as string };
}

/** Mavjud arizaga yangi havola (eskisi bekor bo'ladi). Yuborilgan anketaga berilmaydi. */
export async function reissueOrgIntakeLink(encyclopediaId: string, applicationId: string, actorId: string, baseUrl?: string): Promise<{ ok: true; link: string; expiresAt: string } | { ok: false; error: string }> {
  const { data } = await createSupabaseAdminClient().from("encyclopedia_applications").select("status, intake_id, candidate_intakes(status)")
    .eq("id", applicationId).eq("encyclopedia_id", encyclopediaId).maybeSingle();
  const intake = data?.candidate_intakes as unknown as { status: string } | null;
  if (!data?.intake_id || !intake) return { ok: false, error: "Bu arizaga anketa bog‘lanmagan" };
  if (!["draft", "needs_clarification"].includes(intake.status)) return { ok: false, error: "Anketa allaqachon yuborilgan" };
  const link = await createIntakeLink(data.intake_id as string, actorId, { baseUrl });
  if (!link.ok || !link.link || !link.expiresAt) return { ok: false, error: link.error ?? "Havola yaratilmadi" };
  await logOrg(encyclopediaId, actorId, "application.link", "application", applicationId, { reissued: true });
  return { ok: true, link: link.link, expiresAt: link.expiresAt };
}

export interface IntakeTenant { encyclopediaId: string; name: string; status: string; logoUrl: string | null }

/** Anketa qaysi tashkilotniki. Asosiy tenant uchun `null` — eski oqim o'zgarmaydi. */
export async function getIntakeTenant(intakeId: string): Promise<IntakeTenant | null> {
  const { data, error } = await createSupabaseAdminClient().from("candidate_intakes")
    .select("encyclopedia_id, encyclopedias(name, status, encyclopedia_branding(published))").eq("id", intakeId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data || data.encyclopedia_id === PRIMARY_ENCYCLOPEDIA_ID) return null;
  const enc = data.encyclopedias as unknown as { name: string; status: string; encyclopedia_branding: { published: { identity?: { logoUrl?: string } } | null } | null };
  return { encyclopediaId: data.encyclopedia_id as string, name: enc.name, status: enc.status, logoUrl: safeAssetUrl(enc.encyclopedia_branding?.published?.identity?.logoUrl) };
}

/** Yuborishdan OLDIN: vasiy ma'lumotlari. Ariza holatini anketa bilan birga baza triggeri o'zgartiradi. */
export async function saveOrgGuardian(tenant: IntakeTenant, intakeId: string, guardian: GuardianDetails): Promise<void> {
  const { error } = await createSupabaseAdminClient().from("encyclopedia_applications").update({
    is_minor: guardian.isMinor, guardian_name: guardian.guardianName, guardian_phone: guardian.guardianPhone,
    guardian_consent_at: guardian.isMinor ? new Date().toISOString() : null,
  }).eq("intake_id", intakeId).eq("encyclopedia_id", tenant.encyclopediaId).in("status", ["link_sent", "needs_info"]);
  if (error) throw new Error(error.message);
}

/** Anketa yuborildi: jurnal va shu tashkilotning ulangan adminlariga xabar. */
export async function onOrgIntakeSubmitted(tenant: IntakeTenant, intakeId: string): Promise<void> {
  const { data } = await createSupabaseAdminClient().from("encyclopedia_applications").select("id, full_name").eq("intake_id", intakeId).eq("encyclopedia_id", tenant.encyclopediaId).maybeSingle();
  if (!data) return;
  await logOrg(tenant.encyclopediaId, null, "application.submit", "application", data.id as string, { source: "intake" });
  await notifyOrgReviewers(tenant.encyclopediaId, `📥 ${tenant.name}\n\nYangi anketa keldi: ${data.full_name}\nPanelda “Arizalar” bo‘limida ko‘rib chiqing.`);
}

/**
 * Xabar FAQAT shu tashkilotning faol, Telegram'ini o'zi ulagan va ariza
 * ko'rish ruxsati bor adminlariga boradi; akkaunti bloklangan admin
 * chiqarib tashlanadi. Xato arizani buzmaydi.
 */
export async function notifyOrgReviewers(encyclopediaId: string, text: string): Promise<number> {
  try {
    const admin = createSupabaseAdminClient();
    const { data: roles } = await admin.from("encyclopedia_role_permissions").select("role_slug").eq("permission_key", "applications.review");
    const { data } = await admin.from("encyclopedia_admins").select("telegram_id, user_id").eq("encyclopedia_id", encyclopediaId).eq("status", "active")
      .not("telegram_id", "is", null).in("role_slug", (roles ?? []).map((r) => r.role_slug as string)).limit(20);
    const { data: active } = await admin.from("profiles").select("id").eq("is_active", true).in("id", (data ?? []).map((row) => row.user_id as string));
    const allowed = new Set((active ?? []).map((p) => p.id as string));
    const sent = await Promise.allSettled((data ?? []).filter((row) => allowed.has(row.user_id as string)).map((row) => sendTelegramMessage(Number(row.telegram_id), text)));
    return sent.filter((r) => r.status === "fulfilled").length;
  } catch (error) {
    console.error("[encyclopedia] admin xabari ketmadi:", error instanceof Error ? error.message : String(error));
    return 0;
  }
}

/**
 * Tasdiqlashdan oldingi qadam: yuborilgan anketadan biografiya yaratiladi.
 * Profil global `candidates` da QORALAMA bo'lib qoladi — Liderlar.uz da
 * ko'rinmaydi, faqat shu tashkilot a'zoligi orqali ochiladi.
 */
export async function ensureApplicationCandidate(encyclopediaId: string, applicationId: string, actorId: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("encyclopedia_applications").select("candidate_id, intake_id, status, consent_at, candidate_intakes(status, candidate_id, encyclopedia_id, updated_at)")
    .eq("id", applicationId).eq("encyclopedia_id", encyclopediaId).maybeSingle();
  const intake = data?.candidate_intakes as unknown as { status: string; candidate_id: string | null; encyclopedia_id: string; updated_at: string } | null;
  if (!data || data.candidate_id || !data.intake_id || !intake || intake.candidate_id) return;
  if (intake.encyclopedia_id !== encyclopediaId || !["submitted", "needs_info"].includes(data.status as string)) return;
  if (intake.status === "ai_reviewing") {
    // Uzilib qolgan yugurish 10 daqiqadan keyin qaytariladi, ishlab turgani kutiladi.
    const stale = Date.now() - new Date(intake.updated_at).getTime() > 10 * 60_000;
    if (!stale) throw new Error("Biografiya hozir tayyorlanmoqda. Bir daqiqadan keyin sahifani yangilang.");
  } else if (!["submitted", "approved"].includes(intake.status)) throw new Error("Nomzod anketani hali yubormagan");
  // Promotion "approved" holatini talab qiladi va o'zi ikki marta ishlamaydi.
  await admin.from("candidate_intakes").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", data.intake_id).in("status", ["submitted", "ai_reviewing"]);
  const promoted = await promoteIntakeToDraft(data.intake_id as string, actorId);
  if (!promoted.ok) throw new Error(promoted.error ?? "Biografiya yaratilmadi");
}

/**
 * "Ma'lumot kerak": anketa nomzod uchun qayta ochiladi va izoh formaning o'zida
 * ko'rinadi. "promoted" — biografiya tayyor, lekin baza tasdiqni to'xtatgan holat
 * (masalan, tug'ilgan yil voyaga yetmaganini ko'rsatdi, vasiy roziligi esa yo'q).
 */
export async function reopenOrgIntake(encyclopediaId: string, applicationId: string, note: string): Promise<void> {
  const admin = createSupabaseAdminClient();
  const { data } = await admin.from("encyclopedia_applications").select("intake_id, candidate_intakes(status, encyclopedia_id)").eq("id", applicationId).eq("encyclopedia_id", encyclopediaId).maybeSingle();
  const intake = data?.candidate_intakes as unknown as { status: string; encyclopedia_id: string } | null;
  if (!data?.intake_id || intake?.encyclopedia_id !== encyclopediaId || !["submitted", "approved", "promoted"].includes(intake.status)) return;
  await admin.from("candidate_intake_ai_feedback").insert({ intake_id: data.intake_id, feedback_text: note, feedback_type: "clarification", is_visible_to_candidate: true, is_resolved: false, created_by_ai: false });
  await admin.from("candidate_intakes").update({ status: "needs_clarification" }).eq("id", data.intake_id);
}
