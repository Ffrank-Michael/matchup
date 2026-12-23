// node --test lib/ratio-notice.test.ts
// The Coin vs Coin trust text must say what really happens (audit part 2, P2-13): the price is on chain, the trades behind it are
// not published, so nobody may be told they can check a price against Bitfinex. The call panel has one short line that links to
// the full paragraph on How it works; the paragraph says the runner picks the price inside the Chainlink limit and the trades are
// kept in Matchup's own log.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import {
  HOW_PRICES_WORK, MULTI_EXCHANGE_RULE, MULTI_EXCHANGES, multiExchangeNote, PRICES_SOURCE_HEADING, RATIO_CHECK_LIMIT, RATIO_PRICES_ANCHOR, RATIO_PRICES_LINE,
  RATIO_PRICES_LINE_MULTI, ratioPricesLine, ratioPricesParagraph,
} from "./coin-vs-coin.ts";

const read = (...p: string[]) => fs.readFileSync(path.resolve(import.meta.dirname, "..", ...p), "utf8");
const panel = read("components", "kairo", "round-call.tsx");
const howItWorks = read("app", "how-it-works", "page.tsx");
const ETH_BTC = ratioPricesParagraph([["ETH", "BTC"]]);

test("no page claims a price can be checked against Bitfinex", () => {
  for (const [name, text] of [["round-call", panel], ["how-it-works", howItWorks], ["paragraph", ETH_BTC]] as const) {
    const flat = text.replace(/\s+/g, " ");
    assert.doesNotMatch(flat, /can be checked against Bitfinex/, name);
    assert.doesNotMatch(flat, /(you|players) can check/i, name);
  }
});

test("the How it works paragraph: the agreed meaning, in plain words", () => {
  assert.equal(
    ETH_BTC,
    "For Coin vs Coin, Matchup's price runner works out the ETH to BTC price from live Bitfinex trades and sends it to the Arc chain at the start and at the end of each round. A Chainlink check turns away any price that is more than 2.5% away from Chainlink's own number. Inside that limit the runner picks the price, so players rely on Matchup to send it fairly. Every price sent is public on the chain. The trades behind each price are kept in Matchup's own log for now.",
  );
  assert.equal(RATIO_CHECK_LIMIT, "2.5%"); // the relay's limit, 250 basis points (docs/RATIO_MAINNET_CHECKLIST.md)
  assert.match(ratioPricesParagraph([["ETH", "BTC"], ["SOL", "BTC"]]), /works out the ETH to BTC and SOL to BTC prices from live Bitfinex trades and sends them/);
  // plain words: no em dashes and none of the technical terms
  for (const s of [ETH_BTC, RATIO_PRICES_LINE, HOW_PRICES_WORK, PRICES_SOURCE_HEADING]) {
    assert.doesNotMatch(s, /—/);
    assert.doesNotMatch(s, /\b(band|pusher|ratio)\b/i);
  }
  assert.equal(PRICES_SOURCE_HEADING, "Where the prices come from");
  assert.ok(howItWorks.includes("{PRICES_SOURCE_HEADING}"));
  assert.ok(howItWorks.includes("ratioPricesParagraph(LIVE_MATCHUPS.map((p) => [p.a, p.b, p.multiExchange] as const))"));
  assert.ok(howItWorks.includes("id={RATIO_PRICES_ANCHOR}"));
});

test("the call panel: one short line linking to that paragraph, and the old long note is gone", () => {
  assert.equal(RATIO_PRICES_LINE, "Prices are relayed from Bitfinex.");
  assert.equal(HOW_PRICES_WORK, "How prices work");
  assert.equal(RATIO_PRICES_ANCHOR, "coin-vs-coin-prices");
  assert.ok(panel.includes("{ratioPricesLine(!!matchupOf(market.key)?.multiExchange)}"));
  assert.ok(panel.includes("href={`/how-it-works#${RATIO_PRICES_ANCHOR}`}"));
  assert.ok(panel.includes("{HOW_PRICES_WORK}"));
  for (const old of ["RatioNotice", "kept only in the runner", "push the real ratio", "pushes it to the chain"]) {
    assert.ok(!panel.includes(old), `panel still has: ${old}`);
    assert.ok(!howItWorks.includes(old), `How it works still has: ${old}`);
  }
});

