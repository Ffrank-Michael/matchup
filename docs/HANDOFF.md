# Handoff: putting SOL vs HYPE live (state on 6 Dec 2026)

This note is for anyone who picks the work up: a person new to the project, or another AI assistant. Read it top to bottom once.
Then go to "Where we are now" and do the next step. Each step says where to type it (your PC or the server), whether it spends
real USDC, and what you should see.

Other documents you may need:
- `docs/RUNBOOK.md`: how to check, restart and update the runner, redeploy the site, top up gas, and what each log line means.
- `docs/RATIO_MAINNET_CHECKLIST.md`: the checklist used for ETH vs BTC.
- `docs/MAINNET_AGENTS.md`: how the server was set up.

## Words used here

- **Matchup**: the game. Players make a call on a market and win or get their money back. Site: https://www.playmatchup.xyz
- **Arena**: the main contract on Arc mainnet (`0xaebac196c76a2c9338a30aef663e4799ffa0d364`). It holds every market.
- **Relay**: the contract a market reads its prices from. Only the runner may push prices into it. It refuses a price too far from
  Chainlink's own figure. That limit is the **band**: 250 bps (2.5%) for coin vs coin. The band can never be changed after deploy.
- **Runner**: the program on the server that pushes start and end prices and settles rounds. Service name: `kairo-runner-mainnet`.
- **Server**: an Oracle Cloud VM (Ubuntu, user `ubuntu`). The repo is in `/home/ubuntu/arc-arena` on branch `matched-calls`.
- **Your PC**: the Windows PC with the repo in `C:\Users\Frank\Desktop\arc-arena`. The **owner key** (`MAINNET_DEPLOYER_PRIVATE_KEY`)
  is in the `.env` file there. It is never on the server.
- **Branch `hot`**: where the work is done on the PC. It goes to the server with `git push origin hot:matched-calls`.

## What is live now

- **On Arc mainnet:** 13 markets in the arena. Ids 0 to 11 are Up or Down (BTC, ETH and SOL, each in 5 minute, 10 minute, 30 minute
  and 1 hour rounds). Id 12 is **ETH vs BTC 1h**. The list is in `deployments/arc-mainnet.json`.
- **SOL vs HYPE does not exist on chain yet.** No contract is deployed for it. The site shows a "Coming soon" card for it.
- **The code is ready.** Commit `05bdcbd` switched the multi-exchange price rule on for SOL vs HYPE only (`RATIO_LEG_RULES` in
  `runner/exchangePrices.mjs`). It is on `origin/matched-calls`. Every other market is priced exactly as before. The tests prove it.
- **Is the server on that code?** Check on the server: `cd /home/ubuntu/arc-arena && git log -1 --oneline`. If it prints `05bdcbd` or
  a later commit and the runner was restarted after the pull, step 1 below is already done.
- **Measuring (read only, on the server):** two loggers should be running. `matchup-liquidity-probe` counts SOL and HYPE trades on
  four exchanges every minute. `matchup-ratio-gap-solhype` compares our SOL/HYPE price with Chainlink's every 2 minutes. Check them:
  ```
  systemctl status matchup-liquidity-probe matchup-ratio-gap-solhype --no-pager
  ```

## How the SOL vs HYPE price is made

Each coin (SOL and HYPE) is priced on its own, at the start and at the end of a round (`runner/multiMedian.mjs`):
1. The runner reads a 90 second window of trades on Coinbase, Kraken, Bitstamp and Bitfinex.
2. An exchange counts only if it answered in full and had at least **5** trades. Its price is the middle (median) of its trades.
3. At least **2** exchanges must count.
4. An exchange more than **75 bps** (0.75%) from the middle of the others is left out.
5. The ones left must still be at least 2, and within 75 bps of each other. When only **2** are left they must be within
   **25 bps** of each other: their price is the point halfway between them, so one bad exchange can move it by at most about 12 bps.
6. The price is the middle of their prices (one vote per exchange).
7. Anything else: **no price, and the round is refunded**. The runner never guesses.

