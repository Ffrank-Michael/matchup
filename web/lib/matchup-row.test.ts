// node --test lib/matchup-row.test.ts
// The Coin vs Coin row, rendered with one, two, three and four pairs: on a laptop they share one row (full width, halves, thirds)
// and wrap after three; on a phone every card is full width; all rows are the same height.
import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { MatchupRow, matchupColumns } from "./matchup-row.ts";

const PAIRS = ["ETH vs BTC", "SOL vs BTC", "SOL vs HYPE", "XRP vs BTC"];

/** The row rendered with the first `n` pairs, each as a stand-in card. */
function render(n: number) {
  const cards = PAIRS.slice(0, n).map((p) => createElement("div", { key: p, "data-card": p }, p));
  const html = renderToStaticMarkup(createElement(MatchupRow, { pairs: n }, cards));
  const row = /<div data-testid="matchup-row" data-columns="(\d)" class="([^"]+)">/.exec(html);
  assert.ok(row, html);
  return { columns: Number(row[1]), classes: row[2].split(" "), cards: html.match(/data-card=/g)?.length ?? 0 };
}

test("one pair: one card, full width", () => {
  const r = render(1);
  assert.equal(r.cards, 1);
  assert.equal(r.columns, 1);
  assert.ok(r.classes.includes("lg:grid-cols-1"));
});

test("two pairs: two equal halves in one row", () => {
  const r = render(2);
  assert.equal(r.cards, 2);
  assert.equal(r.columns, 2);
  assert.ok(r.classes.includes("lg:grid-cols-2"));
});

test("three pairs: three equal thirds in one row", () => {
  const r = render(3);
  assert.equal(r.cards, 3);
  assert.equal(r.columns, 3);
  assert.ok(r.classes.includes("lg:grid-cols-3"));
});

test("four pairs: still thirds, the fourth wraps to a new row", () => {
  const r = render(4);
  assert.equal(r.cards, 4);
  assert.equal(r.columns, 3);
  assert.equal(matchupColumns(7), 3);
});

test("every case: full width on a phone, equal row heights, one grid for all", () => {
  for (const n of [1, 2, 3, 4]) {
    const { classes } = render(n);
    assert.ok(classes.includes("grid-cols-1"), `phone: one card per row (${n})`);
    assert.ok(classes.includes("lg:auto-rows-fr"), `rows the same height (${n})`);
    assert.equal(classes.filter((c) => c.startsWith("lg:grid-cols-")).length, 1);
  }
});
