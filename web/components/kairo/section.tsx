import type * as React from "react";

import { SECTION_HEADING } from "@/lib/text-styles";

/** A part of a page: a heading, an optional link or control on its right, and what is in it. */
export function Section({ id, heading, action, children }: { id: string; heading: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} data-testid={`section-${id}`} className="flex scroll-mt-4 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h2 id={`${id}-heading`} className={SECTION_HEADING}>
          {heading}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
