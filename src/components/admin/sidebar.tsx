"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useMobileNavigation } from "./mobile-navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ChevronsLeft,
  ChevronsRight,
  LogOut,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { visibleGroups } from "./nav-data";
import { Avatar, RoleBadge } from "./badges";

interface SidebarProps {
  fullName: string;
  email: string;
  avatarUrl: string | null;
  roles: string[];
  permissions: string[];
  /** Admin paneldan yuklangan logotip. `null` — standart "L" belgisi. */
  logoUrl: string | null;
  signOutAction: () => Promise<void>;
}

function NavList({
  permissions,
  collapsed,
  onNavigate,
}: {
  permissions: string[];
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const groups = visibleGroups(permissions);

  return (
    <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-4" aria-label="Asosiy menyu">
      {groups.map((group) => (
        <div key={group.label}>
          {!collapsed && (
            <p className="mb-1.5 px-3 text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-light/50">
              {group.label}
            </p>
          )}
          <ul className="space-y-0.5">
            {group.items.map((item) => {
              const active =
                item.href === "/" || item.exact
                  ? pathname === item.href
                  : pathname.startsWith(item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex items-center gap-3 rounded-[13px] px-3 py-2 text-[13px] font-semibold transition-colors duration-150",
                      active
                        ? "bg-gradient-to-r from-brand/80 to-electric/70 text-white shadow-[0_6px_18px_rgba(22,119,255,0.35)]"
                        : "text-[#b7c8dc] hover:bg-white/[0.06] hover:text-white",
                      collapsed && "justify-center px-2",
                    )}
                  >
                    <item.icon
                      className={cn(
                        "h-[18px] w-[18px] shrink-0",
                        active ? "text-cyan-light" : "text-[#7f95ad] group-hover:text-cyan-light",
                      )}
                    />
                    {!collapsed && <span className="truncate">{item.label}</span>}
                    {active && !collapsed && (
                      <motion.span
                        layoutId="nav-dot"
                        className="absolute right-3 h-1.5 w-1.5 rounded-full bg-cyan"
                      />
                    )}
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

function Profile({
  fullName,
  email,
  avatarUrl,
  roles,
  collapsed,
  signOutAction,
}: SidebarProps & { collapsed: boolean }) {
  return (
    <div className="shrink-0 border-t border-white/10 p-3">
      <div className={cn("flex items-center gap-3", collapsed && "justify-center")}>
        <Avatar name={fullName} src={avatarUrl} size={34} />
        {!collapsed && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-bold text-white">{fullName}</p>
            <p className="truncate text-[11px] text-[#7f95ad]">{email}</p>
          </div>
        )}
        <form action={signOutAction}>
          <button
            type="submit"
            title="Chiqish"
            aria-label="Chiqish"
            className="rounded-lg p-1.5 text-[#7f95ad] transition hover:bg-white/10 hover:text-coral"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </form>
      </div>
      {!collapsed && roles.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {roles.map((r) => (
            <RoleBadge key={r} role={r} />
          ))}
        </div>
      )}
    </div>
  );
}

function Logo({ collapsed, logoUrl, onNavigate }: { collapsed: boolean; logoUrl: string | null; onNavigate?: () => void }) {
  return (
    <Link href="/" onClick={onNavigate} className="flex items-center gap-2.5 px-5 py-5">
      {logoUrl ? (
        // Oddiy <img>: manba Supabase Storage'da va loyihada next/image
        // uchun remotePatterns sozlanmagan (media kutubxonasi ham
        // shunday ishlaydi).
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={logoUrl}
          alt=""
          className="h-9 w-9 shrink-0 rounded-xl bg-white/10 object-contain p-0.5"
        />
      ) : (
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan to-electric font-display text-lg font-bold text-white shadow-[0_6px_20px_rgba(0,199,232,0.4)]">
          L
        </span>
      )}
      {!collapsed && (
        <span className="min-w-0">
          <span className="block font-display text-[15px] font-semibold uppercase tracking-[0.12em] text-white">
            Liderlar.uz
          </span>
          <span className="block text-[10px] font-bold uppercase tracking-[0.2em] text-cyan-light/70">
            Admin 2.5
          </span>
        </span>
      )}
    </Link>
  );
}

export function AdminSidebar(props: SidebarProps) {
  const [collapsed, setCollapsed] = useState(false);
  const { open: mobileOpen, setOpen: setMobileOpen } = useMobileNavigation();
  const drawer = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!mobileOpen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    drawer.current?.querySelector<HTMLButtonElement>('button[aria-label="Yopish"]')?.focus();
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.preventDefault(); setMobileOpen(false); }
    };
    const desktop = window.matchMedia("(min-width: 1024px)");
    const resize = () => { if (desktop.matches) setMobileOpen(false); };
    resize();
    document.addEventListener("keydown", escape);
    desktop.addEventListener("change", resize);
    return () => {
      document.body.style.overflow = overflow;
      document.removeEventListener("keydown", escape);
      desktop.removeEventListener("change", resize);
      document.getElementById("admin-mobile-menu-trigger")?.focus({ preventScroll: true });
    };
  }, [mobileOpen, setMobileOpen]);

  return (
    <>
      {/* Desktop sidebar */}
      <motion.aside
        animate={{ width: collapsed ? 76 : 264 }}
        transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
        className="sticky top-0 z-40 hidden h-screen shrink-0 flex-col bg-navy-sidebar lg:flex"
      >
        <div className="flex items-center justify-between pr-3">
          <Logo collapsed={collapsed} logoUrl={props.logoUrl} />
          <button
            onClick={() => setCollapsed((v) => !v)}
            aria-label={collapsed ? "Menyuni kengaytirish" : "Menyuni yig‘ish"}
            className="rounded-lg p-1.5 text-[#7f95ad] transition hover:bg-white/10 hover:text-white"
          >
            {collapsed ? (
              <ChevronsRight className="h-4 w-4" />
            ) : (
              <ChevronsLeft className="h-4 w-4" />
            )}
          </button>
        </div>
        <NavList permissions={props.permissions} collapsed={collapsed} />
        <Profile {...props} collapsed={collapsed} />
      </motion.aside>

      {/* Mobile drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[70] bg-navy-deep/50 backdrop-blur-sm lg:hidden"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setMobileOpen(false);
            }}
          >
            <motion.aside
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ duration: 0.26, ease: [0.22, 1, 0.36, 1] }}
              ref={drawer}
              id="admin-mobile-sidebar"
              role="dialog"
              aria-modal="true"
              aria-label="Asosiy menyu"
              onKeyDown={event => {
                if (event.key !== "Tab") return;
                const items = drawer.current?.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex="0"]');
                if (!items?.length) return;
                const first = items[0], last = items[items.length - 1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
              }}
              className="mr-auto flex h-[100dvh] w-[300px] max-w-[calc(100vw-2rem)] flex-col bg-navy-sidebar pb-[env(safe-area-inset-bottom)] shadow-pop"
            >
              <div className="flex items-center justify-between pr-3">
                <Logo collapsed={false} logoUrl={props.logoUrl} onNavigate={() => setMobileOpen(false)} />
                <button
                  onClick={() => setMobileOpen(false)}
                  aria-label="Yopish"
                  className="rounded-lg p-1.5 text-[#7f95ad] hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
              <NavList
                permissions={props.permissions}
                collapsed={false}
                onNavigate={() => setMobileOpen(false)}
              />
              <Profile {...props} collapsed={false} />
            </motion.aside>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
