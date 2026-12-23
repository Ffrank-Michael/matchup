# Real-world markets on Arc: the plan

Status, 23 Dec 2026: **contract, tests and scripts only, on branch `real-world`.** Nothing is deployed, no USDC was used, and
PredictionArena, the live runner and the live site were not changed. The contract has **not** had an outside audit.

Topics: Crypto, AI, Economy and markets, News. YES or NO questions only.

| File | What it is |
|---|---|
| `contracts/EventMarket.sol` | The market, the vault, the results and the claims |
| `contracts/LmsrMath.sol` | The pricing maths (uses Solady 0.1.26, a widely used maths library) |
| `contracts/test/EventMarket*.t.sol`, `LmsrMath.t.sol` | The tests |
| `scripts/event-ideas.mjs` | Lists 20 market ideas from Polymarket. Read only |
| `scripts/simulate-vault.mjs` | Simulates what the vault might earn or lose. Read only |

---

## 1. How it works

**The vault.** We put USDC in the contract. For each market we choose the starting YES probability (5% to 95%) and the most the
vault can lose. That full amount is set aside when the market is created, or the market cannot be created.

**Calling.** A player calls YES or NO with at least 0.50 USDC. They buy shares, and a share of the right side pays 1 USDC. Every
call pushes the price of its side up, so the next call on that side gets a little less. The player sees the exact payout first,
and the call fails if the price moved past the limit they accepted. Later calls never change an earlier player's payout. If a
challenge bond is lost, winners get a little extra on top.

- One wallet can call only one side of a market, up to the market's wallet limit.
- No price goes above 99%. A call that would push it there is refused.
- Calls cannot be sold or taken back before the result.
- The fee is 2% of the profit, taken when a winner claims. There is no fee on a loss or a refund.

**The end of calls.** Calls stop at the lock time, at least 1 hour before the result can be known.

**The result, type A: a Chainlink price on Arc.** The price in force at a fixed time decides: the last update at or before it.
At or above the target is YES. Anyone can settle it, and the contract checks they used the right update.

**The result, type B: a resolver.**
1. The resolver wallet posts YES or NO with a link to the evidence.
2. For 24 hours any player in that market can challenge, with a small bond (0.50 to 10 USDC, fixed per market).
3. No challenge: the result is final.
4. Challenge: the owner decides, with a link. If the owner changes the result, the bond goes back. If the owner confirms it, the
   bond is shared among the winners. The vault never gets a bond.
5. If the owner does nothing for 72 hours, everyone gets their exact stake back, and the challenger gets the bond back.

**Refunds.** Everyone gets their exact stake back if the owner cancels (only possible before the lock time), or if there is no
result by the deadline (1 to 30 days after the result time). A type B result only has to be *posted* by the deadline; its
challenge days can run past it.

**Claims never expire.** The owner can withdraw only vault money that backs no open market and no unclaimed payout.

### Choices the request left open

- **Cancelling stops at the lock time.** Otherwise the owner could see the result coming and cancel every market the vault loses.
- **A lost bond goes to the winners**, because the owner must never earn from a player's bond.
- **The resolver and the owner must be different wallets**, and neither can call. This stops mistakes, not a person with a
  second wallet.
- **Only questions with a fixed result time fit.** "Will X happen by 31 January?" can be decided any day, so calls cannot be
  stopped in time. The ideas script leaves these out. If news breaks early, the owner can cancel before the lock time.

---

## 2. Who could cheat, and how

| Who | How | What stops it today | What is left |
|---|---|---|---|
| **We, the owner and resolver** | Post a false result and confirm it against a challenge. The losing side's stakes then go to our vault | Evidence links are public and on-chain; 24-hour challenge | **The contract cannot stop this.** The owner can never withdraw player money directly, but on type B the final decision is the owner's. The real fix is an independent judge (section 5) |
| **We, the owner and resolver** | Post no result, or ignore a challenge, so a market we would lose is refunded | Nobody loses their stake; cancelling stops at the lock time | Winners lose their profit. Players must be told |
| **Well-informed players** | Call when our odds are wrong, for example by comparing with Polymarket | The loss limit, the wallet limit, prices that move with every call | The vault pays for wrong odds. This is a cost, not a bug |
| **Insiders** | Call when they already know the result | Lock time at least 1 hour before the result | Leaks before that. Up to the loss limit per market |
| **One person, many wallets** | Pass the wallet limit, or call both sides | The loss limit holds for any number of wallets | The wallet limit is only a speed bump |
| **A losing player** | Challenge a correct result to delay it | Bond; only one challenge; the owner has 72 hours | If the owner misses the 72 hours, the loser gets a refund. Someone must be watching |
| **Someone who can move a source** | Edit a web page, or push a thin coin's price at the fixed time | Official sources; Chainlink combines many exchanges | Leaderboards run by one company are the weakest source. Keep limits small |
| **A thief with our keys** | Owner key: rule falsely, take free vault money. Resolver key: post a false result | Separate wallets; the challenge window covers a stolen resolver key | Keep the owner key on a hardware wallet (`docs/RUNBOOK.md`) |

Chainlink's price can differ from an exchange's: it updates after a move of 0.1% (BTC) or 0.5% (the other coins), or after 24
hours. If the price is too old at the fixed time, the market is refunded.

---

## 3. What players must be told

Before the first call, on the call panel or one tap away:

