"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, LinkIcon, ShieldAlert } from "lucide-react";
import {
  IntakeForm,
  type IntakeTransport,
  type IntakeTemplateView,
  type IntakeAnswerView,
  type CandidatePhotoStateView,
} from "@/components/intake/intake-form";
import type { Gender } from "@/lib/intake/constants";

interface ResolvedState {
  full_name: string;
  gender: string | null;
  status: string;
  contact: {
    phone: string | null;
    telegram: string | null;
    instagram: string | null;
    consent: boolean;
  };
  template: IntakeTemplateView;
  answers: IntakeAnswerView[];
  photo: { file_name: string; url: string | null } | null;
  photoEdit: CandidatePhotoStateView;
  feedback: { question_no: number | null; feedback_text: string; feedback_type: string }[];
  settings: { consentText: string; consentVersion: string; maxUploadBytes: number };
  photoPrompts: Record<Gender, string>;
  /** Tashkilot ensiklopediyasi anketasi. Liderlar.uz anketasida `null`. */
  organization?: { name: string; logoUrl: string | null } | null;
}

interface GuardianState { is_minor: boolean; guardian_name: string; guardian_phone: string; guardian_consent: boolean }

function useDraftKey(): string {
  const [key] = useState(() => {
    try {
      let k = sessionStorage.getItem("intake-draft-key");
      if (!k) {
        k = crypto.randomUUID();
        sessionStorage.setItem("intake-draft-key", k);
      }
      return k;
    } catch {
      return crypto.randomUUID();
    }
  });
  return key;
}

