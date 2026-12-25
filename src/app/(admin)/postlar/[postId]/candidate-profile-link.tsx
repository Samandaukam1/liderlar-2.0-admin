"use client";

import Link, { useLinkStatus } from "next/link";
import { LoaderCircle, UserRound } from "lucide-react";

function ProfileLinkLabel() {
  const { pending } = useLinkStatus();
  return <span aria-busy={pending} className={`inline-flex items-center gap-2 transition-opacity duration-150 ${pending ? "opacity-70" : "opacity-100"}`}>
    {pending ? <LoaderCircle className="h-4 w-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />}
    <span className="grid">
      <span className={`col-start-1 row-start-1 ${pending ? "invisible" : "visible"}`}>Nomzod profiliga o‘tish</span>
      <span role="status" aria-live="polite" className="col-start-1 row-start-1">{pending ? "O‘tilmoqda…" : ""}</span>
    </span>
  </span>;
}

export function CandidateProfileLink({ candidateId }: { candidateId: string }) {
  return <Link href={`/candidates/${candidateId}`} className="inline-flex min-h-10 items-center justify-center rounded-[14px] border border-line-strong bg-card px-4 py-2 text-sm font-bold text-ink transition hover:border-brand/50 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
    <ProfileLinkLabel />
  </Link>;
}
