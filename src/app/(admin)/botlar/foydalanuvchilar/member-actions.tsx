"use client";

import { useState, useTransition } from "react";
import { UserCheck, UserX } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { ConfirmDialog } from "@/components/ui/overlays";
import { useToast } from "@/components/ui/toast";
import { reviewBotMember } from "./actions";

export function MemberActions({ id, name, status, active }: { id: string; name: string; status: string; active: boolean }) {
  const [pending, startTransition] = useTransition();
  const [rejectOpen, setRejectOpen] = useState(false);
  const { toast } = useToast();
  function review(decision: "approved" | "rejected") {
    startTransition(async () => {
      try {
        const result = await reviewBotMember(id, decision);
        if (!result.ok) { toast("error", "Xatolik", result.error); return; }
        setRejectOpen(false);
        toast("success", decision === "approved" ? "Botga a’zo qilindi" : "Ruxsat berilmadi");
      } catch { toast("error", "Amal bajarilmadi. Qayta urinib ko‘ring."); }
    });
  }
  return (
    <div className="flex flex-wrap gap-2">
      {(status !== "approved" || !active) && <Button type="button" size="sm" disabled={pending} onClick={() => review("approved")}><UserCheck className="h-4 w-4" aria-hidden="true" /> Botga a’zo qilish</Button>}
      {status !== "rejected" && <Button type="button" size="sm" variant="secondary" disabled={pending} onClick={() => setRejectOpen(true)}><UserX className="h-4 w-4" aria-hidden="true" /> {status === "pending" ? "Rad etish" : "Ruxsatni bekor qilish"}</Button>}
      <ConfirmDialog open={rejectOpen} onClose={() => { if (!pending) setRejectOpen(false); }} onConfirm={() => review("rejected")}
        title={status === "pending" ? "So‘rovni rad etish" : "Ruxsatni bekor qilish"}
        description={`${name} botdan foydalana olmaydi va keyingi postlarni olmaydi. Foydalanuvchiga xabar yuborilmaydi.`}
        confirmLabel={status === "pending" ? "Rad etish" : "Ruxsatni bekor qilish"} danger loading={pending} />
    </div>
  );
}
