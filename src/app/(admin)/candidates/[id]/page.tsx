import Link from "next/link";
import { notFound } from "next/navigation";
import { ExternalLink, PenLine, QrCode } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { hasPermission } from "@/lib/permissions";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { Card } from "@/components/ui/primitives";
import { Avatar, Badge, StatusBadge } from "@/components/admin/badges";
import { CandidateEditor } from "../candidate-editor";
import { StatusActions } from "./status-actions";
import { EntriesPanel, type EntryRow } from "./entries-panel";
import { ActivityCertificates, type ActivityCertificate } from "./activity-certificates";
import { AdabiyotXPanel } from "./adabiyotx-panel";
import { CertificatePanel } from "./certificate-panel";
import { cn, formatDate, daysUntil } from "@/lib/utils";
import type { Candidate } from "@/lib/types";
import { getCandidateEditorRecord, getCandidatePrompt } from "@/lib/candidates/repository";
import { resolveCertificateTargetUrl } from "@/lib/certificates/target-url";
import { candidateArticlePath } from "@/lib/public-site";
import { getSiteUrl } from "@/lib/site-url";
import { loadAuditActors } from "@/lib/audit-actors";
import { auditChangeRows } from "@/lib/audit-view";
import { auditEventLabel } from "@/lib/vip/audit-events";
import { loadEditHistory, type EditHistoryResult } from "@/lib/profile-editor/review-service";
import { EditHistoryPanel } from "@/components/admin/edit-history-panel";
import { canRepublishDraft, STATE_TEXT, type ArticleState } from "@/lib/articles/state";
import { ArticlePublicationButton } from "../../online-maqolalar/article-publication-button";
import { CandidateMedia } from "./candidate-media";
import { PostLinkLabel } from "./post-link-label";
import { CreateCandidatePostButton } from "./create-candidate-post-button";

export const dynamic = "force-dynamic";

const TABS = [
  { key: "profile", label: "Profil" },
  { key: "certificate", label: "Sertifikat" },
  { key: "activity", label: "Faoliyat" },
  { key: "adabiyotx", label: "AdabiyotX" },
  { key: "articles", label: "Maqolalar" },
  { key: "media", label: "Media" },
  { key: "history", label: "Tarix" },
] as const;

