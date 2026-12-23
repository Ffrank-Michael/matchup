// The market desk's rules, without network, keys or files, so every one of them can be tested.
import { createHash } from 'node:crypto';
import { LOSS_LIMIT, MAX_PRICE_AGE, problemsWith } from '../scripts/event-markets.mjs';
import { STATUSES, TOPICS, isFinished, phaseOf, placesOf } from '../web/lib/events.ts';

const HOUR = 3600, DAY = 24 * HOUR;
export const MIN_OPEN_PER_TAB = 3;
export const DRAFTS_PER_DAY = 5;
export const DRAFT_AHEAD = 35 * DAY; // suggest an idea when its calls would stop within this time ...
export const MIN_CALL_TIME = 2 * DAY; // ... and there are at least this many days left to call
export const VAULT_LOW = LOSS_LIMIT * 3n; // less than next week's three price markets
export const PRICE_WINDOW = 50 * 60; // write test prices in the last 50 minutes before a price result
export const LATE_RESULT = DAY; // a result not posted a day after its time counts as missed
export const MAX_ODDS_MOVE = 1000; // 10 points between your approval and the creation: ask again
export const CHALLENGE_WINDOW = DAY;

/** The only sites a source may be on: the body that publishes the number itself. */
export const OFFICIAL = [
  'bls.gov', 'bea.gov', 'federalreserve.gov', 'inecnigeria.org', 'cbn.gov.ng', 'nigerianstat.gov.ng', 'ecb.europa.eu', 'bankofengland.co.uk',
  'arena.ai', 'ethereum.org',
];

