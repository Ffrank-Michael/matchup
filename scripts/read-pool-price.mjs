// Reads the average price of a token in USDC from Uniswap on Arc, one reading at each full minute of an hour, from two RPC providers.
// It only reads: no key, no wallet, no transaction. Used for the market "variational-fdv", see docs/POST_A_RESULT.md.
//   node scripts/read-pool-price.mjs --token 0x... --end 2027-01-21T21:00Z [--first-block N]
// --first-block: where to start looking for pools. Without it: the block in which the token was made.
import { pathToFileURL } from 'node:url';
import { createPublicClient, decodeFunctionResult, encodeFunctionData, http, isAddress, parseAbi, parseAbiItem } from 'viem';

/** Both keep old blocks for weeks and allow 10,000 blocks of logs. From docs.arc.io/arc/references/rpc-endpoints */
const PROVIDERS = { Circle: 'https://rpc.mainnet.arc.io', QuickNode: 'https://rpc.quicknode.mainnet.arc.io' };
/** Uniswap's own list, developers.uniswap.org/deployments.json, chain 5042, read on 26 December 2026 */
const V3_FACTORY = '0xf0db7b58379503491d857dB50AC9ece64c653918';
const V4_MANAGER = '0x8366a39CC670B4001A1121B8F6A443A643e40951';
const V4_VIEW = '0xF3334192D15450CdD385c8B70e03f9A6bD9E673b';
const V4_LENS = '0x0000001b173C3bbF3984D417d8614E3eed34865B';
/** USDC on Arc has two faces for the same money: the coin of the chain (18 decimals) and an ERC-20 address (6 decimals) */
const NATIVE = '0x0000000000000000000000000000000000000000';
const USDC = '0x3600000000000000000000000000000000000000';
const ZERO = NATIVE;
const LEAST_USDC = 250_000;
const ONE = 10n ** 30n; // prices are whole numbers of 1e-30 dollars, so nothing is rounded before the end

const ABI = parseAbi([
  'struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }',
  'struct PoolTVL { uint256 coreAmount0; uint256 coreAmount1; uint256 hookReserves0; uint256 hookReserves1; uint256 hookEffective0; uint256 hookEffective1; uint160 sqrtPriceX96; int24 tick; uint128 activeLiquidity; uint256 blockNumber; }',
  'function decimals() view returns (uint8)',
  'function balanceOf(address) view returns (uint256)',
  'function getPool(address, address, uint24) view returns (address)',
  'function slot0() view returns (uint160 sqrtPriceX96, int24 tick)',
  'function getSlot0(bytes32) view returns (uint160 sqrtPriceX96, int24 tick, uint24 protocolFee, uint24 lpFee)',
  'function getPoolTVL(address manager, PoolKey key) view returns (PoolTVL)',
]);
const POOL_CREATED = parseAbiItem('event PoolCreated(address indexed token0, address indexed token1, uint24 indexed fee, int24 tickSpacing, address pool)');
const INITIALIZE = parseAbiItem('event Initialize(bytes32 indexed id, address indexed currency0, address indexed currency1, uint24 fee, int24 tickSpacing, address hooks, uint160 sqrtPriceX96, int24 tick)');

const isUsdc = (a) => a.toLowerCase() === NATIVE || a.toLowerCase() === USDC;
const usdcDecimals = (a) => (a.toLowerCase() === NATIVE ? 18 : 6);

