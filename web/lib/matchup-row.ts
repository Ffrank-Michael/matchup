// The row that holds the Coin vs Coin cards. Plain .ts (createElement, no JSX) so the node tests can render it
// (lib/matchup-row.test.ts).
//
// Laptop: the cards share one row. One pair is full width, two are two equal halves, three are three equal thirds; a fourth
// starts a new row, still in thirds. Every row has the same height (auto-rows-fr) and every card stretches to it.
// Phone: one card per row, full width.
import { createElement, type ReactNode } from "react";

export const MAX_PER_ROW = 3;

/** How many cards share a row on a laptop: 1 to 3. */
export const matchupColumns = (pairs: number) => Math.min(MAX_PER_ROW, Math.max(1, pairs));

// Written out in full so Tailwind finds each class in the source.
const LAPTOP_COLUMNS = { 1: "lg:grid-cols-1", 2: "lg:grid-cols-2", 3: "lg:grid-cols-3" } as const;

/** The grid classes for `pairs` cards. */
export const matchupRowClass = (pairs: number) =>
  `grid grid-cols-1 gap-2 lg:auto-rows-fr lg:gap-3 ${LAPTOP_COLUMNS[matchupColumns(pairs) as 1 | 2 | 3]}`;

/** The row itself: `children` are the cards, one per pair. */
export function MatchupRow({ pairs, children }: { pairs: number; children?: ReactNode }) {
  return createElement("div", { "data-testid": "matchup-row", "data-columns": matchupColumns(pairs), className: matchupRowClass(pairs) }, children);
}