export default async function CandidateDetailPage(props: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  const ctx = await requirePermission("candidates.view");
  const { id } = await props.params;
  const { tab = "profile", page = "1" } = await props.searchParams;
  const admin = createSupabaseAdminClient();
  const canViewPosts = hasPermission(ctx.roles, "posts.view");

  const [{ data }, editorRecord, candidatePrompt, postResult] = await Promise.all([
    admin
      .from("candidates")
      .select("id,integration_key,slug,full_name,short_bio,avatar_url,birth_date,region_id,category_id,status,is_top100,top100_position,user_id,seo_title,seo_description,phone,email,last_update_requested_at,last_updated_at,next_update_due_at,created_at,updated_at,deleted_at,regions(name),categories(name,color)")
      .eq("id", id)
      .maybeSingle(),
    tab === "profile" ? getCandidateEditorRecord(id) : Promise.resolve(null),
    tab === "profile" ? getCandidatePrompt() : Promise.resolve(""),
    canViewPosts
      ? admin.from("candidate_social_posts").select("id").eq("candidate_id", id).neq("status", "failed").maybeSingle()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (!data) notFound();
  const candidate = data as unknown as Candidate;

  const canEdit = hasPermission(ctx.roles, "candidates.edit");
  const canPublish = hasPermission(ctx.roles, "candidates.publish");
  const canArchive = hasPermission(ctx.roles, "candidates.archive");

  const entrySelect = "id, title, subtitle, description, date_from, date_to, url";
  const [education, work, achievements, events, books, socials, activityCertificates, certificateEvidence] =
    tab === "activity"
      ? await Promise.all([
          admin.from("education").select(entrySelect).eq("candidate_id", id).order("date_from", { ascending: false }),
          admin.from("work_experiences").select(entrySelect).eq("candidate_id", id).order("date_from", { ascending: false }),
          admin.from("achievements").select(entrySelect).eq("candidate_id", id).order("date_from", { ascending: false }),
          admin.from("events").select(entrySelect).eq("candidate_id", id).order("date_from", { ascending: false }),
          admin.from("books_read").select(entrySelect).eq("candidate_id", id).order("created_at", { ascending: false }),
          admin.from("social_links").select(entrySelect).eq("candidate_id", id).order("created_at"),
          admin.from("candidate_certificates")
            .select(`id, title, issuer, issued_on, expires_on, credential_number, credential_url, description, trust, updated_at${canEdit ? ", evidence_url" : ""}`)
            .eq("candidate_id", id)
            .order("sort_order")
            .order("created_at", { ascending: true })
            .returns<Omit<ActivityCertificate, "hasEvidence">[]>(),
          canEdit
            ? admin.from("certificate_evidence").select("certificate_id").eq("candidate_id", id)
            : null,
        ])
      : [null, null, null, null, null, null, null, null];
  const certificateEvidenceIds = new Set((certificateEvidence?.data ?? []).map(({ certificate_id }) => certificate_id));

  const { data: articles } =
    tab === "articles"
      ? await admin
          .from("articles")
          .select("id, title, status, updated_at")
          .eq("candidate_id", id)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
      : { data: null };

  const canViewOnlineArticles = hasPermission(ctx.roles, "articles.view");
  const canEditOnlineArticles = hasPermission(ctx.roles, "articles.edit");
  const { data: onlineArticles, error: onlineArticlesError } =
    tab === "articles" && canViewOnlineArticles
      ? await admin
          .from("member_articles")
          .select("id, title, state, slug, created_at, submitted_at, reviewed_at, review_note, published_at, updated_at")
          .eq("candidate_id", id)
          .order("updated_at", { ascending: false })
      : { data: null, error: null };

  const { data: approvalEvents, error: approvalEventsError } =
    onlineArticles?.length
      ? await admin
          .from("audit_logs")
          .select("entity_id, created_at")
          .eq("entity_type", "member_article")
          .eq("action", "article.approved")
          .in("entity_id", onlineArticles.map((article) => article.id))
          .order("created_at", { ascending: false })
      : { data: null, error: null };
  const approvedAtByArticle = new Map<string, string>();
  for (const event of approvalEvents ?? []) {
    if (event.entity_id && !approvedAtByArticle.has(event.entity_id)) {
      approvedAtByArticle.set(event.entity_id, event.created_at);
    }
  }

  /*
   * TARIX — IKKI MANBA.
   *
   *   1. `audit_logs` — har bir muhim amal (eski `candidate.*` yozuvlari va
   *      yangi `profile.*` hodisalari). Nomzodga tegishli barcha hodisa
   *      `entity_type = 'candidate'`, `entity_id = <nomzod id>` bilan
   *      yoziladi.
   *   2. `candidate_profile_edits` — ko'rik navbatidagi maydonlar: eski va
   *      yangi qiymat yonma-yon.
   *
   * `profiles(...)` QO'SHILMAYDI: `actor_id` auth.users ga bog'langan va
   * PostgREST butun so'rovni xato bilan qaytarardi (oldin "Tarix bo'sh"
   * shu sababli ko'rinardi). Ismlar `loadAuditActors` bilan alohida.
   */
  const HISTORY_LIMIT = 40;
  const EDIT_HISTORY_LIMIT = 50;
  const { data: rawAuditRows, error: auditError } =
    tab === "history"
      ? await admin
          .from("audit_logs")
          .select("id, actor_id, action, created_at, reason, old_value, new_value")
          .eq("entity_type", "candidate")
          .eq("entity_id", id)
          .order("created_at", { ascending: false })
          .limit(HISTORY_LIMIT)
      : { data: null, error: null };
  if (auditError) console.error("[nomzod] audit tarixi o'qilmadi:", auditError.message);

  const auditList = (rawAuditRows ?? []) as Array<{
    id: string;
    actor_id: string | null;
    action: string;
    created_at: string;
    reason: string | null;
    old_value: unknown;
    new_value: unknown;
  }>;
  const auditActors = tab === "history" ? await loadAuditActors(auditList) : null;
  const auditRows = auditList.map((row) => ({
    ...row,
    actorName: auditActors?.actorOf(row.actor_id).name ?? "Tizim",
    changes: auditChangeRows(row.old_value, row.new_value) ?? [],
  }));
  const editHistory: EditHistoryResult =
    tab === "history" ? await loadEditHistory(id, EDIT_HISTORY_LIMIT) : { ok: true, rows: [] };
  const canViewAudit = hasPermission(ctx.roles, "audit.view");

  const dueDays = daysUntil(candidate.next_update_due_at);
  const publicUrl = `${getSiteUrl()}${candidateArticlePath(candidate.slug)}`;
  const fullWidthTab = tab === "profile" || tab === "certificate" || tab === "media";
  const certificateTarget = tab === "certificate"
    ? await resolveCertificateTargetUrl(candidate).catch(
        (err): Awaited<ReturnType<typeof resolveCertificateTargetUrl>> => {
          console.error("CERTIFICATE_TARGET_RESOLUTION_FAILED", err instanceof Error ? err.message : err);
          return { ok: false, reason: "query-failed", message: err instanceof Error ? err.message : "unknown" };
        }
      )
    : null;

  return (
    <>
      <PageHeader
        title={candidate.full_name}
        breadcrumbs={[
          { label: "Nomzodlar", href: "/candidates" },
          { label: candidate.full_name },
        ]}
        actions={
          <>
            {canViewPosts && (
              postResult.data?.id ? (
                <Link
                  href={`/postlar/${postResult.data.id}`}
                  prefetch={false}
                  className="inline-flex h-8 items-center justify-center gap-2 rounded-[14px] border border-line-strong bg-card px-3 text-xs font-bold text-ink transition duration-150 hover:border-brand/50 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  <PostLinkLabel />
                </Link>
              ) : !postResult.error && hasPermission(ctx.roles, "posts.manage") ? (
                <CreateCandidatePostButton candidateId={candidate.id} />
              ) : (
                <span className="text-xs text-ink-soft">{postResult.error ? "Postni tekshirib bo‘lmadi" : "Post hali yaratilmagan"}</span>
              )
            )}
            <StatusActions
              candidateId={candidate.id}
              status={candidate.status}
              isDeleted={Boolean(candidate.deleted_at)}
              canPublish={canPublish}
              canArchive={canArchive}
            />
          </>
        }
      />

      <div className={fullWidthTab ? "block" : "grid grid-cols-1 gap-5 xl:grid-cols-3"}>
        {/* Main column */}
        <div className="min-w-0 xl:col-span-2">
          <nav className="mb-4 flex gap-1 overflow-x-auto rounded-[16px] border border-line bg-card p-1 shadow-card" aria-label="Nomzod bo‘limlari">
            {TABS.map((t) => (
              <Link
                key={t.key}
                href={`/candidates/${id}?tab=${t.key}`}
                aria-current={tab === t.key ? "page" : undefined}
                className={cn(
                  "whitespace-nowrap rounded-[12px] px-4 py-2 text-sm font-bold transition",
                  tab === t.key
                    ? "bg-gradient-to-r from-brand to-electric text-white shadow-[0_4px_14px_rgba(22,119,255,0.3)]"
                    : "text-ink-soft hover:bg-surface hover:text-ink",
                )}
              >
                {t.label}
              </Link>
            ))}
          </nav>

          {tab === "profile" && (
            canEdit && editorRecord ? (
              <CandidateEditor candidateId={id} initialData={editorRecord.data} initialPrompt={candidatePrompt} />
            ) : (
              <Card><p className="text-sm text-ink-soft">Profilni tahrirlash uchun vakolatingiz yetarli emas.</p></Card>
            )
          )}

          {certificateTarget && (
            <CertificatePanel
              candidateId={candidate.id}
              fullName={candidate.full_name}
              canPublish={canPublish}
              target={certificateTarget}
            />
          )}

          {tab === "media" && (
            <CandidateMedia candidateId={id} page={Math.max(1, Math.min(1000000, Number.parseInt(page, 10) || 1))}
              canUpload={canEdit && hasPermission(ctx.roles, "media.upload")}
              canDelete={canEdit && hasPermission(ctx.roles, "media.delete")} />
          )}

          {tab === "activity" && (
            <div className="space-y-4">
              <EntriesPanel candidateId={id} kind="achievement" entries={(achievements?.data ?? []) as EntryRow[]} canEdit={canEdit} />
              {activityCertificates?.error || certificateEvidence?.error ? (
                <Card>
                  <h3 className="text-sm font-bold text-ink">Sertifikatlar</h3>
                  <p className="mt-2 text-sm text-ink-soft">Sertifikatlarni o‘qib bo‘lmadi. Sahifani yangilang.</p>
                </Card>
              ) : (
                <ActivityCertificates
                  candidateId={id}
                  canEdit={canEdit}
                  certificates={(activityCertificates?.data ?? []).map((certificate) => ({
                    ...certificate,
                    hasEvidence: certificateEvidenceIds.has(certificate.id),
                  }))}
                />
              )}
              <EntriesPanel candidateId={id} kind="education" entries={(education?.data ?? []) as EntryRow[]} canEdit={canEdit} />
              <EntriesPanel candidateId={id} kind="work" entries={(work?.data ?? []) as EntryRow[]} canEdit={canEdit} />
              <EntriesPanel candidateId={id} kind="event" entries={(events?.data ?? []) as EntryRow[]} canEdit={canEdit} />
              <EntriesPanel candidateId={id} kind="book" entries={(books?.data ?? []) as EntryRow[]} canEdit={canEdit} />
              <EntriesPanel candidateId={id} kind="social" entries={(socials?.data ?? []) as EntryRow[]} canEdit={canEdit} />
            </div>
          )}

          {tab === "adabiyotx" && (
            <AdabiyotXPanel candidateId={id} canEdit={canEdit} />
          )}

          {tab === "articles" && (
            <div className="space-y-5">
              <Card>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">Biografik maqolalar</h3>
                  <Link
                    href={`/articles/new?candidate=${id}`}
                    className="text-xs font-bold text-brand hover:underline"
                  >
                    + Yangi maqola
                  </Link>
              </div>
              {!articles || articles.length === 0 ? (
                <p className="py-4 text-sm text-ink-soft">Bu nomzod uchun maqola yo‘q</p>
              ) : (
                <ul className="divide-y divide-line/60">
                  {articles.map((a: { id: string; title: string; status: string; updated_at: string }) => (
                    <li key={a.id}>
                      <Link
                        href={`/articles/${a.id}`}
                        className="flex items-center justify-between gap-3 py-3 transition hover:opacity-75"
                      >
                        <span className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                          {a.title}
                        </span>
                        <StatusBadge status={a.status} />
                        <span className="text-xs text-ink-soft">{formatDate(a.updated_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
            {canViewOnlineArticles && (
              <Card>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-ink">O‘zi yozgan online maqolalar <span className="ml-1 rounded-full bg-brand/10 px-2 py-0.5 text-xs text-brand">{onlineArticles?.length ?? 0}</span></h3>
                    <p className="mt-1 text-xs text-ink-soft">Nomzod muallifligidagi Liderlar Online maqolalari</p>
                  </div>
                  {hasPermission(ctx.roles, "articles.create") && <Link href={`/online-maqolalar/new?candidate=${id}`} className="text-xs font-bold text-brand hover:underline">+ Yangi online maqola qo‘shish</Link>}
                </div>
                {onlineArticlesError ? (
                  <p role="alert" className="py-4 text-sm text-coral">Online maqolalarni yuklab bo‘lmadi. Sahifani yangilang.</p>
                ) : !onlineArticles?.length ? (
                  <p className="py-4 text-sm text-ink-soft">Bu nomzodning online maqolalari hali yo‘q</p>
                ) : (
                  <ul className="space-y-4">
                    {onlineArticles.map((article) => (
                      <li key={article.id} className="overflow-hidden rounded-2xl border border-line bg-card shadow-sm">
                        <div className="border-b border-line bg-brand/[0.04] px-4 py-4">
                        <h4 className="mb-3 break-words text-sm font-bold leading-relaxed text-ink">{article.title}</h4>
                        <div className="flex flex-wrap items-center gap-3">
                        <span className="rounded-full border border-line px-2.5 py-1 text-xs text-ink">
                          {STATE_TEXT[article.state as ArticleState] ?? article.state}
                        </span>
                        {canEditOnlineArticles && (
                          <Link
                            href={`/online-maqolalar/${article.id}/edit`}
                            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-gradient-to-r from-brand to-electric px-3 text-xs font-bold text-white transition hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                            aria-label={`${article.title} — tahrirlash`}
                          >
                            <PenLine className="h-4 w-4" aria-hidden="true" /> Tahrirlash
                          </Link>
                        )}
                        {canEditOnlineArticles && (article.state === "published" || canRepublishDraft(article.state, article.slug)) && (
                          <ArticlePublicationButton
                            id={article.id}
                            title={article.title}
                            action={article.state === "published" ? "unpublish" : "publish"}
                          />
                        )}
                        {article.state === "published" && article.slug && (
                          <a
                            href={`${getSiteUrl()}/liderlar-online/${encodeURIComponent(article.slug)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`${article.title} — saytda ko‘rish`}
                            className="inline-flex min-h-10 items-center gap-1 text-xs font-bold text-brand hover:underline"
                          >
                            Saytda ko‘rish <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                          </a>
                        )}
                        </div>
                        </div>
                        <div className="px-4 py-4">
                        <p className="mb-3 text-[10px] font-semibold uppercase tracking-wide text-ink-soft">Maqola sanalari · Toshkent vaqti</p>
                        <dl className="grid w-full grid-cols-1 gap-x-5 gap-y-3 text-xs sm:grid-cols-2">
                          {[
                            ["Yaratilgan", formatDate(article.created_at, true)],
                            ["Yuborilgan", formatDate(article.submitted_at, true)],
                            ["Tasdiqlangan", approvedAtByArticle.has(article.id)
                              ? formatDate(approvedAtByArticle.get(article.id), true)
                              : article.state === "approved" && article.reviewed_at
                                ? formatDate(article.reviewed_at, true)
                                : approvalEventsError ? "Yuklab bo‘lmadi" : "Qayd etilmagan"],
                            ["Oxirgi ko‘rib chiqish", formatDate(article.reviewed_at, true)],
                            ["Nashr qilingan", formatDate(article.published_at, true)],
                            ["Oxirgi yangilanish", formatDate(article.updated_at, true)],
                          ].map(([label, value]) => (
                            <div key={label}>
                              <dt className="text-ink-soft">{label}</dt>
                              <dd className="mt-0.5 font-medium text-ink">{value}</dd>
                            </div>
                          ))}
                        </dl>
                        {article.review_note && (
                          <p className="mt-4 w-full whitespace-pre-wrap break-words rounded-lg border border-brand/15 bg-brand/5 p-3 text-xs text-ink-soft">
                            <span className="font-semibold text-ink">Tahririyat izohi: </span>{article.review_note}
                          </p>
                        )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            )}
            </div>
          )}

          {tab === "history" && (
            <div>
              <EditHistoryPanel history={editHistory} limit={EDIT_HISTORY_LIMIT} />
              <Card>
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-ink">O‘zgarishlar tarixi</h3>
                  {canViewAudit && (
                    <Link
                      href={`/audit-log?entity=candidate&eid=${candidate.id}`}
                      className="text-xs font-bold text-brand hover:underline"
                    >
                      Barchasi jurnalda
                    </Link>
                  )}
                </div>
                {auditError ? (
                  <p className="rounded-[12px] border border-coral/40 bg-coral/5 px-3 py-2 text-sm text-ink">
                    Tarixni o‘qib bo‘lmadi. Sahifani yangilang.
                  </p>
                ) : auditRows.length === 0 ? (
                  <p className="py-4 text-sm text-ink-soft">Tarix bo‘sh</p>
                ) : (
                  <ol className="relative space-y-4 border-l-2 border-line pl-5">
                    {auditRows.map((a) => (
                      <li key={a.id} className="relative">
                        <span className="absolute -left-[27px] top-1 h-3 w-3 rounded-full border-2 border-card bg-cyan" />
                        <p className="text-sm">
                          <b className="text-ink">{a.actorName}</b>{" "}
                          <span className="text-ink-soft">{auditEventLabel(a.action)}</span>
                        </p>
                        {a.changes.length > 0 && (
                          <ul className="mt-1 space-y-0.5 text-xs">
                            {a.changes.slice(0, 6).map((change) => (
                              <li key={change.field} className="break-words">
                                <span className="font-mono text-ink-soft">{change.field}:</span>{" "}
                                {change.before !== "—" && (
                                  <>
                                    <span className="text-[#a33232]">{change.before}</span> →{" "}
                                  </>
                                )}
                                <span className="text-[#14563f]">{change.after}</span>
                              </li>
                            ))}
                          </ul>
                        )}
                        {a.reason && <p className="text-xs text-ink-soft">Sabab: {a.reason}</p>}
                        <p className="text-[11px] text-ink-soft/70">{formatDate(a.created_at, true)}</p>
                      </li>
                    ))}
                  </ol>
                )}
                {auditActors?.failed && (
                  <p className="mt-3 text-xs text-ink-soft">Ba’zi ismlarni o‘qib bo‘lmadi — “noma’lum” deb ko‘rsatildi.</p>
                )}
                {auditRows.length >= HISTORY_LIMIT && (
                  <p className="mt-3 text-xs text-ink-soft">Oxirgi {HISTORY_LIMIT} ta yozuv ko‘rsatilgan.</p>
                )}
              </Card>
            </div>
          )}
        </div>

        {/* Context panel */}
        <aside className={fullWidthTab ? "hidden" : "space-y-4"}>
          {/* Preview card — mirrors the public site candidate card */}
          <div className="overflow-hidden rounded-card border border-line bg-gradient-to-br from-navy-deep to-navy-dark p-6 text-white shadow-card">
            <p className="mb-4 font-display text-4xl leading-none text-cyan/60">“</p>
            <div className="flex items-center gap-4">
              <Avatar name={candidate.full_name} src={candidate.avatar_url} size={64} />
              <div className="min-w-0">
                <p className="truncate font-display text-lg font-semibold uppercase tracking-wide">
                  {candidate.full_name}
                </p>
                <p className="truncate text-xs text-cyan-light/80">
                  {candidate.categories?.name ?? "Yo‘nalish tanlanmagan"}
                </p>
              </div>
            </div>
            {candidate.short_bio && (
              <p className="mt-4 line-clamp-3 text-sm leading-relaxed text-white/75">
                {candidate.short_bio}
              </p>
            )}
            <div className="mt-4 flex items-center justify-between">
              <StatusBadge status={candidate.status} />
              <a
                href={publicUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-xs font-bold text-cyan-light hover:underline"
              >
                Saytda ko‘rish <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          </div>

          <Card className="p-5">
            <h3 className="mb-3 text-sm font-bold text-ink">30 kunlik yangilanish</h3>
            <dl className="space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-ink-soft">Oxirgi yangilanish</dt>
                <dd className="font-semibold text-ink">{formatDate(candidate.last_updated_at)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-soft">Oxirgi so‘rov</dt>
                <dd className="font-semibold text-ink">{formatDate(candidate.last_update_requested_at)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-ink-soft">Keyingi muddat</dt>
                <dd>
                  {dueDays == null ? (
                    <span className="text-ink-soft">—</span>
                  ) : dueDays < 0 ? (
                    <Badge accent="coral">{Math.abs(dueDays)} kun kechikkan</Badge>
                  ) : dueDays <= 5 ? (
                    <Badge accent="lavender">{dueDays} kun qoldi</Badge>
                  ) : (
                    <span className="font-semibold text-ink">{formatDate(candidate.next_update_due_at)}</span>
                  )}
                </dd>
              </div>
            </dl>
            <Link
              href={`/monthly-links?candidate=${id}`}
              className="mt-4 inline-flex h-9 w-full items-center justify-center rounded-[12px] border border-brand/40 text-xs font-bold text-brand transition hover:bg-brand/8"
            >
              Yangilash havolasini boshqarish
            </Link>
          </Card>

          <Card className="p-5">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-ink">
              <QrCode className="h-4 w-4 text-brand" /> Profil QR-kodi
            </h3>
            <div className="flex items-center gap-4">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=140x140&data=${encodeURIComponent(publicUrl)}`}
                alt={`${candidate.full_name} profil QR-kodi`}
                width={110}
                height={110}
                className="rounded-xl border border-line"
              />
              <p className="text-xs leading-relaxed text-ink-soft">
                Tadbirlarda ulashish uchun — skaner qilinganda nomzodning ochiq profili ochiladi.
              </p>
            </div>
          </Card>
        </aside>
      </div>
    </>
  );
}
