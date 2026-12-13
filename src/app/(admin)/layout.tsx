import { cookies } from "next/headers";
import { requireAdmin } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { MobileNavigationProvider } from "@/components/admin/mobile-navigation";
import { AdminSidebar } from "@/components/admin/sidebar";
import { AdminTopbar } from "@/components/admin/topbar";
import { signOutAction } from "@/lib/actions/auth";
import { getBranding } from "@/lib/branding/service";
import { AdminTheme } from "@/components/admin/admin-theme";
import "./admin-theme.css";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const ctx = await requireAdmin();
  const themeCookie = "liderlar-admin-theme";
  const initialTheme = (await cookies()).get(themeCookie)?.value === "dark" ? "dark" : "light";

  let unreadCount = 0;
  try {
    const admin = createSupabaseAdminClient();
    const { count } = await admin
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .or(`recipient_id.eq.${ctx.userId},recipient_id.is.null`)
      .is("read_at", null);
    unreadCount = count ?? 0;
  } catch {
    // notifications table not migrated yet — panel still works
  }

  const permissions = Array.from(ctx.permissions);
  // Xatoni o'zi yutadi — logo bezak, u tufayli panel ochilmay qolmaydi.
  const branding = await getBranding();

  return (
    <AdminTheme initialTheme={initialTheme} cookieName={themeCookie}>
      <MobileNavigationProvider>
      <AdminSidebar
        fullName={ctx.fullName}
        email={ctx.email}
        avatarUrl={ctx.avatarUrl}
        roles={ctx.roles}
        permissions={permissions}
        logoUrl={branding.logoUrl}
        signOutAction={signOutAction}
      />
      <div className="flex min-w-0 flex-1 flex-col">
        <AdminTopbar
          permissions={permissions}
          unreadCount={unreadCount}
        />
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 md:px-8">
          {children}
        </main>
        <footer className="mx-auto w-full max-w-[1600px] px-4 pb-4 text-center md:px-8">
          <a
            href="https://t.me/jaxongirman"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[11px] text-[#7f95ad] transition hover:text-cyan-light"
          >
            Jaxongirmans IT TEAMS tomonidan ishlab chiqilgan
          </a>
        </footer>
      </div>
      </MobileNavigationProvider>
    </AdminTheme>
  );
}
