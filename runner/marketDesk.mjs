// The market desk: keeps the Real World and Local markets (contracts/EventMarket.sol) fresh. ARC TESTNET ONLY: it stops unless the
// chain id is 5042002, the RPC address is fixed, and there is no mainnet option.
//
//   node runner/marketDesk.mjs                         DRY RUN: one full day's check. Sends nothing, saves nothing, reads no keys.
//   node runner/marketDesk.mjs --at 2026-12-27T09:00Z  the same, as if it were that time
//   node runner/marketDesk.mjs --send                  one real pass: does what is due now
//   node runner/marketDesk.mjs --send --watch          a real pass every 10 minutes, until you stop it (Ctrl+C)
//   node runner/marketDesk.mjs --approve <id> [--odds 55]   you accept a draft; the next real pass creates it
//   node runner/marketDesk.mjs --skip <id>             you do not want it; it is never suggested again
//   node runner/marketDesk.mjs --make-wallets          makes the desk's three wallets (once); prints only their addresses
//
// Keys: wallets/desk-testnet.json (ignored by git) holds three wallets that can do little: `creator` opens markets inside the owner's
// limits, `resolver` posts results, `pricer` writes the test prices. THE OWNER KEY MUST NEVER BE ON THE MACHINE THAT RUNS THIS. The desk
// stops when one of its wallets is the contract's owner, and never opens any other key file.
//
// Phone: the same ntfy alerts as the runner (NTFY_TOPIC in .env, read only with --send). Anyone who knows the topic can write to it, so
// a reply on the phone can never approve anything. Approving works only on the machine that runs the desk.
//
// Every action is decided again from the chain on each pass, so a restart never does anything twice.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { createPublicClient, createWalletClient, http, parseAbi } from 'viem';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { NETWORKS, ROOT, arcChain } from '../scripts/lib.mjs';
import { LOSS_LIMIT, MAX_STAKE, toTerms } from '../scripts/event-markets.mjs';
import { EVENT_ABI } from '../web/onchain/eventAbi.ts';
import { createAlerter } from './alerts.mjs';
import { notify } from './supervise.mjs';
import { CALENDAR } from './deskCalendar.mjs';
import { readCoin, readOdds, readResult } from './deskSources.mjs';
import {
  CHALLENGE_WINDOW, COINS, DRAFTS_PER_DAY, MAX_ODDS_MOVE, MIN_OPEN_PER_TAB, PRICE_WINDOW, VAULT_LOW, draftId, draftMessage, draftsToday, duties,
  isDone, isOpen, lagos, nextWeekly, openPerTab, refusals, toMarket, utc, weeklyMarket,
} from './deskChecks.mjs';

export const CHAIN_ID = 5042002;
export const ROLES = ['creator', 'resolver', 'pricer'];
const EVERY = 10 * 60; // seconds between passes with --watch
const MISSED_AFTER = 3 * 3600; // no pass for this long: say so
const HOUR = 3600, DAY = 24 * HOUR;
const RULE = { gapMs: DAY * 1000, perTypeMax: 6, perTypeWindowMs: DAY * 1000 };
export const DESK_ALERTS = {
  draft: { title: 'Matchup desk: a market idea', ...RULE, perTypeMax: DRAFTS_PER_DAY, gapMs: 365 * DAY * 1000 },
  tab: { title: 'Matchup desk: few open markets', ...RULE },
  due: { title: 'Matchup desk: a result is due', ...RULE },
  challenge: { title: 'Matchup desk: a result was challenged', ...RULE, gapMs: 12 * HOUR * 1000 },
  vault: { title: 'Matchup desk: vault money is low', ...RULE },
  missed: { title: 'Matchup desk: a step was missed', ...RULE },
};