/** Public secure-link form. The raw token stays in client memory only. */
export function PublicIntake({ token }: { token: string }) {
  const [state, setState] = useState<ResolvedState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const draftKey = useDraftKey();
  const [guardian, setGuardian] = useState<GuardianState>({ is_minor: false, guardian_name: "", guardian_phone: "", guardian_consent: false });
  // Transport bir marta quriladi; yuborish paytida oxirgi qiymat kerak.
  const guardianRef = useRef(guardian);
  useEffect(() => { guardianRef.current = guardian; }, [guardian]);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const res = await fetch("/api/intake/resolve", {
          method: "POST",
          cache: "no-store",
          headers: { "content-type": "application/json", "Cache-Control": "no-cache" },
          body: JSON.stringify({ token }),
        });
        const json = await res.json();
        if (!alive) return;
        if (!res.ok || !json.ok) {
          setError(json.error ?? "Havolani ochib bo‘lmadi");
          return;
        }
        setState(json as ResolvedState);
      } catch {
        if (alive) setError("Tarmoq xatosi. Internetni tekshiring.");
      }
    })();
    return () => {
      alive = false;
    };
  }, [token]);

  const transport = useMemo<IntakeTransport>(() => {
    const postJson = (path: string, body: object) =>
      fetch(path, {
        method: "POST",
        cache: "no-store",
        headers: { "content-type": "application/json", "Cache-Control": "no-cache" },
        keepalive: true,
        body: JSON.stringify({ token, ...body }),
      });
    return {
      async autosave(p) {
        try {
          const r = await postJson("/api/intake/autosave", p);
          return await r.json();
        } catch {
          return { ok: false, error: "network" };
        }
      },
      async upload(file, opts) {
        const requestId = crypto.randomUUID();
        const send = async () => {
          const form = new FormData();
          form.set("token", token);
          form.set("file", file);
          form.set("purpose", opts.purpose);
          form.set("request_id", requestId);
          if (opts.question_no != null) form.set("question_no", String(opts.question_no));
          const response = await fetch("/api/intake/upload", {
            method: "POST",
            body: form,
          });
          const json = await response.json();
          return { response, json };
        };

        let result: Awaited<ReturnType<typeof send>>;
        try {
          result = await send();
          if (
            !result.response.ok &&
            (result.json.attachmentPersisted === true || result.response.status === 409)
          ) {
            // The checksum-based server guard returns the already-created row.
            result = await send();
          }
        } catch {
          // A response can be lost after Storage/DB succeeded. One retry is
          // safe because the server deduplicates by checksum and target.
          try {
            result = await send();
          } catch {
            return {
              ok: false,
              error:
                "Fayl serverga yuklangan bo‘lishi mumkin, ammo javobni qayta ishlashda muammo yuz berdi. Sahifani yangilang.",
            };
          }
        }

        if (!result.response.ok || !result.json.ok) {
          return {
            ok: false,
            error:
              result.json.error ??
              "Fayl serverga yuklandi, ammo javobni qayta ishlashda muammo yuz berdi. Sahifani yangilang.",
          };
        }

        const wire = result.json.attachment as {
          id: string;
          intakeId: string;
          fileName: string;
          mimeType: string;
          sizeBytes: number | string;
          kind: string;
          createdAt: string;
        };
        let previewUrl: string | null = null;
        if (opts.purpose === "photo") {
          try {
            const resolved = await postJson("/api/intake/resolve", {});
            const refreshed = await resolved.json();
            if (resolved.ok && refreshed.ok) {
              previewUrl = (refreshed.photo?.url as string | null) ?? null;
              setState(refreshed as ResolvedState);
            }
          } catch {
            // The durable upload remains successful; preview can recover on refresh.
          }
        }

        return {
          ok: true,
          attachment: {
            id: wire.id,
            file_name: wire.fileName,
            mime_type: wire.mimeType,
            kind: wire.kind,
            size_bytes: Number(wire.sizeBytes),
            signedUrl: previewUrl,
            question_no: opts.question_no ?? null,
          },
        };
      },
      async submit(c) {
        // Every sibling method already guards this way. Without it a network
        // blip or a non-JSON platform error (413/502/504 come back as plain
        // text) threw, leaving the form stuck in its "busy" state with the
        // submit button permanently disabled and nothing explaining why.
        try {
          const r = await postJson("/api/intake/submit", { ...c, ...guardianRef.current });
          const j = (await r.json()) as { ok?: boolean; errors?: string[]; error?: string };
          if (j.ok) return { ok: true };
          // The route reports validation failures as `errors`, but its generic
          // helpers (403/404/429/500) use a single `error` — accept both.
          return { ok: false, errors: j.errors ?? (j.error ? [j.error] : undefined) };
        } catch {
          return {
            ok: false,
            errors: ["Tarmoq xatosi — internetni tekshirib, qayta urinib ko‘ring"],
          };
        }
      },
      async heartbeat() {
        await postJson("/api/intake/heartbeat", {}).catch(() => {});
      },
      async getPhotoStatus() {
        try {
          const r = await fetch("/api/intake/photo-edit/status", {
            method: "GET",
            headers: { authorization: `Bearer ${token}` },
            cache: "no-store",
          });
          const j = await r.json();
          if (!r.ok || !j.ok) return { ok: false, error: j.error ?? "Rasm holatini yuklab bo‘lmadi" };
          return { ok: true, photoEdit: j.photoEdit as CandidatePhotoStateView };
        } catch {
          return { ok: false, error: "network" };
        }
      },
      async confirmPhoto(selection) {
        try {
          // Canonical payload: AI uses candidate_intake_photo_edits.id as photoEditId;
          // original omits it (the server resolves the primary attachment id).
          const payload =
            selection.kind === "ai"
              ? { source: "ai", photoEditId: selection.photo_edit_id ?? null }
              : { source: "original" };
          const r = await postJson("/api/intake/photo-edit/confirm", payload);
          const j = await r.json();
          if (!r.ok || !j.ok) {
            const base = j.error ?? "Rasmni tasdiqlashda muammo yuz berdi. Qayta urinib ko‘ring.";
            return { ok: false, error: j.traceId ? `${base} Xato kodi: ${j.traceId}` : base };
          }
          return { ok: true, photoEdit: j.photoEdit as CandidatePhotoStateView };
        } catch {
          return { ok: false, error: "Tarmoq xatosi. Qayta urinib ko‘ring." };
        }
      },
    };
  }, [token]);

  if (error) {
    return (
      <div className="mx-auto mt-24 max-w-md rounded-panel border border-coral/40 bg-card p-10 text-center shadow-card">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-coral/15 text-coral">
          <LinkIcon className="h-7 w-7" />
        </span>
        <h1 className="font-display text-xl font-semibold uppercase tracking-wide text-ink">Havola yaroqsiz</h1>
        <p className="mt-2 text-sm text-ink-soft">{error}</p>
        <p className="mt-4 text-xs text-ink-soft">Havola muddati tugagan yoki bekor qilingan bo‘lishi mumkin. Iltimos, jamoamiz bilan bog‘laning.</p>
      </div>
    );
  }

  if (!state) {
    return (
      <div className="mt-32 flex flex-col items-center gap-3 text-ink-soft">
        <Loader2 className="h-7 w-7 animate-spin text-brand" />
        <p className="text-sm">Anketa yuklanmoqda…</p>
      </div>
    );
  }

  const readOnly = !["draft", "needs_clarification"].includes(state.status);

  return (
    <div className="px-4 py-8" data-intake-gender={state.gender === "female" ? "female" : "male"}>
      {state.organization && (
        <div className="mx-auto mb-6 flex max-w-3xl items-center gap-3 rounded-card border border-line bg-card p-4 shadow-card">
          {state.organization.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- storage manzili dinamik
            <img src={state.organization.logoUrl} alt="" className="h-12 w-12 shrink-0 rounded-xl object-contain" />
          )}
          <p className="min-w-0 text-sm text-ink-soft">
            Siz <b className="text-ink">{state.organization.name}</b> ensiklopediyasi uchun anketa to‘ldiryapsiz. Javoblaringizni shu tashkilot ko‘rib chiqadi.
          </p>
        </div>
      )}

      <div className="mx-auto mb-8 max-w-3xl text-center">
        <h1 className="font-display text-2xl font-semibold uppercase tracking-wide text-ink">
          Assalomu alaykum, {state.full_name}!
        </h1>
        <p className="mx-auto mt-2 max-w-xl text-sm text-ink-soft">{state.template.intro}</p>
      </div>

      {state.status === "needs_clarification" && (
        <div className="mx-auto mb-6 flex max-w-3xl items-start gap-2 rounded-field border border-peach/50 bg-peach/10 p-3 text-sm text-amber">
          <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Jamoamiz ayrim javoblarni aniqlashtirishingizni so‘radi. Iltimos, tegishli savollarni ko‘rib chiqing va yangilang.</span>
        </div>
      )}

      <IntakeForm
        mode="public"
        template={state.template}
        initialAnswers={state.answers}
        initialPhoto={state.photo ? { url: state.photo.url, file_name: state.photo.file_name } : null}
        initialPhotoEdit={state.photoEdit}
        initialContact={state.contact}
        consentText={state.settings.consentText}
        maxUploadBytes={state.settings.maxUploadBytes}
        photoPrompts={state.photoPrompts}
        draftKey={draftKey}
        transport={transport}
        gender={state.gender === "male" || state.gender === "female" ? (state.gender as Gender) : null}
        readOnly={readOnly}
        feedback={state.feedback}
      />

      {state.organization && !readOnly && <GuardianCard value={guardian} onChange={setGuardian} />}
    </div>
  );
}

