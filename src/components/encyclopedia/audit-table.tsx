import { DataTable, type Column } from "@/components/admin/data-table";
import { Badge } from "@/components/admin/badges";
import { EmptyState } from "@/components/ui/feedback";
import { ScrollText } from "lucide-react";
import { ACTOR_KIND, AUDIT_ACTION_LABELS } from "@/lib/encyclopedia/config";
import { formatTashkent } from "@/lib/tashkent-day";

export interface AuditRow { id: string; actor_id: string | null; actor_kind: string; action: string; entity_type: string; entity_id: string | null; details: Record<string, unknown>; created_at: string; organization?: string | null; actor: string }

const DETAIL_LABELS: Record<string, string> = {
  title: "Nomi", status: "Holat", reason: "Sabab", from: "Avval", to: "Keyin", role: "Rol", email: "Email", permission: "Ruxsat", allowed: "Berildi", granted: "Ochildi", points: "Ball",
  code: "Kod", version: "Versiya", state: "Holat", label: "Nomi", days: "Kun", note: "Izoh", name: "Nomi", style: "Uslub", palette: "Palitra", kind: "Turi", change: "O‘zgarish",
  slug_from: "Eski manzil", slug_to: "Yangi manzil", active: "Faol", owned: "Egalik", routed: "Yo‘naltirilgan", published: "Nashr", from_version: "Tiklangan versiya", source: "Manba", fields: "Maydonlar", is_active: "Faol", reissued: "Qayta berildi",
};
const show = (value: unknown) => (typeof value === "boolean" ? (value ? "ha" : "yo‘q") : Array.isArray(value) ? value.join(", ") : typeof value === "object" ? JSON.stringify(value) : String(value));

export function AuditTable({ rows, showOrganization = false }: { rows: AuditRow[]; showOrganization?: boolean }) {
  const columns: Column<AuditRow>[] = [
    { key: "time", header: "Vaqt", className: "whitespace-nowrap", render: (r) => <span className="text-xs text-ink-soft">{formatTashkent(r.created_at)}</span> },
    { key: "action", header: "Amal", render: (r) => <span className="font-semibold text-ink">{AUDIT_ACTION_LABELS[r.action] ?? r.action}</span> },
    ...(showOrganization ? [{ key: "org", header: "Ensiklopediya", render: (r: AuditRow) => <span className="text-sm">{r.organization ?? "—"}</span> }] : []),
    { key: "actor", header: "Kim", render: (r) => <span><span className="block font-semibold text-ink">{r.actor}</span><Badge accent={r.actor_kind === "super_admin" ? "coral" : "neutral"}>{ACTOR_KIND[r.actor_kind] ?? r.actor_kind}</Badge></span> },
    {
      key: "details", header: "Tafsilot", desktopOnly: true, render: (r) => {
        const entries = Object.entries(r.details ?? {}).filter(([, v]) => v !== null && v !== "" && v !== undefined).slice(0, 5);
        return entries.length ? <span className="block max-w-md space-y-0.5 text-xs text-ink-soft">{entries.map(([k, v]) => <span key={k} className="block break-words"><b className="font-semibold text-ink">{DETAIL_LABELS[k] ?? k}:</b> {show(v).slice(0, 160)}</span>)}</span> : <span className="text-ink-soft">—</span>;
      },
    },
  ];
  return <DataTable columns={columns} rows={rows} empty={<EmptyState icon={<ScrollText className="h-7 w-7" />} title="Yozuv yo‘q" description="Tanlangan shart bo‘yicha faoliyat topilmadi." />} />;
}
