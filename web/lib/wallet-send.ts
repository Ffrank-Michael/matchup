// "Send" in the wallet menu for MetaMask, WalletConnect and other browser wallets: the checks before the wallet is asked. The sums and
// the first checks are the same as for a Google wallet (lib/circle-send.ts). No React and no network, so it can be tested.
import { getAddress, isAddress as isChecksummed } from "viem";

import { checkSend, feeReserve, isBlocked, OWN_CONTRACT, toUnits } from "./circle-send.ts";

export const BAD_CHECKSUM = "One of the letters or numbers in that address looks wrong. Copy it again from where you got it.";

/** The network fee in USDC units (6 decimals), rounded up. Arc charges it in USDC, which has 18 decimals in the fee sums. */
export const feeFromGas = (gas: bigint, gasPrice: bigint) => (gas * gasPrice + 999_999_999_999n) / 1_000_000_000_000n;

/**
 * The first problem, in plain words, or null when it can be sent. `blocked` are our own contracts. The reserve for the network fee is
 * always kept back (at least 0.01 USDC), whether or not the fee is known yet.
 */
export function checkWalletSend(f: { to: string; amount: string; own: string; balance: bigint | null; fee: bigint | null; blocked: readonly string[] }): string | null {
  const to = f.to.trim();
  const basic = checkSend({ ...f, fee: feeReserve(f.fee) });
  if (/^0x[0-9a-fA-F]{40}$/.test(to) && !/^0x0{40}$/i.test(to)) {
    if (isBlocked(to, f.blocked)) return OWN_CONTRACT;
    // a mixed-case address carries a check of its own letters; all small or all capital letters carry none
    const hex = to.slice(2);
    if (hex !== hex.toLowerCase() && hex !== hex.toUpperCase() && !isChecksummed(to)) return BAD_CHECKSUM;
  }
  return basic;
}

/** The exact transfer to ask the wallet for, after checkWalletSend said it is fine. */
export function transferArgs(to: string, amount: string): readonly [`0x${string}`, bigint] {
  const units = toUnits(amount);
  if (units === null || units <= 0n) throw new Error("bad amount");
  return [getAddress(to.trim()), units];
}