const DESK_ABI = [
  ...EVENT_ABI.filter((x) => x.type === 'function'),
  ...parseAbi([
    'function vaultFree() view returns (uint256)', 'function owner() view returns (address)', 'function creator() view returns (address)',
    'function creatorResolver() view returns (address)', 'function creatorLimits() view returns (uint16 maxOpen, uint16 maxPerDay, uint128 maxLoss, uint128 maxStake)',
    'function creatorFeeds(address) view returns (bool)', 'function creatorOpen() view returns (uint256)', 'function creatorMadeOn(uint256) view returns (uint256)',
    'function settleFromFeed(uint256, uint80)', 'function postResult(uint256, bool, string)', 'function finalize(uint256)',
  ]),
  {
    type: 'function', name: 'createMarket', stateMutability: 'nonpayable', outputs: [{ type: 'uint256' }],
    inputs: [{ name: 't', type: 'tuple', components: EVENT_ABI.find((x) => x.name === 'getMarket').outputs[0].components }],
  },
];
const FEED_ABI = parseAbi([
  'function setPrice(int256)', 'function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)',
  'function getRoundData(uint80) view returns (uint80, int256, uint256, uint256, uint80)',
]);

export class Stop extends Error {}
const usdc = (x) => `${Number(x) / 1e6} USDC`;
const short = (e) => String(e.shortMessage || e.message).split('\n')[0].slice(0, 200);

// ---------------------------------------------------------------- wallets, settings and memory

