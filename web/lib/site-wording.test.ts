// node --test lib/site-wording.test.ts
// The site must not say more than is true: Matchup holds no money but its runner sends the prices, and the live price is the
// latest trade while a round's start and end follow the window rules (lib/price-rule.ts).
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { LIVE_PRICE_NOTE, LIVE_PRICE_SHORT, MONEY_AND_PRICES_NOTE, PERMISSION_NOTE, PERMISSION_USDC } from "./price-rule.ts";
import {
  AHEAD_TAG, BACK_HOME, COIN_VS_COIN_HEADING, COIN_VS_COIN_ROUNDS, doesBetter, formatChange, hourChange, lead, leadLine, localClock, pickWords,
  ONE_HOUR_ROUND, OVER_LAST_HOUR, pickMarketLine, RATIO_TIE_LINE, ratioSidesLine, roundRunsLine, roundWindow, UP_OR_DOWN_HEADING,
} from "./coin-vs-coin.ts";
import {
  DETAILS, endedWords, leaderWords, RATIO_LEVEL_END, RATIO_LEVEL_NOW, ratioChartCaption, ratioDetailsLine, ratioLeadLine, ratioMoveLine,
  pickedLine, resultWords, sideText, wonWords,
} from "./coin-vs-coin.ts";
import { HOW_PRICES_WORK, MULTI_EXCHANGE_RULE, RATIO_PRICES_ANCHOR, ratioPricesLine, ratioPricesParagraph } from "./coin-vs-coin.ts";
import { NEUTRAL_PILL, RESULT_TAG_COLOURS, resultTagText } from "./result-tag.ts";
import { CAPTION, CARD_TITLE, HEADING, SECTION_HEADING, SECTION_NOTE } from "./text-styles.ts";

const has = (src: string, text: string) => assert.ok(src.includes(text), `missing: ${text}`);
const read = (...p: string[]) => fs.readFileSync(path.resolve(import.meta.dirname, "..", ...p), "utf8");
const howItWorks = read("app", "how-it-works", "page.tsx");
const home = read("components", "kairo", "kairo-home.tsx");
const frame = read("components", "kairo", "site-frame.tsx"); // the header and the footer

