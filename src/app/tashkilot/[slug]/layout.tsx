import type { ReactNode } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { AdminTheme } from "@/components/admin/admin-theme";
import { MobileNavigationProvider } from "@/components/admin/mobile-navigation";
import { OrgShell } from "@/components/encyclopedia/org-shell";
import { signOutAction } from "@/lib/actions/auth";
import { ENCYCLOPEDIA_STATUS, visibleSections } from "@/lib/encyclopedia/config";
import { getOrgContext, logOrg } from "@/lib/encyclopedia/context";
import { publicUrl } from "@/lib/encyclopedia/site";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import "../../(admin)/admin-theme.css";

export const dynamic = "force-dynamic";

/** Super admin tashkilot paneliga kirsa jurnalda iz qoladi — soatiga ko'pi bilan bitta yozuv. */
async function recordPlatformVisit(encyclopediaId: string, userId: string) {
  const { data } = await createSupabaseAdminClient().from("encyclopedia_audit_logs").select("id").eq("encyclopedia_id", encyclopediaId).eq("actor_id", userId).eq("action", "panel.open").gt("created_at", new Date(Date.now() - 3600_000).toISOString()).limit(1);
  if (!data?.length) await logOrg(encyclopediaId, userId, "panel.open", "encyclopedia", encyclopediaId);
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }) {
  const ctx = await getOrgContext((await params).slug);
  return { title: { default: ctx?.org.short_name ?? "Tashkilot paneli", template: `%s — ${ctx?.org.short_name ?? "Tashkilot"}` } };
}

export default async function OrganizationLayout({ children, params }: { children: ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const ctx = await getOrgContext(slug);
  if (!ctx) redirect("/tashkilot");
  const { org } = ctx;
  const [theme, open] = await Promise.all([
    cookies().then((jar) => (jar.get("liderlar-admin-theme")?.value === "dark" ? "dark" as const : "light" as const)),
    ctx.can("applications.view") ? ctx.db.from("encyclopedia_applications").select("id", { count: "exact", head: true }).eq("encyclopedia_id", org.id).eq("status", "submitted") : Promise.resolve({ count: 0 }),
    org.platform && !org.admin_id ? recordPlatformVisit(org.id, ctx.userId) : Promise.resolve(),
  ]);
  const live = org.status === "active";

  return (
    <AdminTheme initialTheme={theme} cookieName="liderlar-admin-theme">
      <MobileNavigationProvider>
        <OrgShell slug={org.slug} name={org.name} logoUrl={org.logo_url} roleName={org.role_name ?? "Platforma administratori"} email={ctx.email} platform={org.platform} signOutAction={signOutAction}
          sections={visibleSections(org.permissions, org.modules)} openApplications={open.count ?? 0} siteUrl={live ? publicUrl(org) : null}
          banner={live ? null : (
            <div role="status" className="mb-6 rounded-[18px] border border-amber/40 bg-amber/12 px-5 py-4 text-sm text-ink">
              <b>{ENCYCLOPEDIA_STATUS[org.status].label}.</b>{" "}
              {org.status === "suspended" ? `Sayt yopilgan, panel faqat ko‘rish rejimida.${org.status_reason ? ` Sabab: ${org.status_reason}` : ""}` : "Sayt hali ochilmagan. Brend, modul va sahifalarni tayyorlab turing, platforma administratori tekshirib faollashtiradi."}
            </div>
          )}>
          {children}
        </OrgShell>
      </MobileNavigationProvider>
    </AdminTheme>
  );
}
