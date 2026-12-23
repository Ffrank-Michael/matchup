// node --test lib/events.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  artOf, chances, countryOf, feeOn, FIRST_CONTRACT, isFinished, minSharesFor, MOVE_LIMIT, MOVED_TEXT, myResult, payoutFor, phaseOf, PHASE_TEXT, placesOf, plainQuestion,
  readAmount, safeLink, usesTestPrices, whoDecides, type EventInfo,
} from "./events.ts";

const web = path.resolve(import.meta.dirname, "..");
const e = (over: Partial<EventInfo>): EventInfo => ({
  id: 99, question: "Will it happen?", rules: "YES if so.", source: "https://www.bls.gov/x", topic: "News", byFeed: false,
  lockTime: 1000, resultTime: 5000, deadline: 9000, maxStake: 2_000_000n, liquidity: 5_000_000n * 10n ** 18n, ...over,
});

test("places: Tinubu only in Local under Nigeria; US inflation in both; the rest only in Real World", () => {
  assert.deepEqual(placesOf(e({ id: 7 }), FIRST_CONTRACT), { world: false, country: "Nigeria" });
  assert.deepEqual(placesOf(e({ id: 6, topic: "Economy" }), FIRST_CONTRACT), { world: true, country: "United States" });
  assert.deepEqual(placesOf(e({ id: 5, topic: "AI" }), FIRST_CONTRACT), { world: true, country: null });
  assert.deepEqual(placesOf(e({ id: 7 }), "0xother"), { world: true, country: null }); // ids mean nothing in another contract
});

test("places: later markets say it in their rules", () => {
  assert.equal(countryOf(e({ rules: "YES if so. Place: United States." }), "0xother"), "United States");
  assert.equal(countryOf(e({ rules: "Place: Nigeria. Then more text." }), "0xother"), null);
  assert.equal(countryOf(e({ rules: "Place: Atlantis." }), "0xother"), null);
});

test("our rehearsals are never listed, and the technical labels are taken off the question", () => {
  const r = e({ question: "[REHEARSAL] [TEST PRICES] Will Bitcoin be up?", topic: "Crypto" });
  assert.deepEqual(placesOf(r, null), { world: false, country: null });
  assert.equal(plainQuestion(r.question), "Will Bitcoin be up?");
  assert.ok(usesTestPrices(r));
  assert.ok(!usesTestPrices(e({})));
});

test("states: closed calls wait for a result, a posted result is being checked, finished markets move", () => {
  assert.equal(phaseOf("open", 1000, 999), "open");
  assert.equal(phaseOf("open", 1000, 1000), "waiting");
  assert.equal(phaseOf("proposed", 1000, 6000), "posted");
  assert.equal(PHASE_TEXT.waiting, "Waiting for result");
  assert.equal(PHASE_TEXT.posted, "Result posted, 24 hour check");
  assert.deepEqual((["open", "waiting", "posted", "challenged", "yes", "no", "refunded"] as const).filter(isFinished), ["yes", "no", "refunded"]);
});

test("Your calls: Won, Lost, Refunded, waiting and 24 hour check", () => {
  assert.equal(myResult("yes", true).text, "Won");
  assert.equal(myResult("yes", false).text, "Lost");
  assert.equal(myResult("no", false).text, "Won");
  assert.equal(myResult("refunded", true).text, "Refunded");
  assert.deepEqual(myResult("waiting", true), { kind: null, text: "Waiting for result" });
  assert.deepEqual(myResult("posted", true), { kind: null, text: "Result posted, 24 hour check" });
});

test("chances add up to 100 and never show 0 or 100", () => {
  assert.deepEqual(chances(0.375), { yes: 38, no: 62 });
  assert.deepEqual(chances(0.999), { yes: 99, no: 1 });
  assert.deepEqual(chances(0.0001), { yes: 1, no: 99 });
});

test("payout: the same numbers as the contract gave in the testnet rehearsal", () => {
  // 2 USDC on YES paid 3.532865 after a fee of 0.031283
  const shares = 3_532_865n + 31_283n;
  assert.equal(feeOn(2_000_000n, shares), 31_283n);
  assert.equal(payoutFor(2_000_000n, shares), 3_532_865n);
  assert.equal(feeOn(2n, 1n), 0n);
});

