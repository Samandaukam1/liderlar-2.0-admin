import "server-only";
import { headers } from "next/headers";

/** Joriy admin panel manzili: havolalar aynan ochilgan deploy'ga ishora qiladi. */
export async function adminBaseUrl(): Promise<string> {
  const incoming = await headers();
  const host = incoming.get("x-forwarded-host") ?? incoming.get("host") ?? "";
  const local = /^(localhost|127\.0\.0\.1)(:|$)/.test(host);
  return `${incoming.get("x-forwarded-proto") ?? (local ? "http" : "https")}://${host}`;
}
