// Matchup: ideas for real-world YES / NO markets, from Polymarket's public API. READ ONLY.
//
//   node scripts/event-ideas.mjs            20 ideas that end within 45 days
//   node scripts/event-ideas.mjs --json     the same as JSON
//
// No keys, no wallet, no .env, nothing is written. It needs no other file, so it also runs on the server without copying:
//   Get-Content -Raw scripts/event-ideas.mjs | ssh -i <KEY> ubuntu@<SERVER_IP> "node --input-type=module -"
//
// How an idea is chosen
//   * Only kinds of question in RECIPES: a fixed moment when the result comes out, and one publisher that decides it.
//     "Will X happen by <date>?" is left out on purpose: X can happen any day, so calls could not be stopped in time.
//     War, deaths and crimes are left out too.
//   * Of each event's questions, the one whose YES price is nearest 50 %, and only between 5 % and 95 % (the contract's
//     limits for a starting probability).
//   * Settlement A only where Chainlink has that price feed on Arc mainnet (ARC_FEEDS). Everything else is B.
// This is a list to read, not to copy blindly: open the source and check the date and the rule before creating a market.
const API = 'https://gamma-api.polymarket.com/events';
const TAGS = ['crypto', 'ai', 'economy', 'politics', 'world'];
const PAGE = 100;
const MAX_PAGES = 12;
const DAY = 86_400_000;
export const MAX_DAYS = 45;
export const MIN_DAYS = 2; // sooner than this there is no time to open a market
export const WANTED = 20;
const PER_TOPIC = { Crypto: 5, AI: 4, 'Economy and markets': 7, News: 4 };

/** Chainlink price feeds on Arc mainnet (reference-data-directory.vercel.app/feeds-arc-mainnet.json, read 23 Dec 2026). */
export const ARC_FEEDS = {
  Bitcoin: ['BTC / USD', '0xa109B535C70C8Be9995be64Bb6751AcDB27e03De'],
  Ethereum: ['ETH / USD', '0x50FCDD99D6762D1C170DC6A9111db944AEE6D364'],
  Solana: ['SOL / USD', '0x2d04D354f5fDaE3De723df475745B0a9B4edf90C'],
  XRP: ['XRP / USD', '0xFFb04Fba8384e0a53Ee9975F9164905030F5ea29'],
  BNB: ['BNB / USD', '0x00d1516C06e030Ef2142478ce14CEbce2De81771'],
  Hyperliquid: ['HYPE / USD', '0x953E668F395a76283ff73CCd26ACaEC96a057F9A'],
};

const bls = 'US Bureau of Labor Statistics, bls.gov';
const econ = (group, match, source) => ({ topic: 'Economy and markets', group, match, source });
const ai = (group, match, source) => ({ topic: 'AI', group, match, source });
const news = (group, match, source) => ({ topic: 'News', group, match, source });

