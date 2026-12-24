// The Chainlink prices the "Opening soon" coin, metal and currency markets show or make their targets from: the last price of each feed on Arc mainnet,
// and silver from Polygon, because Chainlink has no silver on Arc. Read by the server and only read. The browser gets plain numbers, so the preview pages themselves never touch a chain.
import type { CoinKey } from "@/lib/market-list";
import { guard } from "@/lib/request-guard";
import { NETWORK } from "@/onchain/env";
import { EVENT_ADDRESSES } from "@/onchain/eventAddresses";

const RPC = "https://rpc.mainnet.arc.io";
/** Chainlink's own feeds on Arc mainnet, from docs.chain.link; each one read on the chain on 24 December 2026 */
const FEEDS: Record<CoinKey | "EUR" | "GBP" | "JPY", string> = {
  BTC: "0xa109B535C70C8Be9995be64Bb6751AcDB27e03De",
  ETH: "0x50FCDD99D6762D1C170DC6A9111db944AEE6D364",
  SOL: "0x2d04D354f5fDaE3De723df475745B0a9B4edf90C",
  HYPE: "0x953E668F395a76283ff73CCd26ACaEC96a057F9A",
  XRP: "0xFFb04Fba8384e0a53Ee9975F9164905030F5ea29",
  PAXG: "0xD7a3C3E82867e606f21A1fEa9b38cF4f34B96D2a",
  // US dollars for one euro, one pound and one yen
  EUR: "0xDd5B15443cd733D3966a50a3E48cB7DF9Fb5DE0D",
  GBP: "0x3E0a1296e6CBF0a8fa54F2b4909643214EfCeE4D",
  JPY: "0xF9Fc1C20C82d774A3787845E73E41BCbF7F38F25",
};
const NAMES = Object.keys(FEEDS) as (keyof typeof FEEDS)[];
const LATEST_ROUND_DATA = "0xfeaf968c";
const DECIMALS = 8; // every one of these feeds (checked on Arc, 24 December 2026)
const KEEP_MS = 5 * 60_000;
const OLDEST_SEC = 25 * 3600; // Chainlink writes at least once a day

/** Circle's own number of USDC in circulation, for the target of the weekly USDC market. Circle allows one read a minute, so the answer
 * is kept for an hour. https://developers.circle.com/api-reference/circle-mint/general/list-stablecoins */
const CIRCLE = "https://api.circle.com/v1/stablecoins";
async function readUsdcSupply(): Promise<number | null> {
  const res = await fetch(CIRCLE, { signal: AbortSignal.timeout(5000), next: { revalidate: 3600 } });
  if (!res.ok) return null;
  const { data } = (await res.json()) as { data?: { symbol?: string; totalAmount?: string }[] };
  const supply = Number(data?.find((d) => d.symbol === "USDC")?.totalAmount);
  return supply > 1e9 && supply < 1e13 ? supply : null;
}

/** Chainlink's XAG/USD on Polygon, from docs.chain.link; read on the chain on 24 December 2026 */
const SILVER = "0x461c7B8D370a240DdB46B402748381C3210136b3";
const POLYGON_RPC = "https://polygon-bor-rpc.publicnode.com";
const SILVER_OLDEST_SEC = 5 * 86_400; // it stands still while metal markets are closed: a holiday and a weekend

/** The answer of latestRoundData as a price, or null when it is no price or too old */
function priceIn(result: string | undefined, oldestSec: number): number | null {
  if (!/^0x[0-9a-f]{320}$/i.test(result ?? "")) return null;
  const word = (i: number) => BigInt(`0x${result!.slice(2 + i * 64, 66 + i * 64)}`);
  const price = Number(word(1)) / 10 ** DECIMALS;
  return price > 0 && price < 1e9 && Date.now() / 1000 - Number(word(3)) < oldestSec ? price : null;
}

async function readSilver(): Promise<number | null> {
  const res = await fetch(POLYGON_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: SILVER, data: LATEST_ROUND_DATA }, "latest"] }),
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  return res.ok ? priceIn(((await res.json()) as { result?: string }).result, SILVER_OLDEST_SEC) : null;
}

let kept: { at: number; prices: Record<string, number> } | null = null;

async function readFeeds(): Promise<Record<string, number>> {
  const res = await fetch(RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(NAMES.map((name, id) => ({ jsonrpc: "2.0", id, method: "eth_call", params: [{ to: FEEDS[name], data: LATEST_ROUND_DATA }, "latest"] }))),
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
  const answers: unknown = res.ok ? await res.json() : null;
  const out: Record<string, number> = {};
  if (!Array.isArray(answers)) return out;
  for (const a of answers as { id?: number; result?: string }[]) {
    const name = NAMES[a.id ?? -1];
    const price = priceIn(a.result, OLDEST_SEC);
    if (name && price) out[name] = price;
  }
  return out;
}

export async function GET(request: Request) {
  const refused = await guard(request, "prices");
  if (refused) return refused;
  if (EVENT_ADDRESSES[NETWORK]) return Response.json({ error: "not used here" }, { status: 404 }); // real markets, no previews
  if (!kept || Date.now() - kept.at > KEEP_MS) {
    const [prices, read, metal] = await Promise.all([readFeeds().catch(() => ({})), readUsdcSupply().catch(() => null), readSilver().catch(() => null)]);
    const silver = metal ?? kept?.prices.XAG;
    const supply = read ?? kept?.prices.USDC_SUPPLY;
    if (Object.keys(prices).length) kept = { at: Date.now(), prices: { ...prices, ...(supply && { USDC_SUPPLY: supply }), ...(silver && { XAG: silver }) } };
    else if (!kept || Date.now() - kept.at > 60 * 60_000) return Response.json({ error: "no prices right now" }, { status: 502 });
  }
  return Response.json(kept.prices, { headers: { "cache-control": "no-store" } });
}
