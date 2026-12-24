// The four tabs, every address, and the old addresses that must keep working.  Run:  node --test lib/market-links.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { EVENT_ADDRESSES } from "../onchain/eventAddresses.ts";
import { eventFromSlug, eventHref, marketFromSearch, marketHref, oldPageRedirects, sideFromSearch, tabForKey, tabFromSearch, tabHref, TABS } from "./market-links.ts";

const web = path.resolve(import.meta.dirname, "..");
const read = (...p: string[]) => fs.readFileSync(path.join(web, ...p), "utf8");
const M = [
  { id: 0, kind: "coin", key: "BTC", pair: "BTC/USD", roundSeconds: 300 },
  { id: 11, kind: "coin", key: "SOL", pair: "SOL/USD", roundSeconds: 3600 },
  { id: 12, kind: "ratio", key: "ETHBTC", pair: "ETH/BTC", roundSeconds: 3600 },
] as const;

test("four tabs in the agreed order; the address opens its tab, and Up or Down is the home page", () => {
  assert.deepEqual(TABS.map((t) => t.label), ["Up or Down", "Coin vs Coin", "Real World", "Local"]);
  assert.equal(tabHref("up-or-down"), "/");
  for (const t of TABS) {
    assert.equal(tabFromSearch(new URL(tabHref(t.key), "http://x").search, M), t.key);
    assert.equal(tabFromSearch(`?tab=${t.key}`, M), t.key); // the older links
  }
  assert.equal(tabFromSearch("?tab=nonsense", M), "up-or-down");
});

test("a coin market in the address opens the tab it is in", () => {
  assert.equal(tabFromSearch("?market=12&round=5", M), "coin-vs-coin");
  assert.equal(tabFromSearch("?market=11&round=5", M), "up-or-down");
  assert.equal(marketFromSearch(new URL(marketHref(M[1]), "http://x").search, M), M[1]);
  for (const bad of ["", "?market=", "?market=1", "?market=-1", "?market=1e1", "?market=x"]) assert.equal(marketFromSearch(bad, M), null, bad);
});

test("arrow keys, Home and End move between the tabs", () => {
  assert.equal(tabForKey("ArrowRight", "up-or-down"), "coin-vs-coin");
  assert.equal(tabForKey("ArrowLeft", "up-or-down"), "local");
  assert.equal(tabForKey("ArrowRight", "local"), "up-or-down");
  assert.equal(tabForKey("Home", "local"), "up-or-down");
  assert.equal(tabForKey("End", "up-or-down"), "local");
  assert.equal(tabForKey("Enter", "local"), null);
});

test("a Real World or Local market has its own page; a side in the address is only a choice", () => {
  assert.equal(eventHref(5, "YES"), "/market/event-5?side=yes");
  assert.equal(eventFromSlug("event-5"), 5);
  for (const bad of ["", "btc-5m", "event-", "event-01", "event--1", "event-1e3", "event-9999999"]) assert.equal(eventFromSlug(bad), null, bad);
  assert.equal(sideFromSearch("?side=no", ["YES", "NO"]), "NO");
  assert.equal(sideFromSearch("?side=up", ["YES", "NO"]), null);
});

test("the pages that are gone send their visitors to the right tab", () => {
  const to = Object.fromEntries(oldPageRedirects(M).map((r) => [r.source, r.destination]));
  assert.deepEqual(to, {
    "/markets/up-or-down": "/", "/markets/coin-vs-coin": "/?tab=coin-vs-coin", "/markets/real-world": "/?tab=real-world", "/markets/local": "/?tab=local",
    "/market/btc-5m": "/?market=0", "/market/sol-1h": "/?market=11", "/market/eth-vs-btc-1h": "/?market=12",
  });
  assert.ok(oldPageRedirects(M).every((r) => r.permanent === false));
  assert.match(read("next.config.ts"), /return oldPageRedirects\(MARKETS\);/);
});

test("mainnet has no Real World or Local contract until a mainnet deployment file exists; testnet's is the one in the file", () => {
  const record = (n: string) => path.resolve(web, "..", "deployments", `arc-${n}-events.json`);
  if (fs.existsSync(record("mainnet"))) assert.equal(EVENT_ADDRESSES.mainnet, JSON.parse(fs.readFileSync(record("mainnet"), "utf8")).eventMarket.address);
  else assert.equal(EVENT_ADDRESSES.mainnet, null);
  assert.equal(EVENT_ADDRESSES.testnet, JSON.parse(fs.readFileSync(record("testnet"), "utf8")).eventMarket.address.toLowerCase());
  assert.match(read("onchain", "useEvents.ts"), /EVENT_CONTRACT = EVENT_ADDRESSES\[NETWORK\];/);
  assert.match(read("app", "market-rules", "page.tsx"), /if \(!contract\) notFound\(\);/);
  assert.match(read("app", "(site)", "market", "[slug]", "page.tsx"), /if \(id === null \|\| !EVENT_ADDRESSES\[NETWORK\]\) notFound\(\);/);
  assert.match(read("components", "kairo", "events-view.tsx"), /return EVENT_CONTRACT \? \(\s*<OpenEvents/);
  assert.match(read("components", "kairo", "big-market.tsx"), /EVENT_CONTRACT \? <OpenMarkets \/> : <PreviewMarkets \/>/);
});
