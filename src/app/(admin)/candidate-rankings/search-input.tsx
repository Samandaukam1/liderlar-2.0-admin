"use client";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { ClipboardPaste, LoaderCircle, X } from "lucide-react";
import { useToast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

export function RankingSearchInput({ initialValue, className }: { initialValue: string; className: string }) {
  const [q, setQ] = useState(initialValue), [pasting, setPasting] = useState(false);
  const input = useRef<HTMLInputElement>(null), version = useRef(0);
  const { toast } = useToast();
  useEffect(() => {
    const form = input.current?.form;
    const restore = () => { version.current++; setQ(new URLSearchParams(window.location.search).get("q") ?? ""); };
    const clear = () => { version.current++; setQ(""); };
    const invalidate = () => { version.current++; };
    window.addEventListener("popstate", restore);
    form?.addEventListener("ranking-filters-cleared", clear);
    return () => { invalidate(); window.removeEventListener("popstate", restore); form?.removeEventListener("ranking-filters-cleared", clear); };
  }, []);
  function replace(value: string, focus = true) {
    version.current++;
    flushSync(() => setQ(value));
    input.current?.form?.requestSubmit();
    if (focus) input.current?.focus();
  }
  async function paste() {
    if (pasting) return;
    const current = version.current;
    input.current?.blur();
    setPasting(true);
    try {
      const text = await navigator.clipboard.readText();
      if (current !== version.current) return;
      const value = text.trim().slice(0, 200);
      if (!value) { toast("error", "Buferda matn yo‘q"); return; }
      replace(value, false);
    } catch { toast("error", "Buferdan o‘qib bo‘lmadi", "Maydonni bosib turib, “Joylash”ni tanlang."); }
    finally { setPasting(false); }
  }
  const buttonClass = "flex h-8 w-9 items-center justify-center rounded-[10px] text-ink-soft transition hover:bg-brand/10 hover:text-brand focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand";
  return <span className="relative mt-1 block"><input ref={input} className={cn(className, "mt-0 [&::-webkit-search-cancel-button]:appearance-none transition-[padding] duration-200 motion-reduce:transition-none", q ? "pr-20" : "pr-12")} type="search" name="q" value={q} onChange={event => { version.current++; setQ(event.target.value); }} maxLength={200} placeholder="Ism-familiya yoki slug…" />
    <span className="absolute right-1 top-1/2 flex -translate-y-1/2 items-center"><button type="button" disabled={pasting} onClick={paste} aria-label="Qidiruvni buferdagi matn bilan almashtirish" title="Buferdan joylash" className={buttonClass}>{pasting ? <LoaderCircle className="h-4 w-4 animate-spin" /> : <ClipboardPaste className="h-4 w-4" />}</button><span aria-hidden={!q} className={cn("overflow-hidden transition-[width,opacity,transform] duration-200 ease-out motion-reduce:transition-none", q ? "w-9 scale-100 opacity-100" : "pointer-events-none w-0 scale-75 opacity-0")}><button type="button" disabled={!q} tabIndex={q ? 0 : -1} onClick={() => replace("")} aria-label="Qidiruvni tozalash" title="Qidiruvni tozalash" className={buttonClass}><X className="h-4 w-4" /></button></span></span>
  </span>;
}
