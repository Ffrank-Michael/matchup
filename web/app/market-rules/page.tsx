import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { LegalPage, LegalSection, legalList, linkClass, strong } from "@/components/kairo/legal-page";
import { MOVE_LIMIT, MOVED_TEXT } from "@/lib/events";
import { arcTestnet } from "@/onchain/chains";
import { NETWORK } from "@/onchain/env";
import { EVENT_ADDRESSES } from "@/onchain/eventAddresses";

export const metadata: Metadata = {
  title: "Real World and Local rules | Matchup",
  description: "Who decides the result, the 24 hour challenge window, refunds, and who takes the other side of your call.",
};

export default function MarketRules() {
  const contract = EVENT_ADDRESSES[NETWORK];
  if (!contract) notFound(); // no such markets on this network
  return (
    <LegalPage title="Real World and Local rules" updated="23 December 2026">
      <LegalSection title="Who is on the other side">
        <p>
          <span className={strong}>Matchup&apos;s own vault takes the other side of every call.</span> You are not calling against other players. If you are wrong, your
          money goes to the vault. If you are right, the vault pays you.
        </p>
        <p>The most the vault can lose on a market is locked in the contract before the market opens, so every right call can be paid in full.</p>
      </LegalSection>
      <LegalSection title="Your call">
        <ul className={legalList}>
          <li>From 0.50 to 2 USDC per wallet in each market, on one side only.</li>
          <li>You see what you pay and what you get if right before you confirm. Later calls by others do not change it.</li>
          <li>{MOVED_TEXT} Too much means more than {MOVE_LIMIT}%.</li>
          <li>A call is final. You cannot sell it or take it back, and you can lose all of it.</li>
          <li>The fee is 2% of your profit, already taken off in &ldquo;You get if right&rdquo;. No fee if you are wrong or refunded.</li>
          <li>The starting chances are our own estimate, often taken from another market. They are not facts.</li>
        </ul>
      </LegalSection>
      <LegalSection title="Who decides the result">
        <p>
          <span className={strong}>Price markets:</span> the last price in the feed at or before the result time decides. Markets marked &ldquo;Test prices&rdquo; use a
          feed that Matchup fills by hand on the test network. It is not a real Chainlink feed.
        </p>
        <p>
          <span className={strong}>All other markets:</span> Matchup reads the official source named in the market&apos;s rule and posts YES or NO with a link to the
          evidence.
        </p>
      </LegalSection>
      <LegalSection title="The 24 hour challenge window">
        <ul className={legalList}>
          <li>After Matchup posts a result, any player in that market has 24 hours to challenge it.</li>
          <li>A challenge needs a deposit of 1 USDC. This site has no challenge button yet: it is made on the contract itself.</li>
          <li>If nobody challenges, the result is final after 24 hours and winners can claim.</li>
          <li>
            If someone challenges, <span className={strong}>Matchup itself decides</span> within 72 hours. There are no independent judges yet, so you rely on Matchup to be
            fair.
          </li>
          <li>If the result changes, the deposit comes back. If it is confirmed, the deposit is shared among the winners. Matchup never keeps it.</li>
        </ul>
      </LegalSection>
      <LegalSection title="Refunds">
        <p>Everyone gets back exactly what they paid, with no fee, when:</p>
        <ul className={legalList}>
          <li>Matchup cancels the market. This is only possible before calls close.</li>
          <li>There is no result by the market&apos;s deadline.</li>
          <li>A challenge is not decided within 72 hours.</li>
        </ul>
      </LegalSection>
      <LegalSection title="Claiming">
        <p>Open Your calls and press the green button. Winnings and refunds never expire.</p>
      </LegalSection>
      <LegalSection title="Good to know">
        <p>
          These markets run on the Arc test network with test USDC, which has no value. The{" "}
          <a className={linkClass} href={`${arcTestnet.blockExplorers.default.url}/address/${contract}`} target="_blank" rel="noreferrer">
            contract
          </a>{" "}
          is new and has had no outside audit.
        </p>
      </LegalSection>
    </LegalPage>
  );
}
