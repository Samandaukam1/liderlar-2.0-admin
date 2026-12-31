import { PageHeader } from "@/components/admin/page-header";
import { SettingsForm } from "@/components/encyclopedia/org-forms";
import { countryName } from "@/lib/encyclopedia/config";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";

export const metadata = { title: "Tashkilot ma’lumotlari" };

export default async function OrganizationSettingsPage({ params }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "settings.manage");
  const row = must(await ctx.db.from("encyclopedias").select("name, short_name, type_slug, country_code, region, description, website_url, public_email, public_phone, address, socials").eq("id", ctx.org.id).single()) as Record<string, unknown>;
  const text = (key: string) => (row[key] as string | null) ?? "";
  return (
    <>
      <PageHeader title="Tashkilot ma’lumotlari" description={`${ctx.org.name}, ${ctx.org.type_name}, ${countryName(text("country_code"))}. To‘liq nom, tur va davlatni platforma administratori o‘zgartiradi.`} />
      <SettingsForm slug={ctx.org.slug} initial={{ name: text("name"), short_name: text("short_name"), type_slug: text("type_slug"), country_code: text("country_code"), region: text("region"), description: text("description"), website_url: text("website_url"), public_email: text("public_email"), public_phone: text("public_phone"), address: text("address"), socials: (row.socials ?? {}) as Record<string, string> }} />
    </>
  );
}
