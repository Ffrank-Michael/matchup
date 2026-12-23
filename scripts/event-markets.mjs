// The EventMarket markets for Arc TESTNET: questions, exact rules, sources and times. Used by scripts/deploy-events-testnet.mjs.
// Every text below is stored on-chain and can never be changed, so read it before sending.

const at = (iso) => Math.floor(Date.parse(iso) / 1000);
const DAY = 86_400;
const HOUR = 3_600;

/** The same for every market. USDC has 6 decimals. */
export const LOSS_LIMIT = 5_000_000n; // 5 USDC
export const MAX_STAKE = 2_000_000n; // 2 USDC per wallet per market
export const MIN_CALL = 500_000n; // 0.50 USDC, fixed inside the contract
export const BOND = 1_000_000n; // 1 USDC to challenge a type B result
export const MAX_PRICE_AGE = HOUR; // type A: the price must be at most 1 hour old at the result time

const TOPIC = { crypto: 0, ai: 1, economy: 2, news: 3 };
const TEST_LABEL = '[TEST PRICES] ';

const testPriceRules = (coin, when) => `TEST PRICES, not a real Chainlink feed: Chainlink has no ${coin} feed on Arc testnet, so `
  + `Matchup fills this stand-in feed by hand with the ${coin}/USD price of public exchanges. `
  + `YES if the feed's last price at or before ${when} is at or above the target. Exactly the target is YES. Below it is NO. `
  + 'Later prices do not count. If that price is more than 1 hour old, or nobody settles the market within 3 days, there is no '
  + 'result and everyone gets their stake back.';

const priceMarket = (key, idea, coin, symbol, target, slug, polymarketQuestion) => ({
  key,
  idea,
  topic: TOPIC.crypto,
  type: 'A',
  coin,
  question: `${TEST_LABEL}Will ${symbol} be at or above $${target.toLocaleString('en-US')} on 29 December 2026 at 17:00 UTC?`,
  rules: testPriceRules(coin, '29 December 2026, 17:00:00 UTC'),
  strike: BigInt(target) * 100_000_000n, // 8 decimals
  lockTime: at('2026-12-28T17:00:00Z'),
  resultTime: at('2026-12-29T17:00:00Z'),
  deadline: at('2027-01-01T17:00:00Z'),
  odds: { slug, question: polymarketQuestion },
});

/** Ideas 1, 2, 5, 9 and 20 of the list. */
export const IDEA_MARKETS = [
  priceMarket('btc-48000', 1, 'BTC', 'Bitcoin', 48_000, 'bitcoin-above-on-december-29-2026',
    'Will the price of Bitcoin be above $48,000 on December 29?'),
  priceMarket('eth-1500', 2, 'ETH', 'Ethereum', 1_500, 'ethereum-above-on-december-29-2026',
    'Will the price of Ethereum be above $1,500 on December 29?'),
  {
    key: 'openai-top-model',
    idea: 5,
    topic: TOPIC.ai,
    type: 'B',
    question: 'Will OpenAI have the #1 AI model on the Arena text leaderboard on 31 January 2027 at 17:00 UTC?',
    rules: 'Read at 31 January 2027, 17:00 UTC (12:00 PM ET): the "Rank" column of the Arena leaderboard Text > Overall, tab "Models", '
      + 'Style Control on. Models marked AutoEval are left out. YES if the first-placed model belongs to OpenAI. If models tie on rank, '
      + 'the higher Arena score is first. If OpenAI still shares first place with another company, the result is NO. If the page is '
      + 'down at that time, the first reading after it is back counts. If it cannot be read by 7 February 2027, 17:00 UTC, there is '
      + 'no result and everyone gets their stake back. The evidence is a saved copy or screenshot of the page with the time on it.',
    source: 'https://arena.ai/leaderboard/text/overall',
    lockTime: at('2027-01-30T17:00:00Z'),
    resultTime: at('2027-01-31T17:00:00Z'),
    deadline: at('2027-02-07T17:00:00Z'),
    odds: {
      slug: 'which-company-has-1-ai-model-end-of-january-2027-style-control-on',
      question: 'Will OpenAI have the #1 AI model at the end of January 2027?',
    },
  },
  {
    key: 'us-cpi-3-3',
    idea: 9,
    topic: TOPIC.economy,
    type: 'B',
    question: 'Will US yearly inflation (CPI) for December 2026 be exactly 3.3%?',
    rules: 'The number is the 12-month change of the US Consumer Price Index, all items, not seasonally adjusted, for December 2026, '
      + 'as printed with one decimal in the first CPI news release for that month by the US Bureau of Labor Statistics (BLS), due 13 '
      + 'January 2027, 13:30 UTC (8:30 AM ET). YES if it says 3.3 percent. Any other number is NO; nothing is rounded again. Later '
      + 'corrections do not count. If the release is late, the first one published counts. If BLS has not published it by 10 February '
      + '2027, 13:30 UTC, there is no result and everyone gets their stake back.',
    source: 'https://www.bls.gov/news.release/cpi.htm',
    lockTime: at('2027-01-12T13:30:00Z'),
    resultTime: at('2027-01-13T13:30:00Z'),
    deadline: at('2027-02-10T13:30:00Z'),
    odds: { slug: 'december-inflation-us-annual-20270113', question: 'Will December 2026 CPI YoY be 3.3%?' },
  },
  {
    key: 'nigeria-tinubu',
    idea: 20,
    topic: TOPIC.news,
    type: 'B',
    question: "Will INEC declare Bola Tinubu the winner of Nigeria's 2027 presidential election?",
    rules: "Only the official declaration by Nigeria's Independent National Electoral Commission (INEC) counts, not media projections, "
      + 'party counts or partial results. The vote is planned for 16 January 2027. YES if INEC declares Bola Tinubu elected as President. '
      + 'NO if INEC declares another person elected. A second round counts if INEC declares its winner in time. Court cases after the '
      + 'declaration change nothing. If INEC has declared nobody elected by 15 February 2027, 23:00 UTC (tie, second round still open, '
      + 'vote postponed or cancelled), there is no result and everyone gets their stake back. Calls stop on 15 January 2027 at 22:00 '
      + 'UTC (11 PM in Nigeria), the evening before the polls open.',
    source: 'https://www.inecnigeria.org/',
    lockTime: at('2027-01-15T22:00:00Z'),
    resultTime: at('2027-01-16T23:00:00Z'),
    deadline: at('2027-02-15T23:00:00Z'),
    odds: {
      slug: 'nigerian-presidential-election-winner-20260602162945585',
      question: 'Will Bola Tinubu win the 2027 Nigerian Presidential Election?',
    },
  },
];

