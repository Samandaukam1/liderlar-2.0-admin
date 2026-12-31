"use client";

import { useState } from "react";
import { ChevronDown, RefreshCw, Star } from "lucide-react";
import { Button, Card, FormField, Input } from "@/components/ui/primitives";
import { Badge } from "@/components/admin/badges";
import { addDomainAction, updateDomainAction, verifyDomainAction } from "@/lib/actions/org";
import { DOMAIN_STATUS, SSL_STATUS } from "@/lib/encyclopedia/config";
import type { DnsRecord } from "@/lib/encyclopedia/domains";
import { formatTashkent } from "@/lib/tashkent-day";
import { cn } from "@/lib/utils";
import { ActionButton, CopyField } from "./parts";
import { useRun } from "./use-run";

export interface DomainView {
  id: string; slug: string; organization?: string; hostname: string; kind: string; status: string; is_primary: boolean; redirect_to_primary: boolean;
  dns_verified_at: string | null; routing_verified_at: string | null; ssl_status: string; last_checked_at: string | null; last_error: string | null; records: DnsRecord[];
}

export function DomainCard({ domain, manage, hasPrimary }: { domain: DomainView; manage: boolean; hasPrimary: boolean }) {
  const { pending, run } = useRun();
  const [open, setOpen] = useState(domain.status !== "active" && domain.status !== "disabled");
  const status = DOMAIN_STATUS[domain.status];
  const ssl = SSL_STATUS[domain.ssl_status];
  const act = (change: Parameters<typeof updateDomainAction>[2]) => () => updateDomainAction(domain.slug, domain.id, change);
  return (
    <Card>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="flex flex-wrap items-center gap-2 break-all text-base font-bold text-ink">{domain.hostname}{domain.is_primary ? <Badge accent="brand"><Star className="h-3 w-3" />Asosiy</Badge> : null}{domain.redirect_to_primary ? <Badge accent="lavender">Asosiy domenga yo‘naltiradi</Badge> : null}</h3>
          <p className="mt-0.5 text-xs text-ink-soft">{[domain.organization, domain.kind === "subdomain" ? "Liderlar subdomeni" : "Tashkilot domeni", domain.last_checked_at ? `Tekshirilgan: ${formatTashkent(domain.last_checked_at)}` : "Hali tekshirilmagan"].filter(Boolean).join(", ")}</p>
        </div>
        <Badge accent={status.accent}>{status.label}</Badge>
      </div>
      <ul className="mt-4 grid gap-2 sm:grid-cols-3">
        {([["Egalik", domain.dns_verified_at ? "Tasdiqlangan" : "Tasdiqlanmagan", Boolean(domain.dns_verified_at)], ["Yo‘naltirish", domain.routing_verified_at ? "Bizning sayt ochiladi" : "Hali ochilmaydi", Boolean(domain.routing_verified_at)], ["SSL", ssl.label, domain.ssl_status === "issued"]] as const).map(([label, value, ok]) => (
          <li key={label} className="rounded-[14px] border border-line px-3 py-2"><span className="block text-xs text-ink-soft">{label}</span><span className={cn("text-sm font-bold", ok ? "text-[#1d8a6b]" : "text-ink")}>{value}</span></li>
        ))}
      </ul>
      {domain.last_error && domain.status !== "disabled" ? <p role="status" className="mt-3 rounded-[14px] bg-amber/12 px-3 py-2 text-sm text-[#946a10]">{domain.last_error}</p> : null}
      {domain.status !== "disabled" ? (
        <>
          <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="mt-4 flex items-center gap-1.5 text-sm font-bold text-brand"><ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} />DNS yozuvlari</button>
          {open ? (
            <ol className="mt-3 space-y-4">
              {domain.records.map((r, i) => (
                <li key={r.type + r.name} className="rounded-[16px] border border-line p-4">
                  <p className="mb-3 text-sm font-bold text-ink">{i + 1}. {r.type} yozuvi <span className="font-normal text-ink-soft">({r.purpose.toLowerCase()})</span></p>
                  <div className="grid gap-3 md:grid-cols-2"><CopyField label="Nomi" value={r.name} /><CopyField label="Qiymati" value={r.value} /></div>
                </li>
              ))}
              <li className="text-xs leading-relaxed text-ink-soft">Yozuvlarni domen sotib olingan joyda kiriting. DNS yangilanishi bir necha daqiqadan 48 soatgacha davom etadi. Domen egaligi va sayt ochilishi tasdiqlanmaguncha faol bo‘lmaydi.</li>
            </ol>
          ) : null}
        </>
      ) : null}
      {manage && domain.status !== "disabled" ? (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">
          <Button size="sm" disabled={pending} onClick={() => run(() => verifyDomainAction(domain.slug, domain.id))}><RefreshCw className={cn("h-3.5 w-3.5", pending && "animate-spin")} />{pending ? "Tekshirilmoqda…" : "Tekshirish"}</Button>
          {domain.status === "active" && !domain.is_primary ? <ActionButton size="sm" variant="secondary" action={act("primary")}>Asosiy qilish</ActionButton> : null}
          {domain.status === "active" && !domain.is_primary && hasPrimary ? <ActionButton size="sm" variant="secondary" action={act(domain.redirect_to_primary ? "no_redirect" : "redirect")}>{domain.redirect_to_primary ? "Yo‘naltirishni o‘chirish" : "Asosiyga yo‘naltirish"}</ActionButton> : null}
          <ActionButton size="sm" variant="ghost" danger action={act("disable")} confirm={{ title: "Domenni o‘chirish", description: `${domain.hostname} orqali sayt ochilmay qoladi. Sayt liderlar.uz/e/${domain.slug} manzilida ishlayveradi.`, label: "O‘chirish" }}>O‘chirish</ActionButton>
        </div>
      ) : null}
    </Card>
  );
}

export function AddDomain({ slug }: { slug: string }) {
  const { pending, run } = useRun();
  const [host, setHost] = useState("");
  return (
    <Card>
      <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); run(() => addDomainAction(slug, host), () => setHost("")); }}>
        <FormField label="O‘z domeningizni ulash" htmlFor="new-domain" hint="Masalan: yetakchilar.universitet.uz" className="min-w-[240px] flex-1"><Input id="new-domain" required value={host} onChange={(e) => setHost(e.target.value)} placeholder="domen.uz" autoCapitalize="none" spellCheck={false} /></FormField>
        <Button type="submit" disabled={pending || host.trim().length < 4}>{pending ? "Qo‘shilmoqda…" : "Qo‘shish"}</Button>
      </form>
    </Card>
  );
}
