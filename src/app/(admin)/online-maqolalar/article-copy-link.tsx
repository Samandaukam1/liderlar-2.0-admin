"use client";

import { useRef } from "react";
import { Link2 } from "lucide-react";
import { Button } from "@/components/ui/primitives";
import { useToast } from "@/components/ui/toast";

export function ArticleCopyLink({ url }: { url: string }) {
  const { toast } = useToast();
  const copying = useRef(false);
  async function copy() {
    if (copying.current) return;
    copying.current = true;
    try { await navigator.clipboard.writeText(url); toast("success", "Maqola havolasi nusxalandi"); }
    catch { toast("error", "Havolani nusxalab bo‘lmadi"); }
    finally { copying.current = false; }
  }
  return <Button type="button" variant="secondary" size="sm" className="min-h-9 whitespace-nowrap" onClick={copy}><Link2 className="h-4 w-4" aria-hidden="true" />Havolani nusxalash</Button>;
}
