"use client";

import { useState, useTransition } from "react";
import { Button, FormField, Input } from "@/components/ui/primitives";
import { acceptInviteAction, registerInviteAction } from "@/lib/actions/org-public";

export function AcceptInvite({ token }: { token: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  return <div><Button size="lg" disabled={pending} onClick={() => start(async () => { const r = await acceptInviteAction(token); if (r && !r.ok) setError(r.error); })}>{pending ? "Qabul qilinmoqda…" : "Taklifni qabul qilish"}</Button>{error ? <p role="alert" className="mt-3 text-sm font-semibold text-[#a33232]">{error}</p> : null}</div>;
}

export function RegisterInvite({ token, email }: { token: string; email: string }) {
  const [pending, start] = useTransition();
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  return (
    <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setError(""); start(async () => { const r = await registerInviteAction(token, { full_name: name, password }); if (r && !r.ok) setError(r.error); }); }}>
      <FormField label="Email" htmlFor="i-email"><Input id="i-email" type="email" value={email} readOnly autoComplete="username" /></FormField>
      <FormField label="Ism-familiya" htmlFor="i-name"><Input id="i-name" required minLength={3} maxLength={160} autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} /></FormField>
      <FormField label="Parol" htmlFor="i-pass" hint="Kamida 10 belgi"><Input id="i-pass" type="password" required minLength={10} maxLength={200} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} /></FormField>
      {error ? <p role="alert" className="text-sm font-semibold text-[#a33232]">{error}</p> : null}
      <Button type="submit" size="lg" disabled={pending} className="w-full">{pending ? "Akkaunt ochilmoqda…" : "Akkaunt ochish va kirish"}</Button>
    </form>
  );
}