/** Voyaga yetmagan nomzod: ota-ona yoki vasiy roziligisiz anketa qabul qilinmaydi. */
function GuardianCard({ value, onChange }: { value: GuardianState; onChange: (value: GuardianState) => void }) {
  const field = "h-11 w-full rounded-[14px] border border-line bg-card px-3.5 text-sm text-ink focus:border-brand/60 focus:outline-2 focus:outline-brand/25";
  return (
    <section className="mx-auto mt-6 max-w-3xl rounded-card border border-line bg-card p-5 shadow-card">
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" checked={value.is_minor} onChange={(e) => onChange({ ...value, is_minor: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-brand)]" />
        <span className="text-sm font-semibold text-ink">Men 18 yoshga to‘lmaganman</span>
      </label>
      {value.is_minor && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-ink-soft">Anketani yuborish uchun ota-onangiz yoki vasiyingiz roziligi kerak.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-semibold text-ink-soft">Ota-ona yoki vasiyning ism-familiyasi
              <input className={`mt-1.5 ${field}`} maxLength={160} value={value.guardian_name} onChange={(e) => onChange({ ...value, guardian_name: e.target.value })} />
            </label>
            <label className="text-xs font-semibold text-ink-soft">Telefon raqami
              <input className={`mt-1.5 ${field}`} inputMode="tel" maxLength={40} placeholder="+998 90 123 45 67" value={value.guardian_phone} onChange={(e) => onChange({ ...value, guardian_phone: e.target.value })} />
            </label>
          </div>
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={value.guardian_consent} onChange={(e) => onChange({ ...value, guardian_consent: e.target.checked })} className="mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-brand)]" />
            <span className="text-sm text-ink-soft">Ota-onam yoki vasiyim ma’lumotlarim e’lon qilinishiga rozi</span>
          </label>
        </div>
      )}
    </section>
  );
}
