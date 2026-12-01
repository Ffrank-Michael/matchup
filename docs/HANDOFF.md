# Handoff: SOL vs HYPE (multi-exchange price), state on 1 Dec 2026

A short note so the work can go on without Claude Code. Everything below is on the `hot` branch, **not pushed**.

## What is built

| Step | Commit | What |
|---|---|---|
| Probe | `b39165d` | `scripts/liquidity-probe.mjs` + `deploy/liquidity-probe.service`: logs SOL and HYPE trades per 60 s and 90 s window on Bitfinex, Coinbase, Kraken and Bitstamp, every minute. Read only. |
| 2 | `73aa721` | `runner/exchanges.mjs`: the four exchanges' public trade readers, shared by the probe and the runner. |
| 3 | `2624e47` | `runner/multiMedian.mjs`: the price rule (below), pure code, 13 tests. |
| 4 | `da0c0e7` | Wired into `runner/exchangePrices.mjs` and `runner/plan.mjs` behind `RATIO_LEG_RULES`. |
| 6 | `46f0a89` | Config: `SOL/HYPE` in `runner/pairs.mjs`; `PLANNED_COINS` and `PLANNED_RATIO` in `scripts/markets.mjs`; proposed values in `PROPOSED_SOL_HYPE_LEG_RULES`. |

**The price rule** (one coin, one window; `runner/multiMedian.mjs`):
1. Per exchange: its trades in the window. It counts only with a full answer and at least **2** trades. Its price is its median.
2. At least **2** exchanges must count.
3. An exchange more than **50 bps** from the median of the exchanges' medians is dropped.
4. The rest must still be at least 2, and within 50 bps of each other.
5. The price is the median of their medians (one vote per exchange).
6. Anything else: **no price, the round refunds**. Never a guess.

The windows are the runner's own: the start window from 2 s after the lock, the end window closing 60 s before the end. The proposal is 90 s windows plus 5 s for the exchanges' history to catch up.

## What is switched off

- `RATIO_LEG_RULES` in `runner/exchangePrices.mjs` is **empty**. Every price is made exactly as before, and the tests prove that the deadlines are today's and that SOL/USD keeps its single trade.
- HYPE has **no** Bitfinex symbol in `SYMBOLS`. A SOL/HYPE market, if one existed, would be refused rather than priced from single trades.
- HYPE and SOL/HYPE are **not** in `COINS`, `CHAINLINK_MAINNET`, `RATIO_PAIRS` or `RATIO_MARKETS` (`scripts/markets.mjs`). So `scripts/deploy.mjs` and `scripts/deploy-ratio.mjs` deploy and verify exactly what they did before.
- Nothing is deployed, no market exists, and the website and agents are unchanged.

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

**D. Still to build** (each with tests; nothing live changes until G):
1. HYPE candles for the agents' charts and the site: `runner/candles.mjs` needs a HYPE source. Bitfinex's HYPE candles are very sparse; consider building them from the probe's exchanges.
2. `runner/guide.mjs` scoring fallback: use the same rule for SOL/HYPE.
3. Generalize `scripts/deploy-ratio-mainnet.mjs`:
   - `--pair solhype`, reading `PLANNED_RATIO`/`PLANNED_COINS`;
   - "next free market id" instead of exactly 12;
   - refuse unless `RATIO_LEG_RULES` has `SOL/HYPE`;
   - the same leg checks: labels "SOL / USD" and "HYPE / USD", 8 decimals, not older than 25 h.
4. Website:
   - `web/lib/markets.ts` `MATCHUPS` gets `SOLHYPE`;
   - `web/lib/price-feed.ts` gets HYPE;
   - `web/lib/price-rule.ts` and How it works get the multi-exchange rule;
   - `web/app/api/start-price/route.ts` uses the same rule, or skips the cross-check for this pair.

   It shows by itself once the deployment file has the market. The Coin vs Coin row already takes a second card.
5. Phone alerts (`runner/supervise.mjs` notify): 3 refunds in a row on a market; an exchange failing for 30 minutes; a Chainlink leg older than 20 h; gas under 1 USDC. None of these alert today.
6. Publish each push's per-exchange trades (they are already in the price log), so anyone can recompute a price.

**E. Testnet rehearsal:** a full SOL/HYPE round (two calls, start and end push, settle, claim) on a v2 testnet arena. Arc testnet may have no HYPE Chainlink feed; then use a stand-in feed.

**F. Switch it on** (one line, then tests): `RATIO_LEG_RULES = { 'SOL/HYPE': PROPOSED_SOL_HYPE_LEG_RULES }`. Move HYPE and SOL/HYPE into the deploy tables only together with step D3.

**G. Mainnet: needs the owner's approval at each step:**
1. **Approve:** the band (permanent) and go or no-go, with the probe and gap numbers in hand.
2. **Approve:** update the server runner first, so it can price SOL/HYPE before the market exists:
   ```
   git pull
   sudo systemctl restart kairo-runner
   ```
   The log must show the `checked:` line and no `STOP:`.
3. **Approve:** run `node scripts/deploy-ratio-mainnet.mjs --pair solhype` (dry run), then again with `--i-understand-this-spends-real-usdc`, from the owner wallet. That's the RatioGuard SOL/USD over HYPE/USD, the relay (pusher = the runner) and `createMarket "SOL/HYPE 1h"`. Then run `--verify-only`. Restart the runner; it must now report one more relay feed. Expect one "market created" phone alert.
4. **Approve:** the website on the production branch, after `NEXT_PUBLIC_NETWORK=mainnet npm run build` passes in `web/`.
5. Watch the first rounds: the price log entries carry each exchange's count and median. If anything looks wrong, `setMarketPaused(<id>, true)` from the owner wallet stops new calls.

## Trust, said plainly

The relay accepts any price within the band of Chainlink's own figure. Inside it the runner picks the price, and a typical hour moves much less than 2.5%. The multi-exchange rule makes an honest price robust, but it does not stop a dishonest runner. That is why step D6 (publishing the trades) matters, and why the site's "Where the prices come from" text must stay true.

## Checks to run after any change

```
node --test runner/*.test.mjs
node --test agents/agents.test.mjs agents/ai.test.mjs
npm run test:scripts
```
On 1 Dec 2026 all pass: runner 310, agents 64, scripts 116.

`npm run test:scripts` includes a check that `web/lib/deployment.generated.json` is the testnet copy. A mainnet website build on the PC rewrites that file. Rebuild it as testnet (`NEXT_PUBLIC_NETWORK=testnet node scripts/sync-web-deployment.mjs`) before running the scripts tests. Never commit it.
