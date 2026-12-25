// The "Opening soon" previews.  Run:  node --test lib/previews.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { COINS, CURRENCIES, MARKET_LIST, METALS, STOCKS, WEEKLY } from "./market-list.ts";
import { listedPreview, nextTuesday, previewByKey, previewsNow, targetFor } from "./previews.ts";

const web = path.resolve(import.meta.dirname, "..");
const sec = (iso: string) => Date.parse(iso) / 1000;
const PRICES = { BTC: 47_212, ETH: 1_510.2, SOL: 71.3, HYPE: 68.12, XRP: 0.7747, PAXG: 3_594.5, XAG: 42.66, EUR: 1.06773, GBP: 1.277, JPY: 0.00617423, USDC_SUPPLY: 68_698_532_997 };
const DAY = 86_400;

test("only markets that can still open, soonest first; the coins, metals, currencies and weekly ones never run out", () => {
  for (let now = sec("2026-12-24T12:00:00Z"); now < sec("2028-12-31T00:00:00Z"); now += DAY / 2 + 977) {
    const list = previewsNow(now, PRICES);
    const when = new Date(now * 1000).toISOString();
    assert.equal(list.filter((p) => p.coin).length, COINS.length, when);
    for (const w of [...WEEKLY, ...METALS, ...CURRENCIES, ...STOCKS]) assert.ok(list.some((p) => p.key === w.key), `${w.key} ${when}`);
    assert.ok(list.every((p) => p.closes > now && p.resultTime > p.closes && p.deadline > p.resultTime), when);
    const world = list.filter((p) => p.where === "real-world").map((p) => p.resultTime);
    assert.deepEqual(world, [...world].sort((a, b) => a - b), when);
    assert.equal(new Set(list.map((p) => p.key)).size, list.length, when);
  }
  assert.equal(previewsNow(sec("2026-12-24T12:00:00Z"), {}).length, MARKET_LIST.filter((m) => sec(m.closes) > sec("2026-12-24T12:00:00Z")).length + WEEKLY.length + METALS.length + CURRENCIES.length + STOCKS.length - 2); // USDC needs its supply, silver its price
});

test("targets come from the live price; without one the coin is left out, not guessed", () => {
  const now = sec("2026-12-23T22:00:00Z");
  const title = (key: string, prices = PRICES as object) => previewByKey(key, now, prices)?.title("29 Dec");
  assert.equal(title("bitcoin"), "Bitcoin at $47,000 or higher on 29 Dec?");
  assert.equal(title("bitcoin", { BTC: 120_300 }), "Bitcoin at $120,500 or higher on 29 Dec?");
  assert.equal(title("xrp"), "XRP at $0.77 or higher on 29 Dec?");
  assert.equal(title("gold"), "Gold token PAXG at $3,600 or higher on 29 Dec?");
  assert.equal(previewByKey("bitcoin", now, {}), null);
  assert.equal(targetFor(0.004, 0.01), 0.01);
  assert.match(previewByKey("gold", now, PRICES)!.rule, /PAXG is a token backed by gold/);
  for (const c of COINS) assert.ok(title(c.key)!.length <= 56, c.key);
});

test("the USDC market asks for the supply minus $500 million, at the end of the week, and moves on with it", () => {
  const ask = (iso: string, supply?: number) => previewByKey("usdc-supply", sec(iso), { USDC_SUPPLY: supply });
  const p = ask("2026-12-24T12:00:00Z", 68_698_532_997)!;
  assert.equal(p.title(""), "USDC supply at $68.2 billion or more on 4 Jan?");
  assert.match(p.question, /\$68\.2 billion or more at 00:00 UTC on Monday 4 January 2027\?$/);
  assert.match(p.rule, /\$68\.2 billion or more is YES, less is NO/);
  assert.equal(ask("2026-12-28T12:00:00Z", 70_500_000_000)!.title(""), "USDC supply at $70.0 billion or more on 11 Jan?");
  for (const m of [p.title(""), p.question, p.rule]) assert.doesNotMatch(m, /\b(fall|falls|rise|grow|lower|higher)\b/i);
  assert.equal(ask("2026-12-24T12:00:00Z"), null); // no supply, no guessed target
});

test("silver's target comes from its live price; without one it is left out", () => {
  const now = sec("2026-12-24T12:00:00Z");
  assert.equal(previewByKey("silver", now, { XAG: 42.66 })?.title(""), "Silver at $42.50 or higher on 29 Dec?");
  assert.equal(previewByKey("silver", now, { XAG: 100.3 })?.title(""), "Silver at $100.50 or higher on 29 Dec?");
  assert.equal(previewByKey("silver", now, {}), null);
  assert.ok(previewByKey("gold-or-silver", now, {})); // it needs no target
});

