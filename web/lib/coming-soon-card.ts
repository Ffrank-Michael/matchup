// A Coin vs Coin pair that is not live yet (SOL vs HYPE), as a "Coming soon" card in the Coin vs Coin row. Plain .ts
// (createElement, no JSX) so the node tests can render it (lib/site-wording.test.ts).
//
// It has the face-off shape of the live card (components/kairo/matchup-card.tsx): two coin panels and a small "vs" between them,
// and one centered line under them, here the "Coming soon" label. It is not a button or a link and has no hover: it cannot be
// used. It reads nothing from the chain: no price, no change, no ratio, no round times, no countdown. The panels are a little
// faded; the words stay easy to read.
import { createElement as h } from "react";

import { COMING_SOON, comingSoonLabel } from "./coin-vs-coin.ts";
import { CARD_TITLE } from "./text-styles.ts";

export function ComingSoonCard({ a, b, index }: { a: string; b: string; index: number }) {
  const panel = (coin: string) =>
    h(
      "span",
      {
        "data-testid": `soon-panel-${coin}`,
        className: "flex min-w-0 flex-col rounded-xl border border-border bg-muted/20 px-2.5 py-2.5 opacity-80 @[360px]:px-4 @[360px]:py-3.5",
      },
      h("span", { className: `${CARD_TITLE} text-muted-foreground` }, coin),
      h("span", { className: "mt-2 block truncate text-[22px] font-semibold leading-none tracking-[-0.03em] text-foreground @[360px]:mt-3 @[360px]:text-[30px] @[720px]:text-[36px]" }, coin),
    );
  return h(
    "div",
    { "data-testid": "coming-soon-card", className: "relative flex min-w-0" },
    h(
      "div",
      {
        role: "group",
        "aria-label": comingSoonLabel(a, b),
        style: { animationDelay: `${index * 70}ms` },
        className: "kairo-rise flex w-full min-w-0 cursor-default select-none flex-col rounded-2xl border border-dashed border-border bg-card p-2.5 text-card-foreground lg:rounded-[26px] lg:p-4",
      },
      h(
        "span",
        { className: "@container block w-full" },
        h(
          "span",
          { className: "grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 @[360px]:gap-3" },
          panel(a),
          h("span", { "aria-hidden": true, className: "grid size-6 place-items-center rounded-full border border-border bg-card text-[10px] font-semibold leading-none text-muted-foreground @[360px]:size-8 @[360px]:text-[12px]" }, "vs"),
          panel(b),
        ),
      ),
      h(
        "span",
        { className: "mt-auto flex justify-center pt-2.5 lg:pt-3" },
        h("span", { "data-testid": "coming-soon", className: "rounded-full border border-foreground/30 bg-muted px-3 py-1 text-[12px] font-semibold leading-none text-foreground" }, COMING_SOON),
      ),
    ),
  );
}

/** The Coin vs Coin row's cards after the live ones: one Coming soon card per pair that has no live market yet. */
export const comingSoonCards = (pairs: readonly { key: string; a: string; b: string }[], firstIndex: number) =>
  pairs.map((p, i) => h(ComingSoonCard, { key: `soon-${p.key}`, a: p.a, b: p.b, index: firstIndex + i }));