/** Kinds of question with one publisher and a fixed moment. At most one idea per group. */
export const RECIPES = [
  ...Object.keys(ARC_FEEDS).map((coin) => ({
    topic: 'Crypto', group: coin, match: new RegExp(`^${coin} above ___ on `), feed: ARC_FEEDS[coin],
    source: `Chainlink ${ARC_FEEDS[coin][0]} on Arc (Polymarket itself uses Binance)`,
  })),
  econ('fed', /^Fed Decision in /, 'US Federal Reserve, federalreserve.gov'),
  econ('fed-dissent', /dissent at the .* Fed meeting/, 'US Federal Reserve, federalreserve.gov'),
  econ('us-cpi', /^\w+ Inflation US - Annual/, bls),
  econ('us-core-cpi', /^Core CPI MoM/, bls),
  econ('us-unemployment', /^\w+ Unemployment Rate$/, bls),
  econ('us-jobs', /^How many jobs added in /, bls),
  econ('us-gdp', /^US GDP growth in Q\d/, 'US Bureau of Economic Analysis, bea.gov'),
  econ('boe', /^Bank of England Decision/, 'Bank of England, bankofengland.co.uk'),
  econ('boc', /^Bank of Canada Decision/, 'Bank of Canada, bankofcanada.ca'),
  econ('ecb', /^ECB Interest Rates/, 'European Central Bank, ecb.europa.eu'),
  econ('boj', /^Bank of Japan Decision/, 'Bank of Japan, boj.or.jp'),
  econ('bok', /^Bank of Korea Decision/, 'Bank of Korea, bok.or.kr'),
  econ('bcb', /^Bank of Brazil Decision/, 'Central Bank of Brazil, bcb.gov.br'),
  econ('eurozone-gdp', /^Eurozone GDP growth in Q\d/, 'Eurostat, ec.europa.eu/eurostat'),
  ai('arena-labs', /^Best AI Lab (end of|on) /, 'Arena text leaderboard, arena.ai'),
  ai('arena-style', /^Which company has #1 AI model .*Style Control On/, 'Arena text leaderboard, arena.ai'),
  ai('arena-china', /^Best Chinese AI Company /, 'Arena text leaderboard, arena.ai'),
  ai('arena-agent', /^Which company has the best AI Agent /, 'Arena agent leaderboard, arena.ai'),
  ai('arena-webdev', /best Code Arena WebDev AI model /, 'Arena WebDev leaderboard, arena.ai'),
  ai('livebench', /LiveBench \(Coding\)/, 'LiveBench leaderboard, livebench.ai'),
  news('nigeria', /^Nigerian Presidential Election Winner/, 'Nigeria electoral commission (INEC), inecnigeria.org'),
  news('us-speaker-votes', /^How many votes will .* get on first ballot/, 'Clerk of the US House, clerk.house.gov'),
  news('us-speaker-ballot', /Speaker be elected on the first ballot/, 'Clerk of the US House, clerk.house.gov'),
  news('germany-votes', /^How many votes will .* get for President of Germany/, 'German Bundestag, bundestag.de'),
  news('miyazaki', /^Miyazaki Gubernatorial Election Winner/, 'Miyazaki Prefecture election commission, pref.miyazaki.lg.jp'),
  news('serbia-turnout', /^Serbia Presidential Election First Round: Turnout/, 'Serbia electoral commission (RIK), rik.parlament.gov.rs'),
  news('serbia-share', /^Serbia Presidential Election First Round: .* Vote Share/, 'Serbia electoral commission (RIK), rik.parlament.gov.rs'),
];

const list = (s) => {
  try { const v = JSON.parse(s); return Array.isArray(v) ? v : []; } catch { return []; }
};

const MONTH = '(?:January|February|March|April|May|June|July|August|September|October|November|December)';
const WHEN = new RegExp(
  `(?:scheduled|expected to take place|checked|to be held|closing at 12:00)[^]{0,120}?(${MONTH} \\d{1,2}(?:-\\d{1,2})?, \\d{4}(?:,? (?:at )?\\d{1,2}:\\d{2} [AP]M ET)?)`,
);

/** The moment the result comes out, in the words of Polymarket's rules; null when the rules do not say it plainly. Pure. */
export const resultMoment = (rules) => WHEN.exec(rules || '')?.[1].replace(/\s+/g, ' ') ?? null;

/** The event's open YES / NO question with the YES price nearest 50 %, between 5 % and 95 %. Null when there is none. Pure. */
export function bestQuestion(event) {
  let best = null;
  for (const m of event.markets || []) {
    if (!m.active || m.closed || m.archived) continue;
    const outcomes = list(m.outcomes);
    const yes = Number(list(m.outcomePrices)[0]);
    if (outcomes[0] !== 'Yes' || outcomes[1] !== 'No' || !(yes >= 0.05 && yes <= 0.95)) continue;
    if (!best || Math.abs(yes - 0.5) < Math.abs(best.yes - 0.5)) best = { market: m, yes };
  }
  return best;
}

/** One idea from an event, or null. Pure. */
export function toIdea(event, now) {
  const recipe = RECIPES.find((r) => r.match.test(event.title || ''));
  if (!recipe) return null;
  const end = Date.parse(event.endDate);
  if (!(end >= now + MIN_DAYS * DAY && end <= now + MAX_DAYS * DAY)) return null;
  const best = bestQuestion(event);
  if (!best) return null;
  return {
    topic: recipe.topic,
    group: recipe.group,
    question: best.market.question,
    yes: best.yes,
    end: new Date(end).toISOString().slice(0, 16).replace('T', ' ') + ' UTC',
    resultOut: recipe.feed ? '12:00 PM ET that day' : resultMoment(best.market.description),
    source: recipe.source,
    settlement: recipe.feed ? 'A' : 'B',
    feed: recipe.feed?.[1] ?? null,
    volume: Math.round(Number(event.volume) || 0),
    link: `https://polymarket.com/event/${event.slug}`,
  };
}

/** Up to WANTED ideas: one per group (the one nearest 50 %), each topic's share first, then the busiest of the rest. Pure. */
export function choose(ideas) {
  const groups = new Map();
  for (const i of ideas) {
    const old = groups.get(i.group);
    if (!old || Math.abs(i.yes - 0.5) < Math.abs(old.yes - 0.5)) groups.set(i.group, i);
  }
  const ranked = [...groups.values()].sort((a, b) => b.volume - a.volume);
  const taken = { };
  const chosen = ranked.filter((i) => (taken[i.topic] = (taken[i.topic] || 0) + 1) <= PER_TOPIC[i.topic]);
  for (const i of ranked) if (chosen.length < WANTED && !chosen.includes(i)) chosen.push(i);
  const order = Object.keys(PER_TOPIC);
  return chosen.slice(0, WANTED).sort((a, b) => order.indexOf(a.topic) - order.indexOf(b.topic) || a.end.localeCompare(b.end));
}

async function getJson(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.json();
    } catch (e) {
      if (attempt === 4) throw e;
      await new Promise((r) => setTimeout(r, 1_500 * attempt));
    }
  }
}

