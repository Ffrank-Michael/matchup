# Handoff: SOL vs HYPE (multi-exchange price), state on 1 Dec 2026 (after step 10)

A short note so the work can go on without Claude Code. Everything below is on the `hot` branch, **not pushed**.

## What is built

| Step | Commit | What |
|---|---|---|
| Probe | `b39165d` | `scripts/liquidity-probe.mjs` + `deploy/liquidity-probe.service`: logs SOL and HYPE trades per 60 s and 90 s window on Bitfinex, Coinbase, Kraken and Bitstamp, every minute. Read only. |
| 2 | `73aa721` | `runner/exchanges.mjs`: the four exchanges' public trade readers, shared by the probe and the runner. |
| 3 | `2624e47` | `runner/multiMedian.mjs`: the price rule (below), pure code, 13 tests. |
| 4 | `da0c0e7` | Wired into `runner/exchangePrices.mjs` and `runner/plan.mjs` behind `RATIO_LEG_RULES`. |
| 6 | `46f0a89` | Config: `SOL/HYPE` in `runner/pairs.mjs`; `PLANNED_COINS` and `PLANNED_RATIO` in `scripts/markets.mjs`; proposed values in `PROPOSED_SOL_HYPE_LEG_RULES`. |
| 7 | `618338e` | `scripts/deploy-ratio-mainnet.mjs` takes `--pair ethbtc\|solhype`, uses the next free market id, refuses a market that already exists, and refuses SOL/HYPE until the rule is switched on for both legs. Checked read-only against mainnet: ETH/BTC `--verify-only` passes all 22 checks. |
| 8 | `3ac839f` | Website: the SOL vs HYPE face-off card, hidden until the deployment file has the market; HYPE live price and candles (Bitfinex, subscribed only then); "Prices are relayed from several exchanges." and the "Where the prices come from" wording for this pair. |
| 9 | `5a23074` | Agents: HYPE candles (`runner/candles.mjs`, `CANDLE_SYMBOLS`), with HYPE's last trade carried into quiet minutes for up to 30 minutes. Measured: 118 SOL/HYPE candles instead of 20. |
| Scoring | `a20d273` | The agents' picks on SOL/HYPE are scored with the same multi-exchange rule and windows as the runner when it pushed no price; when the rule refuses, the round gets no result (never a guess); HYPE is never asked from Bitfinex. |
| 10 | `8beb3eb` | Phone alerts (`runner/alerts.mjs`): 3 two-sided refunds in a row on a market, an exchange failing for 30 minutes, a Chainlink feed older than 20 h, runner gas under 1 USDC. Rate limited and saved in `data/alerts-mainnet.json`. Listed in `docs/RUNBOOK.md`, section 2. |

**The price rule** (one coin, one window; `runner/multiMedian.mjs`):
1. Per exchange: its trades in the window. It counts only with a full answer and at least **2** trades. Its price is its median.
2. At least **2** exchanges must count.
3. An exchange more than **75 bps** from the median of the exchanges' medians is dropped.
4. The rest must still be at least 2, and within 75 bps of each other.
5. The price is the median of their medians (one vote per exchange).
6. Anything else: **no price, the round refunds**. Never a guess.

The windows are the runner's own: the start window from 2 s after the lock, the end window closing 60 s before the end. The proposal is 90 s windows plus 5 s for the exchanges' history to catch up.

## What is switched off (and what is now on)