test("money and prices: the contract holds the money, the fee is the only cut, the runner sends the prices, Chainlink check", () => {
  assert.match(MONEY_AND_PRICES_NOTE, /money sits in the contract, not with Matchup/);
  assert.match(MONEY_AND_PRICES_NOTE, /only cut is the 2% fee/);
  assert.match(MONEY_AND_PRICES_NOTE, /runner sends the start and end prices/);
  assert.match(MONEY_AND_PRICES_NOTE, /trusting it to send the right ones/);
  assert.match(MONEY_AND_PRICES_NOTE, /rejects any price that is far from Chainlink's price/);
});

test("live price against a round's prices: latest trade live, window for BTC and ETH, single trade for SOL", () => {
  assert.match(LIVE_PRICE_NOTE, /live price on this site is the latest trade on Bitfinex/);
  assert.match(LIVE_PRICE_NOTE, /middle price of the trades in a window for BTC and ETH/);
  assert.match(LIVE_PRICE_NOTE, /single trade for SOL/);
  assert.match(LIVE_PRICE_SHORT, /^Live price: the latest trade on Bitfinex/);
});

test("How it works and the home page use the new wording, and the old lines are gone", () => {
  assert.match(howItWorks, /\$\{MONEY_AND_PRICES_NOTE\}/);
  assert.match(howItWorks, /\{LIVE_PRICE_NOTE\}/);
  assert.doesNotMatch(howItWorks, /can only take its 2% fee/);
  assert.doesNotMatch(howItWorks, /Prices are the last live trade/);
  assert.match(frame, /\{LIVE_PRICE_SHORT\}/);
  assert.doesNotMatch(frame, /Prices: last trade on/);
});

test("no em dashes in the new wording", () => {
  for (const s of [MONEY_AND_PRICES_NOTE, LIVE_PRICE_NOTE, LIVE_PRICE_SHORT]) assert.doesNotMatch(s, /—/);
});

// The one-time permission: the contract pulls USDC only in placeCall, from the caller, the amount of that call
// (contracts/PredictionArena.sol). The site must say exactly that, in one shared sentence.
test("the one-time permission: the agreed wording, from one shared file, on How it works and the call sheet", () => {
  assert.equal(
    PERMISSION_NOTE,
    "Your first call asks your wallet for a one-time permission. The permission does not move any of your money to Matchup. It costs only Arc's tiny network fee, like every action. It lets the Matchup contract use up to 10 USDC of yours for calls, and nothing else. Each call takes only the amount you choose, at the moment you confirm that call. If you call 10 USDC, 10 USDC moves. You are asked again only when what is left of the 10 USDC is less than your next call. In a browser wallet such as MetaMask you can lower the amount or remove the permission at any time.",
  );
  assert.equal(PERMISSION_USDC, 10);
  assert.doesNotMatch(PERMISSION_NOTE, /—/);
  assert.match(howItWorks, /\{PERMISSION_NOTE\}/);
  const makeCall = read("onchain", "useMakeCall.ts");
  assert.match(makeCall, /export const APPROVAL_NOTICE = PERMISSION_NOTE;/);
  assert.match(makeCall, /export const DEFAULT_APPROVAL_USDC = PERMISSION_USDC;/);
  assert.match(read("components", "kairo", "your-call.tsx"), /\{APPROVAL_NOTICE\}/);
});

// The home page has two sections, "Up or Down" and "Coin vs Coin", with the same heading style. A Coin vs Coin market is a
// head-to-head card (the two coins' last-hour changes, no ratio), and the call panel names the coin that does better.
// All the words come from lib/coin-vs-coin.ts, the text styles from lib/text-styles.ts.
const section = read("components", "kairo", "market-section.tsx");
const card = read("components", "kairo", "market-card.tsx");
const matchup = read("components", "kairo", "matchup-card.tsx");
const panel = read("components", "kairo", "your-call.tsx");
const legal = read("components", "kairo", "legal-page.tsx");

test("home page: two sections, Up or Down and Coin vs Coin (with 1 hour rounds), in one big section heading style", () => {
  assert.equal(UP_OR_DOWN_HEADING, "Up or Down");
  assert.equal(COIN_VS_COIN_HEADING, "Coin vs Coin");
  assert.equal(COIN_VS_COIN_ROUNDS, "1 hour rounds");
  has(home, 'heading={UP_OR_DOWN_HEADING}');
  has(home, 'heading={COIN_VS_COIN_HEADING} note={COIN_VS_COIN_ROUNDS}');
  has(section, "className={SECTION_HEADING}");
  has(section, "className={SECTION_NOTE}");
  // about 22 px on a phone and 26 px on a laptop, medium weight; the note smaller and lighter
  has(SECTION_HEADING, "text-[22px]");
  has(SECTION_HEADING, "lg:text-[26px]");
  has(SECTION_HEADING, "font-medium");
  has(SECTION_NOTE, "font-normal");
  has(SECTION_NOTE, "text-muted-foreground");
  has(read("components", "kairo", "tile.tsx"), "cn(HEADING"); // Your call, Live calls, Your calls, leaderboard
  has(read("components", "kairo", "agent-strip.tsx"), "cn(HEADING"); // Who's calling?
  for (const s of [SECTION_HEADING, SECTION_NOTE, HEADING, CARD_TITLE, CAPTION]) assert.doesNotMatch(s, /(^| )(lg:)?p[xl]-/); // no side padding
});

test("the logo shows its focus ring for the keyboard only, and there is space under the header", () => {
  has(frame, "outline-none [-webkit-tap-highlight-color:transparent] focus-visible:ring-2");
  assert.doesNotMatch(frame, /aria-label="Matchup, home"[\s\S]{0,80}className="[^"]*(^|\s)(focus:|ring-2)/);
  has(frame, "mb-7 flex flex-nowrap items-center justify-between gap-3 lg:mb-9");
});

test("the old names and lines are gone from the site", () => {
  const files = [home, section, card, matchup, panel, howItWorks, legal, read("lib", "coin-vs-coin.ts")];
  for (const src of files) {
    for (const old of ["Price markets", "Pick BTC, ETH or SOL", "Tap a market, then make your call", "Back to markets", "Rises when", "1 BTC ="]) {
      assert.ok(!src.includes(old), `still says: ${old}`);
    }
    assert.doesNotMatch(src, />\s*Markets\s*</); // no "Markets" heading
  }
  assert.ok(!home.includes("MarketsSection") && !home.includes("MarketGroup"));
  has(howItWorks, "{BACK_HOME}");
  has(legal, "{BACK_HOME}");
  assert.equal(BACK_HOME, "Back to Matchup");
});

test("How it works names the two sections and the Coin vs Coin buttons", () => {
  assert.equal(
    pickMarketLine(["ETH vs BTC"]),
    "Up or Down: BTC, ETH or SOL, in rounds of 5 minutes, 10 minutes, 30 minutes or 1 hour. Coin vs Coin: ETH vs BTC, in 1 hour rounds.",
  );
  assert.equal(pickMarketLine([]), "Up or Down: BTC, ETH or SOL, in rounds of 5 minutes, 10 minutes, 30 minutes or 1 hour.");
  has(howItWorks, "pickMarketLine(");
  has(howItWorks, "{COIN_VS_COIN_HEADING}");
  has(howItWorks, "{doesBetter(LIVE_MATCHUPS[0].a)}");
});