// SOL vs HYPE (plan step 8): its prices come from several exchanges, and the words say so. ETH vs BTC's words are unchanged.
test("a pair priced from several exchanges: the panel line, the paragraph and the How it works note say so", () => {
  assert.equal(ratioPricesLine(false), RATIO_PRICES_LINE);
  assert.equal(ratioPricesLine(true), RATIO_PRICES_LINE_MULTI);
  // the panel: one short line in the same form as ETH vs BTC's, followed by the same "How prices work" link
  assert.equal(RATIO_PRICES_LINE_MULTI, "Prices are relayed from several exchanges.");
  // ETH vs BTC alone: word for word the agreed paragraph (the first test)
  assert.equal(ratioPricesParagraph([["ETH", "BTC", false]]), ETH_BTC);
  const both = ratioPricesParagraph([["ETH", "BTC", false], ["SOL", "HYPE", true]]);
  assert.match(both, /^For Coin vs Coin, Matchup's price runner works out the ETH to BTC price from live Bitfinex trades and the SOL to HYPE price from live trades on several exchanges, and sends them to the Arc chain at the start and at the end of each round. /);
  assert.ok(both.includes(MULTI_EXCHANGE_RULE));
  assert.ok(both.endsWith("Every price sent is public on the chain. The trades behind each price are kept in Matchup's own log for now."));
  const alone = ratioPricesParagraph([["SOL", "HYPE", true]]);
  assert.match(alone, /works out the SOL to HYPE price from live trades on several exchanges and sends it to the Arc chain/);
  assert.equal(
    MULTI_EXCHANGE_RULE,
    "For a price from several exchanges, the runner reads a short window of trades on Coinbase, Kraken, Bitstamp and Bitfinex. Each exchange with enough trades gives its middle price, an exchange far from the others is left out, and the price is the middle of the rest. If fewer than two exchanges have enough trades, or the exchanges disagree, there is no price and everyone gets their money back.",
  );
  assert.equal(multiExchangeNote(["SOL vs HYPE"]), `For SOL vs HYPE, each coin's start and end price comes from several exchanges instead (see "Where the prices come from" below).`);
  assert.equal(multiExchangeNote([]), "");
  assert.ok(howItWorks.includes("{MULTI_NOTE ? <li>{MULTI_NOTE}</li> : null}"));
  for (const t of [both, alone, RATIO_PRICES_LINE_MULTI, MULTI_EXCHANGE_RULE, multiExchangeNote(["SOL vs HYPE"])]) {
    assert.doesNotMatch(t, /—/);
    assert.doesNotMatch(t, /\b(band|pusher|ratio)\b/i);
    assert.doesNotMatch(t, /can be checked against/);
  }
});

// The SOL vs HYPE words must match what the runner really does now that its rule is switched on (runner/exchangePrices.mjs).
test("SOL vs HYPE: How it works names the runner's exchanges, the middle price and both refund reasons; the panel keeps one short line", () => {
  const runner = fs.readFileSync(path.resolve(import.meta.dirname, "..", "..", "runner", "exchangePrices.mjs"), "utf8");
  assert.match(runner, /^export const RATIO_LEG_RULES = \{ 'SOL\/HYPE': PROPOSED_SOL_HYPE_LEG_RULES \};$/m, "the rule is on for SOL/HYPE");
  const sources = /const PROPOSED_LEG = \{[^}]*sources: \[([^\]]*)\]/.exec(runner)?.[1];
  assert.ok(sources, "the runner's sources list");
  const runnerExchanges = [...sources.matchAll(/'(\w+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual([...MULTI_EXCHANGES].map((e) => e.toLowerCase()).sort(), runnerExchanges);
  // the minimum the words promise ("fewer than two exchanges") is the runner's
  assert.match(runner, /const PROPOSED_LEG = \{[^}]*minExchanges: 2,/);

  const card = ratioPricesLine(true);
  const page = ratioPricesParagraph([["ETH", "BTC", false], ["SOL", "HYPE", true]]);
  // How it works, "Where the prices come from": the full explanation, word for word as before (the four exchanges, the refund
  // reasons, the Chainlink limit)
  assert.equal(
    page,
    "For Coin vs Coin, Matchup's price runner works out the ETH to BTC price from live Bitfinex trades and the SOL to HYPE price from live trades on several exchanges, and sends them to the Arc chain at the start and at the end of each round. For a price from several exchanges, the runner reads a short window of trades on Coinbase, Kraken, Bitstamp and Bitfinex. Each exchange with enough trades gives its middle price, an exchange far from the others is left out, and the price is the middle of the rest. If fewer than two exchanges have enough trades, or the exchanges disagree, there is no price and everyone gets their money back. A Chainlink check turns away any price that is more than 2.5% away from Chainlink's own number. Inside that limit the runner picks the price, so players rely on Matchup to send it fairly. Every price sent is public on the chain. The trades behind each price are kept in Matchup's own log for now.",
  );
  for (const ex of MULTI_EXCHANGES) assert.ok(page.includes(ex), `${ex} named in: ${page}`);
  assert.match(page, /middle price/);
  assert.match(page, /disagree/);
  assert.match(page, /enough trades/);
  assert.match(page, /money back/);
  assert.match(page, /2\.5% away from Chainlink's own number/);
  assert.doesNotMatch(page, /[—–]/);
  // the panel: the short line only, in the same form as ETH vs BTC's; no exchange list and no refund reasons
  assert.equal(card, "Prices are relayed from several exchanges.");
  assert.equal(ratioPricesLine(false), "Prices are relayed from Bitfinex.");
  for (const ex of MULTI_EXCHANGES) assert.ok(!card.includes(ex), `${ex} not named on the panel`);
  assert.doesNotMatch(card, /disagree|enough trades|refund|middle price|[—–]/);
  assert.match(page, /the ETH to BTC price from live Bitfinex trades/);
});

// The chart under the call panel says "Prices from Bitfinex." for every market. That is true for SOL vs HYPE too: its line and
// candles are worked out from Bitfinex's own SOL and HYPE candles (lib/price-feed.ts, ratioCandles). The round's start and end
// prices come from the chain, not from this chart. If the chart ever takes a coin from another exchange, this test fails and the
// label must change for that market.
test("the price chart's label: Bitfinex for every market, SOL vs HYPE included, because that is where its candles come from", () => {
  const chart = read("components", "kairo", "price-chart.tsx");
  const feed = read("lib", "price-feed.ts");
  assert.ok(chart.replace(/\s+/g, " ").includes(". Prices from Bitfinex."), "the chart label");
  assert.doesNotMatch(chart, /multiExchange|several exchanges/, "one label for every market");
  // the only live source is Bitfinex's websocket, with a Bitfinex symbol for SOL and for HYPE
  assert.match(feed, /const URL = "wss:\/\/api-pub\.bitfinex\.com\/ws\/2";/);
  const hosts = [...feed.matchAll(/wss:\/\/([\w.-]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(hosts)], ["api-pub.bitfinex.com"], "no second live source");
  assert.doesNotMatch(feed, /coinbase|kraken|bitstamp/i);
  assert.match(feed, /SOL: "tSOLUSD"/);
  assert.match(feed, /HYPE: "tHYPE:USD"/);
  // and every coin vs coin pair, SOL vs HYPE included, is worked out from its two coins' Bitfinex candles
  assert.match(feed, /for \(const p of MATCHUPS\) out\[p\.key\] = ratioCandles\(coins\[p\.a\], coins\[p\.b\]\);/);
});
