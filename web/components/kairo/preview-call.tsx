import { CallPanel } from "./call-panel";

/**
 * The call panel of a market that is not open yet: the same panel, with everything switched off. There are no odds and no numbers,
 * because there are none yet, and nothing here can ask a wallet for anything (lib/previews.test.ts checks what this file imports).
 */
export function PreviewCall({ names, className }: { names: readonly [string, string]; className?: string }) {
  return (
    <CallPanel
      className={className}
      sides={[
        { key: "YES", name: names[0], line: "No odds yet" },
        { key: "NO", name: names[1], line: "No odds yet" },
      ]}
      side={null}
      amount=""
      quick={["0.5", "1", "2"]}
      amountHint="You can choose an amount when this market opens."
      pay={null}
      get={null}
      button="Opening soon"
      canCall={false}
      off
      howItPays="Each right share will pay $1, minus 2% of your profit. Matchup's own vault takes the other side."
    />
  );
}