test("price cards are back to name, price, line and 'last hour'", () => {
  has(card, "className={CARD_TITLE}");
  has(card, '"last hour"');
  has(card, "<Sparkline ");
  has(card, 'data-testid="hot-flame"');
});

test("face-off card: two panels with the last-hour change, a vs circle, an Ahead tag, one line; no title, bar, ratio or badge", () => {
  assert.equal(hourChange([[0, 100], [1, 101]]), 1.0000000000000009);
  assert.equal(hourChange([[0, 100]]), null);
  assert.equal(hourChange(null), null);
  assert.equal(formatChange(0.4249), "+0.42%");
  assert.equal(formatChange(-0.18), "−0.18%");
  assert.equal(formatChange(0.001), "0.00%");
  assert.equal(leadLine("ETH", "BTC", 0.18, 0.61), "BTC leads by 0.43% over the last hour");
  assert.equal(leadLine("ETH", "BTC", 0.42, 0.18), "ETH leads by 0.24% over the last hour");
  assert.equal(leadLine("ETH", "BTC", 0.3, 0.3), "Level over the last hour");
  assert.deepEqual(lead("ETH", "BTC", 0.3, 0.3), { leader: null, gap: "0.00%" }); // level: no Ahead tag
  assert.deepEqual(lead("ETH", "BTC", -0.5, 0.1), { leader: "BTC", gap: "0.60%" });
  assert.equal(AHEAD_TAG, "Ahead");
  assert.equal(OVER_LAST_HOUR, "over the last hour");
  has(home, "pointsA={pointsOf(p.a)}"); // the same last-hour data as the cards' lines
  has(home, "pointsB={pointsOf(p.b)}");
  has(matchup, "{AHEAD_TAG}");
  has(matchup, "leads by <span className=\"font-semibold text-up\">{gap}</span> {OVER_LAST_HOUR}"); // the gap in lime
  has(matchup, "`Level ${OVER_LAST_HOUR}`");
  has(matchup, '"border-up bg-up/10"'); // the leader's panel: lime outline and faint tint
  has(matchup, 'behind && "opacity-50"'); // the other one dimmed
  has(matchup, "text-foreground tabular-nums"); // the numbers stay white
  assert.ok(!/text-(up|down)\b[^"]*tabular/.test(matchup), "numbers never green or red");
  has(matchup, ">\n              vs\n");
  has(matchup, '"unavailable"');
  assert.ok(!matchup.includes("lead-bar"), "no bar");
  assert.ok(!matchup.includes("{market.label}"), "no ETH vs BTC title inside the card");
  assert.ok(!/>\s*last hour\s*</.test(matchup), "'last hour' only in the line under the panels");
  has(matchup, 'data-testid="hot-flame"'); // the flame stays
  has(matchup, "shadow-[0_0_28px_-6px_var(--color-up)]"); // the selected glow, as on the coin cards
  assert.ok(!/coin vs coin/i.test(matchup.replace(/^\s*(\/\/|\/?\*).*$/gm, "")), "no COIN VS COIN badge on the card");
  assert.ok(!matchup.includes("formatRatio") && !matchup.includes("formatPrice"), "no ratio number on the card");
  assert.ok(!panel.includes("ratio-call-badge"), "no badge on the call panel either");
});

test("call panel: 1 hour round pill, 'ETH does better' / 'BTC does better', what each side means and the tie rule", () => {
  assert.equal(ONE_HOUR_ROUND, "1 hour round");
  assert.equal(doesBetter("ETH"), "ETH does better");
  assert.equal(ratioSidesLine("ETH", "BTC"), "ETH does better: ETH gains more, or loses less, than BTC. BTC does better: the other way round.");
  assert.equal(RATIO_TIE_LINE, "If they end equal, everyone is refunded.");
  has(panel, "{ONE_HOUR_ROUND}");
  has(panel, 'doesBetter(ratio[s === "UP" ? 0 : 1])');
  has(panel, "ratioSidesLine(ratio[0], ratio[1])} {RATIO_TIE_LINE}");
  assert.ok(!panel.includes("line={"), "no sentence under Your call");
});

test("agents' picks use the market's side names: 'ETH does better' / 'BTC does better' on Coin vs Coin, UP / DOWN elsewhere", () => {
  assert.deepEqual(pickWords({ kind: "ratio", pair: "ETH/BTC" }), { UP: "ETH does better", DOWN: "BTC does better" });
  assert.equal(pickWords({ kind: "coin", pair: "BTC/USD" }), null);
  const pill = read("components", "kairo", "call-pill.tsx");
  has(pill, "{words[call]}");
  has(pill, '{call === "UP" ? "▲" : "▼"}'); // price markets keep the arrow and UP / DOWN
  has(read("components", "kairo", "agent-strip.tsx"), "words={pickWords}");
  has(read("components", "kairo", "agent-leaderboard.tsx"), "words={pickWords}");
  has(home, "const sideWords = pickWords(market);");
  assert.equal((home.match(/pickWords=\{sideWords\}/g) ?? []).length, 2); // the strip and the leaderboard
});

test("call panel: when the round being called runs, in local time, from the contract's next round, after hydration only", () => {
  assert.equal(roundRunsLine("4:01 PM", "5:01 PM"), "Round runs 4:01 PM to 5:01 PM, result right after");
  // BTC/USD 5m: lock offset 0, 300 s rounds; round 5 starts at 1500 and ends at 1800
  assert.deepEqual(roundWindow({ lockOffset: 0, roundSeconds: 300 }, 5), { start: 1500, end: 1800 });
  // ETH/BTC 1h: offset 50 s, 3600 s rounds
  assert.deepEqual(roundWindow({ lockOffset: 50, roundSeconds: 3600 }, 498902), { start: 1796047250, end: 1796050850 });
  // the same rule as the Live calls list: lock = round * roundSeconds + lockOffset
  has(read("components", "kairo", "live-calls.tsx"), "const lock = roundIndex * market.roundSeconds + market.lockOffset;");
  has(panel, "hydrated && chain ? roundWindow(market, chain.nextRound) : null");
  has(panel, "roundRunsLine(localClock(roundTimes.start), localClock(roundTimes.end))");
  assert.match(localClock(0), /\d/);
});

test("no em dashes in the section and Coin vs Coin wording", () => {
  for (const s of [
    UP_OR_DOWN_HEADING, COIN_VS_COIN_HEADING, COIN_VS_COIN_ROUNDS, ONE_HOUR_ROUND, BACK_HOME, RATIO_TIE_LINE,
    doesBetter("ETH"), ratioSidesLine("ETH", "BTC"), leadLine("ETH", "BTC", 0.42, 0.18), pickMarketLine(["ETH vs BTC"]),
    AHEAD_TAG, OVER_LAST_HOUR, roundRunsLine("4:01 PM", "5:01 PM"),
  ]) assert.doesNotMatch(s, /—/);
});

// SOL vs HYPE (plan step 8): the card is the same face-off, shown only once the deployment file has the market.
test("SOL vs HYPE: listed with HYPE as a leg-only coin, hidden until the deployment has it, HYPE subscribed only then", () => {
  const markets = read("lib", "markets.ts");
  has(markets, '{ key: "SOLHYPE", pair: "SOL/HYPE", a: "SOL", b: "HYPE", multiExchange: true }');
  has(markets, 'export const LEG_COINS = [{ key: "HYPE", pair: "HYPE/USD" }] as const;');
  // the row shows LIVE_MATCHUPS only: the pairs with a market in the deployment file
  has(markets, "export const LIVE_MATCHUPS = MATCHUPS.filter((p) => MARKETS.some((m) => m.key === p.key));");
  has(home, "{LIVE_MATCHUPS.length ? (");
  has(home, "LIVE_MATCHUPS.map((p, i) => {");
  // live on mainnet (market 13), not on testnet: the card shows on the mainnet site only
  for (const [f, live] of [["arc-mainnet.json", true], ["arc-testnet.json", false]] as const) {
    const dep = JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "..", "..", "deployments", f), "utf8"));
    assert.equal(dep.markets.some((m: { name: string }) => m.name.startsWith("SOL/HYPE ")), live, `${f}: SOL/HYPE market ${live ? "present" : "absent"}`);
  }
  // the live price and last hour of HYPE: one more Bitfinex channel, only while a live pair uses HYPE
  const feed = read("lib", "price-feed.ts");
  has(feed, 'HYPE: "tHYPE:USD"');
  has(feed, "...LEG_COINS.filter((l) => LIVE_MATCHUPS.some((p) => [p.a, p.b].some((c) => String(c) === l.key))).map((l) => l.key),");
  has(feed, "for (const k of FEED_KEYS) {");
  // no Bitfinex-only start cross-check for a pair priced from several exchanges
  has(read("app", "api", "start-price", "route.ts"), 'if (coin === "SOLHYPE") return Response.json({ price: null });');
  has(read("lib", "use-start-price.ts"), "const checkable = coin !== null && !matchupOf(coin)?.multiExchange;");
  // and it is not marked as a single-trade SOL market
  assert.doesNotMatch(read("lib", "price-rule.ts"), /THIN_MARKET_KEYS[^\n]*SOLHYPE/);
});