export const utc = (t) => `${new Date(t * 1000).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
/** Nigerian time is one hour ahead of UTC all year. */
export const lagos = (t) => new Date((t + HOUR) * 1000).toISOString().slice(0, 16).replace('T', ' ');

// ---------------------------------------------------------------- markets on the chain

/** One market as the desk uses it, from the contract's answers. */
export function toMarket(id, [terms, state], status, contract) {
  const m = {
    id, question: terms.question, rules: terms.rules, source: terms.source, topic: TOPICS[terms.topic], byFeed: terms.settlement === 0,
    lockTime: Number(terms.lockTime), resultTime: Number(terms.resultTime), deadline: Number(terms.deadline), maxStake: terms.maxStake,
    lossLimit: terms.lossLimit, feed: terms.feed.toLowerCase(), strike: terms.strike, resolver: terms.resolver.toLowerCase(),
    status: STATUSES[status], written: STATUSES[state.status], proposedAt: Number(state.proposedAt), challengedAt: Number(state.challengedAt),
  };
  return { ...m, ...placesOf(m, contract) };
}
export const isOpen = (m, now) => phaseOf(m.status, m.lockTime, now) === 'open';
export const isDone = (m, now) => isFinished(phaseOf(m.status, m.lockTime, now));

/** Markets that still take calls, per tab of the site. */
export const openPerTab = (markets, now) => ({
  'Real World': markets.filter((m) => m.world && isOpen(m, now)).length,
  Local: markets.filter((m) => m.country && isOpen(m, now)).length,
});

// ---------------------------------------------------------------- refusing a market

const words = (q) => new Set(q.toLowerCase().replace(/\[[^\]]*\]/g, ' ').replace(/[^a-z0-9.%$#]+/g, ' ').trim().split(' '));
export function similarity(a, b) {
  const x = words(a), y = words(b);
  const both = [...x].filter((w) => y.has(w)).length;
  return both / (x.size + y.size - both);
}
const sameUrl = (a, b) => a.replace(/\/+$/, '').toLowerCase() === b.replace(/\/+$/, '').toLowerCase();

/** Would these two decide on the same thing? */
export function isDuplicate(m, other) {
  const near = Math.abs(m.resultTime - other.resultTime) < 3 * DAY;
  if (m.type === 'A') return other.byFeed && other.feed === m.feed?.toLowerCase() && other.resultTime === m.resultTime;
  if (similarity(m.question, other.question) === 1) return true;
  return !other.byFeed && ((sameUrl(m.source, other.source) && m.resultTime === other.resultTime) || (near && similarity(m.question, other.question) >= 0.85));
}

/**
 * Every reason to refuse a market, in plain words. [] = fine. `markets`: all on the chain. `free`: the vault's free money.
 * m: { key, type, question, rules, source, lockTime, known, resultTime, deadline, startYesBps, anyDay } (type B from the calendar, or type A).
 */
export function refusals(m, { now, markets, free, lossLimit = LOSS_LIMIT }) {
  const no = [];
  // 1. could anyone know the result before calls stop?
  if (m.anyDay) no.push('the answer could become clear on any day before calls stop');
  if (!(m.known >= m.lockTime + HOUR)) no.push('the result could be known less than 1 hour after calls stop, or before');
  // 2. is it clear who decides, and what happens without a result?
  if (m.type === 'B') {
    let host = '';
    try { const u = new URL(m.source); if (u.protocol === 'https:' && !u.username) host = u.hostname; } catch { /* not a link */ }
    if (!OFFICIAL.some((o) => host === o || host.endsWith(`.${o}`))) no.push('the source is not a page of an official body on our list');
    if (!/\bYES if\b/.test(m.rules) || !/\bNO\b/.test(m.rules)) no.push('the rules do not say exactly what is YES and what is NO');
    if (!/no result and everyone gets their stake back/.test(m.rules)) no.push('the rules do not say what happens without a result');
  } else if (!/^0x[0-9a-f]{40}$/i.test(m.feed ?? '')) no.push('there is no approved price feed for this coin');
  if (!m.question.endsWith('?')) no.push('the question is not a question');
  // 3. is it already there?
  const twin = markets.find((o) => !isDone(o, now) && isDuplicate(m, o));
  if (twin) no.push(`it duplicates open market ${twin.id}: ${twin.question}`);
  // 4. can the vault pay the worst case?
  if (free < lossLimit) no.push(`the vault has ${Number(free) / 1e6} USDC free, less than the full loss limit of ${Number(lossLimit) / 1e6} USDC`);
  // 5. the contract's own limits
  if (m.startYesBps !== null) no.push(...problemsWith(m, now).map((p) => p.replace(`${m.key}: `, '')));
  return no;
}

// ---------------------------------------------------------------- weekly price markets

export const COINS = {
  BTC: { name: 'Bitcoin', step: 500, volatility: 0.55 },
  ETH: { name: 'Ethereum', step: 25, volatility: 0.7 },
  SOL: { name: 'Solana', step: 1, volatility: 0.85 },
};
const OPEN_NEXT = 2 * DAY; // open the next week's market this long before the current one stops taking calls

/** The first Tuesday 17:00 UTC at or after t. */
export function tuesday(t) {
  const week = 7 * DAY;
  const first = Date.parse('2026-12-29T17:00:00Z') / 1000; // a Tuesday
  return first + Math.ceil((t - first) / week) * week;
}

function normal(x) { // the bell curve's area left of x (Abramowitz and Stegun 26.2.17)
  const k = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail = Math.exp((-x * x) / 2) / Math.sqrt(2 * Math.PI) * k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429))));
  return x >= 0 ? 1 - tail : tail;
}
/** The starting chance that the price ends at or above the target, from how much the coin usually moves. 20% to 80%. */
export function weeklyOdds(price, target, seconds, volatility) {
  const p = normal(Math.log(price / target) / (volatility * Math.sqrt(seconds / (365 * DAY))));
  return Math.round(Math.min(0.8, Math.max(0.2, p)) * 100) * 100;
}

/** When the coin's next weekly market should end, or null when it is not time yet. */
export function nextWeekly(feed, markets, now) {
  const own = markets.filter((m) => m.byFeed && m.feed === feed?.toLowerCase() && !m.question.startsWith('[REHEARSAL]'));
  const last = Math.max(0, ...own.map((m) => m.resultTime));
  if (last && last - DAY - now > OPEN_NEXT) return null;
  return tuesday(Math.max(last + 1, now + 2 * DAY)); // calls stop a day before the result, so at least a day to call
}

export function weeklyMarket(coin, feed, price, resultTime, now) {
  const { name, step, volatility } = COINS[coin];
  const target = Math.max(step, Math.round(price / step) * step);
  const day = new Date(resultTime * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  return {
    key: `${coin.toLowerCase()}-${new Date(resultTime * 1000).toISOString().slice(0, 10)}`, topic: 0, type: 'A', coin, feed,
    question: `[TEST PRICES] Will ${name} be at or above $${target.toLocaleString('en-US')} on ${day} at 17:00 UTC?`,
    rules: `TEST PRICES, not a real Chainlink feed: Matchup fills this stand-in feed with the last ${coin}/USD trade on Bitfinex. YES if the feed's last `
      + `price at or before ${day}, 17:00:00 UTC is at or above the target. Exactly the target is YES. Below it is NO. Later prices do not count. If that `
      + `price is more than ${MAX_PRICE_AGE / HOUR} hour old, or nobody settles the market within 3 days, there is no result and everyone gets their stake back.`,
    strike: BigInt(target) * 100_000_000n, startYesBps: weeklyOdds(price, target, resultTime - now, volatility),
    lockTime: resultTime - DAY, known: resultTime, resultTime, deadline: resultTime + 3 * DAY,
  };
}