const iso = (t) => `${new Date(t * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC`;

/** Rehearsal: a market that is cancelled right after two calls. `now` is the chain's time. */
export const cancelMarket = (now) => ({
  key: 'rehearsal-cancel',
  topic: TOPIC.news,
  type: 'B',
  question: '[REHEARSAL] A market that will be cancelled to test refunds',
  rules: 'This market exists only to test cancelling. The owner cancels it before the lock time and everyone gets their exact stake back.',
  source: 'https://explorer.testnet.arc.io/',
  lockTime: now + DAY,
  resultTime: now + DAY + HOUR,
  deadline: now + 2 * DAY + HOUR,
  startYesBps: 5000,
});

/** Rehearsal, type A. The target is the price when the market is made, so either side can win. */
export const shortFeedMarket = (now, price8) => {
  const lockTime = now + 25 * 60;
  const resultTime = lockTime + HOUR;
  return {
    key: 'rehearsal-a',
    topic: TOPIC.crypto,
    type: 'A',
    coin: 'BTC',
    question: `[REHEARSAL] ${TEST_LABEL}Will Bitcoin be at or above $${(Number(price8) / 1e8).toFixed(2)} at ${iso(resultTime)}?`,
    rules: testPriceRules('BTC', iso(resultTime)),
    strike: price8,
    lockTime,
    resultTime,
    deadline: resultTime + 3 * DAY,
    startYesBps: 5000,
  };
};

/** Rehearsal, type B. Nobody can know the answer in advance and anyone can check it on the explorer. */
export const shortResolverMarket = (now) => {
  const lockTime = now + 25 * 60;
  const resultTime = lockTime + HOUR;
  return {
    key: 'rehearsal-b',
    topic: TOPIC.news,
    type: 'B',
    question: `[REHEARSAL] Will the first Arc testnet block at or after ${iso(resultTime)} have an even number?`,
    rules: `Take the lowest-numbered Arc testnet block whose timestamp is at or after ${iso(resultTime)}. YES if its number is even, NO if `
      + 'it is odd. The evidence is a link to that block on the explorer. If no result is posted within 3 days, everyone gets their stake back.',
    source: 'https://explorer.testnet.arc.io/blocks',
    lockTime,
    resultTime,
    deadline: resultTime + 3 * DAY,
    startYesBps: 5000,
  };
};

/** The contract's own limits, checked before anything is sent. Returns a list of problems. Pure. */
export function problemsWith(m, now) {
  const p = [];
  for (const f of m.type === 'A' ? ['question', 'rules'] : ['question', 'rules', 'source']) { // type A: the source is the feed's page
    const n = Buffer.byteLength(m[f] || '', 'utf8');
    if (n === 0 || n > 1000) p.push(`${m.key}: ${f} is ${n} bytes (1 to 1000 allowed)`);
  }
  if (!(m.startYesBps >= 500 && m.startYesBps <= 9500)) p.push(`${m.key}: starting probability ${m.startYesBps / 100}% is outside 5% to 95%`);
  if (m.lockTime <= now) p.push(`${m.key}: the lock time has passed`);
  if (m.resultTime < m.lockTime + HOUR) p.push(`${m.key}: calls stop less than 1 hour before the result`);
  if (m.resultTime > now + 365 * DAY) p.push(`${m.key}: the result is more than a year away`);
  if (m.deadline < m.resultTime + DAY || m.deadline > m.resultTime + 30 * DAY) p.push(`${m.key}: the deadline must be 1 to 30 days after the result time`);
  return p;
}

/** The contract's Terms struct. `feeds` is { BTC, ETH } (addresses). */
export function toTerms(m, { feeds, resolver }) {
  const zero = '0x0000000000000000000000000000000000000000';
  const a = m.type === 'A';
  return {
    question: m.question,
    rules: m.rules,
    source: a ? `https://explorer.testnet.arc.io/address/${feeds[m.coin]}` : m.source,
    topic: m.topic,
    settlement: a ? 0 : 1,
    startYesBps: m.startYesBps,
    lockTime: m.lockTime,
    resultTime: m.resultTime,
    deadline: m.deadline,
    lossLimit: LOSS_LIMIT,
    maxStake: MAX_STAKE,
    feed: a ? feeds[m.coin] : zero,
    strike: a ? m.strike : 0n,
    maxPriceAge: a ? MAX_PRICE_AGE : 0,
    resolver: a ? zero : resolver,
    challengeBond: a ? 0n : BOND,
  };
}
