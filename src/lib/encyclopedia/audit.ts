import "server-only";
import { loadAuditActors } from "@/lib/audit-actors";
import type { AuditRow } from "@/components/encyclopedia/audit-table";
import { ACTOR_KIND } from "./config";

const GROUPS: Record<string, string> = {
  encyclopedia: "Tashkilot va holat", application: "Arizalar", membership: "A’zolik", article: "Maqolalar", event: "Tadbirlar", certificate: "Sertifikatlar", points: "Ballar",
  branding: "Brendlash", module: "Modullar", domain: "Domenlar", admin: "Administratorlar", onboarding: "Tashkilot anketasi", panel: "Panelga kirish",
};

export const auditFilters = () => [
  { key: "amal", label: "Bo‘lim", options: Object.entries(GROUPS).map(([value, label]) => ({ value, label })) },
  { key: "kim", label: "Kim", options: Object.entries(ACTOR_KIND).map(([value, label]) => ({ value, label })) },
];

/** Filtr qiymatlari faqat ma'lum ro'yxatdan o'tadi. PostgREST `%` = hammasi. */
export const auditMatch = (filters: Record<string, string>) => ({
  action: filters.amal && filters.amal in GROUPS ? `${filters.amal}.%` : "%",
  kinds: filters.kim && filters.kim in ACTOR_KIND ? [filters.kim] : Object.keys(ACTOR_KIND),
});

/** `hidePlatformNames` — tashkilot admini platforma xodimining ismini emas, rolini ko'radi. */
export async function toAuditRows(data: unknown[], hidePlatformNames = false): Promise<AuditRow[]> {
  const rows = data as (Omit<AuditRow, "actor" | "organization"> & { encyclopedias?: { name: string } | null })[];
  const actors = await loadAuditActors(rows.filter((r) => !(hidePlatformNames && r.actor_kind === "super_admin")));
  return rows.map(({ encyclopedias, ...r }) => ({
    ...r, id: String(r.id), organization: encyclopedias?.name ?? null,
    actor: !r.actor_id ? (r.actor_kind === "system" ? "Tizim" : "Havola orqali") : hidePlatformNames && r.actor_kind === "super_admin" ? "Platforma administratori" : actors.actorOf(r.actor_id).name,
  }));
}