export function makeWallets(file) {
  if (fs.existsSync(file)) throw new Stop(`${file} already exists. Nothing was changed.`);
  try { execFileSync('git', ['check-ignore', '-q', file], { cwd: ROOT, stdio: 'ignore' }); } catch { throw new Stop(`${file} is not ignored by git. Nothing was changed.`); }
  const out = Object.fromEntries(ROLES.map((r) => { const key = generatePrivateKey(); return [r, { address: privateKeyToAccount(key).address, key }]; }));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(out, null, 2)}\n`, { mode: 0o600, flag: 'wx' });
  return Object.fromEntries(ROLES.map((r) => [r, out[r].address]));
}

export function loadWallets(file) {
  if (!fs.existsSync(file)) throw new Stop('The desk has no wallets yet. Run: node runner/marketDesk.mjs --make-wallets');
  const raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  const extra = Object.keys(raw).filter((r) => !ROLES.includes(r));
  if (extra.length) throw new Stop(`${path.basename(file)} holds a wallet the desk must not have (${extra.join(', ')}). Nothing was done.`);
  return Object.fromEntries(ROLES.map((r) => [r, privateKeyToAccount(raw[r].key)]));
}

/** One line of .env by name. The rest of the file is not kept or used. */
function readTopic(file) {
  try { return /^\s*NTFY_TOPIC\s*=\s*(\S+)\s*$/m.exec(fs.readFileSync(file, 'utf8'))?.[1] ?? ''; } catch { return ''; }
}

const EMPTY = { drafts: {}, lastPass: 0, lastDay: '' };
export function openState(file) {
  let st = structuredClone(EMPTY);
  if (fs.existsSync(file)) st = { ...st, ...JSON.parse(fs.readFileSync(file, 'utf8')) }; // a damaged file stops the desk: it holds your approvals
  return {
    st,
    save() {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(`${file}.new`, `${JSON.stringify(st, null, 2)}\n`);
      fs.renameSync(`${file}.new`, file);
    },
  };
}

/** Your decision about one draft. */
export function decide(state, id, yes, odds, now) {
  const d = Object.hasOwn(state.st.drafts, id) ? state.st.drafts[id] : null;
  if (!d) throw new Stop(`There is no draft ${id}.`);
  if (d.status === 'created') throw new Stop(`Draft ${id} is already market ${d.market}.`);
  if (!yes) { d.status = 'skipped'; state.save(); return `Skipped: ${d.question}`; }
  if (odds !== null && !(Number.isInteger(odds) && odds >= 5 && odds <= 95)) throw new Stop('The chance must be a whole number from 5 to 95.');
  if (odds === null && d.startYesBps === null) throw new Stop(`This draft has no starting chance. Add it, for example: --approve ${id} --odds 55`);
  if (now >= d.lockTime) throw new Stop('It is too late for this one: its calls would already have stopped.');
  d.status = 'approved';
  d.approvedBps = odds === null ? d.startYesBps : odds * 100;
  d.ownOdds = odds !== null;
  state.save();
  return `Approved: ${d.question}\nStarting chance: YES ${d.approvedBps / 100}%. The next real pass (--send) checks it again and creates it.`;
}

// ---------------------------------------------------------------- one pass

/**
 * ctx: { pub, contract, feeds, state, now, send, daily, log, alert, sources, calendar, accounts, wallet, multicallAddress }. Everything from
 * outside comes in here, so a pass can run on a private chain. send false: only says what it would do.
 */
export async function pass(ctx) {
  const { pub, contract, feeds, state, send, log, alert, accounts, calendar = CALENDAR, sources = { readCoin, readOdds, readResult } } = ctx;
  const { st } = state;
  const id = await pub.getChainId();
  if (id !== CHAIN_ID) throw new Stop(`REFUSED: this is chain ${id}. The desk only runs on Arc testnet (${CHAIN_ID}).`);
  const now = ctx.now ?? Number((await pub.getBlock()).timestamp);
  const today = new Date(now * 1000).toISOString().slice(0, 10);
  const daily = ctx.daily ?? st.lastDay !== today;
  const read = (functionName, args = []) => pub.readContract({ address: contract, abi: DESK_ABI, functionName, args });
  const many = async (calls) => (calls.length ? pub.multicall({ allowFailure: false, multicallAddress: ctx.multicallAddress ?? '0xcA11bde05977b3631167028862bE2a173976CA11', contracts: calls.map(([functionName, args]) => ({ address: contract, abi: DESK_ABI, functionName, args })) }) : []);
  const did = { created: [], drafts: [], refused: [], alerts: [], done: [] };
  const tell = async (type, key, message) => { did.alerts.push({ type, key }); await alert(type, key, message); };
  const part = async (name, work) => { try { await work(); } catch (e) { if (e instanceof Stop) throw e; await tell('missed', name, `${name} did not work: ${short(e)}. The desk tries again on its next pass.`); } };

  // ---- 1. what is there ----
  const count = Number(await read('marketCount'));
  const ids = Array.from({ length: count }, (_, i) => BigInt(i));
  const [rows, statuses, free, owner] = await Promise.all([many(ids.map((i) => ['getMarket', [i]])), many(ids.map((i) => ['currentStatus', [i]])), read('vaultFree'), read('owner')]);
  const markets = rows.map((r, i) => toMarket(i, r, statuses[i], contract));
  let vault = free;

  // what the desk may do here. A contract without the creator role answers nothing.
  let role = null;
  try {
    const [creator, resolver, limits, open, made] = await Promise.all([read('creator'), read('creatorResolver'), read('creatorLimits'), read('creatorOpen'), read('creatorMadeOn', [BigInt(Math.floor(now / DAY))])]);
    role = { creator: creator.toLowerCase(), resolver: resolver.toLowerCase(), maxOpen: limits[0], maxPerDay: limits[1], maxLoss: limits[2], maxStake: limits[3], open: Number(open), made: Number(made) };
  } catch (e) { if (!/revert|returned no data/i.test(e.message)) throw e; }
  const own = accounts && Object.fromEntries(ROLES.map((r) => [r, accounts[r].address.toLowerCase()]));
  if (send) {
    if (!own) throw new Stop('No desk wallets.');
    if (Object.values(own).includes(owner.toLowerCase())) throw new Stop('REFUSED: one of the desk wallets is the owner of the contract. The owner key must never be here.');
    if (!role) throw new Stop('This contract has no creator role, so the desk cannot open markets in it. Nothing was sent.');
    if (role.creator !== own.creator || role.resolver !== own.resolver) throw new Stop('The contract does not name the desk wallets as its creator and resolver. Nothing was sent.');
  }

  /** Sends one transaction and waits for it. A wallet with an unfinished transaction waits for the next pass. */
  async function tx(who, address, abi, functionName, args) {
    const account = accounts[who];
    const [mined, pending] = await Promise.all(['latest', 'pending'].map((blockTag) => pub.getTransactionCount({ address: account.address, blockTag })));
    if (pending > mined) throw new Error(`the ${who} wallet still has a transaction on its way`);
    const { request } = await pub.simulateContract({ account, address, abi, functionName, args });
    const hash = await ctx.wallet.writeContract(request);
    const receipt = await pub.waitForTransactionReceipt({ hash, timeout: 60_000 });
    if (receipt.status !== 'success') throw new Error(`${functionName} failed on the chain (${hash})`);
    log(`   sent ${functionName}: ${hash}`);
    did.done.push(functionName);
  }

  if (daily) {
    log(`\n== 1. Open markets (${utc(now)}, ${lagos(now)} in Nigeria)`);
    for (const m of markets.filter((x) => !isDone(x, now))) log(`   ${String(m.id).padStart(2)}  ${isOpen(m, now) ? 'open   ' : m.status === 'open' ? 'waiting' : m.status}  calls stop ${utc(m.lockTime)}  result ${utc(m.resultTime)}  ${m.question}`);
    const closing = markets.filter((m) => isOpen(m, now) && m.lockTime - now <= 3 * DAY);
    log(`   Closing in the next 3 days: ${closing.length ? closing.map((m) => `${m.id} (${utc(m.lockTime)})`).join(', ') : 'none'}`);
    const results = markets.filter((m) => !isDone(m, now) && m.resultTime > now && m.resultTime - now <= 3 * DAY);
    log(`   Results in the next 3 days: ${results.length ? results.map((m) => `${m.id} (${utc(m.resultTime)})`).join(', ') : 'none'}`);
    log(`   Free vault money: ${usdc(free)}`);
    log(role ? `   Desk limits in the contract: ${role.open} of ${role.maxOpen} open, ${role.made} of ${role.maxPerDay} made today, ${usdc(role.maxLoss)} loss per market` : '   This contract was deployed before the creator role existed: the desk can look, but not open markets here.');
    if (st.lastPass && now - st.lastPass > MISSED_AFTER) await tell('missed', 'gap', `The desk did not run for ${Math.round((now - st.lastPass) / HOUR)} hours. It is checking everything now.`);
  }

  // ---- 2. results, prices, challenges ----
  if (daily) log('\n== 2. Due now');
  const due = duties(markets, now);
  if (daily && !due.length) log('   nothing');
  for (const { do: what, m, late } of due) {
    await part(`market ${m.id} (${what})`, async () => {
      if (what === 'challenged') {
        return tell('challenge', String(m.id), `A player challenged the result of market ${m.id}: ${m.question} Rule on it with the owner wallet before ${lagos(m.challengedAt + 3 * DAY)} Nigerian time, or everyone gets their stake back.`);
      }
      if (what === 'finalize') { log(`   market ${m.id} is final (${m.status}): write it down, which frees a place for a new market`); if (send) await tx('pricer', contract, DESK_ABI, 'finalize', [BigInt(m.id)]); return undefined; }
      if (what === 'price' || what === 'settle') {
        const coin = Object.keys(COINS).find((c) => feeds[c]?.toLowerCase() === m.feed);
        if (!coin) return tell('due', String(m.id), `Market ${m.id} needs a price from a feed the desk does not run: ${m.question} Do it by hand.`);
        const feed = { address: m.feed, abi: FEED_ABI };
        if (what === 'price') {
          const p = await sources.readCoin(coin);
          log(`   market ${m.id}: write the ${coin} test price, ${p} dollars`);
          if (send) await tx('pricer', m.feed, FEED_ABI, 'setPrice', [BigInt(Math.round(p * 100)) * 1_000_000n]);
          return undefined;
        }
        let round = await pub.readContract({ ...feed, functionName: 'latestRoundData' });
        while (Number(round[3]) > m.resultTime) round = await pub.readContract({ ...feed, functionName: 'getRoundData', args: [round[0] - 1n] });
        if (Number(round[3]) + HOUR < m.resultTime) return tell('missed', `price ${m.id}`, `No ${coin} test price was written in the hour before the result of market ${m.id}. Everyone can take their stake back after ${lagos(m.deadline)} Nigerian time.`);
        log(`   market ${m.id}: settle with ${coin} at ${Number(round[1]) / 1e8} dollars, ${round[1] >= m.strike ? 'YES' : 'NO'}`);
        if (send) await tx('pricer', contract, DESK_ABI, 'settleFromFeed', [BigInt(m.id), round[0]]);
        return undefined;
      }
      // a type B result: only when two sources agree, and only in markets that name the desk's resolver
      const r = await sources.readResult(m, now);
      const mine = !own || m.resolver === own.resolver;
      if (r.ok && mine) {
        log(`   market ${m.id}: two sources agree (${r.detail}), so the result is ${r.yes ? 'YES' : 'NO'}`);
        if (send) await tx('resolver', contract, DESK_ABI, 'postResult', [BigInt(m.id), r.yes, m.source]);
        return undefined;
      }
      const why = r.ok ? `the desk is not its resolver (${r.detail}, so ${r.yes ? 'YES' : 'NO'})` : r.detail;
      if (late) return tell('missed', `result ${m.id}`, `The result of market ${m.id} is more than a day late: ${m.question} Reason: ${why}. Post it by hand before ${lagos(m.deadline)} Nigerian time, or everyone gets their stake back.`);
      if (!r.ok && r.wait) return log(`   market ${m.id}: waiting for the result (${why})`);
      return tell('due', String(m.id), `Check this result by hand and post it: market ${m.id}: ${m.question} Reason: ${why}. Source: ${m.source} Last moment: ${lagos(m.deadline)} Nigerian time.`);
    });
  }

  /** Creates one checked market, or says why not. Returns its number. */
  const room = { open: role?.open ?? 0, made: role?.made ?? 0 };
  async function create(m, label) {
    const no = refusals(m, { now, markets, free: vault });
    if (role) {
      if (room.open >= role.maxOpen) no.push(`the desk already has ${room.open} unfinished markets, its limit`);
      if (room.made >= role.maxPerDay) no.push(`the desk already made ${room.made} markets today, its limit`);
      if (LOSS_LIMIT > role.maxLoss || MAX_STAKE > role.maxStake) no.push('the loss or stake limit is above what the contract allows the desk');
      if (m.type === 'A' && m.feed && !(await read('creatorFeeds', [m.feed]))) no.push('the owner has not approved this price feed');
    }
    if (no.length) { did.refused.push({ key: m.key, no }); log(`   REFUSED ${label}: ${m.question}\n      because ${no.join('; and ')}`); return null; }
    log(`   ${send ? 'CREATE' : 'would create'} ${label}: ${m.question}\n      YES ${m.startYesBps / 100}% | calls stop ${utc(m.lockTime)} | result ${utc(m.resultTime)}`);
    let number = markets.length;
    if (send) {
      await tx('creator', contract, DESK_ABI, 'createMarket', [toTerms(m, { feeds, resolver: accounts.resolver.address })]);
      number = Number(await read('marketCount')) - 1;
      if ((await read('getMarket', [BigInt(number)]))[0].question !== m.question) throw new Error('the new market was not found where expected');
    }
    vault -= LOSS_LIMIT;
    room.open++; room.made++;
    markets.push({ ...m, id: number, byFeed: m.type === 'A', feed: m.feed?.toLowerCase(), status: 'open', world: true, country: null, planned: true });
    did.created.push(m.key);
    return number;
  }

  // ---- 3. next week's price markets ----
  if (daily) log('\n== 3. Weekly price markets');
  // the slow reads run at the same time; a failed one is reported where it is used
  const early = (work) => { const p = work(); p.catch(() => {}); return p; };
  const prices = Object.fromEntries(Object.keys(COINS).filter((c) => feeds[c] && nextWeekly(feeds[c], markets, now) !== null).map((c) => [c, early(() => sources.readCoin(c))]));
  for (const coin of Object.keys(COINS)) {
    await part(`the weekly ${coin} market`, async () => {
      const end = nextWeekly(feeds[coin], markets, now);
      if (end === null) { if (daily) log(`   ${coin}: this week's market is open, the next one is not due yet`); return; }
      if (!feeds[coin]) {
        did.refused.push({ key: `weekly ${coin}`, no: ['no feed'] });
        if (daily) log(`   REFUSED weekly ${coin}: there is no test price feed for ${coin} yet. The owner must make and approve one first.`);
        return;
      }
      const m = weeklyMarket(coin, feeds[coin], await prices[coin], end, now);
      if ((await create(m, `weekly ${coin}`)) === null) await tell('missed', `weekly ${coin}`, `The next ${coin} price market was not made: ${did.refused.at(-1).no.join('; ')}.`);
    });
  }

  // ---- 4. drafts you approved ----
  if (daily) log('\n== 4. Drafts you approved');
  const approved = Object.entries(st.drafts).filter(([, d]) => d.status === 'approved');
  if (daily && !approved.length) log('   none');
  for (const [did1, d] of approved) {
    await part(`draft ${did1}`, async () => {
      if (draftId(d) !== did1) throw new Error('its text was changed after you saw it, so it will not be made');
      if (!d.ownOdds && d.odds) {
        const nowOdds = await sources.readOdds(d.odds);
        if (nowOdds === null || Math.abs(nowOdds - d.approvedBps) > MAX_ODDS_MOVE) {
          log(`   draft ${did1}: the chance moved from ${d.approvedBps / 100}% to ${nowOdds === null ? 'unknown' : `${nowOdds / 100}%`}, so it asks you again`);
          if (send) { d.status = 'waiting'; d.startYesBps = nowOdds; state.save(); }
          return tell('missed', `draft ${did1}`, `The chance of draft ${did1} moved a lot since you approved it (${d.approvedBps / 100}% then, ${nowOdds === null ? 'unknown' : `${nowOdds / 100}%`} now). Approve it again if you still want it: ${d.question}`);
        }
        d.approvedBps = nowOdds;
      }
      const number = await create({ ...d, type: 'B', startYesBps: d.approvedBps }, `draft ${did1}`);
      if (number === null) {
        if (send) { d.status = 'refused'; state.save(); }
        return tell('missed', `draft ${did1}`, `Draft ${did1} was approved but not made: ${did.refused.at(-1).no.join('; ')}.`);
      }
      if (send) { d.status = 'created'; d.market = number; state.save(); }
      return undefined;
    });
  }

  // ---- 5. today's ideas ----
  if (daily) {
    log('\n== 5. New ideas for you (none is created without your approval)');
    // what already waits for you counts too, so two ideas about the same thing are never on your phone together
    const waiting = Object.values(st.drafts).filter((d) => ['waiting', 'approved'].includes(d.status) && d.lockTime > now).map((d) => ({ ...d, id: 'draft', byFeed: false, status: 'open' }));
    const ideas = draftsToday(calendar, st, now);
    const odds = new Map(ideas.map((i) => [i.id, early(() => sources.readOdds(i.odds))]));
    for (const idea of ideas) {
      if (did.drafts.length >= DRAFTS_PER_DAY) break;
      await part(`idea ${idea.key}`, async () => {
        const startYesBps = await odds.get(idea.id);
        const d = { ...idea, startYesBps, oddsFrom: `Polymarket, ${utc(now)}` };
        const no = refusals(d, { now, markets: [...markets, ...waiting], free: vault });
        if (no.length) { did.refused.push({ key: d.key, no }); log(`   REFUSED ${d.key}: ${d.question}\n      because ${no.join('; and ')}`); return; }
        did.drafts.push(d);
        waiting.push({ ...d, id: 'draft', byFeed: false, status: 'open' });
        const { id: key, ...saved } = d;
        if (send) { st.drafts[key] = { ...saved, status: 'waiting', suggested: now }; state.save(); }
        await tell('draft', key, draftMessage(d));
      });
    }
    if (!did.drafts.length) log('   no idea fits today');
  }

  // ---- 6. how full the tabs and the vault are ----
  if (daily) {
    log('\n== 6. Tabs and vault');
    const tabs = openPerTab(markets.filter((m) => !m.planned), now);
    for (const [tab, n] of Object.entries(tabs)) {
      log(`   ${tab}: ${n} open`);
      if (n < MIN_OPEN_PER_TAB) await tell('tab', tab, `Only ${n} open market${n === 1 ? '' : 's'} in ${tab}. Approve a draft to fill it.`);
    }
    if (vault < VAULT_LOW) await tell('vault', 'vault', `The vault has ${usdc(vault)} free. Every new market needs ${usdc(LOSS_LIMIT)}, and next week's three price markets need ${usdc(VAULT_LOW)}.`);
    else log(`   Vault after today's plans: ${usdc(vault)} free`);

    log('\n== 7. The next 24 hours');
    const plan = markets.filter((m) => !isDone(m, now) && !m.planned).flatMap((m) => [
      [m.lockTime, `market ${m.id}: calls stop`],
      ...(m.byFeed ? [[m.resultTime - PRICE_WINDOW, `market ${m.id}: test prices are written until the result`]] : []),
      [m.resultTime, `market ${m.id}: result`],
      ...(m.status === 'proposed' ? [[m.proposedAt + CHALLENGE_WINDOW, `market ${m.id}: the posted result becomes final`]] : []),
    ]).filter(([t]) => t >= now && t <= now + DAY).sort((a, b) => a[0] - b[0]);
    for (const [t, what] of plan) log(`   ${utc(t)}  ${what}`);
    if (!plan.length) log('   nothing is planned');
  }

  if (send) { st.lastPass = now; if (daily) st.lastDay = today; state.save(); }
  return did;
}

