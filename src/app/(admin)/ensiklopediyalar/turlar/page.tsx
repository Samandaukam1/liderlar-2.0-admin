import { requirePermission } from "@/lib/auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/admin/page-header";
import { DataTable, type Column } from "@/components/admin/data-table";
import { Badge } from "@/components/admin/badges";
import { TypeForm } from "@/components/encyclopedia/platform-controls";
import { listTypes, type TypeRow } from "@/lib/encyclopedia/platform-data";
import { must } from "@/lib/encyclopedia/result";

export const metadata = { title: "Tashkilot turlari" };
export const dynamic = "force-dynamic";

export default async function TypesPage() {
  const ctx = await requirePermission("encyclopedias.view");
  const manage = ctx.permissions.has("encyclopedias.manage");
  const [types, used] = await Promise.all([listTypes(), createSupabaseAdminClient().from("encyclopedia_types").select("slug, encyclopedias(count)")]);
  const counts = new Map((must(used) ?? []).map((r) => [r.slug as string, (r.encyclopedias as unknown as { count: number }[])[0]?.count ?? 0]));
  type Row = TypeRow & { id: string };
  const columns: Column<Row>[] = [
    { key: "name", header: "Turi", render: (r) => <span className="font-bold text-ink">{r.name}</span> },
    { key: "used", header: "Ensiklopediyalar", render: (r) => counts.get(r.slug) ?? 0 },
    { key: "order", header: "Tartib", desktopOnly: true, render: (r) => <span className="text-ink-soft">{r.sort_order}</span> },
    { key: "state", header: "Holat", render: (r) => <Badge accent={r.is_active ? "mint" : "neutral"}>{r.is_active ? "Tanlovda bor" : "Yashirilgan"}</Badge> },
    ...(manage ? [{ key: "edit", header: "", action: true, className: "text-right", render: (r: Row) => <TypeForm type={r} /> }] : []),
  ];
  return (
    <>
      <PageHeader title="Tashkilot turlari" description="Yangi tur qo‘shish mumkin. Ishlatilgan tur o‘chirilmaydi, faqat tanlovdan yashiriladi." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Turlar" }]} actions={manage ? <TypeForm nextOrder={Math.max(0, ...types.filter((t) => t.sort_order < 900).map((t) => t.sort_order)) + 10} /> : null} />
      <DataTable columns={columns} rows={types.map((t) => ({ ...t, id: t.slug }))} />
    </>
  );
}