test("a call is cancelled when the odds moved more than 2%, always, and nobody has to choose it", () => {
  assert.equal(MOVE_LIMIT, 2);
  assert.equal(minSharesFor(1_000_000n), 980_000n);
  assert.equal(MOVED_TEXT, "If the odds move too much before your call lands, it is cancelled and you keep your money.");
  const panel = fs.readFileSync(path.join(web, "components/kairo/event-call.tsx"), "utf8");
  assert.match(panel, /getNote=\{isOpen \? MOVED_TEXT : null\}/);
  assert.match(panel, /minSharesFor\(q\.shares\)/);
});

test("amount: 0.50 to 2 USDC per wallet and market, counting earlier calls", () => {
  const max = 2_000_000n;
  assert.equal(readAmount("0.5", max, 0n).raw, 500_000n);
  assert.equal(readAmount("2", max, 0n).raw, max);
  assert.equal(readAmount("1.25", max, 500_000n).raw, 1_250_000n);
  for (const bad of ["", ".", "0.49", "2.01", "1.2.3", "-1", "1e5", "1.1234567"]) assert.equal(readAmount(bad, max, 0n).raw, null, bad);
  assert.match(readAmount("1", max, 1_500_000n).problem!, /at most 0\.50/);
  assert.match(readAmount("0.5", max, 1_700_000n).problem!, /limit of 2\.00/);
});

test("who decides: one line per kind, and test prices are named as such", () => {
  assert.equal(whoDecides(e({ byFeed: true, question: "[TEST PRICES] Up?" })), "A test price decides, filled in by Matchup by hand.");
  assert.equal(whoDecides(e({ byFeed: true, question: "Up?" })), "The Chainlink price decides.");
  assert.equal(whoDecides(e({})), "Matchup posts the result from bls.gov. Players then have 24 hours to challenge it.");
});

test("only https links from the chain become links", () => {
  assert.equal(safeLink("https://www.bls.gov/x"), "https://www.bls.gov/x");
  for (const bad of ["javascript:alert(1)", "http://x.y", "https://a b", ""]) assert.equal(safeLink(bad), null);
});

test("every topic has a picture stored in the project", () => {
  const used = new Set([
    artOf(e({ topic: "Crypto", question: "Will Bitcoin rise?" }), null), artOf(e({ topic: "Crypto", question: "Will Ethereum rise?" }), null),
    artOf(e({ topic: "Crypto", question: "Will Solana rise?" }), null), artOf(e({ topic: "AI" }), null), artOf(e({ topic: "Economy" }), "Nigeria"),
    artOf(e({}), null), artOf(e({}), "Nigeria"), artOf(e({}), "United States"),
  ]);
  assert.equal(used.size, 8);
  for (const name of used) assert.ok(fs.existsSync(path.join(web, "public", "art", `${name}.svg`)), name);
});

test("wording: never the b-word, no em dashes", () => {
  const files = ["call-panel", "event-call", "round-call", "preview-call", "event-page", "round-page", "preview-page", "preview-cards", "type-page", "home-page", "market-row", "market-layout", "past-events", "event-calls", "wallet-send", "demo-banner", "site-frame", "ticker"].map((f) => `components/kairo/${f}.tsx`);
  for (const f of [...files, "lib/events.ts", "lib/previews.ts", "lib/market-links.ts", "lib/event-title.ts", "lib/wallet-send.ts", "app/market-rules/page.tsx", "onchain/useEventSend.ts", "onchain/useSendUsdc.ts"]) {
    const src = fs.readFileSync(path.join(web, f), "utf8");
    assert.doesNotMatch(src, /\bbet(s|ting)?\b/i, f);
    assert.doesNotMatch(src, /\u2014/, f);
  }
});

test("the word slippage is nowhere on the site", () => {
  const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
  for (const f of ["app", "components", "lib", "onchain"].flatMap((d) => walk(path.join(web, d)))) {
    if (/\.(ts|tsx)$/.test(f) && !f.endsWith(".test.ts")) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /slippage/i, f);
  }
});
