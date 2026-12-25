// Looks at the list of Real World and Local markets (lib/market-list.ts) and says when it runs low or something is wrong. Runs by
// itself before `npm run dev` and `npm run build`. It only warns: it never stops the site from being built.
//   npm run check-markets             the warnings
//   npm run check-markets -- --table  every market with its times (UTC), who settles it and its source
try {
  const { COINS, CURRENCIES, MARKET_LIST, METALS, STOCKS, WEEKLY } = await import("../lib/market-list.ts");
  const { openDays, nextWeek } = await import("../lib/previews.ts");
  const { at, expiredWarnings, lowWarnings, marketsLeft, problemsIn } = await import("../lib/market-check.ts");
  const now = Date.now() / 1000;
  const left = marketsLeft(now);
  const weekly = [...WEEKLY.map((w) => w.make(nextWeek(now), null)), ...METALS.map((m) => m.make(openDays(now), null)), ...CURRENCIES.map((c) => c.make(openDays(now))), ...STOCKS.map((s) => s.make(openDays(now)))];
  const rolling = COINS.length + weekly.length;
  console.log(`Markets that can still open: ${left["real-world"] + rolling} Real World (${rolling} of them coins, metals, currencies, shares and weekly ones, which never end), ${left.local} Local.`);
  for (const w of [...lowWarnings(now, rolling), ...expiredWarnings(now), ...[...MARKET_LIST, ...weekly].flatMap((m) => problemsIn(m, now))]) console.log(`WARNING: ${w}`);
  // when will it run low?
  const day = [...MARKET_LIST].map((m) => at(m.closes)).sort((a, b) => a - b).find((t) => t > now && lowWarnings(t, rolling).length);
  if (day && !lowWarnings(now, rolling).length) console.log(`The list runs low on ${new Date(day * 1000).toISOString().slice(0, 10)}. How to add one: docs/ADD_A_MARKET.md`);
  if (process.argv.includes("--table")) {
    const t = (s) => s.replace("T", " ").replace("Z", "");
    console.log("\n| Market | Closes (UTC) | Read at (UTC) | Refund after (UTC) | Settled | Source |\n|---|---|---|---|---|---|");
    for (const m of [...MARKET_LIST, ...weekly].sort((a, b) => at(a.result) - at(b.result))) console.log(`| ${m.title} | ${t(m.closes)} | ${t(m.result)} | ${t(m.deadline)} | ${m.settles} | [${m.source.name}](${m.source.url}) |`);
  }
} catch (e) {
  console.log(`(the market list could not be checked here: ${String(e.message).split("\n")[0]})`);
}
