"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { ClipboardPaste, LoaderCircle, Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

export interface FilterOption {
  value: string;
  label: string;
}

/**
 * DataTableToolbar — search + select filters synced to URL searchParams so
 * list pages stay fully server-rendered (server-side pagination/filtering).
 */
export function DataTableToolbar({
  searchPlaceholder = "Qidirish…",
  searchMaxLength,
  allowClipboardPaste = false,
  searchable = true,
  filters = [],
}: {
  searchPlaceholder?: string;
  searchMaxLength?: number;
  allowClipboardPaste?: boolean;
  /** `false` — faqat filtrlar (qidiruv ma'nosiz bo'lgan ro'yxatlar). */
  searchable?: boolean;
  filters?: Array<{ key: string; label: string; options: FilterOption[] }>;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [, startTransition] = useTransition();
  const paramQ = params.get("q") ?? "";
  const [q, setQ] = useState(paramQ);
  const { toast } = useToast();
  const [pasting, setPasting] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const editVersion = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Search navigations may finish after the user has already typed more.
  // Only browser history navigation should replace the local draft.
  useEffect(() => {
    const invalidatePaste = () => { editVersion.current++; };
    const restoreSearch = () => {
      invalidatePaste();
      if (debounce.current) clearTimeout(debounce.current);
      debounce.current = null;
      setQ(new URLSearchParams(window.location.search).get("q") ?? "");
    };
    window.addEventListener("popstate", restoreSearch);
    return () => {
      invalidatePaste();
      window.removeEventListener("popstate", restoreSearch);
      if (debounce.current) clearTimeout(debounce.current);
    };
  }, []);

  const apply = (key: string, value: string) => {
    if (debounce.current) clearTimeout(debounce.current);
    debounce.current = null;
    const sp = new URLSearchParams(params.toString());
    // Include the latest draft when a filter is changed before debounce fires.
    if (q) sp.set("q", q);
    else sp.delete("q");
    if (value) sp.set(key, value);
    else sp.delete(key);
    sp.delete("page");
    startTransition(() => router.replace(`${pathname}?${sp.toString()}`, { scroll: false }));
  };

  async function pasteSearch() {
    if (pasting) return;
    const version = editVersion.current;
    // A paste-button tap must not open (or retain) the mobile keyboard.
    input.current?.blur();
    setPasting(true);
    try {
      const text = await navigator.clipboard.readText();
      if (version !== editVersion.current) return;
      const value = text.trim().slice(0, searchMaxLength);
      if (!value) { toast("error", "Buferda matn yo‘q"); return; }
      setQ(value);
      apply("q", value);
    } catch {
      toast("error", "Buferdan o‘qib bo‘lmadi", "Qidiruv maydonini bosib turib, “Joylash”ni tanlang.");
    } finally { setPasting(false); }
  }

  function clearSearch() {
    editVersion.current++;
    setQ("");
    apply("q", "");
    input.current?.focus();
  }

  return (
    <div className="mb-4 flex flex-wrap items-center gap-2.5">
      {searchable && <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-soft/60" />
        <input
          ref={input}
          value={q}
          maxLength={searchMaxLength}
          onChange={(e) => {
            editVersion.current++;
            setQ(e.target.value);
            if (debounce.current) clearTimeout(debounce.current);
            const v = e.target.value;
            debounce.current = setTimeout(() => apply("q", v), 350);
          }}
          placeholder={searchPlaceholder}
          aria-label={searchPlaceholder}
          className={cn("h-10 w-full rounded-[14px] border border-line bg-card pl-9 text-sm text-ink placeholder:text-ink-soft/60 transition-[padding,border-color,outline-color] duration-200 motion-reduce:transition-none focus:border-brand/60 focus:outline-2 focus:outline-brand/25", allowClipboardPaste ? q ? "pr-20" : "pr-12" : "pr-3.5")}
        />
        {allowClipboardPaste && <div className="absolute right-1 top-1 flex items-center">
          <button type="button" onClick={pasteSearch} disabled={pasting} aria-label="Qidiruvni buferdagi matn bilan almashtirish" title="Buferdagi matn bilan almashtirish" className="flex h-8 w-9 items-center justify-center rounded-[10px] text-ink-soft transition hover:bg-brand/10 hover:text-brand focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50">
          {pasting ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : <ClipboardPaste className="h-4 w-4" aria-hidden="true" />}
          </button>
          <div aria-hidden={!q} className={cn("overflow-hidden transition-[width,opacity,transform] duration-200 ease-out motion-reduce:transition-none", q ? "w-9 scale-100 opacity-100" : "pointer-events-none w-0 scale-75 opacity-0")}>
            <button type="button" onClick={clearSearch} disabled={!q} tabIndex={q ? 0 : -1} aria-label="Qidiruvni tozalash" title="Qidiruvni tozalash" className="flex h-8 w-9 items-center justify-center rounded-[10px] text-ink-soft transition hover:bg-brand/10 hover:text-brand focus-visible:-outline-offset-2 focus-visible:outline-2 focus-visible:outline-brand"><X className="h-4 w-4" aria-hidden="true" /></button>
          </div>
        </div>}
      </div>}
      {filters.map((f) => (
        <select
          key={f.key}
          value={params.get(f.key) ?? ""}
          onChange={(e) => apply(f.key, e.target.value)}
          aria-label={f.label}
          className={cn(
            "h-10 rounded-[14px] border border-line bg-card px-3 text-sm text-ink transition focus:border-brand/60 focus:outline-2 focus:outline-brand/25",
            params.get(f.key) && "border-brand/50 bg-brand/5 font-semibold",
          )}
        >
          <option value="">{f.label}: barchasi</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ))}
    </div>
  );
}