test("a currency market says when its starting price is fixed and what the price is now, and never guesses one", () => {
  const now = sec("2026-12-24T12:00:00Z");
  const start = (key: string, prices: object) => previewByKey(key, now, prices)?.start;
  const opens = sec("2027-01-04T17:00:00Z");
  assert.deepEqual(start("euro-or-dollar", PRICES), { at: opens, now: "$1.06773 for one euro" });
  assert.deepEqual(start("dollar-or-yen", PRICES), { at: opens, now: "$0.00617423 for one yen (161.96 yen for one dollar)" });
  assert.deepEqual(start("pound-or-dollar", {}), { at: opens, now: null });
  assert.ok(previewByKey("euro-or-dollar", now, {})!.byFeed && !previewByKey("silver", now, PRICES)!.byFeed);
  // the button keeps its place, the contract's answer goes with the name
  const call = fs.readFileSync(path.join(web, "components/kairo/preview-call.tsx"), "utf8");
  assert.match(call, /key: yes === 0 \? "YES" : "NO", name: names\[0\]/);
  assert.match(call, /key: yes === 0 \? "NO" : "YES", name: names\[1\]/);
});

test("the coins' day is a Tuesday, never closer than two days", () => {
  for (let now = sec("2026-12-20T00:00:00Z"); now < sec("2027-03-05T00:00:00Z"); now += 7_201) {
    const t = nextTuesday(now);
    assert.equal(new Date(t * 1000).getUTCDay(), 2);
    assert.ok(t - now >= 2 * DAY && t - now <= 10 * DAY);
  }
});

test("a market is gone when its calls would close, also by its address", () => {
  const m = MARKET_LIST[0];
  assert.ok(previewByKey(m.key, sec(m.closes) - 60, PRICES));
  assert.equal(previewByKey(m.key, sec(m.closes) + 60, PRICES), null);
  assert.equal(listedPreview("no-such-market"), null);
});

test("no odds, players, volume, contract address or em dash in any of them", () => {
  for (const p of previewsNow(sec("2026-12-24T12:00:00Z"), PRICES)) {
    const text = [p.title("1 Jan"), p.question, p.rule, p.tie, p.trouble, p.short, ...p.sources.map((s) => s.url)].join(" ").replace(/(DEX|perps|more) volume/gi, ""); // what those markets ask about, not our own numbers
    assert.doesNotMatch(text, /\b(bet|odds|players?|volume|chance)\b|0x[0-9a-f]{4}|\u2014/i, p.key);
  }
});

/** Every file of ours a file pulls in, all the way down (type-only imports are erased and pull in nothing). */
function reach(entry: string, seen = new Set<string>()): Set<string> {
  if (seen.has(entry)) return seen;
  seen.add(entry);
  for (const m of fs.readFileSync(path.join(web, entry), "utf8").matchAll(/^(?:import|export)\s(?!type\b)[^;]*?from "((?:@\/|\.)[^"]+)"/gm)) {
    const base = m[1].startsWith("@/") ? m[1].slice(2) : path.posix.join(path.posix.dirname(entry), m[1]);
    const file = [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`].find((f) => /\.(tsx?|json)$/.test(f) && fs.existsSync(path.join(web, f)));
    assert.ok(file, `${entry} imports ${m[1]}`);
    if (!file.endsWith(".json")) reach(file, seen);
  }
  return seen;
}
test("nothing the preview pages load can reach a wallet, a contract or a transaction", () => {
  const files = [...reach("app/preview/[slug]/page.tsx"), ...reach("app/layout.tsx")];
  assert.ok(files.includes("components/kairo/preview-call.tsx") && files.includes("components/kairo/call-panel.tsx"));
  const onchain = [...new Set(files.filter((f) => f.startsWith("onchain/")))].sort();
  assert.deepEqual(onchain, ["onchain/env.ts", "onchain/eventAddresses.ts"]); // only: which network, and is there a contract yet
  for (const f of files) assert.doesNotMatch(fs.readFileSync(path.join(web, f), "utf8"), /from "(wagmi|viem|@circle-fin|@walletconnect)|window\.ethereum/, f);
  // the prices are read by our own server route, which only reads
  assert.doesNotMatch(fs.readFileSync(path.join(web, "app/api/market-prices/route.ts"), "utf8"), /eth_send|eth_sign|privateKey|process\.env/);
  // the button is switched off and says so
  const call = fs.readFileSync(path.join(web, "components/kairo/preview-call.tsx"), "utf8");
  assert.match(call, /button="Opening soon"\s+canCall=\{false\}\s+off/);
});

test("previews exist only where the real markets do not", () => {
  const page = fs.readFileSync(path.join(web, "app/preview/[slug]/page.tsx"), "utf8");
  assert.match(page, /if \(EVENT_ADDRESSES\[NETWORK\]\) notFound\(\);/);
  assert.match(page, /if \(!isPreviewKey\(slug\)\) notFound\(\);/);
});
