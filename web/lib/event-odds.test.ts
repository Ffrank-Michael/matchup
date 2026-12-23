// What $1 pays, against the contract's own answers.  Run:  node --test lib/event-odds.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { dollarPays, liquidityOf, paysFor, sideOdds } from "./event-odds.ts";

test("the same payout as the EventMarket contract quoted on Arc testnet (YES, 1 USDC, 23 Dec 2026)", () => {
  for (const [raw, price, payout] of [
    [5231157034751046824466332n, 0.3845, 2.259677],
    [5097727239116325325997647n, 0.375, 2.298682],
    [2635573943574668331454809n, 0.85, 1.140048],
  ] as const) assert.ok(Math.abs(paysFor(liquidityOf(raw), price)! - payout) < 0.00001, String(price));
});

test("the line on YES and NO: the chance and what $1 pays, rounded down", () => {
  assert.deepEqual(sideOdds(5.763684988966921, 0.42), { yes: "42% · $1 pays $2.12", no: "58% · $1 pays $1.61" });
  assert.equal(dollarPays(2.635573943574668, 0.85), "$1 pays $1.14");
  const { yes, no } = sideOdds(5, 0.999);
  assert.equal(parseInt(yes) + parseInt(no), 100);
});

test("no payout is shown when the contract would refuse the call, or the numbers make no sense", () => {
  assert.equal(paysFor(2, 0.985), null); // pushes the side above 99%
  for (const [b, p] of [[0, 0.5], [5, 0], [5, 1], [NaN, 0.5]]) assert.equal(paysFor(b, p), null);
  assert.equal(sideOdds(2, 0.985).yes, "99%");
});
