# Add a market

Every Real World and Local market is one block in one file: `web/lib/market-list.ts`. Nothing else has to change.

## What to tell Claude

Copy this and fill it in. If you do not know a line, write "find out".

```
Tab: Real World or Local (and the country)
Topic: AI, Music, Football, Film, Internet, Economy, Election, Crypto, Metals, Currencies or Stocks
Question: one short question with exactly two answers
This or that: the two names (or: YES and NO)
When: the day it happens
Source: the web page that decides
```

Local has three countries only: Nigeria, the United States and the United Kingdom.

Example: "Real World, Football. Does Arsenal win against Chelsea on 20 February? Source: premierleague.com."

## Is it a good market?

Check these four before anything else. If one is "no", choose another question or a closer pair.

1. **People already argue about it.**
2. **It is close.** Look at today's numbers and the last weeks. If one side is far ahead, find a closer pair or level.
3. **One public page shows the result at a clear time.**
4. **Nobody can easily fake it or know it early.**

**If two trusted sources disagree on the likely winner, do not open the market.**

## What must be true

1. **Two answers only.** For "this or that", the first name is YES in the contract and the second is NO, unless `yes: 1` is set (Dollar or Yen).
2. **One public source**, with an https link that anybody can open.
3. **An exact time to read it.** For a number that changes, a dated copy of the page is saved then, for both sides in the same minute.
4. **A tie rule** when a tie can happen. Every "this or that" market needs one.
5. **What happens when something goes wrong:** the page is down, a match is moved, the source closes. With only one source, the rule says: only
   this page counts, read at this exact time, a dated copy is saved, and everyone gets their stake back if it cannot be read by the deadline.
6. **Calls close at least 1 hour before anybody can know the answer:** before kick-off, before voting starts, before a ceremony, before a number comes out.
7. **A deadline 7 to 30 days after the result time.** No result by then: everyone gets their full stake back.
8. **"automatic" or "needs me".** Automatic only when a program can read two public sources by itself, and the terms of both allow it.
9. Never about anyone's private life, health, family or death. No logos and no real faces. No claim that a person, club or company supports Matchup.

## What Claude checks

By hand, before writing the block: every date, name, nominee, fixture and source on an official or original page. What cannot be
confirmed is left out. The line `checked` says what was looked up and where, and `lastChecked` says on which day.

**A check is good for 14 days.** After that `npm test` prints a warning with the market's name, and nothing fails. **A market must be
checked again before it can take real money:** open its source, confirm the date and the source, then change `lastChecked`. The coins and
the gold token share one date, `COINS_CHECKED`.

By itself, with `npm test` in the `web` folder. The test fails when a market has:

- no source, or no https link
- no closing time, no result time, no deadline or no `lastChecked`
- two names but no tie rule
- calls that close too late, or a deadline that is too soon or too far away
- a title longer than 56 characters (two lines), or a rule too long for the contract (1,000 bytes)
- a word the site does not use

## When a market is over

It leaves the site by itself at its closing time. `npm test` then prints a warning with its name, and nothing
fails: delete its block from the list when you have time.

## The warning

`npm run dev` and `npm run build` print a short warning when fewer than 8 Real World or 4 Local markets are left. It never stops the
site from being built. To look yourself, in the `web` folder:

```
npm run check-markets
npm run check-markets -- --table
```

These never run out. They are at the bottom of the same file:

- Bitcoin, Ethereum, Solana, HYPE, XRP and the gold token PAXG (`COINS`) always ask about the next Tuesday, with a target from the live Chainlink price.
- The weekly crypto markets (`WEEKLY`) always ask about the next full week, Monday to Sunday (UTC). Calls close on the Sunday before, at
  22:00 UTC. Look now and then if each pair is still close.
- The metal markets (`METALS`) always ask about the next days when metal markets are open, at 17:00 UTC. "Gold or Silver" goes from the first
  to the last open day of a week, usually Monday to Friday; calls close two hours before it starts. "Silver at $X" asks about the next
  Tuesday, and calls close a day before. Weekends and public holidays in the United States and England are left out, and so are the days
  around Christmas, New Year and Thanksgiving (`openDay` in `web/lib/previews.ts`). Both use Chainlink's prices on Polygon: there is
  no silver on Arc.
- The currency markets (`CURRENCIES`) use the same days as "Gold or Silver". The starting price is Chainlink's price on Arc when the market
  opens, and it is the contract's one target price. At or above it is YES, so YES is the currency the feed gives the price of (euro,
  pound, yen), and it also wins when both prices are equal. The feeds write once a day or after a move of 0.3% to 0.5%, so the deciding
  price can be a day old: calls close 26 hours before the end.
- The share market (`STOCKS`), "Amazon or Netflix", uses the same days as "Gold or Silver", from closing price to closing price.

"S&P 500", "Nasdaq 100" and Anthropic have a fixed day and target, because no source lets a program read their price for free. When one is over, write a new
one with the last close as its target. The index numbers themselves need their owners' permission, so the funds SPY and QQQ are asked about.

## Football

At most 12 markets, at most 4 of them single matches, league matches only. When two clubs are far apart in the table, ask who takes more points in a month.

## The two cards on the home page

`HOME_FIRST` in the same file names the first turns, and `HOME_LAST` the ones that come near the end. All other markets follow by themselves: about one card in six is Local, football is in
at most one turn in five (the football left over is only in its list), and the same topic is never side by side or in the next turn. Two markets
about a price (a coin, a metal, a currency or a share) are never side by side.