/** The price of one token in USDC, times 1e30, from a pool's square root price */
export function priceOf(sqrtPriceX96, tokenIsFirst, tokenDecimals, moneyDecimals) {
  const up = sqrtPriceX96 * sqrtPriceX96; // currency1 for one currency0, times 2^192
  const [t, m] = [10n ** BigInt(tokenDecimals), 10n ** BigInt(moneyDecimals)];
  return tokenIsFirst ? (up * t * ONE) / ((1n << 192n) * m) : ((1n << 192n) * t * ONE) / (up * m);
}
export const average = (list) => list.reduce((a, b) => a + b, 0n) / BigInt(list.length);
/** "1.234567": cut, never rounded up */
export const show = (p) => `${p / ONE}.${((p % ONE) + ONE).toString().slice(1, 9)}`;
/** The full minutes of the last hour, both ends included: 61 */
export const minutesUntil = (end) => Array.from({ length: 61 }, (_, i) => end - 3600 + i * 60);
/** The last block at or before a time. `timeOf(block)` gives a block's time; `low` must be at or before `t`, `high` after it. */
export async function lastBlockAt(t, low, high, timeOf) {
  const [lowT, highT] = await Promise.all([timeOf(low), timeOf(high)]);
  if (lowT > t || highT <= t) throw new Error('the time is outside the blocks');
  // Arc's blocks come at an even speed: guess, then step away from the guess, twice as far each time, until the time is between two blocks
  let near = low + ((high - low) * BigInt(t - lowT)) / BigInt(highT - lowT);
  const early = (await timeOf(near)) <= t;
  for (let step = 1n; near > low && near < high; step *= 2n) {
    if (((await timeOf(near)) <= t) !== early) break;
    if (early) low = near;
    else high = near;
    near += early ? step : -step;
  }
  if (near > low && near < high) {
    if (early) high = near;
    else low = near;
  }
  while (high - low > 1n) {
    const mid = (low + high) / 2n;
    if ((await timeOf(mid)) <= t) low = mid;
    else high = mid;
  }
  return low;
}

/** Runs `job` on every item, a few at a time, in order of the list */
async function each(list, job, atOnce = 4) {
  const out = [];
  let next = 0;
  await Promise.all(Array.from({ length: atOnce }, async () => {
    while (next < list.length) {
      const i = next++;
      out[i] = await job(list[i]);
    }
  }));
  return out;
}

async function readFrom(url, token, end, firstBlock) {
  const client = createPublicClient({ transport: http(url, { retryCount: 8, retryDelay: 400, timeout: 20_000 }) });
  if ((await client.getChainId()) !== 5042) throw new Error('not Arc mainnet');
  const call = async (to, functionName, args, blockNumber) => {
    const { data } = await client.call({ to, data: encodeFunctionData({ abi: ABI, functionName, args }), blockNumber });
    return decodeFunctionResult({ abi: ABI, functionName, data: data ?? '0x' });
  };
  const times = new Map();
  const timeOf = async (n) => {
    if (!times.has(n)) times.set(n, Number((await client.getBlock({ blockNumber: n })).timestamp));
    return times.get(n);
  };

  const head = (await client.getBlockNumber()) - 20n;
  if ((await timeOf(head)) <= end) throw new Error('the hour is not over yet');
  const minutes = minutesUntil(end);
  let back = 20_000n;
  while (back < head && (await timeOf(head - back)) > minutes[0]) back *= 2n;
  const low = back < head ? head - back : 1n;
  const first = await lastBlockAt(minutes[0], low, head, timeOf);
  const last = await lastBlockAt(end, first, head, timeOf);
  const blocks = await each(minutes, (t) => (t === minutes[0] ? first : t === end ? last : lastBlockAt(t, first, last + 1n, timeOf)));

  // every pool of the token with USDC that exists at the start of the hour
  let from = firstBlock;
  if (from === null) {
    const there = async (n) => ((await client.getCode({ address: token, blockNumber: n })) ?? '0x') !== '0x';
    if (!(await there(first))) throw new Error('the token does not exist at the start of the hour');
    let [no, yes] = [0n, first];
    while (yes - no > 1n) {
      const mid = (no + yes) / 2n;
      if (await there(mid)) yes = mid;
      else no = mid;
    }
    from = yes;
  }
  const ranges = [];
  for (let a = from; a <= first; a += 9_999n) ranges.push([a, a + 9_998n < first ? a + 9_998n : first]);
  // all new pools on both versions in one question; there are few of them
  const found = await each(ranges, ([fromBlock, toBlock]) => client.getLogs({ address: [V3_FACTORY, V4_MANAGER], events: [POOL_CREATED, INITIALIZE], fromBlock, toBlock }));
  const pools = new Map();
  for (const { args: a } of found.flat()) {
    const [c0, c1] = [a.token0 ?? a.currency0, a.token1 ?? a.currency1];
    const mine = (x) => x.toLowerCase() === token.toLowerCase();
    if (!(mine(c0) && isUsdc(c1)) && !(mine(c1) && isUsdc(c0))) continue;
    const id = a.pool ?? a.id;
    pools.set(id.toLowerCase(), { id, version: a.pool ? 3 : 4, c0, c1, fee: a.fee, tickSpacing: a.tickSpacing, hooks: a.hooks ?? ZERO });
  }
  // a v3 pool can be older than the token, so the usual fees are asked for by name too
  for (const fee of [100, 500, 3000, 10_000]) {
    const id = await call(V3_FACTORY, 'getPool', [token, USDC, fee], first);
    if (id === ZERO || pools.has(id.toLowerCase())) continue;
    const [c0, c1] = BigInt(token) < BigInt(USDC) ? [token, USDC] : [USDC, token];
    pools.set(id.toLowerCase(), { id, version: 3, c0, c1, fee, hooks: ZERO });
  }

  const decimals = await call(token, 'decimals', [], first);
  const list = await each([...pools.values()], async (p) => {
    const money = isUsdc(p.c0) ? p.c0 : p.c1;
    let amount;
    if (p.version === 3) amount = await call(USDC, 'balanceOf', [p.id], first);
    else {
      const key = { currency0: p.c0, currency1: p.c1, fee: p.fee, tickSpacing: p.tickSpacing, hooks: p.hooks };
      const tvl = await call(V4_LENS, 'getPoolTVL', [V4_MANAGER, key], first);
      amount = isUsdc(p.c0) ? tvl.coreAmount0 : tvl.coreAmount1;
    }
    return { ...p, usdc: Number(amount) / 10 ** (p.version === 3 ? 6 : usdcDecimals(money)) };
  });
  list.sort((a, b) => b.usdc - a.usdc || (a.id < b.id ? -1 : 1));
  const pool = list[0];
  const prices = pool
    ? await each(blocks, async (n) => {
        const [sqrt] = pool.version === 3 ? await call(pool.id, 'slot0', [], n) : await call(V4_VIEW, 'getSlot0', [pool.id], n);
        return priceOf(sqrt, !isUsdc(pool.c0), decimals, usdcDecimals(isUsdc(pool.c0) ? pool.c0 : pool.c1));
      })
    : [];
  return { minutes, blocks, pools: list, prices };
}