// The SOL vs HYPE price note: on every panel one short line, in the same form as ETH vs BTC's, then the "How prices work" link.
// The full explanation (the four exchanges, the refund reasons, the Chainlink limit) is said only on How it works.
test("SOL vs HYPE price note: one short line and the How prices work link on the panels, the full text on How it works", () => {
  const line = ratioPricesLine(true);
  assert.equal(line, "Prices are relayed from several exchanges.");
  assert.equal(ratioPricesLine(false), "Prices are relayed from Bitfinex.");
  assert.doesNotMatch(line, /[—–]/);
  // the call panel (before and after a call: one component, one line) shows the line and the link to #coin-vs-coin-prices
  has(panel, "{ratioPricesLine(!!matchupOf(market.key)?.multiExchange)}{\" \"}");
  has(panel, "href={`/how-it-works#${RATIO_PRICES_ANCHOR}`}");
  has(panel, "{HOW_PRICES_WORK}");
  assert.equal(HOW_PRICES_WORK, "How prices work");
  assert.equal(RATIO_PRICES_ANCHOR, "coin-vs-coin-prices");
  // the footer line is unchanged
  has(panel.replace(/\s+/g, " "), `2% fee on the matched money · Money back if no one is on the other side ·{" "} <Link href="/how-it-works" className="font-semibold underline underline-offset-2"> How it works →`);
  // the long sentence is gone from every panel and component, and from the shared words
  const long = /disagree or too few have enough trades|the round is refunded\./;
  const dir = path.resolve(import.meta.dirname, "..", "components", "kairo");
  for (const f of fs.readdirSync(dir)) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), "utf8"), long, f);
  assert.doesNotMatch(read("lib", "coin-vs-coin.ts"), long);
  // How it works keeps the full explanation under "Where the prices come from"
  has(howItWorks, "<h3 className=\"text-[15px] font-semibold text-foreground\">{PRICES_SOURCE_HEADING}</h3>");
  has(howItWorks, "{ratioPricesParagraph(LIVE_MATCHUPS.map((p) => [p.a, p.b, p.multiExchange] as const))}");
  const page = ratioPricesParagraph([["ETH", "BTC", false], ["SOL", "HYPE", true]]);
  has(page, MULTI_EXCHANGE_RULE);
  has(page, "Coinbase, Kraken, Bitstamp and Bitfinex");
  has(page, "If fewer than two exchanges have enough trades, or the exchanges disagree, there is no price and everyone gets their money back.");
  has(page, "A Chainlink check turns away any price that is more than 2.5% away from Chainlink's own number.");
});

