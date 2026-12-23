// "Send" for browser wallets.  Run:  node --test lib/wallet-send.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { OWN_CONTRACT } from "./circle-send.ts";
import { OWN_CONTRACTS } from "./own-contracts.ts";
import { BAD_CHECKSUM, checkWalletSend, feeFromGas, transferArgs } from "./wallet-send.ts";

const root = path.resolve(import.meta.dirname, "..", "..");
const ME = "0x1111111111111111111111111111111111111111";
const GOOD = "0x5aAeb6053F3E94C9b9A09f33669435E7Ef1BeAed";
const check = (o: Partial<Parameters<typeof checkWalletSend>[0]> = {}) => checkWalletSend({ to: GOOD, amount: "1", own: ME, balance: 5_000_000n, fee: 4_000n, blocked: OWN_CONTRACTS, ...o });

test("a good address and amount pass", () => {
  assert.equal(check(), null);
  assert.equal(check({ to: GOOD.toLowerCase() }), null);
  assert.equal(check({ to: ` ${GOOD} ` }), null);
});

test("bad addresses are refused: not one, a typo, the zero address, the own address", () => {
  for (const to of ["", "0x12", "vitalik.eth", `${GOOD}0`]) assert.ok(check({ to }), to);
  assert.equal(check({ to: GOOD.replace("aAeb", "AAeb") }), BAD_CHECKSUM);
  assert.match(check({ to: `0x${"0".repeat(40)}` })!, /zero address/);
  assert.match(check({ to: ME })!, /own address/);
});

test("every Matchup contract in the deployment files, and USDC, is refused, in any letter case", () => {
  const wallets = /^(owner|pusher|resolver|players\.\d+|agents\.\d+\.address)$/; // people's and agents' wallets, not contracts
  const found: string[] = [];
  const walk = (o: object, at: string) => {
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === "object") walk(v, `${at}${k}.`);
      else if (typeof v === "string" && /^0x[0-9a-fA-F]{40}$/.test(v) && !wallets.test(at + k)) found.push(v);
    }
  };
  for (const f of fs.readdirSync(path.join(root, "deployments"))) if (/^arc-.*\.json$/.test(f)) walk(JSON.parse(fs.readFileSync(path.join(root, "deployments", f), "utf8")), "");
  assert.ok(found.length > 20);
  for (const a of found) for (const to of [a.toLowerCase(), `0x${a.slice(2).toUpperCase()}`]) assert.equal(check({ to }), OWN_CONTRACT, a);
});

test("a little USDC is always kept back for the network fee", () => {
  assert.match(check({ amount: "5" })!, /network fee/);
  assert.match(check({ amount: "4.995" })!, /network fee/); // at least 0.01 USDC
  assert.equal(check({ amount: "4.99" }), null);
  assert.match(check({ amount: "4.96", fee: null })!, /network fee/); // fee not known yet: more is kept
  assert.match(check({ amount: "6" })!, /more than your balance/);
  for (const amount of ["", "0", "-1", "1e3", "0.0000001"]) assert.ok(check({ amount }), amount);
});

test("fee and transfer sums", () => {
  assert.equal(feeFromGas(50_000n, 20_000_000_000n), 1_000n); // 0.001 USDC
  assert.equal(feeFromGas(1n, 1n), 1n); // rounded up
  assert.deepEqual(transferArgs(GOOD.toLowerCase(), "1.25"), [GOOD, 1_250_000n]);
  assert.throws(() => transferArgs(GOOD, "0"));
});

test("sending is a plain transfer: no permission, no key, and the full address and amount are shown first", () => {
  const read = (f: string) => fs.readFileSync(path.join(root, "web", f), "utf8");
  const hook = read("onchain/useSendUsdc.ts");
  assert.match(hook, /functionName: "transfer"/);
  assert.doesNotMatch(hook, /"approve"|"permit"|signTypedData|signMessage/);
  const form = read("components/kairo/wallet-send.tsx");
  assert.match(form, /data-testid="review-address"[^>]*>\{transferArgs\(to, amount\)\[0\]\}/);
  assert.equal(form.match(/void send\(/g)?.length, 1);
  assert.ok(form.indexOf("void send(") > form.indexOf("Check before you send"), "only the review step sends");
  assert.match(read("components/kairo/google-send.tsx"), /blocked: OWN_CONTRACTS/);
});
