// The market lists for the deploy script (and for the tests that keep them honest).
// Two sets, the same six markets: BTC, ETH and SOL at 5 minutes and at 10 minutes.
//   rehearsal : Arc TESTNET. Each coin has a test "Chainlink stand-in" (a MockPriceFeed we fill) as the guard.
//   mainnet   : Arc MAINNET. Each coin's guard is Chainlink's own proxy on Arc (checked on chain before anything is deployed).
// One GuardedRelayFeed per coin serves both of that coin's markets (docs/SUBMISSION.md, "Mainnet plan v3").
// Band: how far a pushed price may be from the guard's latest answer, in basis points (100 = 1%).
export const MIN_STAKE = 500_000n; // 0.50 USDC on every NEW market (the first twelve rehearsal markets were created with 0.10 and keep it)
export const FEED_DECIMALS = 8;
export const MAX_GUARD_AGE_SECONDS = 26 * 3600; // the relay's own limit (MAX_GUARD_AGE in GuardedRelayFeed.sol)

export const COINS = {
  btc: { pair: 'BTC/USD', label: 'BTC / USD', bandBps: 100 },
  eth: { pair: 'ETH/USD', label: 'ETH / USD', bandBps: 150 },
  sol: { pair: 'SOL/USD', label: 'SOL / USD', bandBps: 150 },
};

// Chainlink data feed proxies on Arc mainnet (chain 5042), 8 decimals. Verified 2026-10-26, see docs/SUBMISSION.md.
export const CHAINLINK_MAINNET = {
  btc: '0xa109B535C70C8Be9995be64Bb6751AcDB27e03De',
  eth: '0x50FCDD99D6762D1C170DC6A9111db944AEE6D364',
  sol: '0x2d04D354f5fDaE3De723df475745B0a9B4edf90C',
};

// Round length and lock offset (seconds) of each market. A coin uses the same offset for both time frames, so its 5 and
// 10 minute rounds start and end together and one price push serves both; the three coins are 100 s apart, so no two
// coins ever need a price at the same second.
const SHAPES = [
  { coin: 'btc', round: 300, offset: 0 },
  { coin: 'eth', round: 300, offset: 100 },
  { coin: 'sol', round: 300, offset: 200 },
  { coin: 'btc', round: 600, offset: 0 },
  { coin: 'eth', round: 600, offset: 100 },
  { coin: 'sol', round: 600, offset: 200 },
  // 30 minutes and 1 hour (added 26 Oct, after the first six, so the markets already deployed keep their ids). Same offsets: all
  // time frames of a coin line up with its 5-minute rounds, so one price push still serves every market of the coin.
  { coin: 'btc', round: 1800, offset: 0 },
  { coin: 'eth', round: 1800, offset: 100 },
  { coin: 'sol', round: 1800, offset: 200 },
  { coin: 'btc', round: 3600, offset: 0 },
  { coin: 'eth', round: 3600, offset: 100 },
  { coin: 'sol', round: 3600, offset: 200 },
];

export const SETS = {
  rehearsal: { network: 'testnet', markets: SHAPES },
  mainnet: { network: 'mainnet', markets: SHAPES },
};

export const marketName = (m) => `${COINS[m.coin].pair} ${m.round % 3600 === 0 ? `${m.round / 3600}h` : `${m.round / 60}m`}`;
const percent = (bps) => `${(bps / 100).toFixed(1)}%`;

/** Description stored in the relay (the contract insists it starts with "Matchup relay "). The site shows the same words. */
export function relayDescription(coin, setName) {
  const c = COINS[coin];
  return setName === 'mainnet'
    ? `Matchup relay ${c.label}: Bitfinex last trade, checked against Chainlink within ${percent(c.bandBps)}`
    : `Matchup relay ${c.label} (TESTNET REHEARSAL): Bitfinex last trade, checked against a test stand-in within ${percent(c.bandBps)}`;
}

/** Description of the testnet stand-in for Chainlink (a MockPriceFeed, so it must start with the test warning). */
export const standInDescription = (coin) => `TEST PRICES - NOT REAL DATA / Chainlink stand-in ${COINS[coin].pair}`;

/** Every problem found in a set, as readable strings (empty = fine). Pure, so it can be tested. */
export function validateSet(setName) {
  const set = SETS[setName];
  const bad = [];
  if (!set) return [`unknown set ${setName}`];
  const names = new Set();
  for (const m of set.markets) {
    const n = COINS[m.coin] ? marketName(m) : `?${m.coin}`;
    if (!COINS[m.coin]) bad.push(`${n}: unknown coin`);
    if (names.has(n)) bad.push(`${n}: duplicate market name`);
    names.add(n);
    if (!(m.round >= 300)) bad.push(`${n}: round length must be at least 300 s`);
    if (!(m.offset >= 0 && m.offset < m.round)) bad.push(`${n}: offset must be below the round length`);
  }
  for (const round of new Set(set.markets.map((m) => m.round))) {
    const offsets = set.markets.filter((m) => m.round === round).map((m) => m.offset);
    if (new Set(offsets).size !== offsets.length) bad.push(`${round}s markets share a lock time`);
  }
  for (const c of Object.keys(COINS)) {
    if (!set.markets.some((m) => m.coin === c)) bad.push(`${c}: no market`);
    if (!(COINS[c].bandBps > 0 && COINS[c].bandBps <= 1000)) bad.push(`${c}: band outside 1..1000 bps`);
    if (!relayDescription(c, setName).startsWith('Matchup relay ')) bad.push(`${c}: relay description prefix`);
  }
  if (setName === 'mainnet') {
    for (const c of Object.keys(COINS)) if (!/^0x[0-9a-fA-F]{40}$/.test(CHAINLINK_MAINNET[c] || '')) bad.push(`${c}: no Chainlink proxy address`);
  }
  return bad;
}