// Coin vs Coin rounds in coin words (the Watch panel, Your calls, round history, Live calls, the round card): never UP, DOWN, an
// arrow, "wins" or "the price is above/below". Up or Down markets keep their words exactly.
const ETHBTC = { kind: "ratio", pair: "ETH/BTC", sides: { UP: "ETH does better", DOWN: "BTC does better" } };
const SOLHYPE = { kind: "ratio", pair: "SOL/HYPE", sides: { UP: "SOL does better", DOWN: "HYPE does better" } };
const BTCUSD = { kind: "coin", pair: "BTC/USD", sides: { UP: "UP", DOWN: "DOWN" } };

test("Coin vs Coin round words: pills, results, the banner, the chart caption, the move line and Details", () => {
  assert.equal(sideText(ETHBTC, "UP"), "ETH does better");
  assert.equal(sideText(ETHBTC, "DOWN"), "BTC does better");
  assert.equal(sideText(SOLHYPE, "DOWN"), "HYPE does better");
  assert.equal(resultWords(ETHBTC, "DOWN"), "BTC did better");
  assert.equal(resultWords(ETHBTC, null), "Level");
  assert.equal(wonWords(ETHBTC, "UP"), "ETH did better");
  assert.deepEqual(endedWords(ETHBTC, "UP", false), { result: "ETH did better", plain: true });
  assert.deepEqual(endedWords(ETHBTC, null, true, 0.0279, 0.0279), { result: "Level", plain: true }); // level: refunded
  assert.deepEqual(endedWords(ETHBTC, null, true, 0.0279, null), { result: "Refunded", plain: false }); // no price
  assert.equal(RATIO_LEVEL_END, "Level, everyone is refunded.");
  assert.equal(ratioLeadLine(ETHBTC, "DOWN"), "BTC is ahead. ETH is down against BTC since the start.");
  assert.equal(ratioLeadLine(ETHBTC, "UP"), "ETH is ahead. ETH is up against BTC since the start.");
  assert.equal(ratioLeadLine(SOLHYPE, "DOWN"), "HYPE is ahead. SOL is down against HYPE since the start.");
  assert.equal(leaderWords(ETHBTC, "DOWN"), "BTC is ahead");
  assert.equal(ratioChartCaption(ETHBTC), "Above the dashed line, ETH is ahead. Below it, BTC is ahead.");
  assert.equal(ratioMoveLine(ETHBTC, "-0.068%"), "ETH moved -0.068% against BTC over the round");
  assert.equal(ratioDetailsLine(ETHBTC), "The round compares the price of ETH in BTC at the start and at the end.");
  assert.equal(DETAILS, "Details");
});

