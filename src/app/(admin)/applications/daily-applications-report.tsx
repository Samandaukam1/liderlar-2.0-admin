"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { ClipboardList, Copy, Users } from "lucide-react";
import { StatusBadge } from "@/components/admin/badges";
import { Modal } from "@/components/ui/overlays";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";
import { formatDate } from "@/lib/utils";
import { getDailyApplicationsReport } from "./new-applications-actions";

const TITLE = "Kunlik arizalar hisoboti";
type Report = Extract<Awaited<ReturnType<typeof getDailyApplicationsReport>>, { status: "ready" }>;

export function DailyApplicationsReport() {
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  const [report, setReport] = useState<Report | null>(null);
  const [showDuplicates, setShowDuplicates] = useState(false);
  const totals = report && [
    report.generatedAt,
    "",
    `Jami arizalar: ${report.total} ta`,
    `Takrorlanganlar: ${report.duplicates} ta`,
    `Takrorlanmagan noyob: ${report.unique} ta`,
    "",
    `Telegram username’i bor: ${report.withUsername} ta`,
    `Telegram username’i yo‘q: ${report.unique - report.withUsername} ta`,
  ].join("\n");

  function openReport() {
    if (pending) return;
    startTransition(async () => {
      try {
        const result = await getDailyApplicationsReport();
        if (result.status === "no_today_review") {
          toast("info", "Bugun kelgan «Ko‘rilmoqda» statusidagi ariza topilmadi");
          return;
        }
        if (result.status === "no_yesterday_review") {
          toast("info", "Kecha kelgan «Ko‘rilmoqda» statusidagi ariza topilmadi");
          return;
        }
        if (result.status === "error") throw new Error("Report unavailable");

        setShowDuplicates(false);
        setReport(result);
      } catch {
        toast("error", "Hisobotni tayyorlab bo‘lmadi", "Qayta urinib ko‘ring.");
      }
    });
  }

  async function copyReport() {
    if (!totals) return;
    try {
      await navigator.clipboard.writeText(`${TITLE}\n${totals}`);
      toast("success", "Hisobot nusxalandi");
    } catch {
      toast("error", "Nusxalab bo‘lmadi", "Hisobot matnini belgilab, qo‘lda nusxalashingiz mumkin.");
    }
  }

  return (
    <>
      <Button type="button" variant="secondary" size="sm" onClick={openReport} aria-busy={pending} disabled={pending}>
        <ClipboardList className="h-4 w-4" aria-hidden />
        {pending ? "Hisoblanmoqda…" : TITLE}
      </Button>
      <Modal open={report !== null} onClose={() => setReport(null)} title={TITLE}>
        {report && (
          <>
            <pre className="whitespace-pre-wrap rounded-field border border-line bg-surface p-4 font-sans text-sm leading-6 text-ink">
              {totals}
            </pre>
            <div className="mt-3">
              <Button type="button" variant="secondary" size="sm" onClick={() => setShowDuplicates((value) => !value)} aria-expanded={showDuplicates} aria-controls="daily-report-duplicates">
                <Users className="h-4 w-4" aria-hidden="true" />
                {showDuplicates ? "Takrorlanganlarni berkitish" : "Takrorlanganlarni ko‘rish"} ({report.duplicates})
              </Button>
            </div>
            {showDuplicates && (
              <div id="daily-report-duplicates" className="mt-3 max-h-80 space-y-3 overflow-y-auto rounded-field border border-line bg-surface/40 p-3">
                {!report.duplicateGroups.length ? <p className="text-sm text-ink-soft">Bu hisobotda takrorlangan arizalar yo‘q.</p> : report.duplicateGroups.map((group) => (
                  <section key={group.username} className="rounded-xl border border-line bg-card p-3">
                    <h3 className="text-sm font-bold text-ink">{group.username} <span className="text-xs font-normal text-ink-soft">· {group.applications.length} ta ariza · {group.applications.length - 1} ta ortiqcha</span></h3>
                    <ul className="mt-2 divide-y divide-line">
                      {group.applications.map((application, index) => (
                        <li key={application.id} className="py-2 text-xs">
                          <Link href={`/applications/${application.id}`} target="_blank" rel="noreferrer" prefetch={false} className="break-words font-semibold text-brand hover:underline">{application.name} ↗</Link>
                          <p className="mt-1 text-ink-soft">{formatDate(application.createdAt, true)} · {index === 0 ? "Birinchi ariza" : "Takror ariza"}</p>
                          <div className="mt-1"><StatusBadge status={application.status} /></div>
                        </li>
                      ))}
                    </ul>
                  </section>
                ))}
              </div>
            )}
            <dl className="mt-4 grid gap-2 sm:grid-cols-2">
              {[
                { title: "Boshlanish chegarasi", inclusion: "Hisobga kirmaydi", boundary: report.start },
                { title: "Tugash chegarasi", inclusion: "Hisobga kiradi", boundary: report.end },
              ].map(({ title, inclusion, boundary }) => (
                <div key={title} className="min-w-0 rounded-field border border-line bg-card p-3">
                  <dt className="text-xs font-bold text-ink-soft">{title} · {inclusion}</dt>
                  <dd className="mt-1 space-y-1.5">
                    <p className="break-words text-sm font-semibold text-ink">{boundary.name}</p>
                    <p className="text-xs text-ink-soft">
                      Kelgan vaqti <time dateTime={boundary.receivedAt}>{formatDate(boundary.receivedAt, true)}</time>
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-soft">
                      Hozirgi status <StatusBadge status={boundary.status} />
                    </div>
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex justify-end">
              <Button type="button" onClick={copyReport}>
                <Copy className="h-4 w-4" aria-hidden />
                Nusxalash
              </Button>
            </div>
          </>
        )}
      </Modal>
    </>
  );
}