async function fetchTag(tag, now) {
  const out = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const q = new URLSearchParams({
      closed: 'false', active: 'true', tag_slug: tag, order: 'volume', ascending: 'false',
      end_date_min: new Date(now + MIN_DAYS * DAY).toISOString(), end_date_max: new Date(now + MAX_DAYS * DAY).toISOString(),
      limit: String(PAGE), offset: String(page * PAGE),
    });
    const events = await getJson(`${API}?${q}`);
    out.push(...events);
    if (events.length < PAGE) break;
  }
  return out;
}

async function main(args) {
  const now = Date.now();
  let events;
  try {
    events = (await Promise.all(TAGS.map((t) => fetchTag(t, now)))).flat();
  } catch (e) {
    console.error(`Could not read Polymarket's API from here (${e.cause?.code || e.message}). Run it on the server instead, from this folder in PowerShell:`);
    console.error('  Get-Content -Raw scripts/event-ideas.mjs | ssh -i <KEY> ubuntu@<SERVER_IP> "node --input-type=module -"');
    process.exitCode = 1;
    return;
  }
  const unique = [...new Map(events.map((e) => [e.id, e])).values()];
  const ideas = choose(unique.map((e) => toIdea(e, now)).filter(Boolean));
  if (args.includes('--json')) {
    console.log(JSON.stringify(ideas, null, 2));
    return;
  }
  console.log(`${ideas.length} ideas from ${unique.length} open Polymarket events that end in ${MIN_DAYS} to ${MAX_DAYS} days, read ${new Date(now).toISOString()}\n`);
  ideas.forEach((i, n) => {
    console.log(`${n + 1}. [${i.topic}] ${i.question}`);
    console.log(`   YES ${(i.yes * 100).toFixed(1)}% | ends ${i.end} | result out: ${i.resultOut ?? 'check the rules'} | settlement ${i.settlement}`);
    console.log(`   source: ${i.source}${i.feed ? ` ${i.feed}` : ''}`);
    console.log(`   ${i.link}`);
  });
  if (ideas.length < WANTED) console.log(`\nOnly ${ideas.length} of ${WANTED}: few events fit the rules right now.`);
}

// Runs when started directly, also from stdin on the server (then there is no script path).
const direct = !process.argv[1] || process.argv[1] === '-' || /event-ideas\.mjs$/.test(process.argv[1]);
if (direct) await main(process.argv.slice(2));