// ---------------------------------------------------------------- the command

export function readArgs(argv) {
  const o = { send: false, watch: false, makeWallets: false, at: null, approve: null, skip: null, odds: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const value = () => { const v = argv[++i]; if (v === undefined || v.startsWith('--')) throw new Stop(`${a} needs a value.`); return v; };
    if (a === '--send') o.send = true;
    else if (a === '--watch') o.watch = true;
    else if (a === '--make-wallets') o.makeWallets = true;
    else if (a === '--at') { o.at = Math.floor(Date.parse(value()) / 1000); if (!Number.isFinite(o.at)) throw new Stop('--at needs a time like 2026-12-27T09:00Z.'); }
    else if (a === '--approve') o.approve = value();
    else if (a === '--skip') o.skip = value();
    else if (a === '--odds') o.odds = Number(value());
    else throw new Stop(`Unknown option ${a}. The desk has no mainnet option.`);
  }
  if (o.at !== null && o.send) throw new Stop('--at is only for a dry run.');
  if (o.watch && !o.send) throw new Stop('--watch needs --send.');
  if (o.odds !== null && !o.approve) throw new Stop('--odds goes with --approve.');
  return o;
}

async function main() {
  const o = readArgs(process.argv.slice(2));
  const walletFile = path.join(ROOT, 'wallets', 'desk-testnet.json');
  if (o.makeWallets) {
    for (const [r, a] of Object.entries(makeWallets(walletFile))) console.log(`${r.padEnd(9)}${a}`);
    return;
  }
  const state = openState(path.join(ROOT, 'data', 'desk-testnet.json'));
  if (o.approve || o.skip) { console.log(decide(state, o.approve ?? o.skip, Boolean(o.approve), o.odds, Math.floor(Date.now() / 1000))); return; }

  const net = NETWORKS.testnet;
  const chain = arcChain(net, net.rpc);
  const transport = http(net.rpc, { retryCount: 6, retryDelay: 500, timeout: 20_000 });
  const pub = createPublicClient({ chain, transport });
  const record = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployments', 'arc-testnet-events.json'), 'utf8'));
  const feeds = Object.fromEntries(Object.entries(record.feeds).map(([c, f]) => [c, f.address]));
  const log = console.log;
  let accounts = null, alert, wallet;
  if (o.send) {
    accounts = loadWallets(walletFile);
    wallet = createWalletClient({ chain, transport });
    const topic = readTopic(path.join(ROOT, '.env'));
    if (!topic) log('No NTFY_TOPIC in .env: alerts are only written here.');
    const toPhone = async (title, message) => { for (let i = 0; i < 3; i++) if (!topic || await notify(topic, title, message)) return; log('   (the phone alert could not be sent)'); };
    alert = createAlerter({ send: toPhone, log, rules: DESK_ALERTS, stateFile: path.join(ROOT, 'data', 'desk-alerts-testnet.json') });
  } else {
    log('DRY RUN. Nothing is sent, saved or created, and no keys are read.');
    alert = async (type, _key, message) => log(`   PHONE: "${DESK_ALERTS[type].title}"\n${message.split('\n').map((l) => `      | ${l}`).join('\n')}`);
  }
  const once = () => pass({ pub, contract: record.eventMarket.address, feeds, state, now: o.at ?? undefined, send: o.send, daily: o.send ? undefined : true, log, alert, accounts, wallet });
  if (!o.watch) { await once(); if (!o.send) log('\nEnd of the dry run. Nothing was sent.'); return; }
  for (;;) {
    try { await once(); } catch (e) { if (e instanceof Stop) throw e; await alert('missed', 'pass', `A pass did not finish: ${short(e)}. The desk tries again in 10 minutes.`); }
    await new Promise((r) => setTimeout(r, EVERY * 1000));
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { await main(); } catch (e) { console.error(e instanceof Stop ? e.message : `Stopped: ${short(e)}`); process.exitCode = 1; }
}