- `RATIO_LEG_RULES` in `runner/exchangePrices.mjs` is **on for SOL/HYPE only** (step F, done on `hot`, not on the server yet). Every other price is made exactly as before, and the tests prove that the ETH/BTC and Up or Down deadlines are unchanged and that SOL/USD keeps its single trade.
- HYPE has **no** Bitfinex price symbol in `SYMBOLS`. HYPE is only ever priced by the multi-exchange rule, never from single trades. HYPE has a **candle** symbol only (`CANDLE_SYMBOLS`, the agents' charts).
- HYPE and SOL/HYPE are **not** in `COINS`, `CHAINLINK_MAINNET`, `RATIO_PAIRS` or `RATIO_MARKETS` (`scripts/markets.mjs`). So `scripts/deploy.mjs` and `scripts/deploy-ratio.mjs` deploy and verify exactly what they did before.
- `scripts/deploy-ratio-mainnet.mjs --pair solhype` now passes its rule check (it stopped at once while the rule was off). It still needs the owner's approval and `--i-understand-this-spends-real-usdc` to send anything.
- The website card, HYPE feed and agents' picks only appear once a SOL/HYPE market is in the deployment file and on chain. Nothing is deployed and no market exists.

## What data we are waiting for

1. **The liquidity probe, at least 7 days on the server.** It answers:
   - which exchanges answer from the server (Coinbase and Kraken could not be reached from the build PC);
   - which list HYPE (Bitfinex and Bitstamp do);
   - how often a window has fewer than 2 trades per exchange;
   - how far apart the exchanges' prices are.

   Read it with `node scripts/liquidity-probe.mjs --summary --days 7`.
2. **The gap between the combined SOL/HYPE price and Chainlink**, for at least 7 days. This sets the band, which can never be changed after deploy. Not built yet: extend `scripts/ratio-gap.mjs` (step B below).

## Remaining steps, in order

**A. Start the probe** (your PC, then the server):
```
git push origin hot:matched-calls
```
Then on the server:
```
cd /home/ubuntu/arc-arena
git status --short
git pull
node --test scripts/liquidity-probe.test.mjs
node scripts/liquidity-probe.mjs --file /tmp/probe-check.jsonl
sudo cp deploy/liquidity-probe.service /etc/systemd/system/matchup-liquidity-probe.service
sudo systemctl daemon-reload && sudo systemctl enable --now matchup-liquidity-probe
```
- `git status --short` must print nothing.
- The one-sample check shows whether Coinbase and Kraken answer from the server.
- Pushing `hot` to `matched-calls` also publishes the website commits on `hot` if Vercel builds from `matched-calls`. Check first.

**B. Measure the gap to Chainlink** (code, read only): a copy of `scripts/ratio-gap.mjs` for SOL/HYPE that uses `multiMedian` for both legs and Chainlink SOL/USD over HYPE/USD (`PLANNED_COINS.hype.chainlinkMainnet`). Run it for 7 days.

**C. Set the values from the data:**
- In `PROPOSED_SOL_HYPE_LEG_RULES`: the window `seconds`, `minPerExchange`, `outlierBps` (about 3 times the probe's "95% under" gap), and `sources` (drop any exchange that fails from the server).
- In `PLANNED_RATIO.solhype`: `bandBps`. Keep 250 if the measured gap's worst case stays well under 2.5%.
- Update the tests that pin these numbers.

**D. Still to build** (each with tests; nothing live changes until G). Done: HYPE candles (9), the deploy script (7), the website (8), the scoring fallback, and the phone alerts (10).
1. Publish each push's per-exchange trades (they are already in the price log), so anyone can recompute a price.
2. Optional: the site's live HYPE price and last-hour change come from Bitfinex only (display), and HYPE trades rarely there, so the SOL vs HYPE card may often show "…" for HYPE. A second live source for the site (for example Bitstamp's public websocket) would fix that.

**E. Testnet rehearsal:** a full SOL/HYPE round (two calls, start and end push, settle, claim) on a v2 testnet arena. Arc testnet may have no HYPE Chainlink feed; then use a stand-in feed.

**F. Switch it on** (one line, then tests, then commit; the deploy script refuses uncommitted changes to `runner/exchangePrices.mjs`): `RATIO_LEG_RULES = { 'SOL/HYPE': PROPOSED_SOL_HYPE_LEG_RULES }`. Update the tests that expect it empty; they say which ones. The deploy script reads the planned tables directly, so HYPE and SOL/HYPE do not need to move into `COINS` or `RATIO_PAIRS`.

**G. Mainnet: needs the owner's approval at each step:**
1. **Approve:** the band (permanent) and go or no-go, with the probe and gap numbers in hand.
2. **Approve:** update the server runner first, so it can price SOL/HYPE before the market exists:
   Note: this runner code also turns ON the four new phone alerts for TODAY's markets (refunds in a row, a failing exchange, an old
   Chainlink feed, low gas). They are rate limited, and a quiet day sends none; but expect a "runner gas is low" alert if the runner
   wallet holds under 1 USDC. This happens at the next server update whatever its reason, not only for SOL vs HYPE.
   ```
   git pull
   sudo systemctl restart kairo-runner-mainnet
   ```
   The log must show the `checked:` line and no `STOP:`.
3. **Approve:** on your PC, run:
   ```
   node scripts/deploy-ratio-mainnet.mjs --pair solhype
   ```
   That's the dry run: read it. Then run it again with `--i-understand-this-spends-real-usdc`, from the owner wallet. It deploys the RatioGuard (SOL/USD over HYPE/USD), the relay (pusher = the runner) and `createMarket "SOL/HYPE 1h"` at the next free id (13 today). Then run:
   ```
   node scripts/deploy-ratio-mainnet.mjs --pair solhype --verify-only
   ```
   - The script uses the arena owner key from `.env`. If the arena has already been handed to a hardware wallet, it cannot send; the hardware wallet would have to send the three steps.
   - Restart the runner; it must now report one more relay feed. Expect one "market created" phone alert.
4. **Approve:** the website on the production branch, after `NEXT_PUBLIC_NETWORK=mainnet npm run build` passes in `web/`. The SOL vs HYPE card appears by itself once the deployment file lists the market.
5. Watch the first rounds: the price log entries carry each exchange's count and median. If anything looks wrong, `setMarketPaused(<id>, true)` from the owner wallet stops new calls.

## Trust, said plainly

The relay accepts any price within the band of Chainlink's own figure. Inside it the runner picks the price, and a typical hour moves much less than 2.5%. The multi-exchange rule makes an honest price robust, but it does not stop a dishonest runner. That is why step D6 (publishing the trades) matters, and why the site's "Where the prices come from" text must stay true.

## Checks to run after any change

```
node --test runner/*.test.mjs
node --test agents/agents.test.mjs agents/ai.test.mjs
npm run test:scripts
cd web && npm test && npx eslint .
```
On 1 Dec 2026 (after step 10) all pass: runner 330, agents 64, scripts 123, web 143.

To see the SOL vs HYPE card before it exists, make a local-only preview:
1. In `web/`, add a made-up `"SOL/HYPE 1h"` entry to `web/lib/deployment.generated.json`.
2. Run `npx next build`. This skips the step that rewrites that file.
3. Run `npx next start`.
4. Afterwards, run a normal `npm run build` to put the real list back.

Never commit that file.

`npm run test:scripts` includes a check that `web/lib/deployment.generated.json` is the testnet copy. A mainnet website build on the PC rewrites that file. Rebuild it as testnet (`NEXT_PUBLIC_NETWORK=testnet node scripts/sync-web-deployment.mjs`) before running the scripts tests. Never commit it.
