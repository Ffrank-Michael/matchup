// Matchup: what would the EventMarket vault earn or lose? A simulation, NOT a forecast. READ ONLY: no network, no keys.
//
//   node scripts/simulate-vault.mjs                    1,000 markets with a 5 USDC and a 20 USDC loss limit
//   node scripts/simulate-vault.mjs --seed 7           other random numbers
//
// The pricing is the contract's (contracts/LmsrMath.sol), in ordinary floating point. contracts/test/LmsrMath.t.sol checks
// the contract against the price moves this script prints.
//
// One market in the simulation:
//   * The event has a true probability q, spread evenly over 10 % to 90 %. The result is drawn with probability q.
//   * We open at a price that is a bit wrong: q plus a random error (START_ERROR, in log-odds; 0.5 is about 12 points at 50 %).
//   * CALLS_PER_MARKET visitors come one after another. Each has a belief and calls the side that looks cheap to them,
//     if the expected profit after the 2 % fee is worth it:
//       casual   belief = q plus a large error; stakes 1 USDC (60 %), 5 USDC (30 %) or 10 USDC (10 %)
//       sharp    knows q: knows more than our starting odds; stakes what earns the most, up to the wallet limit
//       insider  already knows the result (a leak, or a lock time set too late)
//   * Winners are paid as in the contract; the vault keeps the 2 % fee on profit.
import { pathToFileURL } from 'node:url';

export const FEE = 0.02;
export const MAX_PRICE = 0.99;
export const MIN_CALL = 0.5;
export const MAX_STAKE = 10;
export const CALLS_PER_MARKET = 12;
export const START_ERROR = 0.5;
export const CASUAL_ERROR = 1.0;

export const MIXES = [
  { name: 'casual players only', sharp: 0, insider: 0 },
  { name: '25% know more than our odds', sharp: 0.25, insider: 0 },
  { name: '50% know more than our odds', sharp: 0.5, insider: 0 },
  { name: 'all know more than our odds', sharp: 1, insider: 0 },
  { name: '25% know more, 10% know the result', sharp: 0.25, insider: 0.1 },
];

// ---- the contract's pricing ----

/** b for a loss limit and a starting YES probability. */
export const liquidity = (limit, start) => limit / Math.log(1 / Math.min(start, 1 - start));

/** Shares bought on a side whose price is `price` now, and that side's price afterwards. */
export function buy(b, price, amount) {
  const shares = b * Math.log(1 + Math.expm1(amount / b) / price);
  return { shares, newPrice: 1 - (1 - price) * Math.exp(-amount / b) };
}

/** What a winner gets for a stake, after the fee. */
export const payout = (stake, shares) => shares - FEE * (shares - stake);

// ---- randomness (repeatable) ----

export function rng(seed) {
  let a = seed >>> 0;
  const next = () => { // mulberry32
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const normal = () => Math.sqrt(-2 * Math.log(1 - next())) * Math.cos(2 * Math.PI * next());
  return { next, normal };
}

const logit = (p) => Math.log(p / (1 - p));
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));

/** The stake with the best expected profit for someone who believes this side wins with probability `belief`. */
export function bestStake(b, price, belief, max) {
  // Expected profit is belief * payout - stake. Its slope is zero where the price reaches this target.
  const target = Math.min((belief * (1 - FEE)) / (1 - belief * FEE), MAX_PRICE - 1e-9);
  if (target <= price) return 0;
  return Math.min(max, b * Math.log((1 - price) / (1 - target)));
}

/** One market. Returns the vault's profit (negative: a loss), the number of calls and the money called. */
export function simulateMarket(r, limit, mix) {
  const q = 0.1 + 0.8 * r.next();
  const start = clamp(sigmoid(logit(q) + START_ERROR * r.normal()), 0.05, 0.95);
  const yesWins = r.next() < q;
  const b = liquidity(limit, start);
  let yes = start; // the YES price
  let staked = 0;
  let owed = 0;
  let calls = 0;
  for (let i = 0; i < CALLS_PER_MARKET; i++) {
    const kind = r.next();
    const insider = kind < mix.insider;
    const sharp = !insider && kind < mix.insider + mix.sharp;
    const belief = insider ? (yesWins ? 1 : 0) : sharp ? q : sigmoid(logit(q) + CASUAL_ERROR * r.normal());
    const side = belief > yes;
    const price = side ? yes : 1 - yes;
    const best = bestStake(b, price, side ? belief : 1 - belief, MAX_STAKE);
    if (best < MIN_CALL) continue; // not worth it to them
    const size = r.next();
    const stake = insider || sharp ? best : size < 0.6 ? 1 : size < 0.9 ? 5 : 10;
    const { shares, newPrice } = buy(b, price, stake);
    if (newPrice > MAX_PRICE) continue; // the contract refuses it
    yes = side ? newPrice : 1 - newPrice;
    staked += stake;
    calls++;
    if (side === yesWins) owed += payout(stake, shares);
  }
  return { profit: staked - owed, calls, staked };
}

