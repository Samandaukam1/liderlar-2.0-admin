import "server-only";
import type { OrgContext } from "./context";
import { must } from "./result";
import { signIntakeFileUrl } from "@/lib/intake/data";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

export interface OrgStats {
  members: { total: number; approved: number; published: number; suspended: number; former: number; with_account: number };
  applications: { open: number; link_sent: number; approved: number; rejected: number; last_30_days: number };
  articles: number; events: number; certificates: number; admins: number;
  faculties: { label: string; value: number }[]; growth: { label: string; value: number }[];
}

const MONTHS = ["yan", "fev", "mar", "apr", "may", "iyun", "iyul", "avg", "sen", "okt", "noy", "dek"];

export async function loadOrgStats(ctx: OrgContext): Promise<OrgStats> {
  const stats = must(await ctx.db.rpc("encyclopedia_stats", { p_encyclopedia: ctx.org.id })) as OrgStats;
  return { ...stats, faculties: stats.faculties ?? [], growth: (stats.growth ?? []).map((g) => ({ label: `${MONTHS[Number(g.label.slice(5)) - 1]} ${g.label.slice(2, 4)}`, value: g.value })) };
}

export interface MemberRow {
  id: string; candidate_id: string | null; slug: string | null; full_name: string | null; avatar_url: string | null; headline: string | null; status: "pending" | "approved" | "rejected" | "suspended" | "former_member";
  is_published: boolean; position_title: string | null; faculty: string | null; course: string | null; study_group: string | null; points: number; joined_at: string | null; has_account: boolean; owned_profile: boolean; total: number;
}

export async function loadMembers(ctx: OrgContext, { q = "", status = "", sort = "recent", page = 1, size = 20 }: { q?: string; status?: string; sort?: string; page?: number; size?: number }): Promise<{ rows: MemberRow[]; total: number }> {
  const rows = (must(await ctx.db.rpc("encyclopedia_members_page", {
    p_encyclopedia: ctx.org.id, p_query: q || null, p_status: status || null, p_sort: sort, p_limit: size, p_offset: (page - 1) * size,
  })) ?? []) as MemberRow[];
  return { rows, total: Number(rows[0]?.total ?? 0) };
}

/** Bog'langan yozuvlar (sertifikat, ball) uchun ismlar — RLS bilan yopilgan `candidates` o'rniga a'zolik RPC si. */
export async function memberNames(ctx: OrgContext, ids: string[]): Promise<Map<string, string>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  // Tenant sharti bilan: boshqa tashkilot a'zoligi id si berilsa ham ism qaytmaydi.
  const { data } = await createSupabaseAdminClient().from("encyclopedia_memberships").select("id, candidates(full_name), profiles(full_name)").eq("encyclopedia_id", ctx.org.id).in("id", unique);
  return new Map((data ?? []).map((r) => [r.id as string, (r.candidates as unknown as { full_name: string } | null)?.full_name ?? (r.profiles as unknown as { full_name: string } | null)?.full_name ?? "Ism yo‘q"]));
}

export interface IntakeView { status: string; photoUrl: string | null; phone: string | null; telegram: string | null; answers: { prompt: string; text: string }[] }

/**
 * Nomzodning anketasi. Faqat SHU tashkilotga yuborilgan bo'lsa ochiladi:
 * boshqa tenant yoki Liderlar.uz anketasi uchun `null`.
 * Chaqiruvchi `applications.view` ruxsatini tekshirgan bo'lishi shart.
 */
export async function loadIntakeForOrg(encyclopediaId: string, intakeId: string): Promise<IntakeView | null> {
  const admin = createSupabaseAdminClient();
  const { data: intake } = await admin.from("candidate_intakes").select("id, status, template_id, phone_e164, telegram_username, submitted_at").eq("id", intakeId).eq("encyclopedia_id", encyclopediaId).maybeSingle();
  if (!intake) return null;
  // Yuborilmagan anketa — nomzodning shaxsiy qoralamasi, uni admin o'qimaydi.
  if (!intake.submitted_at) return { status: intake.status as string, photoUrl: null, phone: null, telegram: null, answers: [] };
  const [{ data: questions }, { data: answers }, { data: photo }] = await Promise.all([
    admin.from("candidate_intake_questions").select("question_no, prompt").eq("template_id", intake.template_id).order("question_no"),
    admin.from("candidate_intake_answers").select("question_no, plain_text").eq("intake_id", intakeId),
    admin.from("candidate_intake_attachments").select("path").eq("intake_id", intakeId).eq("is_primary_photo", true).eq("status", "active").maybeSingle(),
  ]);
  const byNo = new Map((answers ?? []).map((a) => [a.question_no as number, (a.plain_text as string | null)?.trim() ?? ""]));
  return {
    status: intake.status as string, phone: intake.phone_e164 as string | null, telegram: intake.telegram_username as string | null,
    photoUrl: photo ? await signIntakeFileUrl(photo.path as string) : null,
    answers: (questions ?? []).map((q) => ({ prompt: q.prompt as string, text: byNo.get(q.question_no as number) ?? "" })).filter((a) => a.text),
  };
}
