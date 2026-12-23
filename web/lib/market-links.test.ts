// The address of every market, and the old addresses that must keep working.  Run:  node --test lib/market-links.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { EVENT_ADDRESSES } from "../onchain/eventAddresses.ts";
import { eventHref, marketHref, marketSlug, oldLinkRedirects, readSlug, sideFromSearch, TYPES } from "./market-links.ts";

const web = path.resolve(import.meta.dirname, "..");
const read = (...p: string[]) => fs.readFileSync(path.join(web, ...p), "utf8");
const M = [
  { id: 0, kind: "coin", key: "BTC", pair: "BTC/USD", roundSeconds: 300 },
  { id: 11, kind: "coin", key: "SOL", pair: "SOL/USD", roundSeconds: 3600 },
  { id: 12, kind: "ratio", key: "ETHBTC", pair: "ETH/BTC", roundSeconds: 3600 },
] as const;

test("every market has its own address, and the address finds it again", () => {
  assert.deepEqual(M.map(marketSlug), ["btc-5m", "sol-1h", "eth-vs-btc-1h"]);
  for (const m of M) assert.deepEqual(readSlug(marketSlug(m), M), { kind: "round", market: m });
  assert.deepEqual(readSlug("event-5", M), { kind: "event", id: 5 });
  for (const bad of ["", "btc", "btc-7m", "event-", "event-01", "event--1", "event-1e3", "event-9999999"]) assert.equal(readSlug(bad, M), null, bad);
});

test("a side in the address is only a choice, and only a known one", () => {
  assert.equal(marketHref(M[0], "DOWN"), "/market/btc-5m?side=down");
  assert.equal(eventHref(5, "YES"), "/market/event-5?side=yes");
  assert.equal(sideFromSearch("?side=down", ["UP", "DOWN"]), "DOWN");
  assert.equal(sideFromSearch("?side=yes", ["UP", "DOWN"]), null);
  assert.equal(sideFromSearch("", ["YES", "NO"]), null);
});

/** What Next.js does with these rules, for an address on "/". */
function follow(search: string): string | null {
  const q = new URLSearchParams(search);
  for (const r of oldLinkRedirects(M)) {
    const got: Record<string, string> = {};
    if (r.has.every((h) => { const m = q.get(h.key) === null ? null : new RegExp(`^${h.value}$`).exec(q.get(h.key)!); if (m?.groups) Object.assign(got, m.groups); return m; })) return r.destination.replace(":r", got.r ?? "");
  }
  return null;
}
test("old links: ?tab= opens the type's page, a shared round opens its market, anything else the home page", () => {
  for (const t of TYPES) assert.equal(follow(`?tab=${t.key}`), `/markets/${t.key}`);
  assert.equal(follow("?market=12&round=498902"), "/market/eth-vs-btc-1h?round=498902");
  assert.equal(follow("?market=0&round=7"), "/market/btc-5m?round=7");
  for (const s of ["", "?tab=nonsense", "?market=1&round=2", "?market=0", "?market=0&round=x"]) assert.equal(follow(s), null, s);
  assert.ok(oldLinkRedirects(M).every((r) => r.permanent === false));
  assert.match(read("next.config.ts"), /return oldLinkRedirects\(MARKETS\);/);
});

test("mainnet has no Real World or Local contract until a mainnet deployment file exists; testnet's is the one in the file", () => {
  const record = (n: string) => path.resolve(web, "..", "deployments", `arc-${n}-events.json`);
  if (fs.existsSync(record("mainnet"))) assert.equal(EVENT_ADDRESSES.mainnet, JSON.parse(fs.readFileSync(record("mainnet"), "utf8")).eventMarket.address);
  else assert.equal(EVENT_ADDRESSES.mainnet, null);
  assert.equal(EVENT_ADDRESSES.testnet, JSON.parse(fs.readFileSync(record("testnet"), "utf8")).eventMarket.address.toLowerCase());
  assert.match(read("onchain", "useEvents.ts"), /EVENT_CONTRACT = EVENT_ADDRESSES\[NETWORK\];/);
  assert.match(read("app", "market-rules", "page.tsx"), /if \(!contract\) notFound\(\);/);
  assert.match(read("app", "(site)", "market", "[slug]", "page.tsx"), /target\.kind === "event" && !EVENT_ADDRESSES\[NETWORK\]\)\) notFound\(\);/);
  assert.match(read("components", "kairo", "type-page.tsx"), /EVENT_CONTRACT \? <Events type=\{type\} \/> : <Previews type=\{type\} \/>/);
});