The round's price is SOL's price divided by HYPE's. The start window opens 2 seconds after the round locks. The end window closes
60 seconds before the round ends.

## Where we are now: the next step

**Step 0 (decision): go or no go.** The owner reads the two summaries below, with at least 7 days of data, and decides. The band
(250 bps) is permanent once deployed.

## How to read the two summaries (on the server, read only, no USDC)

**The SOL/HYPE gap summary:**
```
cd /home/ubuntu/arc-arena
node scripts/ratio-gap.mjs --pair solhype --summary --days 7
```
What it prints, and what to look for:
- `No price (the round would refund): X of Y (Z%)`: how often a round would be refunded. Lower is better. The last replay gave about
  5.4% with today's rule (6 Dec, 1954 samples). The lines under it give the reasons (the exchanges disagreed, too few trades, and so on).
  Samples logged before the server runs `92d4a54` used the older rule (2 trades, 75 bps for 2 exchanges), so they refund a little less.
- `Gaps to Chainlink in basis points`, the `SOL/HYPE` row: `typical`, `95% under`, `99% under` and `worst`. 100 bps is 1%.
  **The worst must stay well under 250** (the band). `over it N time(s)` must be 0 or very close to it: each one is a price the relay
  would refuse, so that round would be refunded.
- `exchanges that counted`: how often each exchange took part. An exchange near 0% does not help. Think about dropping it from
  `sources` in `runner/exchangePrices.mjs`.
- `Oldest Chainlink answer seen`: must stay under 25 h. Older, and the contract refuses the price.

**The liquidity probe summary:**
```
cd /home/ubuntu/arc-arena
node scripts/liquidity-probe.mjs --summary --days 7
```
What it prints, per coin (SOL and HYPE) and per exchange:
- `not listed`: that exchange does not trade that coin.
- `60 s: typical N, low N, under 3 in P%` and the same for `90 s`: how many trades a window usually has, and how often it is thin.
  Look at the **90 s** column, because that is our window. HYPE is thin on Bitfinex. That is why we use four exchanges.
- `N failed`: requests from the server that failed. An exchange that fails often should be dropped from `sources`.
- `Gap between exchanges ... 95% under N bps, worst N bps`: how far apart the exchanges are. Our outlier limit is 75 bps. If
  `95% under` gets close to 75, many rounds will be refunded.

If the numbers look wrong, stop. Changing a rule value means a code change, its tests, and a commit before any deploy.

## The remaining steps to put SOL vs HYPE live

The owner approves each step. Do them in this order. **Only step 2 spends USDC** (step 6 too, but only if you pause).

**Safe times to restart the runner.** Never in the first 3 minutes after a 5 minute mark (for example not from 14:20 to 14:23),
and never near the top of the hour (not from :55 to :08). The Up or Down rounds lock on the 5 minute marks, and the runner
reads their start prices in the next few minutes. The 1 hour rounds start between :00 and :04:10. A good moment is about 3 to 4
minutes after a 5 minute mark, such as 14:13 or 14:38. On mainnet the runner pushes prices only for rounds with calls on both sides.
So if the log shows no such round open, any time is safe.

### Step 1: put the new runner code on the server (no USDC)
Can be done any day before step 2. On the server, at a safe time:
```
cd /home/ubuntu/arc-arena
git status --short
git pull
npm ci --no-audit --no-fund
sudo systemctl restart kairo-runner-mainnet
journalctl -u kairo-runner-mainnet -f
```
- `git status --short` must print nothing. If it lists files, stop and ask.
- In the log you want `checked: Arc mainnet, 13 markets, 4 relay feeds, ...` and no `STOP:`. Ctrl+C leaves the log; the runner
  keeps running.
- This code also turns on four phone alerts for every market: refunds in a row, a failing exchange, an old Chainlink feed, and
  runner gas under 1 USDC. Expect a "gas is low" alert if the runner wallet holds less than 1 USDC.

### Step 2: deploy the SOL vs HYPE market (SPENDS REAL USDC from the owner wallet)
**Window:** start between **:15 and :45** past the hour. That keeps clear of the ETH vs BTC start (:00:50) and gives time for
step 4 before the first SOL vs HYPE round starts (4 minutes 10 seconds past the hour).

