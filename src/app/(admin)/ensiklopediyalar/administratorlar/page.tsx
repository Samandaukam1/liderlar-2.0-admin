import { ShieldCheck } from "lucide-react";
import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, Pagination, type Column } from "@/components/admin/data-table";
import { DataTableToolbar } from "@/components/admin/toolbar";
import { Badge, CandidateMiniCard } from "@/components/admin/badges";
import { EmptyState, ErrorState } from "@/components/ui/feedback";
import { AdminRowControls, InviteAdmin, InviteList } from "@/components/encyclopedia/admins";
import type { SearchParams } from "@/lib/encyclopedia/page-types";
import { organizationOptions } from "@/lib/encyclopedia/platform-data";
import { must } from "@/lib/encyclopedia/result";
import { listRange, PAGE_SIZE, parseListParams } from "@/lib/list";
import { formatTashkentDate } from "@/lib/tashkent-day";

export const metadata = { title: "Tashkilot administratorlari" };
export const dynamic = "force-dynamic";

interface Row { id: string; user_id: string; role_slug: string; status: "active" | "disabled"; telegram_id: number | null; created_at: string; encyclopedias: { slug: string; name: string }; encyclopedia_roles: { name: string } }

export default async function OrganizationAdminsPage({ searchParams }: { searchParams: SearchParams }) {
  const ctx = await requirePermission("encyclopedias.view");
  const manage = ctx.permissions.has("encyclopedias.manage");
  const { page, filters } = parseListParams(await searchParams, ["rol", "holat", "ens"]);
  const db = createSupabaseAdminClient();
  const [organizations, rolesResult, invitesResult] = await Promise.all([
    organizationOptions(),
    db.from("encyclopedia_roles").select("slug, name, rank").order("rank", { ascending: false }),
    db.from("encyclopedia_admin_invites").select("id, email, expires_at, encyclopedias(slug, name), encyclopedia_roles(name)").is("accepted_at", null).is("revoked_at", null).gt("expires_at", new Date().toISOString()).order("created_at", { ascending: false }).limit(50),
  ]);
  const roles = (must(rolesResult) ?? []) as { slug: string; name: string; rank: number }[];
  let query = db.from("encyclopedia_admins").select("id, user_id, role_slug, status, telegram_id, created_at, encyclopedias!inner(slug, name), encyclopedia_roles(name)", { count: "exact" }).order("created_at", { ascending: false }).range(...listRange(page));
  if (filters.rol && roles.some((r) => r.slug === filters.rol)) query = query.eq("role_slug", filters.rol);
  if (["active", "disabled"].includes(filters.holat)) query = query.eq("status", filters.holat);
  if (organizations.some((o) => o.slug === filters.ens)) query = query.eq("encyclopedias.slug", filters.ens);
  const { data, count, error } = await query;
  const rows = (data ?? []) as unknown as Row[];
  const ids = [...new Set(rows.map((r) => r.user_id))];
  const { data: profiles } = ids.length ? await db.from("profiles").select("id, full_name, avatar_url").in("id", ids) : { data: [] };
  const people = new Map((profiles ?? []).map((p) => [p.id as string, p as { full_name: string | null; avatar_url: string | null }]));

  const columns: Column<Row>[] = [
    { key: "person", header: "Administrator", render: (r) => <CandidateMiniCard name={people.get(r.user_id)?.full_name || "Ism kiritilmagan"} avatarUrl={people.get(r.user_id)?.avatar_url} meta={r.telegram_id ? "Telegram ulangan" : "Telegram ulanmagan"} /> },
    { key: "org", header: "Ensiklopediya", render: (r) => <span className="font-semibold text-ink">{r.encyclopedias.name}</span> },
    { key: "role", header: "Rol", render: (r) => r.encyclopedia_roles.name },
    { key: "status", header: "Holat", render: (r) => <Badge accent={r.status === "active" ? "mint" : "neutral"}>{r.status === "active" ? "Faol" : "O‘chirilgan"}</Badge> },
    { key: "since", header: "Qo‘shilgan", desktopOnly: true, render: (r) => <span className="text-xs text-ink-soft">{formatTashkentDate(r.created_at)}</span> },
    ...(manage ? [{ key: "actions", header: "", action: true, className: "text-right", render: (r: Row) => <AdminRowControls slug={r.encyclopedias.slug} id={r.id} name={people.get(r.user_id)?.full_name || "administrator"} role={r.role_slug} status={r.status} roles={roles} /> }] : []),
  ];

  return (
    <>
      <PageHeader title="Administratorlar" description="Tashkilot administratori faqat o‘z ensiklopediyasini ko‘radi. Liderlar.uz admin paneliga kira olmaydi." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Administratorlar" }]}
        actions={manage && organizations.length ? <InviteAdmin roles={roles} organizations={organizations} /> : null} />
      <InviteList manage={manage} invites={(must(invitesResult) ?? []).map((i) => ({ id: i.id as string, email: i.email as string, expires: i.expires_at as string, role: (i.encyclopedia_roles as unknown as { name: string }).name, slug: (i.encyclopedias as unknown as { slug: string }).slug, organization: (i.encyclopedias as unknown as { name: string }).name }))} />
      <DataTableToolbar searchable={false} filters={[
        { key: "ens", label: "Ensiklopediya", options: organizations.map((o) => ({ value: o.slug, label: o.name })) },
        { key: "rol", label: "Rol", options: roles.map((r) => ({ value: r.slug, label: r.name })) },
        { key: "holat", label: "Holat", options: [{ value: "active", label: "Faol" }, { value: "disabled", label: "O‘chirilgan" }] },
      ]} />
      {error ? <ErrorState title="Ro‘yxat olinmadi" description={error.message} /> : (
        <>
          <DataTable columns={columns} rows={rows} empty={<EmptyState icon={<ShieldCheck className="h-7 w-7" />} title="Administrator topilmadi" description="Ensiklopediya egasini email orqali taklif qiling." />} />
          <Pagination page={page} pageSize={PAGE_SIZE} total={count ?? 0} />
        </>
      )}
    </>
  );
}
