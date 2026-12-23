// Short titles made from the exact on-chain question.  Run:  node --test lib/event-title.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import { shortDay, shortTitle } from "./event-title.ts";

const at = Date.UTC(2026, 11, 29, 17) / 1000;
const t = (question: string, resultTime = at, zone = "UTC") => shortTitle({ question, resultTime }, zone);

test("the markets on testnet now", () => {
  assert.equal(t("[TEST PRICES] Will Bitcoin be at or above $48,000 on 29 December 2026 at 17:00 UTC?"), "Bitcoin at $48,000 or higher on 29 Dec?");
  assert.equal(t("Will OpenAI have the #1 AI model on the Arena text leaderboard on 31 January 2027 at 17:00 UTC?", Date.UTC(2027, 0, 31, 17) / 1000), "OpenAI has the #1 AI model on 31 Jan?");
  assert.equal(t("Will US yearly inflation (CPI) for December 2026 be exactly 3.3%?"), "US inflation exactly 3.3% for December?");
  assert.equal(t("Will INEC declare Bola Tinubu the winner of Nigeria's 2027 presidential election?"), "Bola Tinubu wins Nigeria's 2027 election?");
});

test("the day is the visitor's own day", () => {
  const late = Date.UTC(2026, 11, 29, 23, 30) / 1000;
  assert.equal(shortDay(late, "UTC"), "29 Dec");
  assert.equal(shortDay(late, "Africa/Lagos"), "30 Dec");
});

test("a question no pattern knows keeps its words and its meaning", () => {
  assert.equal(t("Will it rain in Lagos on 3 March 2027?"), "Will it rain in Lagos on 3 Mar?");
  assert.equal(t("Will X happen?"), "Will X happen?");
});