On your PC, in PowerShell:
```
cd C:\Users\Frank\Desktop\arc-arena
git status --short
node scripts/deploy-ratio-mainnet.mjs --pair solhype
```
That is the **dry run**. It sends nothing and spends nothing. Read all of it. It must end with no problem listed. It shows the cost
and the next market id (13 today). The script refuses to run if `runner/exchangePrices.mjs`, `contracts/` or the other files it
lists have changes that are not committed.

Then, only if the dry run is right:
```
node scripts/deploy-ratio-mainnet.mjs --pair solhype --i-understand-this-spends-real-usdc
```
This **spends real USDC** (gas) from the owner wallet. The owner wallet needs at least 0.50 USDC, or twice the estimate. It deploys
three things: the RatioGuard (SOL/USD over HYPE/USD from Chainlink), the relay (with the runner as pusher), and the market
`SOL/HYPE 1h`. It saves each finished step in `deployments/arc-mainnet.json`, so it is safe to run again if it stops halfway.
If the arena has already been moved to a hardware wallet, this script cannot send. The hardware wallet must then send the three steps.

### Step 3: verify the deploy (reads only, no USDC)
On your PC:
```
node scripts/deploy-ratio-mainnet.mjs --pair solhype --verify-only
```
Every check must pass. Then save the new addresses in git and send them to GitHub:
```
git add deployments/arc-mainnet.json
git commit -m "Mainnet: SOL vs HYPE 1h market deployed"
git push origin hot:matched-calls
```
Never commit `web/lib/deployment.generated.json`. The site build makes it.

### Step 4: restart the runner so it checks the new relay (no USDC by itself)
On the server, at a safe time, and before the next :04:10:
```
cd /home/ubuntu/arc-arena
git status --short
git pull
sudo systemctl restart kairo-runner-mainnet
journalctl -u kairo-runner-mainnet -f
```
You want `checked: Arc mainnet, 14 markets, 5 relay feeds, ...` and no `STOP:`. Expect one "market created" phone alert. From now on
the runner pays gas from its own wallet each time it pushes a price, as it already does for the other markets.

### Step 5: put the site live (no USDC)
The SOL vs HYPE card appears by itself once the deployment file lists the market. First check the build on your PC:
```
cd C:\Users\Frank\Desktop\arc-arena\web
$env:NEXT_PUBLIC_NETWORK = 'mainnet'; npm run build
```
It must end without `Error`. Find which branch Vercel publishes: Vercel, the project, Settings, Git, Production Branch.
- If it is `matched-calls`, the push in step 3 already started the site build. Wait a few minutes.
- If it is another branch, push to it: `git push origin hot:<that branch>`. Pushing publishes every site change on `hot`.

Then open https://www.playmatchup.xyz on a phone and a laptop. The SOL vs HYPE card must show live prices. The call panel must say
"Prices are relayed from the middle price of Coinbase, Kraken, Bitstamp and Bitfinex. If the exchanges disagree or too few have
enough trades, the round is refunded."

After a mainnet build on the PC, put the testnet copy back before you run the scripts tests:
```
cd C:\Users\Frank\Desktop\arc-arena
$env:NEXT_PUBLIC_NETWORK = 'testnet'; node scripts/sync-web-deployment.mjs
```

### Step 6: watch the first rounds
Watch the log. Each price log entry (`data/price-log-mainnet.jsonl` on the server) lists each exchange's trade count and price. If
anything looks wrong, pause the market from the owner wallet: `setMarketPaused(13, true)`. That spends a little USDC (gas). It stops
new calls, and calls already made are kept. `docs/RUNBOOK.md` says how to send it.

## Publishing the testnet contracts' source (6 still to verify)

Six testnet (rehearsal) contracts are not yet verified on the testnet explorer. They are most likely the six built from older source:
the arena, the three USD relays and the two RatioGuards. The script checks them against the commits they were built from. It needs
no keys and spends nothing.

