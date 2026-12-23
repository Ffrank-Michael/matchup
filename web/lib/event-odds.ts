// What $1 on YES or NO pays, worked out with the EventMarket contract's own formula (contracts/LmsrMath.sol, sharesFor):
//     shares = b * ln( 1 + (e^(amount/b) - 1) / price )
// where b is the market's liquidity and price the side's chance now. A right share pays $1, and the fee is 2% of the profit.
// For showing only: the call panel asks the contract itself for the exact number of the amount typed.

const FEE = 0.02;
const TOP_PRICE = 0.99; // the contract refuses a call that would push its side above this

/** b in USDC, from the contract's `liquidity` (USDC base units times 1e18). */
export const liquidityOf = (raw: bigint) => Number(raw) / 1e24;

/** What `amount` USDC on a side pays if it is right, after the fee. null when the contract would refuse the call. */
export function paysFor(b: number, chance: number, amount = 1): number | null {
  if (!(b > 0) || !(chance > 0) || !(chance < 1)) return null;
  const shares = b * Math.log(1 + (Math.exp(amount / b) - 1) / chance);
  const after = 1 / (1 + (1 / chance - 1) * Math.exp(-shares / b));
  if (!Number.isFinite(shares) || shares <= amount || after > TOP_PRICE) return null;
  return shares - FEE * (shares - amount);
}

/** "$1 pays $2.12", rounded down so it never says more than the contract pays. null when a $1 call is not possible. */
export function dollarPays(b: number, chance: number): string | null {
  const pays = paysFor(b, chance);
  return pays === null ? null : `$1 pays $${(Math.floor(pays * 100 + 1e-6) / 100).toFixed(2)}`;
}

/** Both sides of a market, ready to show: "42% · $1 pays $2.12". */
export function sideOdds(b: number, yes: number): { yes: string; no: string } {
  const y = Math.min(99, Math.max(1, Math.round(yes * 100))); // whole percents that add up to 100
  const line = (percent: number, chance: number) => [`${percent}%`, dollarPays(b, chance)].filter(Boolean).join(" · ");
  return { yes: line(y, yes), no: line(100 - y, 1 - yes) };
}
