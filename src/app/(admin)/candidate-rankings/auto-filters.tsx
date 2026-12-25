"use client";

import { useEffect, useRef, useTransition, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { LoaderCircle } from "lucide-react";

const defaults: Record<string, string> = { sort: "views_asc", maxViews: "20" };

/** Keep input drafts/focus while Next merges only the updated route payload. */
export function AutoRankingFilters({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const form = useRef<HTMLFormElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [pending, startTransition] = useTransition();

  const cancelTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => {
    const restore = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      const params = new URLSearchParams(window.location.search);
      for (const field of Array.from(form.current?.elements ?? [])) {
        if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement) || !field.name) continue;
        if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = params.get(field.name) === field.value;
        else field.value = params.get(field.name) ?? defaults[field.name] ?? "";
      }
    };
    window.addEventListener("popstate", restore);
    return () => {
      window.removeEventListener("popstate", restore);
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  function apply() {
    cancelTimer();
    if (!form.current?.checkValidity()) return;
    // Read the whole current draft, including changes made while a prior request is running.
    const params = new URLSearchParams();
    for (const [key, value] of new FormData(form.current)) {
      if (typeof value === "string" && value !== defaults[key] && (value.trim() || key === "maxViews")) params.set(key, value.trim());
    }
    params.sort();
    const current = new URLSearchParams(window.location.search);
    for (const [key, value] of [...current]) {
      if ((!value && key !== "maxViews") || value === defaults[key]) current.delete(key);
    }
    current.sort();
    if (!pending && params.toString() === current.toString()) return;
    const query = params.toString();
    startTransition(() => router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false }));
  }

  function clear() {
    cancelTimer();
    for (const field of Array.from(form.current?.elements ?? [])) {
      if (!(field instanceof HTMLInputElement || field instanceof HTMLSelectElement) || !field.name) continue;
      if (field instanceof HTMLInputElement && field.type === "checkbox") field.checked = false;
      else field.value = defaults[field.name] ?? "";
    }
    form.current?.dispatchEvent(new Event("ranking-filters-cleared"));
    startTransition(() => router.replace(pathname, { scroll: false }));
  }

  return <form ref={form} action={pathname} method="get" className="mb-5 rounded-card border border-line bg-card p-4 shadow-card"
    onSubmit={event => { event.preventDefault(); apply(); }}
    onChange={event => {
      cancelTimer();
      const target = event.target;
      if (target instanceof HTMLInputElement && ["search", "number"].includes(target.type)) {
        timer.current = setTimeout(apply, 450);
      } else apply();
    }}>
    {children}
    <div className="mt-4 flex flex-wrap items-center justify-end gap-3">
      <span role="status" aria-live="polite" className="mr-auto flex min-h-5 items-center gap-2 text-xs text-ink-soft">
        {pending && <><LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />Natijalar yangilanmoqda…</>}
      </span>
      <button type="button" onClick={clear} className="h-10 rounded-xl border border-line bg-card px-4 text-sm font-bold text-ink hover:border-brand/50">Filtrlarni tozalash</button>
    </div>
  </form>;
}
