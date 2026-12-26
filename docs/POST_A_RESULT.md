# Post a result

For markets marked "needs me". This is a plan: on mainnet there is no market contract yet, so there is nothing to post today.

## The facts

- Only one wallet can post the result of a market: its **resolver**, chosen when the market is made. It cannot be changed later.
- You can post from the **result time** until the **deadline**. That is at least 7 days.
- After you post, anyone who called has **24 hours to challenge**.
- **You cannot change a posted result.** If it was wrong and somebody challenges it, the owner wallet can correct it within 3 days.
- If you post nothing by the deadline, everyone gets their full stake back. When in doubt, do not post.

## The simplest safe way, also from a phone

Set up once, before the first market:

1. Make a **new wallet** in a wallet app on your phone. Use it for posting results and nothing else.
2. Put a little USDC in it for fees, about 1 USDC. Never more.
3. Tell Claude its **address** (starts with 0x). Never its recovery phrase or private key: nobody ever needs those.
4. New "needs me" markets are then made with that address as the resolver.

Do not put the owner wallet or the desk's wallet on your phone. If the phone is lost, a thief can post a wrong result, but cannot take
players' money. You would then correct it from the owner wallet, after a challenge.

Each time:

1. Open the market page and read the exact rule. Open its source from there.
2. Save a dated copy of the source: go to web.archive.org/save and paste the link. If the page does not work there, take a screenshot that shows the
   date and time, and put it on a public page. For "this or that", save both sides in the same minute.
3. In the wallet app, open its browser and go to the market contract on **explorer.arc.io**. Take the link from our site, not from a message.
4. Open Contract, then Write, and connect the posting wallet.
5. Choose **postResult** and fill in:
   - `marketId`: the number at the end of the market page's address
   - `yes`: `true` for YES or the first name, `false` for NO or the second name
   - `evidence`: the https link to your dated copy
6. Read the three lines again, then confirm in the wallet.
7. Open the market page. It must show your result and "24 hours to challenge".

If the wallet asks for a USDC permission or wants to send USDC to somebody, stop. Posting a result needs neither.

## Variational (VAR) at $1 billion: how to read it

The market `variational-fdv`. Read it on **21 January 2027 after 21:05 UTC**, and at the latest one week later: the two providers keep old blocks
for weeks, not for ever. It needs the computer. It only reads: no key, no wallet, no fee.

1. **Find the VAR token address** on Variational's own page, docs.variational.io/token/usdvar, and on its X account, @variational_io. Both must show the
   same address on **Arc**. Never take it from Uniswap, a search, a message or a reply: anyone can make a false token called VAR. If VAR has not launched, there
   is no result: post nothing.
2. In the project folder run this, with the real address:

   ```
   node scripts/read-pool-price.mjs --token 0x... --end 2027-01-21T21:00Z
   ```

   It asks two Arc providers, Circle and QuickNode, each by itself. For each one it:
   - finds the last block at or before every full minute from 20:00 to 21:00 UTC, both included: 61 blocks
   - finds every Uniswap v3 and v4 pool of VAR with USDC, and how much USDC each one held at 20:00 UTC. In v4, USDC can be the coin of the chain
     or its ERC-20 address, and both count
   - leaves out every pool with a hook or a fee above 1%
   - takes the pool with the most USDC, at least $250,000, and asks Uniswap's own quoter at each of the 61 blocks: could $10,000 of VAR be bought
     there, and $10,000 sold, each at an average price within 5% of the pool's price, fee included? If not at even one of them, the pool does not count and
     the next one is tried
   - takes the average of the 61 prices of the first pool that counts
3. **Look at the last lines.**
   - "Both providers agree" must be there. If it says **STOP**, post nothing and run it again later.
   - "NO RESULT": no pool that counts held $250,000 of USDC at 20:00 UTC. Post nothing. After the deadline everyone gets their full stake back.
   - In the list of pools, one says **USED**. The others say why they do not count, or that they hold too little USDC.
   - Otherwise: an average of **$1.00 or more is YES**, lower is NO. The supply is always 1 billion, also after tokens are burned.
4. **Compare by eye** with the page of the pool marked USED on app.uniswap.org. If the price there was very different in that hour, do not post.
5. **Save the evidence:** put the whole text the command printed on a public page, with the date and the token address. That link is the `evidence`.
6. Post it as above, before **4 February 2027, 21:00 UTC**.

If it stops because it takes too long to find the pools, add `--first-block` with a block from just before the token was made.

## From the computer (testnet, today)

Markets made by the desk have the desk's wallet as resolver, so only the computer with the desk can post them. For the first test markets:

```
node scripts/deploy-events-testnet.mjs --post <market key> yes --evidence <link>
node scripts/deploy-events-testnet.mjs --post <market key> yes --evidence <link> --send
```

The first line only shows what would happen. The second one posts it.

## A challenge

Only the **owner wallet** can decide, within **3 days** of the challenge. Read the rule and the source again, then use
`ruleOnChallenge` with the right answer and a link. If nobody decides in 3 days, everyone gets their full stake back.

## Reminders on your phone (plan, not built)

| When | Message |
|---|---|
| 1 day before the result time | Tomorrow a result is due |
| At the result time | The result is due, with the link to the source |
| Every day until it is posted | Still waiting, with the days left |
| 24 hours before the deadline | URGENT: post it, or everyone gets their stake back |

For a challenge: at once, then every day, and an urgent one 24 hours before the 3 days end. The messages go through the phone alerts
the desk already uses. A message never holds a key and a reply can never post a result.

## What the desk still needs

1. The reminders above. Today it only says that a result is due, or more than a day late.
2. For US inflation, US unemployment, the Fed rate and the Bank of England: a second source whose terms allow programs. Until then these need
   you. Films, football and closing prices of shares always need you: their free sources do not allow programs.
3. A `--post` command for any market, showing the rule and asking twice.
4. A dated copy of the source at the result time, both sides in the same minute.
5. A reader for "ETH or SOL": Chainlink's prices on Arc and on Ethereum at the start and the end of the week.
6. Deadlines of at least 7 days, the two names of a "this or that" market, and the United Kingdom, in the markets it makes.
7. A setting for your phone wallet as the resolver of "needs me" markets.
8. Coin markets for HYPE, XRP and PAXG, on Chainlink's own feeds.
9. A reader for "Gold or Silver" and "Silver at $X": Chainlink's XAU/USD and XAG/USD on Polygon at the exact times, compared with Ethereum.
10. The currency markets, on Chainlink's EUR/USD, GBP/USD and JPY/USD on Arc: approve the three feeds, open the market on the start day with the
    price of that moment as the target and a price age limit of 25 hours, write the starting price into the question, and choose the starting odds
    from the real market price, because the feed can be a day and up to 0.5% behind. For the yen, YES is the yen.