// ---------------------------------------------------------------- drafts and approval

/** A short id of the exact text and times. Any change gives another id, so an approval can never be used for something else. */
export const draftId = (d) => createHash('sha256')
  .update(JSON.stringify([d.question, d.rules, d.source, d.topic, d.lockTime, d.resultTime, d.deadline])).digest('hex').slice(0, 8);

/** Which ideas to look at today: in the right period, not suggested before, soonest first. */
export function draftsToday(calendar, state, now) {
  return calendar.map((d) => ({ ...d, type: 'B', id: draftId(d) }))
    .filter((d) => now >= (d.from ?? 0) && d.lockTime - now <= DRAFT_AHEAD && d.lockTime - now >= MIN_CALL_TIME && !state.drafts[d.id])
    .sort((a, b) => a.lockTime - b.lockTime);
}

export function draftMessage(d) {
  const chance = d.startYesBps === null ? 'not found: you give it when you approve (add --odds 55)' : `YES ${d.startYesBps / 100}% (${d.oddsFrom})`;
  return [
    `DRAFT ${d.id}`, d.question, '', `Starting chance: ${chance}`, `Calls stop: ${lagos(d.lockTime)} Nigerian time`,
    `Result from: ${lagos(d.resultTime)} Nigerian time`, `Source: ${d.source}`, d.dates ? `Date checked at: ${d.dates}` : 'Date: our own reading day, not an official release', '', `Rules: ${d.rules}`, '',
    'To approve or skip, on the computer that runs the desk:', `node runner/marketDesk.mjs --approve ${d.id}`, `node runner/marketDesk.mjs --skip ${d.id}`,
  ].join('\n');
}

// ---------------------------------------------------------------- what needs doing

/** What each market needs now. Pure: the desk only carries this list out. */
export function duties(markets, now) {
  const out = [];
  for (const m of markets) {
    if (m.question.startsWith('[REHEARSAL]')) continue; // scripts/deploy-events-testnet.mjs finishes its own rehearsals
    if (m.status === 'challenged') out.push({ do: 'challenged', m });
    else if (isDone(m, now)) { if (m.written !== m.status) out.push({ do: 'finalize', m }); }
    else if (m.status === 'open' && m.byFeed) {
      if (now > m.resultTime) out.push({ do: 'settle', m });
      else if (now >= m.resultTime - PRICE_WINDOW) out.push({ do: 'price', m });
    } else if (m.status === 'open' && now > m.resultTime) out.push({ do: 'post', m, late: now > m.resultTime + LATE_RESULT });
  }
  return out;
}
