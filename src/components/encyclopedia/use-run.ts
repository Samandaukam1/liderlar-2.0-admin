"use client";

import { useCallback, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/ui/toast";

type Result = { ok: true; message?: string } | { ok: false; error: string };

/** Server action + holat + xabar + yangilash. Har tugma uchun bitta naqsh. */
export function useRun() {
  const [pending, start] = useTransition();
  const { toast } = useToast();
  const router = useRouter();
  const run = useCallback(<T extends Result>(work: () => Promise<T>, onSuccess?: (result: Extract<T, { ok: true }>) => void) => {
    start(async () => {
      try {
        const result = await work();
        if (!result) return; // action redirect qildi
        if (!result.ok) { toast("error", "Bajarilmadi", result.error); return; }
        if (result.message) toast("success", result.message);
        onSuccess?.(result as Extract<T, { ok: true }>);
        router.refresh();
      } catch (error) {
        if (typeof (error as { digest?: unknown })?.digest === "string" && String((error as { digest: string }).digest).startsWith("NEXT_")) throw error;
        toast("error", "Server bilan aloqa uzildi", "Internetni tekshirib, qayta urinib ko‘ring.");
      }
    });
  }, [router, toast]);
  return { pending, run };
}
