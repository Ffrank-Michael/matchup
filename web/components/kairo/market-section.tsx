import type * as React from "react";

import { SECTION_HEADING, SECTION_NOTE } from "@/lib/text-styles";

/**
 * A top-level section of the home page ("Up or Down", "Coin vs Coin"): a heading, optional smaller words next to it, then its
 * cards. The heading has no side padding, so its left edge is the cards' left edge. `children` is the grid of cards.
 */
export function MarketSection({ id, heading, note, children }: { id: string; heading: string; note?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={`${id}-heading`} data-testid={`section-${id}`} className="flex flex-col gap-3 lg:gap-4">
      <h2 id={`${id}-heading`} className={SECTION_HEADING}>
        {heading}
        {note ? <span className={SECTION_NOTE}>{` · ${note}`}</span> : null}
      </h2>
      {children}
    </section>
  );
}
