"use client";
import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { prepareEvidenceImage } from "@/lib/candidates/evidence-image-client";

// Old PDFs are previewed on the admin's device only, at most two at a time.
let running = 0;
const waiting: (() => void)[] = [];
async function previewSlot<T>(work: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>(resolve => waiting.push(resolve));
  else running++;
  try { return await work(); }
  finally { const next = waiting.shift(); if (next) next(); else running--; }
}

export function CertificatePdfPreview({ href }: { href: string }) {
  const container = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [status, setStatus] = useState("PDF rasmi tayyorlanmoqda…");
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | null = null;
    let started = false;
    const load = () => {
      if (started) return;
      started = true;
      void previewSlot(async () => {
        if (controller.signal.aborted) return;
        const response = await fetch(href, { signal: controller.signal, cache: "no-store" });
        if (!response.ok) throw new Error("PDF yuklanmadi");
        const blob = await response.blob();
        if (controller.signal.aborted) return;
        const file = await prepareEvidenceImage(new File([blob], "dalil.pdf", { type: "application/pdf" }));
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(file);
        setUrl(objectUrl);
      }).catch(() => {
        if (!controller.signal.aborted) setStatus("PDF rasmi tayyorlanmadi. “Dalilni ochish” orqali ko‘ring.");
      });
    };
    const observer = typeof IntersectionObserver === "undefined" ? null : new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { observer?.disconnect(); load(); }
    });
    if (observer && container.current) observer.observe(container.current);
    else load();
    return () => { controller.abort(); observer?.disconnect(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [href]);
  return <div ref={container} className="mb-3 min-h-24 w-full max-w-sm overflow-hidden rounded-xl border border-line bg-white">
    {url ? <a href={url} target="_blank" rel="noopener noreferrer" aria-label="PDF dalil rasmini kattalashtirish"><Image src={url} alt="Sertifikat dalili" width={640} height={450} unoptimized className="h-44 w-full object-contain p-2" /></a> : <p className="p-4 text-xs text-slate-600">{status}</p>}
  </div>;
}
