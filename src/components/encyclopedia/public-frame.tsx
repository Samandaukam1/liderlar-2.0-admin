import type { ReactNode } from "react";

/** Kirishsiz ochiladigan sahifalar qobig'i. Admin panel ranglaridan mustaqil, doim yorug'. */
export function PublicFrame({ title, text, children, wide = false }: { title: string; text?: ReactNode; children?: ReactNode; wide?: boolean }) {
  return (
    <main className="min-h-screen bg-[#f2f6fa] px-4 py-8 text-ink md:py-14">
      <div className={`mx-auto ${wide ? "max-w-[880px]" : "max-w-[480px]"}`}>
        <p className="text-sm font-bold text-brand">Liderlar.uz ensiklopediyalari</p>
        <h1 className="mt-2 text-3xl font-bold leading-tight tracking-tight text-ink md:text-4xl">{title}</h1>
        {text ? <div className="mt-3 max-w-[62ch] text-base leading-relaxed text-ink-soft">{text}</div> : null}
        {children ? <div className="mt-8">{children}</div> : null}
      </div>
    </main>
  );
}
