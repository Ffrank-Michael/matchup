# Emergency page

Read this when an alert came that you did not cause, or you think a key, the server, the site or an account is in someone else's
hands. Everything here can be done from your phone. Save this page offline on your phone now, not on the day.

**Good to know, so you can stay calm:** nobody can take players' money straight out of the contract, not even with the owner key.
The danger is that someone sends false prices and so wins rounds. A round without a price gives everyone their money back.
**So in every emergency: stopping prices is safe.** Never type your secret words or a key into any site, chat or form to "fix" this.

## Which emergency is it?

| What happened | Do this, in this order |
|---|---|
| **Owner key** (an alert says owner or price sender changed, or fees withdrawn, and it was not you) | **B** (move the owner), then **C** (price senders), then **A** (pause). They can undo A and C while they hold the key, so B is the real cure. |
| **Runner key**, or a pushed price looks wrong | **C**, then **A** if it takes you more than a few minutes. Then **D**. |
| **Server** (someone got in, or you lost it) | **D** (stop it), then **C**. The runner key was on it, so treat that key as stolen. |
| **Site** (it looks different, or asks for secret words or odd approvals) | **E**, then **A**. |
| **An account** (GitHub, Vercel, Circle, Upstash, Google, domain) | **F**. |

## Before you tap anything

- Open the contract from **your saved link** below, in the browser inside your wallet app (or connect the wallet to the explorer).
- The wallet must be the **owner** wallet, on **Arc** (chain 5042), with about 1 USDC for fees.
- Each step is: **Contract** > **Write contract** > connect > fill in > **Write** > confirm in the wallet. Check the contract address
  and the function name in the wallet before you confirm.

| Contract | Open `https://explorer.arc.io/address/` + |
|---|---|
| **Arena** (all markets, 0 to 13) | `0xaebac196c76a2c9338a30aef663e4799ffa0d364` |
| BTC relay | `0x15dbb61c92fd8c301a19b769d984491731afab60` |
| ETH relay | `0xdbb8d2106f1e45aa5287b666a4c8841bead356c0` |
| SOL relay | `0x5f6952050147e922c7aa1264896aa62bafbc5462` |
| ETH vs BTC relay | `0xcfa995124bad86aCd262518EE292De25E49A5A61` |
| SOL vs HYPE relay | `0xE5f52107edd032ff42869465bDCD80821c5D30fE` |

## A. Pause every market (14 taps, on the arena)

`setMarketPaused`, once for each market: `marketId` = **0**, then 1, 2, 3 ... up to **13**. `paused` = **true** every time.

This stops new calls. Calls already made still finish or refund, and people can still claim. To open again: the same with `false`.
Short of time? Do the 5-minute markets first: 0, 1, 2.

## B. Move the owner to a safe wallet (two steps, on all 6 contracts)

You need a **new** wallet, made on a clean phone.

1. From the present owner wallet, on the arena and each of the 5 relays: `transferOwnership`, `newOwner` = the new wallet's address.
2. From the **new** wallet, on each of the 6: `acceptOwnership`. Only now does the old key lose its power.

Do both steps on one contract, then the next. Start with the relays: they decide the prices.
- `pendingOwner` shows a stranger? Your `transferOwnership` replaces it, as long as they have not accepted yet.
- `owner` already shows a stranger? Then that contract is lost and nobody can bring it back. Do **E** so nobody makes new calls,
  tell the players not to call, and that they can still claim. Get help.

## C. Replace every price sender (5 taps, one on each relay)

`setPusher`, `newPusher` = the address of a new runner wallet. **No new runner wallet yet? Use your own owner wallet's address.**
Nobody sends prices then, and every round gives the money back until you put a new runner in.

This cuts the old key off at once.

## D. The server

1. Oracle Cloud (phone browser) > Compute > Instances > the server > **Stop**. Rounds refund while it is off.
2. Do **C**: the runner key was on the server.
3. Change what else was on it: the Gemini key, the Upstash token, the phone-alert topic, the testnet Circle keys. Remove the
   server's deploy key: GitHub > the repository > Settings > Deploy keys.
4. Build a **new** server later (docs/RUNBOOK.md). Do not start the old one again.

## E. The site

1. Vercel (phone browser) > the project > Deployments > the last good one > **Instant Rollback**. If you do not know which one is
   good: Settings > **Pause project**.
2. Do **F** for Vercel and GitHub. Look at the newest commits and at the environment variables for things you did not do.
3. Tell players: do not sign anything on the site, and remove the USDC permission. A false site could ask people for permission
   for **another** contract, so they should remove any permission they do not know.
4. Is the web address itself pointing somewhere else? Log in at the domain company, change the password, put the DNS back.

## F. An account

Change the password, sign out all other devices, turn on two-step login, delete keys you do not know. Then:

| Account | Also |
|---|---|
| GitHub | Look at the last commits, Settings > Deploy keys, and Actions secrets. Then check Vercel: a push can change the site. |
| Vercel | Do **E**. Make new `CIRCLE_API_KEY` and Upstash tokens: they could be read there. |
| Circle | Make a new API key, put it in Vercel, delete the old one. Players approve every payment themselves in Circle's window. |
| Upstash | New token, in Vercel and on the server. It holds only the agents' calls and the visit counts, no money. |
| Google Cloud | Check the sign-in addresses of the OAuth client: only `https://www.playmatchup.xyz` and your own. |

## Afterwards

Check that all is right: each relay's `pusher` and `owner`, and the arena's `owner`, under **Read contract**. Then tell the watchdog the
new addresses: GitHub > Settings > Secrets and variables > Actions > **Variables** > `EXPECTED_OWNER`, `EXPECTED_PUSHER`.

---

## The same from the PC, and the rehearsal

These send **nothing** and need no key. They ask the real chain if each step would work, and print it as phone steps:

```
node scripts/emergency.mjs status
node scripts/emergency.mjs pause
node scripts/emergency.mjs pusher 0xNEW_RUNNER_ADDRESS
node scripts/emergency.mjs owner 0xNEW_OWNER_ADDRESS
```

Good: the last line says `All 14 steps would work. Nothing was sent.` Run `pause` once a month as a fire drill.

While the owner key is still in the PC's `.env`, the same command with `--i-understand-this-spends-real-usdc` after it sends all the
steps for you in about a minute. Once the owner is on your phone it cannot, and says so: use the taps above.

**Explorer down?** The dry run prints each step's "raw data". Some wallets can send that: send 0 USDC to the contract's address with
it in the "hex data" field. Test this once with your own wallet before you count on it.
