"use client";

import { useState, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/primitives";
import { ConfirmDialog, Modal } from "@/components/ui/overlays";
import { cn } from "@/lib/utils";
import { useRun } from "./use-run";

export function Toggle({ checked, onChange, label, disabled, hint }: { checked: boolean; onChange: (value: boolean) => void; label: string; disabled?: boolean; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} disabled={disabled} title={hint} onClick={() => onChange(!checked)}
      className={cn("relative h-6 w-11 shrink-0 rounded-full transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:cursor-not-allowed disabled:opacity-45", checked ? "bg-brand" : "bg-ink-soft/30")}>
      <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-[left]", checked ? "left-[22px]" : "left-0.5")} />
    </button>
  );
}

export function CopyField({ value, label }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div>
      {label ? <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">{label}</p> : null}
      <div className="flex items-center gap-2 rounded-[14px] border border-line bg-surface/60 p-1.5 pl-3">
        <code className="min-w-0 flex-1 break-all text-xs text-ink">{value}</code>
        <button type="button" aria-label="Nusxalash" onClick={async () => { try { await navigator.clipboard.writeText(value); setCopied(true); setTimeout(() => setCopied(false), 1800); } catch { /* buferga ruxsat yo'q: matn baribir ko'rinib turibdi */ } }}
          className="flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] bg-brand/10 px-2.5 text-xs font-bold text-brand transition hover:bg-brand/20">
          {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Nusxalandi" : "Nusxalash"}
        </button>
      </div>
    </div>
  );
}

/** Bir marta ko'rsatiladigan havola. Server uni saqlamaydi — faqat xeshini. */
export function LinkDialog({ link, title, note, onClose }: { link: string | null; title: string; note: string; onClose: () => void }) {
  return (
    <Modal open={link !== null} onClose={onClose} title={title}>
      <p className="mb-3 text-sm leading-relaxed text-ink-soft">{note}</p>
      {link ? <CopyField value={link} /> : null}
      <p className="mt-3 text-xs font-semibold text-[#946a10]">Havola faqat hozir ko‘rinadi. Yopishdan oldin nusxalab oling.</p>
      <div className="mt-5 flex justify-end"><Button onClick={onClose}>Tayyor</Button></div>
    </Modal>
  );
}

type Action = () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>;

/** Tugma -> (ixtiyoriy tasdiq) -> server action. */
export function ActionButton({ action, confirm, children, danger, ...props }: Omit<ButtonProps, "onClick" | "children"> & { action: Action; confirm?: { title: string; description: string; label?: string }; children: ReactNode; danger?: boolean }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" {...props} disabled={props.disabled || pending} onClick={() => (confirm ? setOpen(true) : run(action))}>{children}</Button>
      {confirm ? (
        <ConfirmDialog open={open} onClose={() => setOpen(false)} title={confirm.title} description={confirm.description} confirmLabel={confirm.label} danger={danger} loading={pending} onConfirm={() => run(action, () => setOpen(false))} />
      ) : null}
    </>
  );
}

/** Sabab yoki izoh talab qiladigan amal. */
export function ReasonDialog({ open, onClose, title, description, label, required, danger, confirmLabel, onSubmit, children }: {
  open: boolean; onClose: () => void; title: string; description?: string; label: string; required?: boolean; danger?: boolean; confirmLabel: string;
  onSubmit: (reason: string) => Promise<{ ok: true; message?: string } | { ok: false; error: string }>; children?: ReactNode;
}) {
  const { pending, run } = useRun();
  const [reason, setReason] = useState("");
  return (
    <Modal open={open} onClose={onClose} title={title}>
      {description ? <p className="mb-4 text-sm leading-relaxed text-ink-soft">{description}</p> : null}
      {children}
      <label className="block text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft">{label}
        <textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} maxLength={1000}
          className="mt-1.5 w-full rounded-[14px] border border-line bg-card px-3.5 py-2.5 text-sm font-normal normal-case tracking-normal text-ink focus:border-brand/60 focus:outline-2 focus:outline-brand/25" />
      </label>
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={pending}>Bekor qilish</Button>
        <Button variant={danger ? "danger" : "primary"} disabled={pending || (required && reason.trim().length < 3)} onClick={() => run(() => onSubmit(reason), () => { setReason(""); onClose(); })}>{pending ? "Bajarilmoqda…" : confirmLabel}</Button>
      </div>
    </Modal>
  );
}
