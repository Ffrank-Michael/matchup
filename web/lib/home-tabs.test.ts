// node --test lib/home-tabs.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { EVENT_ADDRESSES } from "../onchain/eventAddresses.ts";
import { tabForKey, tabFromSearch, tabsFor, tabUrl } from "./home-tabs.ts";

const web = path.resolve(import.meta.dirname, "..");
const read = (...p: string[]) => fs.readFileSync(path.join(web, ...p), "utf8");
const keys = (contract: string | null) => tabsFor(contract).map((t) => t.key);
const four = tabsFor("0x01");
const two = tabsFor(null);

test("mainnet: Real World and Local are hidden until a mainnet contract exists", () => {
  assert.deepEqual(keys(EVENT_ADDRESSES.mainnet), ["up-or-down", "coin-vs-coin"]);
  // the address may only be filled in together with a mainnet deployment record
  const record = path.resolve(web, "..", "deployments", "arc-mainnet-events.json");
  if (fs.existsSync(record)) assert.equal(EVENT_ADDRESSES.mainnet, JSON.parse(fs.readFileSync(record, "utf8")).eventMarket.address);
  else assert.equal(EVENT_ADDRESSES.mainnet, null);
  // the page takes its tabs, and every read of these markets, from that one address
  assert.match(read("components", "kairo", "kairo-home.tsx"), /const TABS = tabsFor\(EVENT_CONTRACT\);/);
  assert.match(read("onchain", "useEvents.ts"), /EVENT_CONTRACT = EVENT_ADDRESSES\[NETWORK\];/);
  assert.match(read("app", "market-rules", "page.tsx"), /if \(!contract\) notFound\(\);/);
});

test("mainnet: a link to a hidden tab opens Up or Down", () => {
  assert.equal(tabFromSearch("?tab=real-world", two, []), "up-or-down");
  assert.equal(tabFromSearch("?tab=local", two, []), "up-or-down");
});

test("testnet: four tabs in the agreed order, and the address of the deployment record", () => {
  assert.deepEqual(tabsFor(EVENT_ADDRESSES.testnet).map((t) => t.label), ["Up or Down", "Coin vs Coin", "Real World", "Local"]);
  const record = path.resolve(web, "..", "deployments", "arc-testnet-events.json");
  if (fs.existsSync(record)) assert.equal(EVENT_ADDRESSES.testnet, JSON.parse(fs.readFileSync(record, "utf8")).eventMarket.address.toLowerCase());
});

test("the address opens its tab; Up or Down is first; shared rounds still work", () => {
  assert.equal(tabFromSearch("", four, [12]), "up-or-down");
  for (const t of four) assert.equal(tabFromSearch(new URL(tabUrl(t.key), "http://x").search, four, [12]), t.key);
  assert.equal(tabFromSearch("?tab=nonsense", four, [12]), "up-or-down");
  assert.equal(tabFromSearch("?market=12&round=5", four, [12]), "coin-vs-coin");
  assert.equal(tabFromSearch("?market=3&round=5", four, [12]), "up-or-down");
});

test("arrow keys, Home and End move between the tabs", () => {
  assert.equal(tabForKey("ArrowRight", "up-or-down", four), "coin-vs-coin");
  assert.equal(tabForKey("ArrowLeft", "up-or-down", four), "local");
  assert.equal(tabForKey("ArrowRight", "local", four), "up-or-down");
  assert.equal(tabForKey("Home", "local", four), "up-or-down");
  assert.equal(tabForKey("End", "up-or-down", four), "local");
  assert.equal(tabForKey("Enter", "local", four), null);
});
