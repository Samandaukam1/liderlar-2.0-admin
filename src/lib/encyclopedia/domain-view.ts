import "server-only";
import type { DomainRow } from "./domain-service";
import { DEFAULT_CNAME_TARGET, dnsInstructions, type DnsRecord } from "./domains";

export const DOMAIN_VIEW_COLUMNS = "id, encyclopedia_id, hostname, kind, status, is_primary, redirect_to_primary, verification_token, dns_verified_at, routing_verified_at, ssl_status, last_checked_at, last_error";

/** Vercel har loyihaga o'z CNAME nishonini beradi. U ma'lum bo'lsa env orqali ko'rsatiladi. */
const cnameTarget = () => {
  const raw = process.env.ENCYCLOPEDIA_CNAME_TARGET?.trim().toLowerCase().replace(/\.$/, "");
  return raw && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(raw) ? raw : DEFAULT_CNAME_TARGET;
};

export function domainView(row: DomainRow, slug: string, organization?: string) {
  const { verification_token, encyclopedia_id: _tenant, ...rest } = row;
  void _tenant;
  const records: DnsRecord[] = dnsInstructions({ hostname: row.hostname, kind: row.kind, verification_token }, cnameTarget());
  return { ...rest, slug, organization, records };
}
