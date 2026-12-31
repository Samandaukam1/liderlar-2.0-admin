import Link from "next/link";
import { redirect } from "next/navigation";
import { LockKeyhole } from "lucide-react";
import { EmptyState } from "@/components/ui/feedback";
import { getOrgContext } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";

export const metadata = { title: "Bo‘lim yopiq" };

export default async function OrganizationForbiddenPage({ params }: SlugPage) {
  const ctx = await getOrgContext((await params).slug);
  if (!ctx) redirect("/tashkilot");
  return <EmptyState icon={<LockKeyhole className="h-7 w-7" />} title="Bu bo‘lim siz uchun yopiq" description={`Rolingizda (${ctx.org.role_name ?? "ko‘rish"}) bunga ruxsat yo‘q yoki modul o‘chirilgan. Kerak bo‘lsa, ensiklopediya egasiga murojaat qiling.`}
    action={<Link href={`/tashkilot/${ctx.org.slug}`} className="text-sm font-bold text-brand hover:underline">Dashboardga qaytish</Link>} />;
}