/**
 * Is this on-chain feed a fit guard for this coin? Pure, so it can be tested.
 * feed = { description, decimals, answer (BigInt), updatedAt (seconds) }, now in seconds.
 * Returns the problems found (empty = fine). The same limits as the relay itself: positive answer, not older than 26 h, not in the future.
 */
export function judgeGuard(feed, coin, now) {
  const bad = [];
  const label = coinOf(coin).label;
  if (feed.description !== label) bad.push(`description is "${feed.description}", expected "${label}"`);
  if (Number(feed.decimals) !== FEED_DECIMALS) bad.push(`decimals are ${feed.decimals}, expected ${FEED_DECIMALS}`);
  if (!(feed.answer > 0n)) bad.push(`latest answer is ${feed.answer}, expected above zero`);
  if (!(feed.updatedAt > 0)) bad.push('latest answer has no time');
  else if (feed.updatedAt > now) bad.push('latest answer is dated in the future');
  else if (now - feed.updatedAt > MAX_GUARD_AGE_SECONDS) bad.push(`latest answer is ${Math.round((now - feed.updatedAt) / 3600)} hours old, the relay accepts at most 26`);
  return bad;
}

// ---------------------------------------------------------------- coin vs coin (ETH vs BTC, SOL vs BTC)
// Added to an EXISTING arena by scripts/deploy-ratio.mjs (testnet only for now; the mainnet steps are in docs/RATIO_MAINNET_CHECKLIST.md).
// Each pair gets one RatioGuard (Chainlink top / Chainlink bottom, 18 decimals: on the testnet the two coins' stand-ins) and one
// GuardedRelayFeed whose guard is that RatioGuard. The band must cover BOTH coins' lag behind Chainlink, so it is the sum of the two
// coins' own bands: 100 + 150 = 250 bps (2.5%) for both pairs. 1-hour rounds only (a 5-minute ratio move is about 0.05%, 50x smaller
// than the band). The offsets (50 and 150 s) are not used by any other 1-hour market, so no two markets need a price at the same second.
export const RATIO_DECIMALS = 18;
export const RATIO_PAIRS = {
  ethbtc: { pair: 'ETH/BTC', label: 'ETH / BTC', top: 'eth', bottom: 'btc' },
  solbtc: { pair: 'SOL/BTC', label: 'SOL / BTC', top: 'sol', bottom: 'btc' },
};
export const RATIO_MARKETS = [
  { pair: 'ethbtc', round: 3600, offset: 50 },
  { pair: 'solbtc', round: 3600, offset: 150 },
];
// ---------------------------------------------------------------- planned: SOL vs HYPE (NOT deployed, NOT in any deploy script)
// Kept OUT of COINS, RATIO_PAIRS and RATIO_MARKETS on purpose: scripts/deploy.mjs deploys a relay for every coin in COINS (and
// --verify-only would look for one), and scripts/deploy-ratio.mjs deploys every pair in RATIO_MARKETS. Nothing reads these two
// tables yet; they move into the deploy path only at the approved deploy step (docs/HANDOFF.md).
// HYPE has no Up or Down market: it is only the bottom leg of SOL vs HYPE, priced by the multi-exchange rule.
// HYPE / USD Chainlink proxy on Arc mainnet, verified on chain 1 Dec 2026: "HYPE / USD", 8 decimals, 24 h heartbeat, 0.5% deviation.
// It joins CHAINLINK_MAINNET only at the deploy step (that table has exactly one address per coin in COINS).
export const PLANNED_COINS = {
  hype: { pair: 'HYPE/USD', label: 'HYPE / USD', chainlinkMainnet: '0x953E668F395a76283ff73CCd26ACaEC96a057F9A' },
};
// bandBps is a PROPOSAL (250 = 2.5%, as ETH vs BTC): each leg's Chainlink can lag by up to its 0.5% deviation. It is set for ever at
// deploy, so it is decided only after a week of measured SOL/HYPE gaps against Chainlink (docs/HANDOFF.md).
// Offset 250 s: no other market locks then (the coins lock at 0, 100 and 200 s of every 5 minutes; ETH/BTC at 50 s, the testnet
// SOL/BTC at 150 s of every hour), so no two markets ever need a price at the same second.
export const PLANNED_RATIO = {
  solhype: { pair: 'SOL/HYPE', label: 'SOL / HYPE', top: 'sol', bottom: 'hype', round: 3600, offset: 250, bandBps: 250, priceSource: "several exchanges'" },
};

