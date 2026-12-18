"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, LoaderCircle } from "lucide-react";
import { Avatar } from "@/components/admin/badges";
import { useToast } from "@/components/ui/toast";
import { applicationContactCopy } from "@/lib/application-contact-copy";

export function ApplicationContactCopyButton({ fullName, phone, telegram }: { fullName: string; phone: string | null; telegram: string | null }) {
  const [pending, setPending] = useState(false), [copied, setCopied] = useState(false);
  const busy = useRef(false), timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { toast } = useToast();
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const pointerType = useRef("mouse");
  const origin = useRef({ x: 0, y: 0 });
  useEffect(() => () => { if (hold.current) clearTimeout(hold.current); }, []);
  function cancelHold() {
    if (hold.current) clearTimeout(hold.current);
    hold.current = null;
  }
  async function copy() {
    if (busy.current) return;
    busy.current = true; setPending(true); setCopied(false);
    const value = applicationContactCopy({ full_name: fullName, phone, telegram });
    try {
      let rich = false;
      if (navigator.clipboard?.write && typeof ClipboardItem !== "undefined") {
        try {
          await navigator.clipboard.write([new ClipboardItem({ "text/plain": new Blob([value.text], { type: "text/plain" }), "text/html": new Blob([value.html], { type: "text/html" }) })]);
          rich = true;
        } catch { /* Retry with plain text if rich clipboard access is unsupported. */ }
      }
      if (!rich) await navigator.clipboard.writeText(value.text);
      setCopied(true); toast("success", "Ism va kontaktlar nusxalandi");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => setCopied(false), 2000);
    } catch { toast("error", "Nusxalab bo‘lmadi", "Brauzerda buferga yozishga ruxsat bering va qayta urinib ko‘ring."); }
    finally { busy.current = false; setPending(false); }
  }
  return <button type="button" disabled={pending}
    onClick={event => { event.preventDefault(); event.stopPropagation(); if (event.detail === 0 || pointerType.current === "mouse") void copy(); }}
    onPointerDown={event => {
      pointerType.current = event.pointerType;
      origin.current = { x: event.clientX, y: event.clientY };
      if (event.pointerType === "mouse") return;
      event.stopPropagation(); held.current = false; cancelHold();
      hold.current = setTimeout(() => { held.current = true; }, 500);
    }}
    onPointerUp={event => {
      if (event.pointerType === "mouse") return;
      event.preventDefault(); event.stopPropagation(); cancelHold();
      if (held.current) { held.current = false; void copy(); }
    }}
    onPointerMove={event => {
      if (Math.hypot(event.clientX - origin.current.x, event.clientY - origin.current.y) > 10) { cancelHold(); held.current = false; }
    }}
    onPointerLeave={() => { cancelHold(); held.current = false; }}
    onPointerCancel={() => { cancelHold(); held.current = false; }}
    onContextMenu={event => event.preventDefault()}
    aria-label={`${fullName} — ism va kontaktlarni nusxalash`}
    title={copied ? "Nusxalandi" : "Nusxa olish · telefonda bosib turing"}
    className="group/copy relative flex h-10 w-10 shrink-0 touch-pan-y select-none items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-brand disabled:opacity-60">
    <Avatar name={fullName} size={34} />
    <span className={`absolute inset-0 flex items-center justify-center rounded-full bg-ink/80 text-white transition-opacity duration-150 group-hover/copy:opacity-100 group-focus-visible/copy:opacity-100 group-active/copy:opacity-100 ${pending || copied ? "opacity-100" : "opacity-0"}`}>
      {pending ? <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" /> : copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Copy className="h-4 w-4" aria-hidden="true" />}
    </span>
  </button>;
}

/** Touch gestures cover the entire mobile card; desktop remains unchanged. */
export function ApplicationMobileCard({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const start = useRef({ x: 0, y: 0, time: 0 });
  const touching = useRef(false), moved = useRef(false), suppress = useRef(false), copying = useRef(false);
  return <div ref={root} className="touch-pan-y select-none"
    onPointerDownCapture={event => {
      if (event.pointerType === "mouse") return;
      event.stopPropagation();
      touching.current = true; moved.current = false; suppress.current = false;
      start.current = { x: event.clientX, y: event.clientY, time: Date.now() };
    }}
    onPointerMoveCapture={event => {
      if (touching.current && Math.hypot(event.clientX - start.current.x, event.clientY - start.current.y) > 10) moved.current = true;
    }}
    onPointerCancelCapture={() => { touching.current = false; suppress.current = true; }}
    onPointerUpCapture={event => {
      if (!touching.current) return;
      event.stopPropagation(); touching.current = false;
      if (moved.current) { suppress.current = true; return; }
      if (Date.now() - start.current.time >= 500) {
        event.preventDefault(); suppress.current = true;
        copying.current = true;
        root.current?.querySelector<HTMLButtonElement>("button")?.click();
        copying.current = false;
      }
    }}
    onClickCapture={event => {
      if (copying.current) return;
      if (suppress.current) { event.preventDefault(); event.stopPropagation(); return; }
      if (event.detail === 0) return;
      event.preventDefault(); event.stopPropagation(); router.push(href);
    }}
    onContextMenu={event => event.preventDefault()}
  >{children}</div>;
}
