"use client";

import { ErrorState } from "@/components/ui/feedback";
import { Button } from "@/components/ui/primitives";

export default function OrganizationError({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return <div className="space-y-4"><ErrorState title="Sahifa ochilmadi" description={`Ma’lumotlar o‘zgarmadi. Qayta urinib ko‘ring.${error.digest ? ` Kod: ${error.digest}` : ""}`} /><div className="text-center"><Button onClick={() => unstable_retry()}>Qayta urinish</Button></div></div>;
}
