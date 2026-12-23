// How much USDC permission to ask for before a call. Used by onchain/useMakeCall.ts for both kinds of wallet.
//
// An ERC-20 permission is SET, not added to: asking for 10 again when 4 is left makes it 10, not 14. So a wallet never gives more
// than one of these amounts at a time, and someone who makes many calls is asked again each time what is left is below the next call.
import { PERMISSION_USDC } from "../lib/price-rule.ts";

const MICRO = 1_000_000n;
/** The default permission in 6-decimal USDC units. */
export const DEFAULT_APPROVAL_RAW = BigInt(PERMISSION_USDC) * MICRO;
/** Never ask for more than this, whatever the caller passes (the server refuses more for Google wallets: lib/circle-api.ts). */
export const MAX_APPROVAL_RAW = 50n * MICRO;

/** null: the present permission covers this call, ask for nothing. Otherwise the permission to ask for: `wanted` or the default,
 *  never below the call itself and never above the maximum. */
export function approvalToAsk(allowance: bigint, amount: bigint, wanted?: bigint): bigint | null {
  if (allowance >= amount) return null;
  let ask = wanted ?? DEFAULT_APPROVAL_RAW;
  if (ask > MAX_APPROVAL_RAW) ask = MAX_APPROVAL_RAW;
  return ask < amount ? amount : ask;
}