async function main() {
  const arg = (name) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : null);
  const [token, end] = [arg('--token'), Date.parse(arg('--end') ?? '') / 1000];
  if (!isAddress(token ?? '') || !Number.isInteger(end / 60)) throw new Error('use: --token 0x... --end 2027-01-21T21:00Z');
  const firstBlock = arg('--first-block') ? BigInt(arg('--first-block')) : null;
  const names = Object.keys(PROVIDERS);
  const read = await Promise.all(names.map((n) => readFrom(PROVIDERS[n], token, end, firstBlock).catch((e) => { throw new Error(`${n}: ${e.shortMessage ?? e.message}`); })));
  const text = (r) => JSON.stringify(r, (_, v) => (typeof v === 'bigint' ? String(v) : v));
  const [a, b] = read;
  console.log(`Token ${token}, the hour to ${new Date(end * 1000).toISOString()}\n\nPools with USDC at the start of the hour (${names[0]}):`);
  for (const p of a.pools.slice(0, 5)) console.log(`  v${p.version} ${p.id}  $${Math.round(p.usdc).toLocaleString('en-US')}  fee ${p.fee / 10_000}%${p.hooks === ZERO ? '' : `  HOOK ${p.hooks}`}`);
  console.log(`  ${a.pools.length} in all\n`);
  a.prices.forEach((p, i) => console.log(`${new Date(a.minutes[i] * 1000).toISOString().slice(11, 16)}  block ${a.blocks[i]}  ${names[0]} ${show(p)}  ${names[1]} ${b.prices[i] === undefined ? 'none' : show(b.prices[i])}`));
  if (text(a) !== text(b)) throw new Error('the two providers do NOT agree: do not post. Run it again later');
  console.log(`\nBoth providers agree on every pool, block and price.`);
  if (!a.pools.length || a.pools[0].usdc < LEAST_USDC) return console.log(`No pool holds $${LEAST_USDC.toLocaleString('en-US')} of USDC: NO RESULT. Post nothing.`);
  const mean = average(a.prices);
  console.log(`Average of ${a.prices.length} readings: $${show(mean)}. At $1.00 or more it is YES: ${mean >= ONE ? 'YES' : 'NO'}`);
  if (a.pools[0].hooks !== ZERO || a.pools[0].fee > 10_000) console.log('LOOK FIRST: this pool has a hook or a fee above 1%, so its price may not be a real one. Do not post before you have checked it.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch((e) => { console.error(`STOP: ${e.message}`); process.exitCode = 1; });