test("Up or Down markets keep their words exactly", () => {
  assert.equal(sideText(BTCUSD, "UP"), "▲ UP");
  assert.equal(sideText(BTCUSD, "DOWN"), "▼ DOWN");
  assert.equal(resultWords(BTCUSD, "UP"), "UP");
  assert.equal(wonWords(BTCUSD, "DOWN"), "DOWN won");
  assert.deepEqual(endedWords(BTCUSD, null, true, 5, 5), { result: "Refunded", plain: false });
  assert.deepEqual(endedWords(BTCUSD, "DOWN", false), { result: "DOWN", plain: false });
  const watch = read("components", "kairo", "watch-sheet.tsx");
  has(watch, '"▲ The price is above the start price, so UP is ahead."');
  has(watch, '"▼ The price is below the start price, so DOWN is ahead."');
  has(watch, '"Level with the start price"');
  has(watch, '"Bitfinex last trade, updated every second · dashed line = start price"');
  has(read("components", "kairo", "price-chart.tsx"), "WINNING_TEXT[winning]");
});

test("no Coin vs Coin text says UP, DOWN, wins, an arrow or 'price is above/below'", () => {
  const texts = [];
  for (const m of [ETHBTC, SOLHYPE]) {
    for (const s of ["UP", "DOWN"] as const) texts.push(sideText(m, s), resultWords(m, s) ?? "", wonWords(m, s), ratioLeadLine(m, s), leaderWords(m, s), doesBetter(m.pair.split("/")[s === "UP" ? 0 : 1]));
    texts.push(pickedLine(m, "UP", "DOWN", false) ?? "", pickedLine(m, "DOWN", "DOWN", false) ?? "");
    texts.push(resultWords(m, null) ?? "", ratioChartCaption(m), ratioMoveLine(m, "+0.12%"), ratioDetailsLine(m), ...Object.values(m.sides));
  }
  texts.push(RATIO_LEVEL_END, RATIO_LEVEL_NOW);
  for (const t of texts) {
    assert.doesNotMatch(t, /\bUP\b|\bDOWN\b/, t);
    assert.doesNotMatch(t, /price is (above|below)/i, t);
    assert.doesNotMatch(t, /\bwins?\b|▲|▼|—/, t);
  }
  // the market's own side names (lib/markets.ts) are the coin words too
  has(read("lib", "markets.ts"), "sides: { UP: `${pair.a} does better`, DOWN: `${pair.b} does better` }");
});

