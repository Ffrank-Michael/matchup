import type * as React from "react";

/** A list of markets in one rounded box. */
export function RowList({ children }: { children: React.ReactNode }) {
  return <ul className="divide-y divide-border overflow-hidden rounded-[26px] border border-border bg-card">{children}</ul>;
}

/** A list with nothing in it, or still loading. */
export function ListNote({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-[26px] border border-dashed border-border px-5 py-8 text-center text-[14px] text-muted-foreground">
      {children}
    </p>
  );
}