**Make the PC quiet first.** The script compiles the contracts three times (today's source and two old commits), and that needs a lot
of memory. Close the browser, any `npm run dev`, and other heavy programs. Then, on your PC:
```
cd C:\Users\Frank\Desktop\arc-arena
node scripts/verify-source.mjs --set rehearsal
```
Each contract gets one line: verified, already verified, or NOT verified, with its explorer link and the source used. It is safe to run
again: contracts that are already verified are skipped. If the explorer is slow, the script tries 4 times, then reports the contract as
NOT verified. Just run it again later.

## Open risks

- **The runner picks the price inside the band.** The relay takes any price within 2.5% of Chainlink's. The multi-exchange rule
  makes an honest price robust, but it cannot stop a dishonest or hacked runner. The trades behind each price are kept in our own
  log, not published yet. The site's "Where the prices come from" text says so, and must stay true.
- **The owner key is in a plain `.env` file on the PC.** Anyone who gets that file controls the arena and every relay. Move ownership
  to a hardware wallet (`docs/RUNBOOK.md`, section 1).
- **Very few real players.** A round with calls on one side only is refunded, and the runner pushes no price for it. So the price
  rule has hardly been tested with real money yet.
- **HYPE is thin on Bitfinex.** The site's live HYPE price and chart come from Bitfinex only (display, not the round's price), so the
  card may often show "…" for HYPE.

### Review of the SOL/HYPE price rule (6 Dec 2026)

A read-only review of `runner/multiMedian.mjs`, `runner/exchanges.mjs` and `runner/exchangePrices.mjs` found nothing that crashes the
runner or pushes a price twice or for the wrong round, and every failure ends in a refund. These six findings came out of it.

1. **FIXED in `92d4a54`: with only 2 exchanges left, one bad exchange could move the price about 37 bps.** Their price is the
   point halfway between them, and they could be 75 bps apart; 2 trades on a thin exchange were enough to set its vote.
   Fix: with 2 exchanges left they must agree within 25 bps (one bad exchange moves the price at most about 12 bps), and every
   exchange needs at least 5 trades. The gap log (1954 samples, 3 to 6 Dec) replayed: 3.9% of samples refunded before, 4.3% with the
   25 bps limit, 4.9% with 5 trades, **5.4% with both** (kept: the limit was 10%). The typical, 95% and 99% gap to Chainlink did not change.
2. **OPEN: trade caps on Kraken and Coinbase, and Bitstamp always "complete".** A capped exchange is left out (it never changes the
   median), but some are left out when they should not be, so more refunds and more rounds with only 2 exchanges. Kraken is marked
   capped when 1,000 trades exist from the window start up to the moment of asking, even if they already cover the whole window.
   Coinbase gives its newest 1,000 trades, which may not reach back to the window start when SOL is busy, and `body.length < 1000`
   counts as complete although its real limit was never checked live. Bitstamp is always treated as complete.
   Smallest fix: pass `toSec` to `parse` and mark Kraken complete when `rows.length < 1000` or its last trade is at or after `toSec`;
   mark Coinbase complete only when its oldest trade is before the window start (or page back with its `after` cursor); give
   Bitstamp the same "oldest trade before the window start" test.
3. **FIXED in `92d4a54`: the 20% jump check could refuse every SOL/HYPE round until a restart.** It remembered the last price
   handed out, possibly days old (a one-sided round gets no push), and only updated it when a price passed.
   Fix: no jump check on the multi-exchange legs or on the SOL/HYPE ratio; the relay's Chainlink band (250 bps) already bounds the
   price. ETH/BTC and the Up or Down markets keep theirs.
4. **FIXED in `92d4a54`: SOL/HYPE retries could put Bitfinex over its limit and refund the BTC, ETH and SOL markets.**
   Fix: each exchange's answer for a closed window is remembered, so a retry asks only the exchanges that failed; SOL/HYPE is tried
   at most once every 30 s; and one Bitfinex budget per runner process (`runner/bitfinexBudget.mjs`, shared by the price module and the
   guide) lets SOL/HYPE ask Bitfinex at most 2 times a minute, only while the runner sent fewer than 4 Bitfinex requests in the last
   minute, and never for 2 minutes after any "rate limited" answer. Without Bitfinex it is priced from the other three, or asks again.
   Two things to know: the budget cannot see the other processes on the server (the liquidity probe and the gap loggers also ask
   Bitfinex), so stop those before going live; and with 30 s between tries the end price (readable 55 s before the end, sent no later
   than 20 s before it) gets about one try.
