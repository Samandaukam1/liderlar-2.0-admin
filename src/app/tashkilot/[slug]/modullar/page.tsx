import { PageHeader } from "@/components/admin/page-header";
import { Badge } from "@/components/admin/badges";
import { ModuleSwitch } from "@/components/encyclopedia/org-forms";
import { requireOrg } from "@/lib/encyclopedia/context";
import type { SlugPage } from "@/lib/encyclopedia/page-types";
import { must } from "@/lib/encyclopedia/result";

export const metadata = { title: "Modullar" };
interface Row { module_key: string; state: string; is_granted: boolean; encyclopedia_module_registry: { name: string; description: string; availability: "ready" | "planned" | "locked"; sort_order: number } }

export default async function OrganizationModulesPage({ params }: SlugPage) {
  const ctx = await requireOrg((await params).slug, "modules.view");
  const rows = ((must(await ctx.db.from("encyclopedia_modules").select("module_key, state, is_granted, encyclopedia_module_registry(name, description, availability, sort_order)").eq("encyclopedia_id", ctx.org.id)) ?? []) as unknown as Row[])
    .sort((a, b) => a.encyclopedia_module_registry.sort_order - b.encyclopedia_module_registry.sort_order);
  const manage = ctx.can("modules.manage");
  const groups = [
    { title: "Ishlaydigan modullar", text: "O‘chirilgan modul saytdan, menyudan va paneldan darhol yo‘qoladi. Ma’lumotlari saqlanadi.", rows: rows.filter((r) => r.encyclopedia_module_registry.availability === "ready") },
    { title: "Hali tayyor emas", text: "Bu modullar tashkilotlar uchun ishlab chiqilmagan. “Tez kunda” deb e’lon qilish mumkin, yoqib bo‘lmaydi.", rows: rows.filter((r) => r.encyclopedia_module_registry.availability !== "ready") },
  ];
  return (
    <>
      <PageHeader title="Modullar" />
      <div className="space-y-8">
        {groups.map((group) => (
          <section key={group.title}>
            <h2 className="text-lg font-bold text-ink">{group.title}</h2>
            <p className="mb-4 mt-1 max-w-2xl text-sm text-ink-soft">{group.text}</p>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {group.rows.map(({ module_key, state, is_granted, encyclopedia_module_registry: m }) => (
                <article key={module_key} className="flex flex-col rounded-[20px] border border-line bg-card p-5">
                  <h3 className="flex items-start justify-between gap-2 text-base font-bold text-ink">{m.name}{!is_granted ? <Badge accent="neutral">Platforma yopgan</Badge> : m.availability === "locked" ? <Badge accent="neutral">Qulflangan</Badge> : null}</h3>
                  <p className="mb-4 mt-1 flex-1 text-sm leading-relaxed text-ink-soft">{m.description}</p>
                  {m.availability === "locked" ? null : <ModuleSwitch slug={ctx.org.slug} moduleKey={module_key} name={m.name} state={state} options={m.availability === "ready" ? ["enabled", "disabled", "coming_soon"] : ["disabled", "coming_soon"]} disabled={!manage || !is_granted} />}
                </article>
              ))}
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
