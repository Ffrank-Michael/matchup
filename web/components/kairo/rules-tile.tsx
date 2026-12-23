import Link from "next/link";
import type * as React from "react";

import { Tile } from "./tile";

/** The rules of a market in a few short lines, with the exact text folded away under "Exact rule". */
export function RulesTile({ lines, exact, link }: { lines: readonly React.ReactNode[]; exact?: React.ReactNode; link: { href: string; label: string } | null }) {
  return (
    <Tile title="Rules" index={3}>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-[14px] leading-relaxed text-muted-foreground">
        {lines.map((l, i) => (
          <li key={i}>{l}</li>
        ))}
      </ul>
      {exact ? (
        <details className="mt-4 rounded-2xl border border-border px-4 py-3 text-[13px]">
          <summary className="cursor-pointer rounded-md font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">Exact rule</summary>
          <div className="mt-2 flex flex-col gap-2 leading-relaxed text-muted-foreground">{exact}</div>
        </details>
      ) : null}
      {link ? (
        <Link href={link.href} className="mt-4 self-start rounded-md text-[13px] font-semibold underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          {link.label}
        </Link>
      ) : null}
    </Tile>
  );
}
