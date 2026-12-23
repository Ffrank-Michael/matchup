import { IS_MAINNET } from "@/lib/network";

/** On top of every page of the test site. Never on the real one. */
export function DemoBanner() {
  if (IS_MAINNET) return null;
  return (
    <p role="note" data-testid="demo-banner" className="bg-amber-300 px-4 py-2 text-center text-[13px] font-semibold text-black">
      Testnet demo, no real money
    </p>
  );
}
