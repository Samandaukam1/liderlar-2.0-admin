"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";
import {
  Award, BarChart3, Blocks, CalendarDays, ClipboardList, ExternalLink, FileText, Gauge, Globe, LogOut, Menu, Palette, ScrollText, Settings2, ShieldCheck, Trophy, Users, X, type LucideIcon,
} from "lucide-react";
import { AdminThemeToggle } from "@/components/admin/admin-theme";
import { Avatar } from "@/components/admin/badges";
import { useMobileNavigation } from "@/components/admin/mobile-navigation";
import type { OrgSection } from "@/lib/encyclopedia/config";
import { cn } from "@/lib/utils";

const ICONS: Record<string, LucideIcon> = {
  dashboard: Gauge, members: Users, applications: ClipboardList, rankings: Trophy, certificates: Award, articles: FileText, events: CalendarDays, statistics: BarChart3,
  branding: Palette, domains: Globe, modules: Blocks, settings: Settings2, admins: ShieldCheck, audit: ScrollText,
};

interface Props {
  slug: string; name: string; logoUrl: string | null; roleName: string; email: string; sections: OrgSection[]; openApplications: number;
  siteUrl: string | null; platform: boolean; signOutAction: () => Promise<void>;
}

function Navigation({ slug, sections, openApplications, onNavigate }: Pick<Props, "slug" | "sections" | "openApplications"> & { onNavigate?: () => void }) {
  const pathname = usePathname();
  const groups = [...new Set(sections.map((s) => s.group))];
  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Tashkilot menyusi">
      {groups.map((group) => (
        <div key={group}>
          <p className="mb-1.5 px-3 text-[11px] font-bold text-cyan-light/60">{group}</p>
          <ul className="space-y-0.5">
            {sections.filter((s) => s.group === group).map((s) => {
              const href = `/tashkilot/${slug}${s.path}`;
              const active = s.path ? pathname === href || pathname.startsWith(`${href}/`) : pathname === href;
              const Icon = ICONS[s.key] ?? Gauge;
              return (
                <li key={s.key}>
                  <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
                    className={cn("group flex items-center gap-3 rounded-[13px] px-3 py-2.5 text-[13px] font-semibold transition-colors", active ? "bg-brand text-white" : "text-[#b7c8dc] hover:bg-white/[0.06] hover:text-white")}>
                    <Icon className={cn("h-[18px] w-[18px] shrink-0", active ? "text-cyan-light" : "text-[#7f95ad] group-hover:text-cyan-light")} />
                    <span className="min-w-0 flex-1 truncate">{s.label}</span>
                    {s.key === "applications" && openApplications > 0 ? <span className="rounded-full bg-amber px-2 py-0.5 text-[11px] font-bold text-navy-deep">{openApplications > 99 ? "99+" : openApplications}</span> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function Panel(props: Props & { onNavigate?: () => void }) {
  return (
    <>
      <Link href={`/tashkilot/${props.slug}`} onClick={props.onNavigate} className="flex items-center gap-3 px-5 py-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white">
          {props.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- storage'dagi tenant logotipi
            <img src={props.logoUrl} alt="" className="h-full w-full object-contain p-1" />
          ) : <Avatar name={props.name} size={40} />}
        </span>
        <span className="min-w-0"><span className="line-clamp-2 text-sm font-bold leading-tight text-white">{props.name}</span><span className="block text-[11px] text-cyan-light/70">Liderlar ensiklopediyasi</span></span>
      </Link>
      <Navigation slug={props.slug} sections={props.sections} openApplications={props.openApplications} onNavigate={props.onNavigate} />
      <div className="shrink-0 border-t border-white/10 p-3">
        <div className="flex items-center gap-3 px-1">
          <div className="min-w-0 flex-1"><p className="truncate text-[13px] font-bold text-white">{props.roleName}</p><p className="truncate text-[11px] text-[#7f95ad]">{props.email}</p></div>
          <form action={props.signOutAction}><button type="submit" aria-label="Chiqish" title="Chiqish" className="rounded-lg p-2 text-[#7f95ad] transition hover:bg-white/10 hover:text-coral"><LogOut className="h-4 w-4" /></button></form>
        </div>
        <Link href={props.platform ? "/ensiklopediyalar/nazorat" : "/tashkilot"} className="mt-2 block rounded-[12px] px-2 py-1.5 text-xs font-semibold text-cyan-light/80 hover:bg-white/[0.06]">{props.platform ? "Platforma paneliga qaytish" : "Boshqa tashkilotga o‘tish"}</Link>
      </div>
    </>
  );
}

export function OrgShell({ children, banner, ...props }: Props & { children: ReactNode; banner?: ReactNode }) {
  const { open, setOpen } = useMobileNavigation();
  const drawer = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!open) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawer.current?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { setOpen(false); return; }
      if (event.key !== "Tab") return;
      const items = drawer.current?.querySelectorAll<HTMLElement>("a[href], button:not([disabled])");
      if (!items?.length) return;
      const [first, last] = [items[0], items[items.length - 1]];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = overflow; document.removeEventListener("keydown", onKey); document.getElementById("org-menu-trigger")?.focus({ preventScroll: true }); };
  }, [open, setOpen]);

  return (
    <>
      <aside className="sticky top-0 z-40 hidden h-screen w-[264px] shrink-0 flex-col bg-navy-sidebar lg:flex"><Panel {...props} /></aside>
      {open ? (
        <div className="fixed inset-0 z-[70] bg-navy-deep/60 lg:hidden" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <aside ref={drawer} role="dialog" aria-modal="true" aria-label="Tashkilot menyusi" className="relative flex h-[100dvh] w-[300px] max-w-[calc(100vw-2rem)] flex-col bg-navy-sidebar pb-[env(safe-area-inset-bottom)] shadow-pop">
            <button type="button" onClick={() => setOpen(false)} aria-label="Yopish" className="absolute right-3 top-6 z-10 rounded-lg p-1.5 text-[#7f95ad] hover:text-white"><X className="h-5 w-5" /></button>
            <Panel {...props} onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      ) : null}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-line bg-card/90 px-4 backdrop-blur-md md:px-8">
          <button id="org-menu-trigger" type="button" onClick={() => setOpen(true)} aria-label="Menyuni ochish" aria-expanded={open} className="flex h-10 w-10 items-center justify-center rounded-[14px] border border-line bg-card text-ink-soft lg:hidden"><Menu className="h-5 w-5" /></button>
          <p className="min-w-0 flex-1 truncate text-sm font-bold text-ink lg:invisible">{props.name}</p>
          {props.siteUrl ? <a href={props.siteUrl} target="_blank" rel="noopener noreferrer" className="flex h-10 items-center gap-2 rounded-[14px] border border-line bg-card px-3.5 text-sm font-bold text-ink transition hover:border-brand/50"><ExternalLink className="h-4 w-4" /><span className="hidden sm:inline">Saytni ochish</span></a> : null}
          <AdminThemeToggle />
        </header>
        <main className="mx-auto w-full max-w-[1500px] flex-1 px-4 py-6 md:px-8">{banner}{children}</main>
      </div>
    </>
  );
}