test("every place that shows a round uses the coin words for Coin vs Coin", () => {
  const watch = read("components", "kairo", "watch-sheet.tsx");
  for (const t of ["ratioLeadLine(market, lead)", "RATIO_LEVEL_NOW", "leaderWords(market, lead)", "ratioChartCaption(market)", "labelsOnly={ratio}", "<RatioMove market={market}", "RATIO_LEVEL_END", "resultWords(market, winner)", "sideText(market, side)", "endedWords(market,"]) has(watch, t);
  const card = read("components", "kairo", "round-card.tsx");
  for (const t of ["wonWords(market, winner)", "endedWords(market,", "RATIO_LEVEL_END", "ratioMoveLine(market, p.move)", "{DETAILS}", "ratioDetailsLine(market)", "sideText(market, side)"]) has(card, t);
  for (const f of ["your-calls.tsx", "live-calls.tsx"]) { const src = read("components", "kairo", f); has(src, "sideText(market"); has(src, "endedWords(market"); assert.ok(!/▲ \$\{market/.test(src), f); }
  const history = read("components", "kairo", "round-history.tsx");
  has(history, "ratioMoveLine(market, p.move)");
  has(history, "endedWords(market,");
  const proof = read("components", "kairo", "price-proof.tsx");
  has(proof, 'if (m?.kind === "ratio") {');
  has(proof, "ratioMoveLine(m, pair.move)");
  has(proof, "{DETAILS}");
  has(proof, "Verify");
  has(read("components", "kairo", "round-badge.tsx"), '<span className="normal-case tracking-normal">{status.result}</span>'); // "ENDED · BTC did better"
  has(read("components", "kairo", "round-chart.tsx"), '{labelsOnly ? "start" : `start ${formatValue(startPrice)}`}');
});

test("Your calls: one result tag, a neutral Coin vs Coin pill and one plain line", () => {
  assert.equal(resultTagText("won", "$0.49"), "Won +$0.49");
  assert.equal(resultTagText("lost", "$0.50"), "Lost -$0.50");
  assert.equal(resultTagText("refunded", null), "Refunded");
  assert.equal(pickedLine(ETHBTC, "UP", "DOWN", false), "You picked ETH. BTC did better.");
  assert.equal(pickedLine(ETHBTC, "DOWN", "DOWN", false), "You picked BTC. BTC did better.");
  assert.equal(pickedLine(SOLHYPE, "UP", "UP", false), "You picked SOL. SOL did better.");
  assert.equal(pickedLine(ETHBTC, "UP", null, true), "Level, everyone is refunded.");
  assert.equal(pickedLine(ETHBTC, "UP", null, false), null); // refunded for another reason: the refund reason says why
  assert.equal(pickedLine(BTCUSD, "UP", "UP", false), null); // Up or Down has no such line
  // colours: win in the win colour, loss in a warm coral (not the win colour, not grey), refund neutral; the pill neutral
  assert.equal(RESULT_TAG_COLOURS.won.color, "var(--color-up)");
  assert.match(RESULT_TAG_COLOURS.lost.color, /^oklch\(0\.7\d 0\.1\d [23]\d\)$/); // light enough to read on the dark background, a red-orange hue
  assert.equal(RESULT_TAG_COLOURS.refunded.color, "var(--color-foreground)");
  assert.doesNotMatch(JSON.stringify(NEUTRAL_PILL), /color-up|color-down/);
  const src = read("components", "kairo", "your-calls.tsx");
  for (const t of ["? NEUTRAL_PILL","resultTagText(resultKind,", "RESULT_TAG_COLOURS[resultKind]", "text-[13px] font-bold", "pickedLine(market, side, winner,", "<StartEnd"]) has(src, t);
  // the old duplicate "Lost · lost $0.50" is gone
  assert.ok(!src.includes('"won" : "lost"} '), "duplicate won/lost text");
  assert.ok(!src.includes("· {d.text}"), "status text next to the tag");
});

test("no text says Matchup itself takes the money or has access to it", () => {
  const wallet = read("components", "kairo", "wallet-button.tsx");
  for (const [name, src] of [["how-it-works", howItWorks], ["wallet-button", wallet], ["useMakeCall", read("onchain", "useMakeCall.ts")]] as const) {
    assert.doesNotMatch(src, /let Matchup take/, name);
    assert.doesNotMatch(src, /lets Matchup take/, name);
    assert.doesNotMatch(src, /Matchup(&apos;|')s access/, name);
  }
  assert.match(wallet, /Remove the Matchup contract&apos;s permission to use my USDC/);
});

test("Coin vs Coin: SOL vs HYPE shows as a Coming soon card that cannot be used, and only until its market is live", async () => {
  const { COMING_SOON, comingSoonLabel, comingSoonPairs } = await import("./coin-vs-coin.ts");
  const { comingSoonCards } = await import("./coming-soon-card.ts");
  const { MatchupRow } = await import("./matchup-row.ts");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  assert.equal(COMING_SOON, "Coming soon");
  assert.equal(comingSoonLabel("SOL", "HYPE"), "SOL vs HYPE, coming soon");
  for (const t of [COMING_SOON, comingSoonLabel("SOL", "HYPE")]) assert.doesNotMatch(t, /—|\d/, t);

  // the Coin vs Coin row as the home page builds it: the live cards, then a Coming soon card for each pair without a market
  const row = (liveKeys: string[]) => {
    const soon = comingSoonPairs(liveKeys);
    const live = liveKeys.map((k) => createElement("div", { key: k, "data-live": k }, k));
    return renderToStaticMarkup(createElement(MatchupRow, { pairs: liveKeys.length + soon.length }, [...live, ...comingSoonCards(soon, 3)]));
  };
  // no SOL vs HYPE market: ETH vs BTC and the Coming soon card share the row (two halves on a laptop, stacked on a phone)
  const before = row(["ETHBTC"]);
  assert.equal(before.match(/data-testid="coming-soon-card"/g)?.length, 1);
  assert.match(before, /data-columns="2"/);
  assert.match(before, /class="grid grid-cols-1 /);
  // a real SOL vs HYPE market: the live card only, never both
  const after = row(["ETHBTC", "SOLHYPE"]);
  assert.doesNotMatch(after, /coming-soon/);
  assert.equal(after.match(/data-live="SOLHYPE"/g)?.length, 1);

  // the card: SOL and HYPE, the label, nothing to click, no hover, no numbers, no chain data
  const card = renderToStaticMarkup(createElement("div", null, comingSoonCards(comingSoonPairs([]), 0)));
  for (const t of ['data-testid="soon-panel-SOL"', 'data-testid="soon-panel-HYPE"', ">Coming soon<", 'aria-label="SOL vs HYPE, coming soon"']) has(card, t);
  assert.doesNotMatch(card, /<button|<a |href=|onclick|hover:|tabindex/i);
  const text = card.replace(/<[^>]+>/g, " ");
  assert.doesNotMatch(text, /\d|\$|—/, text);
  // each panel is the live panel's layout: the coin name once, small (the card title style), then a faded "--.--%" where the
  // percentage sits, in the same font and size as the real one (components/kairo/matchup-card.tsx)
  const { SOON_PLACEHOLDER } = await import("./coin-vs-coin.ts");
  const { CARD_TITLE } = await import("./text-styles.ts");
  assert.equal(SOON_PLACEHOLDER, "--.--%");
  assert.equal(text.match(/\bSOL\b/g)?.length, 1, text);
  assert.equal(text.match(/\bHYPE\b/g)?.length, 1, text);
  assert.equal(text.match(/--\.--%/g)?.length, 2, text);
  has(card, `<span class="${CARD_TITLE}">SOL</span>`);
  const live = read("components", "kairo", "matchup-card.tsx");
  const numberLine = "mt-2 block truncate font-mono text-[22px] font-semibold leading-none tracking-[-0.04em]";
  const sizes = "tabular-nums @[360px]:mt-3 @[360px]:text-[30px] @[720px]:text-[36px]";
  const padding = "px-2.5 py-2.5 transition-[opacity,border-color,background-color] duration-300 @[360px]:px-4 @[360px]:py-3.5";
  for (const t of [numberLine, sizes, "flex min-w-0 items-center gap-1.5"]) { has(live, t); has(card, t); }
  has(live, padding); // the live panel's padding ...
  has(card, "rounded-xl border border-border bg-muted/20 px-2.5 py-2.5 @[360px]:px-4 @[360px]:py-3.5"); // ... and the same here
  // it imports only React, the words and the text styles: nothing that reads the chain, prices or the clock
  const imports = read("lib", "coming-soon-card.ts").match(/^import .+$/gm) ?? [];
  assert.deepEqual(imports.map((l) => /from "([^"]+)"/.exec(l)?.[1]), ["react", "./coin-vs-coin.ts", "./text-styles.ts"]);
  assert.doesNotMatch(read("lib", "coming-soon-card.ts"), /Date\.now|useState|useEffect/);
  // the home page puts them after the live cards and counts them in the row
  has(home, "comingSoonPairs(LIVE_MATCHUPS.map((p) => p.key))");
  has(home, "<MatchupRow pairs={LIVE_MATCHUPS.length + SOON_MATCHUPS.length}>");
  has(home, "{comingSoonCards(SOON_MATCHUPS, COINS.length + LIVE_MATCHUPS.length)}");
});

test("agents: Loading while they load; a round without calls shows the agents' picks and Be the first to call", () => {
  has(read("components", "kairo", "call-pill.tsx"), '{loading ? "Loading" : skipped ? "No call this round"');
  assert.equal((home.match(/oading=\{agentsLoading\}/g) ?? []).length, 3); // the robot heads, Live calls and the leaderboard
  const live = read("components", "kairo", "live-calls.tsx");
  has(live, "Be the first to call");
  has(live, "The agents' picks");
});

test("home page: the tabs, then the big market, then the page as it was", () => {
  const order = ["<HomeTabs ", "<BigMarket ", "heading={UP_OR_DOWN_HEADING}", "heading={COIN_VS_COIN_HEADING}", "<AgentStrip", "<LiveCalls", "<YourCalls", "<YourCall\n", "<AgentLeaderboard"].map((t) => home.indexOf(t));
  assert.ok(order.every((at, i) => at > 0 && (i === 0 || at > order[i - 1])), String(order));
});
