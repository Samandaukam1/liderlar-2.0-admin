import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Badge } from "@/components/admin/badges";
import { AdminRowControls, InviteAdmin, InviteList } from "@/components/encyclopedia/admins";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";
import { EmptyState } from "@/components/ui/feedback";
import { formatTashkentDate } from "@/lib/tashkent-day";

export const metadata = { title: "Administratorlar" };
interface Row { id: string; user_id: string; full_name: string | null; email: string; role_slug: string; role_name: string; role_rank: number; status: "active" | "disabled"; telegram_linked: boolean; created_at: string }

export default async function OrganizationAdminsPage({ params }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "admins.view");
  const manage = ctx.can("admins.manage");
  const [admins, rolesResult, invites] = await Promise.all([
    ctx.db.rpc("encyclopedia_admins_list", { p_encyclopedia: ctx.org.id }),
    ctx.db.from("encyclopedia_roles").select("slug, name, rank").order("rank", { ascending: false }),
    ctx.db.from("encyclopedia_admin_invites").select("id, email, expires_at, encyclopedia_roles(name)").eq("encyclopedia_id", ctx.org.id).is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(30),
  ]);
  const rows = (must(admins) ?? []) as Row[];
  // O'zidan past darajadagi rollar: bazadagi `encyclopedia_invite_admin` tekshiruvi bilan bir xil.
  const roles = ((must(rolesResult) ?? []) as { slug: string; name: string; rank: number }[]).filter((r) => r.rank < ctx.org.role_rank);
  const columns: Column<Row>[] = [
    { key: "name", header: "Administrator", render: (r) => <span><b className="block text-ink">{r.full_name || "Ism kiritilmagan"}{r.user_id === ctx.userId ? " (siz)" : ""}</b><span className="break-all text-xs text-ink-soft">{r.email}</span></span> },
    { key: "role", header: "Rol", render: (r) => r.role_name },
    { key: "tg", header: "Telegram", render: (r) => <span className="text-ink-soft">{r.telegram_linked ? "Ulangan" : "Ulanmagan"}</span> },
    { key: "status", header: "Holat", render: (r) => <Badge accent={r.status === "active" ? "mint" : "neutral"}>{r.status === "active" ? "Faol" : "O‘chirilgan"}</Badge> },
    { key: "since", header: "Qo‘shilgan", desktopOnly: true, render: (r) => <span className="text-xs text-ink-soft">{formatTashkentDate(r.created_at)}</span> },
    ...(manage ? [{ key: "actions", header: "", action: true, className: "text-right", render: (r: Row) => r.user_id !== ctx.userId && r.role_rank < ctx.org.role_rank ? <AdminRowControls slug={ctx.org.slug} id={r.id} name={r.full_name || r.email} role={r.role_slug} status={r.status} roles={roles} /> : null }] : []),
  ];
  return (
    <>
      <PageHeader title="Administratorlar" description="Bu odamlar faqat shu ensiklopediyani boshqaradi. O‘zingizdan past darajadagi rollarni bera olasiz." actions={manage && roles.length ? <InviteAdmin roles={roles} slug={ctx.org.slug} /> : null} />
      <InviteList manage={manage} invites={(must(invites) ?? []).map((i) => ({ id: i.id as string, email: i.email as string, expires: i.expires_at as string, role: (i.encyclopedia_roles as unknown as { name: string } | null)?.name ?? "", slug: ctx.org.slug }))} />
      <DataTable columns={columns} rows={rows} empty={<EmptyState title="Administrator yo‘q" description="Birinchi administratorni taklif qiling." />} />
    </>
  );
}