1. You are calling against **Matchup's own vault**, not other players. When you lose, your stake goes to the vault.
2. A call is final. You cannot sell or take it back before the result.
3. You can lose your whole stake.
4. The exact payout if you are right, after the 2% fee on profit.
5. The exact rule for YES, the one source, the lock time, the result time and the deadline.
6. **Type B: Matchup's resolver posts the result and Matchup's owner decides challenges.** You can challenge for 24 hours. The
   bond is lost to the winners if the result is confirmed.
7. If there is no result in time, or a challenge is not decided in 72 hours, you get your stake back but no profit.
8. Type A: the Chainlink price on Arc decides, and it can differ from the price on an exchange.
9. The starting odds are our estimate, not a fact.
10. The contract is new and has had no outside audit.

Words: call, position, payout. Never "bet".

**Legal check first.** Real-money markets on elections, economic data and news are restricted or need a licence in many
countries, and here Matchup itself is the other side of every call. Get proper legal advice before real USDC is involved.

---

## 4. What the vault might earn or lose

`node scripts/simulate-vault.mjs`: 1,000 markets, 12 visitors each, wallet limit 10 USDC. **These numbers follow from guesses
about players; they are not a forecast.** "Casual" players in it often call on weak opinions, and that is where the profit comes
from. The range shows where 90% of 200 repeats landed.

| Loss limit | Players | Average per market (range) | Worst market | Lowest running total |
|---|---|---|---|---|
| $5 | casual only | +$0.90 (+$0.67 to +$0.94) | -$4.58 | -$1.50 |
| $5 | 25% know more than our odds | +$0.51 (+$0.46 to +$0.72) | -$4.73 | $0.00 |
| $5 | 50% know more | +$0.40 (+$0.27 to +$0.49) | -$4.61 | -$1.48 |
| $5 | all know more | -$0.13 (-$0.13 to -$0.04) | -$3.52 | -$125.20 |
| $5 | 25% know more, 10% know the result | +$0.33 (+$0.12 to +$0.39) | -$4.81 | -$12.69 |
| $20 | casual only | +$0.70 (+$0.39 to +$1.01) | -$16.67 | -$15.79 |
| $20 | 25% know more | +$0.23 (+$0.07 to +$0.66) | -$16.33 | -$78.31 |
| $20 | 50% know more | +$0.05 (-$0.12 to +$0.35) | -$15.04 | -$59.18 |
| $20 | all know more | -$0.18 (-$0.55 to -$0.18) | -$12.00 | -$213.90 |
| $20 | 25% know more, 10% know the result | -$0.73 (-$1.06 to -$0.47) | -$18.83 | -$731.16 |

How far the first call moves a 50% price:

| Loss limit | $1 call | $5 call | $10 call |
|---|---|---|---|
| $5 | to 56.5% | to 75.0% | to 87.5% |
| $20 | to 51.7% | to 58.0% | to 64.6% |

**What this means.** With a $5 limit one $5 call moves the price by 25 points, which feels unfair to the next player. $20 is much
smoother, but it loses money sooner when some players already know the result. Suggested start: $20 limit, wallet limit $5, few
markets, and a lock time well before the result (the day before, for scheduled news).

---

## 5. Steps to testnet

Each step waits for your approval.

1. **Read and approve** this plan and the open decisions below.
2. **Outside review of the contract**, at least one independent read of `EventMarket.sol` and `LmsrMath.sol`.
3. **Two new testnet wallets**: owner and resolver, not the ones the live site uses.
4. **A deploy script** (dry run by default, like `scripts/deploy.mjs`), then deploy to Arc testnet and verify the source.
5. **Four test markets**, one per topic, with a $20 limit: one type A and three type B. Type A on testnet needs the test price
   feed, because the Chainlink feeds used here are on Arc mainnet.
6. **Go through every ending once**: YES, NO, cancelled, no result, challenge confirmed, challenge changed, owner silent.
7. **A test page** on its own address, not the live site: question, rule, source, exact payout, the text from section 3.
8. **Two weeks of testnet use**, with a phone alert for "result due" and "challenge opened".
9. Only then talk about mainnet: outside audit, legal advice, hardware wallet for the owner.

### Rule: no real USDC on type B until independent judges replace the owner ruling

Today the owner decides challenges and also owns the vault, so the owner can gain from a false ruling. **Type B markets must not use
real USDC until this is changed.** Type A does not have this problem: the contract reads the price itself.

**Simplest design (a proposal, not built):**

1. Each type B market gets a **judge address**, fixed when it is created and shown to players. It must differ from the owner and
   the resolver, and it cannot call in that market.
2. Only the judge can rule on a challenge. The owner loses that power completely.
3. The judge address is a **2-of-3 shared wallet** held by three named people who have no share in the vault, no family or work tie to
   Matchup, and do not play. Two of them must agree. Whether a trusted shared-wallet contract (such as Safe) exists on Arc must be
   checked first.
4. They are paid the same small amount for every ruling, whatever they decide, and publish their reason with the evidence link.
5. The rest stays: 24 hours to challenge, 72 hours to rule, and exact refunds if the judges stay silent.

In the contract this is small: one new address in the market's terms, and one changed check in `ruleOnChallenge`. It still needs new
tests and the outside audit.

**What it does not fix:** a false result that nobody challenges within 24 hours still becomes final. So every posted result must be
announced to the players of that market. Later, a posted result could also need one judge's approval.

### Decisions for you

- **Who are the three judges?** See the rule above.
- **Loss limit and wallet limit** for the first markets.
- **Elections**: allowed as a topic or not? They carry the most legal risk.