/** Many markets: average, total, worst market, lowest running total, share of markets that lose. */
export function simulate({ seed, markets, limit, mix }) {
  const r = rng(seed);
  let sum = 0;
  let worst = Infinity;
  let low = 0;
  let losing = 0;
  let staked = 0;
  for (let i = 0; i < markets; i++) {
    const m = simulateMarket(r, limit, mix);
    sum += m.profit;
    staked += m.staked;
    worst = Math.min(worst, m.profit);
    low = Math.min(low, sum);
    if (m.profit < 0) losing++;
  }
  return { average: sum / markets, total: sum, worst, low, losing: losing / markets, staked: staked / markets };
}

/** How much one call moves the price. */
export function priceMoves(limit, start, amounts = [1, 5, 10]) {
  const b = liquidity(limit, start);
  return amounts.map((amount) => {
    const { shares, newPrice } = buy(b, start, amount);
    return { amount, newPrice, refused: newPrice > MAX_PRICE, payout: payout(amount, shares) };
  });
}

// ---- output ----

const usd = (x) => `${x < 0 ? '-' : '+'}$${Math.abs(x).toFixed(2)}`;
const pct = (x) => `${(x * 100).toFixed(1)}%`;

export function table(head, rows) {
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => r[i].length)));
  const line = (r) => `| ${r.map((c, i) => c.padEnd(w[i])).join(' | ')} |`;
  return [line(head), `|${w.map((n) => '-'.repeat(n + 2)).join('|')}|`, ...rows.map(line)].join('\n');
}

function main(args) {
  const at = args.indexOf('--seed');
  const seed = at < 0 ? 1 : Number(args[at + 1]);
  if (!Number.isInteger(seed)) throw new Error('--seed needs a whole number');
  const markets = 1000;
  const REPEATS = 200; // 1,000 markets is one roll of the dice; repeating it shows how much is luck

  console.log(`EventMarket vault, simulated. ${markets} markets, ${CALLS_PER_MARKET} visitors each, wallet limit $${MAX_STAKE}, seed ${seed}.`);
  console.log('These follow from the assumptions at the top of this file. They are not a forecast.\n');
  const rows = [];
  for (const limit of [5, 20]) {
    for (const mix of MIXES) {
      const one = simulate({ seed, markets, limit, mix });
      const averages = Array.from({ length: REPEATS }, (_, i) => simulate({ seed: seed * 100_003 + i, markets, limit, mix }).average)
        .sort((a, b) => a - b);
      rows.push([
        `$${limit}`, mix.name, usd(one.average),
        `${usd(averages[Math.floor(REPEATS * 0.05)])} to ${usd(averages[Math.floor(REPEATS * 0.95)])}`,
        usd(one.total), usd(one.worst), usd(one.low), pct(one.losing), `$${one.staked.toFixed(2)}`,
      ]);
    }
  }
  console.log(table(
    ['loss limit', 'players', 'average per market', `average in 90% of ${REPEATS} repeats`, 'total', 'worst market',
      'lowest running total', 'markets that lose', 'called per market'],
    rows,
  ));

  console.log('\nHow much one call moves the price of its side (first call in a new market), and what it pays if right, after the fee:\n');
  const moves = [];
  for (const limit of [5, 20]) {
    for (const start of [0.2, 0.5, 0.8]) {
      moves.push([`$${limit}`, pct(start), ...priceMoves(limit, start).map((m) => (m.refused
        ? 'refused (over 99%)' : `${pct(m.newPrice)} (+${((m.newPrice - start) * 100).toFixed(1)}), pays $${m.payout.toFixed(2)}`))]);
    }
  }
  console.log(table(['loss limit', 'starts at', '$1 call', '$5 call', '$10 call'], moves));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