// Each Chainlink leg may be at most this old in the RatioGuard (its own check, tighter than the relay's 26 h): the feeds on Arc
// update on a deviation threshold or after 24 hours (docs/SUBMISSION.md), so a healthy leg is never older than 24 h; 1 h of margin.
export const RATIO_LEG_MAX_AGE_SECONDS = 25 * 3600;
// The ratio helpers below also know the planned SOL vs HYPE (PLANNED_RATIO, PLANNED_COINS) for scripts/deploy-ratio-mainnet.mjs; a
// key in the live tables always wins, so every ETH vs BTC and SOL vs BTC result is exactly what it was.
function coinOf(coin) { return COINS[coin] ?? PLANNED_COINS[coin]; }
function ratioPairOf(key) { return RATIO_PAIRS[key] ?? PLANNED_RATIO[key]; }
/** What each leg's description() must say; the RatioGuard refuses other feeds at deploy, so the two cannot be swapped. */
export const ratioLegLabel = (coin, setName) => (setName === 'mainnet' ? coinOf(coin).label : standInDescription(coin));
/** The RatioGuard constructor arguments for a pair, given the two leg feed addresses (top first). */
export function ratioGuardArgs(key, topFeed, bottomFeed, setName) {
  const p = ratioPairOf(key);
  return [topFeed, bottomFeed, RATIO_LEG_MAX_AGE_SECONDS, RATIO_LEG_MAX_AGE_SECONDS, ratioLegLabel(p.top, setName), ratioLegLabel(p.bottom, setName), ratioGuardDescription(key)];
}
/** The relay band: the sum of the two coins' own bands, or the planned pair's own band (HYPE has no Up or Down market). */
export const ratioBandBps = (key) => (RATIO_PAIRS[key] ? COINS[RATIO_PAIRS[key].top].bandBps + COINS[RATIO_PAIRS[key].bottom].bandBps : PLANNED_RATIO[key].bandBps);
export const ratioMarketName = (m) => `${ratioPairOf(m.pair).pair} ${m.round / 3600}h`;
export const ratioGuardDescription = (key) => {
  const p = ratioPairOf(key);
  return `Matchup ratio guard ${p.label}: Chainlink ${coinOf(p.top).pair} divided by Chainlink ${coinOf(p.bottom).pair}`;
};
export function ratioRelayDescription(key, setName) {
  const p = ratioPairOf(key);
  const band = percent(ratioBandBps(key));
  // a planned pair is priced from several exchanges (runner/multiMedian.mjs), not from Bitfinex alone
  const source = p.priceSource ?? 'Bitfinex';
  return setName === 'mainnet'
    ? `Matchup relay ${p.label}: ${source} ${coinOf(p.top).pair} / ${coinOf(p.bottom).pair}, checked against Chainlink's ratio within ${band}`
    : `Matchup relay ${p.label} (TESTNET REHEARSAL): ${source} ${coinOf(p.top).pair} / ${coinOf(p.bottom).pair}, checked against the stand-ins' ratio within ${band}`;
}

/** Every problem in the coin-vs-coin list, given the arena's existing markets (names and shapes), as readable strings. Pure. */
export function validateRatioMarkets(existing = []) {
  const bad = [];
  const names = new Set(existing.map((m) => m.name));
  for (const m of RATIO_MARKETS) {
    const p = RATIO_PAIRS[m.pair];
    if (!p) { bad.push(`${m.pair}: unknown pair`); continue; }
    const n = ratioMarketName(m);
    if (m.round !== 3600) bad.push(`${n}: coin-vs-coin markets are 1-hour only`);
    if (!(m.offset >= 0 && m.offset < m.round)) bad.push(`${n}: offset must be below the round length`);
    if (!COINS[p.top] || !COINS[p.bottom] || p.top === p.bottom) bad.push(`${n}: needs two different known coins`);
    if (names.has(n)) bad.push(`${n}: a market with this name already exists`);
    names.add(n);
    const band = ratioBandBps(m.pair);
    if (!(band > 0 && band <= 1000)) bad.push(`${n}: band ${band} bps outside 1..1000`);
    if (!ratioRelayDescription(m.pair, 'rehearsal').startsWith('Matchup relay ')) bad.push(`${n}: relay description prefix`);
    // no other market of any length may lock or end at the same second of the hour (the price pushes would collide)
    for (const e of existing) if (e.round && 3600 % e.round === 0 && (m.offset % e.round) === e.offset) bad.push(`${n}: offset ${m.offset} s collides with ${e.name}`);
  }
  if (new Set(RATIO_MARKETS.map((m) => m.offset)).size !== RATIO_MARKETS.length) bad.push('two coin-vs-coin markets share a lock time');
  return bad;
}
