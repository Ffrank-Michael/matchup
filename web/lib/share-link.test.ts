// Tests for the share link of a round.  Run:  node --test lib/share-link.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { readRound, shareUrl, sharedNote, SHARED_CLOSED_TEXT, SHARED_LATER_TEXT, SHARED_OPEN_TEXT } from "./share-link.ts";

const read = (...p: string[]) => fs.readFileSync(path.resolve(import.meta.dirname, "..", ...p), "utf8");

test("the link names the market's own page and the round, on the site's own address", () => {
  const url = shareUrl("https://www.playmatchup.xyz", "eth-10m", 5871234);
  assert.equal(url, "https://www.playmatchup.xyz/market/eth-10m?round=5871234");
  assert.equal(readRound(new URL(url).search), 5871234);
});

test("a bad round is ignored and the page opens as usual", () => {
  for (const s of ["", "?round=", "?round=-1", "?round=1.5", "?round=abc", "?round=1e3", "?round=1234567890123"]) assert.equal(readRound(s), null, s);
});

test("the call panel says plainly what the link did", () => {
  assert.equal(sharedNote(42, 42), SHARED_OPEN_TEXT);
  assert.equal(sharedNote(42, 43), SHARED_CLOSED_TEXT);
  assert.equal(sharedNote(42, 41), SHARED_LATER_TEXT);
  assert.equal(sharedNote(42, null), null); // rounds not read yet
  assert.equal(sharedNote(null, 42), null);
  // coin vs coin: the choice is a coin, not UP or DOWN
  assert.equal(sharedNote(42, 42, "ETH or BTC"), "You opened a shared round. Pick ETH or BTC and an amount. Nothing is called until you confirm.");
  for (const t of [SHARED_OPEN_TEXT, SHARED_CLOSED_TEXT, SHARED_LATER_TEXT]) {
    assert.doesNotMatch(t, /—/);
    assert.doesNotMatch(t, /\b(bet|wager|odds)\b/i);
  }
});

test("opening a link never places a call", () => {
  // the address only picks a side and names a round; a call starts in one place, the button's own click
  const panel = read("components", "kairo", "round-call.tsx");
  assert.equal(panel.match(/call\.makeCall\(/g)?.length, 1);
  assert.match(panel, /onCall=\{\(\) => \{[\s\S]{0,200}call\.makeCall\(/);
  const events = read("components", "kairo", "event-call.tsx");
  assert.equal(events.match(/send\.placeCall\(/g)?.length, 1);
  assert.match(events, /onCall=\{\(\) => \{[\s\S]{0,60}send\.placeCall\(/);
  assert.match(read("components", "kairo", "call-panel.tsx"), /data-testid="call-button"\s+disabled=\{!canCall\}\s+onClick=\{onCall\}/);
  for (const f of ["share-link.ts", "market-links.ts"]) assert.doesNotMatch(read("lib", f), /^import /m); // nothing there can reach a wallet
});

test("the share button is on the round that takes calls, and the call panel shows the note", () => {
  const live = read("components", "kairo", "live-calls.tsx");
  assert.match(live, /testId="share-round"/);
  assert.match(read("components", "kairo", "share-button.tsx"), /data-testid={testId}/);
  assert.match(live, /shareUrl\(window\.location\.origin, marketSlug\(market\), roundIndex\)/);
  assert.match(read("components", "kairo", "round-call.tsx"), /testId="shared-note"/);
});
