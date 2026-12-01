// Publishes the source code of the deployed contracts on the Arc explorer (Blockscout) so anyone can read it.
// Reads addresses from deployments/arc-testnet.json (--set rehearsal, the default) or arc-mainnet.json (--set mainnet).
// Needs no secrets. Chainlink's own proxies (mainnet guards) are not ours and are skipped.
// On the testnet it also covers the coin vs coin contracts when the file has them (st.ratio): each pair's RatioGuard and its
// GuardedRelayFeed. Mainnet keeps its list as it is.
// Testnet contracts deployed from source that changed later are verified against the commit they were built from
// (TESTNET_SOURCE below); each one's standard input is compiled from that commit. The output names the source used.
//   node scripts/verify-source.mjs [--set rehearsal|mainnet]
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT } from './lib.mjs';
import { compile } from './compile.mjs';
import { COINS, RATIO_PAIRS } from './markets.mjs';

/**
 * Testnet (--set rehearsal) only: the git commit each contract's deployed code was compiled from, when the source has changed
 * since. Checked against the chain on 2026-12-01 (runtime and creation code, metadata ignored):
 *   arena and the three USD relays: deployed 2026-10-26 16:54 +0100 from f92512b; later the arena was rewritten (2026-10-28/29)
 *     and the relay's constructor label check went from "Kairo relay " to "Matchup relay " (e38ddb6), so today's source no
 *     longer matches their creation code.
 *   the two RatioGuards: deployed 2026-11-24 11:38 +0100 from 08dc7f4, an hour before "RatioGuard v2" (1c5a0e4).
 * Everything else (the MockPriceFeed stand-ins, the coin vs coin relays) matches today's source. Mainnet uses none of this.
 */
export const TESTNET_SOURCE = { arena: 'f92512b', usdRelay: 'f92512b', ratioGuard: '08dc7f4' };

/** The contracts to verify for a deployment record `st`: name, address and source commit (null: today's source). Exported for the test. */
export function verifyTargets(st, mainnet) {
  const src = (key) => (mainnet ? null : TESTNET_SOURCE[key]);
  const targets = [{ name: 'PredictionArena', address: st.arena.address, commit: src('arena') }];
  for (const coin of Object.keys(COINS)) {
    targets.push({ name: `GuardedRelayFeed (${COINS[coin].pair})`, address: st.feeds[coin].address, commit: src('usdRelay') });
    if (!mainnet) targets.push({ name: `MockPriceFeed, Chainlink stand-in (${COINS[coin].pair})`, address: st.guards[coin].address, commit: null });
  }
  // coin vs coin (testnet only, and only when deployed): "ethbtc" -> "ETH/BTC"
  if (!mainnet && st.ratio) {
    const pairName = (key) => RATIO_PAIRS[key]?.pair ?? key.toUpperCase();
    for (const [key, g] of Object.entries(st.ratio.guards ?? {})) if (g?.address) targets.push({ name: `RatioGuard (${pairName(key)})`, address: g.address, commit: src('ratioGuard') });
    for (const [key, f] of Object.entries(st.ratio.feeds ?? {})) if (f?.address) targets.push({ name: `GuardedRelayFeed (${pairName(key)})`, address: f.address, commit: null });
  }
  return targets;
}

async function main() {
  const setArg = process.argv.indexOf('--set');
  const SET_NAME = setArg >= 0 ? process.argv[setArg + 1] : 'rehearsal';
  if (!['rehearsal', 'mainnet'].includes(SET_NAME)) throw new Error('--set must be rehearsal or mainnet');
  const MAINNET = SET_NAME === 'mainnet';
  const EXPLORER = MAINNET ? 'https://explorer.arc.io' : 'https://explorer.testnet.arc.io';
  const COMPILER = 'v0.8.28+commit.7893614a';
  const stateFile = path.join(ROOT, 'deployments', MAINNET ? 'arc-mainnet.json' : 'arc-testnet.json');
  if (!fs.existsSync(stateFile)) throw new Error(`No ${path.basename(stateFile)} yet. Deploy first.`);
  const st = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  // one standard input per source: today's, or a target's own commit (compiled once each)
  const inputs = new Map();
  const inputFor = (commit) => {
    if (!inputs.has(commit)) inputs.set(commit, compile(commit ?? undefined).standardInput);
    return inputs.get(commit);
  };

  const targets = verifyTargets(st, MAINNET);

  // the explorer can be slow or briefly unreachable: a network error is retried a few times instead of stopping the run
  async function retrying(url, init) {
    for (let i = 1; ; i++) {
      try { return await fetch(url, init); } catch (e) {
        if (i >= 4) throw e;
        await new Promise((r) => setTimeout(r, 3000 * i));
      }
    }
  }
  async function status(address) {
    let r;
    try { r = await retrying(`${EXPLORER}/api/v2/smart-contracts/${address}`); } catch { return null; }
    if (!r.ok) return null;
    return r.json();
  }

  let failed = 0;
  for (const t of targets) {
    if (!MAINNET) t.name += ` [source: ${t.commit ?? 'current'}]`;
    const before = await status(t.address);
    if (before && before.is_verified) {
      console.log(`${t.name}: already verified (${before.is_fully_verified ? 'full' : 'partial'} match) ${EXPLORER}/address/${t.address}?tab=contract`);
      continue;
    }
    const form = new FormData();
    form.append('compiler_version', COMPILER);
    form.append('license_type', 'mit');
    form.append('autodetect_constructor_args', 'true');
    form.append('files[0]', new Blob([JSON.stringify(inputFor(t.commit))], { type: 'application/json' }), 'standard-input.json');
    let res;
    try {
      res = await retrying(`${EXPLORER}/api/v2/smart-contracts/${t.address}/verification/via/standard-input`, { method: 'POST', body: form });
    } catch (e) {
      failed++;
      console.log(`${t.name}: NOT verified (could not reach the explorer: ${e.cause?.code ?? e.message}). Check ${EXPLORER}/address/${t.address}`);
      continue;
    }
    const body = await res.text();
    console.log(`${t.name}: submitted (HTTP ${res.status}) ${body.slice(0, 200)}`);
    let ok = false;
    for (let i = 0; i < 30 && !ok; i++) {
      await new Promise((r) => setTimeout(r, 4000));
      const now = await status(t.address);
      if (now && now.is_verified) {
        ok = true;
        console.log(`${t.name}: VERIFIED (${now.is_fully_verified ? 'full' : 'partial'} match) ${EXPLORER}/address/${t.address}?tab=contract`);
      }
    }
    if (!ok) { failed++; console.log(`${t.name}: NOT verified yet. Check ${EXPLORER}/address/${t.address}`); }
  }
  process.exit(failed ? 1 : 0);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) await main();
