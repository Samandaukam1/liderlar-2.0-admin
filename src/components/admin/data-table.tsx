import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Sahifalash ALOHIDA, MIJOZ komponentida: u manzil qatoridagi
 * filtrlarni o'zi o'qiydi. Bu yerdan qayta eksport qilinadi,
 * shuning uchun mavjud importlar o'zgarishsiz ishlaydi.
 */
export { Pagination } from "./pagination";

export interface Column<T> {
  key: string;
  header: string;
  className?: string;
  /** Hidden below md — table collapses into card view on mobile. */
  desktopOnly?: boolean;
  /** Mobile action controls stay outside the card link. */
  action?: boolean;
  render: (row: T) => ReactNode;
}

/**
 * Server-rendered data table with sticky header, hover states and a built-in
 * mobile card view. Pagination is server-side via ?page= searchParam.
 */
export function DataTable<T extends { id: string }>({
  columns,
  rows,
  rowHref,
  rowPrefetch,
  empty,
  mobileCardWrapper,
}: {
  columns: Column<T>[];
  rows: T[];
  rowHref?: (row: T) => string;
  rowPrefetch?: boolean;
  empty?: ReactNode;
  mobileCardWrapper?: (row: T, children: ReactNode) => ReactNode;
}) {
  if (rows.length === 0 && empty) return <>{empty}</>;

  const actions = columns.filter(column => column.action && !column.desktopOnly);
  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-x-auto rounded-table border border-line bg-card shadow-card md:block">
        <table className="w-full min-w-[720px] border-collapse text-sm">
          <thead className="sticky top-0 z-10">
            <tr className="border-b border-line bg-surface/90 backdrop-blur">
              {columns.map((col) => (
                <th
                  key={col.key}
                  className={cn(
                    "px-4 py-3 text-left text-[11px] font-bold uppercase tracking-[0.08em] text-ink-soft",
                    col.className,
                  )}
                >
                  {col.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                className="group border-b border-line/60 transition-colors last:border-0 hover:bg-brand/[0.04]"
              >
                {columns.map((col, i) => (
                  <td key={col.key} className={cn("px-4 py-3 align-middle", col.className)}>
                    {rowHref && i === 0 ? (
                      <Link href={rowHref(row)} prefetch={rowPrefetch} className="block">
                        {col.render(row)}
                      </Link>
                    ) : (
                      col.render(row)
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile card view */}
      <div className="space-y-3 md:hidden">
        {rows.map((row) => {
          const inner = (
            <div className={cn("p-4", !actions.length && "rounded-card border border-line bg-card shadow-card")}>
              {columns
                .filter((c) => !c.desktopOnly && !c.action)
                .map((col) => (
                  <div
                    key={col.key}
                    className="flex items-start justify-between gap-3 py-1.5 first:pt-0 last:pb-0"
                  >
                    <span className="pt-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-soft">
                      {col.header}
                    </span>
                    <span className="min-w-0 text-right text-sm">{col.render(row)}</span>
                  </div>
                ))}
            </div>
          );
          if (mobileCardWrapper) return <div key={row.id}>{mobileCardWrapper(row, inner)}</div>;
          if (actions.length) return <div key={row.id} className="overflow-hidden rounded-card border border-line bg-card shadow-card">
            {rowHref ? <Link href={rowHref(row)} prefetch={rowPrefetch} className="block">{inner}</Link> : inner}
            <div className="flex flex-wrap gap-2 border-t border-line px-4 py-3">{actions.map(column => <div key={column.key} className="flex flex-1 justify-end">{column.render(row)}</div>)}</div>
          </div>;
          return rowHref ? (
            <Link key={row.id} href={rowHref(row)} prefetch={rowPrefetch} className="block">
              {inner}
            </Link>
          ) : (
            <div key={row.id}>{inner}</div>
          );
        })}
      </div>
    </>
  );
}

