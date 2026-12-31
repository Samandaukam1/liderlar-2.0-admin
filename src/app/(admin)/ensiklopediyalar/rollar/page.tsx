import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { RoleMatrix } from "@/components/encyclopedia/platform-controls";
import { must } from "@/lib/encyclopedia/result";

export const metadata = { title: "Rollar va ruxsatlar" };
export const dynamic = "force-dynamic";

export default async function RolesPage() {
  const ctx = await requirePermission("encyclopedias.view");
  const db = createSupabaseAdminClient();
  const [roles, permissions, granted] = await Promise.all([
    db.from("encyclopedia_roles").select("slug, name, description, rank").order("rank", { ascending: false }),
    db.from("encyclopedia_permissions").select("key, label, group_label").order("sort_order"),
    db.from("encyclopedia_role_permissions").select("role_slug, permission_key").limit(1000),
  ]);
  return (
    <>
      <PageHeader title="Rollar va ruxsatlar" description="Bu jadval barcha tashkilotlarga birdek ta’sir qiladi. O‘zgarish bazada darhol kuchga kiradi." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Rollar" }]} />
      <RoleMatrix editable={ctx.permissions.has("encyclopedias.manage")}
        roles={(must(roles) ?? []) as { slug: string; name: string; description: string | null; rank: number }[]}
        permissions={(must(permissions) ?? []) as { key: string; label: string; group_label: string }[]}
        granted={(must(granted) ?? []).map((g) => `${g.role_slug}:${g.permission_key}`)} />
    </>
  );
}