5. **FIXED in `92d4a54`: the two SOL/HYPE coins were read one after the other.** Up to 24 s of waiting held up the other markets,
   and the start check counted the first coin's lookup time as chain lag, so the first start try was nearly always refused.
   Fix: SOL/HYPE reads both coins at once. ETH/BTC keeps one after the other, exactly as before.
6. **OPEN: two small ones (refunds, not wrong prices).**
   - The multi-exchange path checks only the server's own clock, not an exchange's. A fast clock can read an end window before it is
     over (real trades, but fewer); a slow one causes refunds. Smallest fix: also require the chain's time to be past
     `toSec + settleSec` (the runner reads the chain time anyway).
   - Bitstamp's "not listed" test is too broad: any 404, or an error page containing "invalid" or "not found", counts as not listed.
     The round then refunds at once instead of asking again, and no failing-exchange alert is sent. Smallest fix: treat only HTTP 404
     or Bitstamp's own error format as not listed.

## What was built (for reference)

| Step | Commit | What |
|---|---|---|
| Probe | `b39165d` | `scripts/liquidity-probe.mjs` + `deploy/liquidity-probe.service`: SOL and HYPE trades per window on four exchanges. Read only. |
| 2 | `73aa721` | `runner/exchanges.mjs`: the four exchanges' public trade readers. |
| 3 | `2624e47` | `runner/multiMedian.mjs`: the price rule above, pure code. |
| 4 | `da0c0e7` | Wired into `runner/exchangePrices.mjs` and `runner/plan.mjs` behind `RATIO_LEG_RULES`. |
| 6 | `46f0a89` | `SOL/HYPE` in `runner/pairs.mjs`; `PLANNED_COINS` and `PLANNED_RATIO` in `scripts/markets.mjs`. |
| 7 | `618338e` | `scripts/deploy-ratio-mainnet.mjs --pair ethbtc\|solhype`. |
| 8 | `3ac839f` | Website: the SOL vs HYPE card, HYPE live price and candles. |
| 9 | `5a23074` | Agents: HYPE candles, so they can pick on SOL vs HYPE. |
| Scoring | `a20d273` | The agents' SOL/HYPE picks are scored with the same rule; no result when it refuses. |
| 10 | `8beb3eb` | Phone alerts (`runner/alerts.mjs`). |
| Gap | `4fc2e40` | `scripts/ratio-gap.mjs --pair solhype` + `deploy/ratio-gap-solhype.service`. |
| Rule | `744ad37` | Outlier limit 75 bps (was 50); band stays 250 bps. |
| F | `05bdcbd` | **Rule switched on** for SOL/HYPE; site wording names the four exchanges and both refund reasons. |
| Review | `92d4a54` | Review fixes 1, 3, 4, 5 (see Open risks): 25 bps with 2 exchanges, 5 trades, no jump check, remembered answers, 30 s retries, Bitfinex budget, both coins at once. |

HYPE and SOL/HYPE are still not in `COINS`, `RATIO_PAIRS` or `RATIO_MARKETS` (`scripts/markets.mjs`). That is on purpose:
`scripts/deploy-ratio-mainnet.mjs` reads the planned tables directly, so the other deploy scripts are unchanged.

## Checks to run after any code change (on your PC)

```
node --test runner/*.test.mjs
node --test agents/agents.test.mjs agents/ai.test.mjs
npm run test:scripts
cd web; npm test; npx eslint .; npx tsc --noEmit
```
`npm run test:scripts` checks that `web/lib/deployment.generated.json` is the testnet copy. After a mainnet build, put it back first
(the `sync-web-deployment.mjs` command in step 5). Never commit that file.
