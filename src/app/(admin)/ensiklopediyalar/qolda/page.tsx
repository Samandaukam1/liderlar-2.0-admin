import { requirePermission } from "@/lib/auth";
import { PageHeader } from "@/components/admin/page-header";
import { OrganizationEditor } from "@/components/encyclopedia/organization-editor";
import { activeTypes, readyModules } from "@/lib/encyclopedia/platform-data";

export const metadata = { title: "Qo‘lda qo‘shish" };
export const dynamic = "force-dynamic";

export default async function ManualCreatePage() {
  await requirePermission("encyclopedias.manage");
  const [types, modules] = await Promise.all([activeTypes(), readyModules()]);
  return (
    <>
      <PageHeader title="Qo‘lda qo‘shish" description="Tashkilot ma’lumotlarini kiriting. Logotip va dizayn keyingi qadamda, brendlash bo‘limida sozlanadi." breadcrumbs={[{ label: "Ensiklopediyalar", href: "/ensiklopediyalar" }, { label: "Qo‘lda qo‘shish" }]} />
      <OrganizationEditor mode={{ kind: "create" }} types={types} modules={modules} />
    </>
  );
}
