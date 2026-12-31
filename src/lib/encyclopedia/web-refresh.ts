import "server-only";
import { after } from "next/server";
import { encyclopediaSiteOrigin } from "./site";

/**
 * Ommaviy saytga "shu tashkilot keshi eskirdi" signali. `public-profile-refresh`
 * bilan bir xil naqsh: javobni kutmaydi, xatosi amalni buzmaydi, yo'qolsa
 * kesh o'z muddatida baribir yangilanadi.
 */
export function refreshEncyclopediaSite(encyclopedia: { id: string; slug: string }, hosts: readonly string[] = []): void {
  const key = process.env.LIDERLAR_PUBLIC_CONTENT_API_KEY?.trim();
  if (!key) return;
  const send = async () => {
    try {
      const response = await fetch(`${encyclopediaSiteOrigin()}/api/revalidate/encyclopedia`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-liderlar-api-key": key },
        body: JSON.stringify({ id: encyclopedia.id, slug: encyclopedia.slug, hosts }),
        cache: "no-store",
        signal: AbortSignal.timeout(3000),
      });
      if (!response.ok) console.error("[encyclopedia] sayt keshi yangilanmadi:", response.status);
    } catch (error) {
      console.error("[encyclopedia] sayt keshi signali ketmadi:", error instanceof Error ? error.message : String(error));
    }
  };
  try { after(send); } catch { void send(); }
}
