// The "Opening soon" previews.  Run:  node --test lib/previews.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { monthEnd, nextFriday, nextTuesday, PREVIEW_KEYS, previewByKey, previewsNow } from "./previews.ts";

const web = path.resolve(import.meta.dirname, "..");
const sec = (iso: string) => Date.parse(iso) / 1000;
const PRICES = { BTC: 47_212, ETH: 1_510.2, SOL: 71.3 };
const DAY = 86_400;

test("on every day of the next two years: 4 to 6 Real World and 2 to 3 Local (Nigeria and US), none passed, all with an address and a picture", () => {
  for (let now = sec("2026-12-23T22:00:00Z"); now < sec("2028-12-31T00:00:00Z"); now += DAY / 2 + 977) {
    const list = previewsNow(now, PRICES);
    const world = list.filter((p) => p.where === "real-world");
    const local = list.filter((p) => p.where === "local");
    const when = new Date(now * 1000).toISOString();
    assert.ok(world.length >= 4 && world.length <= 6, `${when}: ${world.length} Real World`);
    assert.ok(local.length >= 2 && local.length <= 3, `${when}: ${local.length} Local`);
    assert.deepEqual([...new Set(local.map((p) => p.country))].sort(), ["Nigeria", "United States"], when);
    assert.equal(new Set(list.map((p) => p.key)).size, list.length);
    for (const p of list) {
      assert.ok(p.resultTime > now, `${when}: ${p.key} has passed`);
      assert.ok(PREVIEW_KEYS.includes(p.key), p.key);
    }
  }
  for (const p of previewsNow(sec("2026-12-23T22:00:00Z"), PRICES)) assert.ok(fs.existsSync(path.join(web, "public", "art", `${p.art}.svg`)), p.art);
});

test("coin targets come from the live price; without one the coin is left out, not guessed", () => {
  const now = sec("2026-12-23T22:00:00Z");
  assert.equal(previewByKey("bitcoin", now, PRICES)?.title("29 Dec"), "Bitcoin at $47,000 or higher on 29 Dec?");
  assert.equal(previewByKey("bitcoin", now, { BTC: 120_300 })?.title("29 Dec"), "Bitcoin at $120,500 or higher on 29 Dec?");
  assert.equal(previewByKey("bitcoin", now, {}), null);
});

test("days: a Tuesday, a Friday and a month end, never closer than two days", () => {
  for (let now = sec("2026-12-20T00:00:00Z"); now < sec("2027-03-05T00:00:00Z"); now += 7_201) {
    for (const [t, day] of [[nextTuesday(now), 2], [nextFriday(now), 5]] as const) {
      assert.equal(new Date(t * 1000).getUTCDay(), day);
      assert.ok(t - now >= 2 * DAY && t - now <= 10 * DAY);
    }
    assert.equal(new Date((monthEnd(now) + DAY) * 1000).getUTCDate(), 1);
    assert.ok(monthEnd(now) - now >= 5 * DAY);
  }
});

test("a preview whose day has passed is gone, also by its address", () => {
  assert.ok(previewByKey("us-jobs", sec("2027-01-08T13:00:00Z"), PRICES));
  assert.equal(previewByKey("us-jobs", sec("2027-01-08T14:00:00Z"), PRICES), null);
});

test("no odds, players, volume, contract address or em dash in any of them", () => {
  for (const p of previewsNow(sec("2026-12-23T22:00:00Z"), PRICES)) {
    const text = `${p.title("1 Jan")} ${p.question} ${p.settled}`;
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
  // the button is switched off and says so
  const call = fs.readFileSync(path.join(web, "components/kairo/preview-call.tsx"), "utf8");
  assert.match(call, /button="Opening soon"\s+canCall=\{false\}\s+off/);
});

test("previews exist only where the real markets do not", () => {
  const page = fs.readFileSync(path.join(web, "app/preview/[slug]/page.tsx"), "utf8");
  assert.match(page, /if \(EVENT_ADDRESSES\[NETWORK\]\) notFound\(\);/);
  assert.match(page, /if \(!isPreviewKey\(slug\)\) notFound\(\);/);
});
