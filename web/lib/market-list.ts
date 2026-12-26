// THE LIST: every Real World and Local market the site shows as "Opening soon". To add one, copy a block and change it.
// docs/ADD_A_MARKET.md says what each line means and which checks run. `npm test` fails when something is missing, and warns when a date
// has passed.
//
// All times are UTC. A market leaves the site by itself when its calls would close. Three kinds never run out and are at the bottom:
// WEEKLY always asks about the next full week, METALS, CURRENCIES and STOCKS about the next days when their markets are open, and COINS (coins and the gold token)
// about the next Tuesday, with a target from the live Chainlink price.
// Plain facts only: nothing here may name odds, players or money, or say that a person, club or company supports Matchup.

export type Topic = "AI" | "Music" | "Football" | "Film" | "Internet" | "Economy" | "Election" | "Crypto" | "Metals" | "Currencies" | "Stocks";
export type Place = "Nigeria" | "United States" | "United Kingdom";
export type Art =
  | "ai" | "arc-total" | "bitcoin" | "box-office" | "economy" | "ethereum" | "etf-flows" | "fear-greed" | "film" | "football" | "gold" | "hyperliquid" | "index-fund" | "internet" | "league-points" | "league-wins" | "music" | "news" | "nigeria" | "shares" | "silver" | "solana" | "tech-fund" | "united-kingdom" | "united-states" | "usdc-supply" | "var-token" | "xrp";
/** A small drawing in the middle of a "this or that" picture */
export type Icon = "ballot" | "chart" | "chip" | "bars" | "disc" | "football" | "microphone" | "note" | "swap";
type Link = { name: string; url: string };

export type Listed = {
  /** The address: /preview/<key> */
  key: string;
  where: "real-world" | "local";
  /** Local only */
  country: Place | null;
  topic: Topic;
  /** The drawing (public/art), or two names for a picture split in two. The first name is YES in the contract and the second is NO, unless
   * `yes` is 1: then the second one is YES. */
  picture: Art | { names: readonly [string, string]; icon: Icon; yes?: 0 | 1 };
  /** Short question: two lines on a card, so at most 56 characters */
  title: string;
  /** The exact question and rule, as they would be stored in the contract */
  question: string;
  rule: string;
  /** What happens on a tie. Needed for every "this or that" market. */
  tie: string | null;
  /** What happens when the page is down, a match is moved, or the source closes */
  trouble: string;
  /** One short line for the card: "Result from ...". "Settled by Chainlink" only when the contract reads the price on Arc by itself. */
  short: string;
  source: Link;
  /** A second page of the same source, when both sides have their own */
  alsoRead: Link | null;
  /** Only a market about a price against its own start: when it opens, which is when its starting price is fixed, and how to say a price */
  start?: { opens: string; feed: "EUR" | "GBP" | "JPY"; say: (price: number) => string };
  /** Calls close */
  closes: string;
  /** The first moment anybody could know the answer. Calls must close at least an hour before. */
  known: string;
  /** The exact time the source is read */
  result: string;
  /** No result by then: everyone gets their full stake back. At least 7 days after `result`, at most 30. */
  deadline: string;
  /** "automatic": the desk can read two public sources by itself. "needs me": a person reads it. `why` says which two, or why not. */
  settles: "automatic" | "needs me";
  why: string;
  /** The day its date and source were last checked on the original page: "2026-12-24". After 14 days the tests ask for a new check. */
  lastChecked: string;
  /** What was checked, and where */
  checked: string;
};

const DOWN = "If the page is down, the first reading after it is back counts.";
/** For a market that only one source can decide */
const ONE_PAGE = "If the page is down at that time, the first reading after it is back counts. If it cannot be read by the deadline, there is no result and everyone gets their full stake back.";
const COPY = "A dated copy of the page is saved at that time.";
const PL: Link = { name: "premierleague.com", url: "https://www.premierleague.com/en/tables" };
const FIXTURES: Link = { name: "premierleague.com", url: "https://www.premierleague.com/en/matches" };
const INEC: Link = { name: "inecnigeria.org", url: "https://www.inecnigeria.org/" };
const ARENA: Link = { name: "arena.ai", url: "https://arena.ai/leaderboard/text/overall-no-style-control" };
const GRAMMYS: Link = { name: "grammy.com", url: "https://www.grammy.com/awards/69th-annual-grammy-awards-2027" };
const spotify = (id: string): Link => ({ name: "open.spotify.com", url: `https://open.spotify.com/artist/${id}` });

/** Two AI companies, whose best model ranks higher */
const aiRace = (key: string, a: string, b: string): Listed => ({
  key, where: "real-world", country: null, topic: "AI", picture: { names: [a, b], icon: "chip" },
  title: `Better AI model on 31 Jan: ${a} or ${b}?`,
  question: `Whose best AI model will rank higher on the Arena text leaderboard on 31 January 2027 at 17:00 UTC: ${a} or ${b}?`,
  rule: `Arena leaderboard, Text, Overall, Style Control off. Only the best placed model of each company counts. ${a} is YES, ${b} is NO. ${COPY}`,
  tie: "If both share a rank, the higher score wins. If the scores are the same too, there is no result and everyone gets their stake back.",
  trouble: DOWN, short: "Result from the Arena leaderboard", source: ARENA, alsoRead: null,
  closes: "2027-01-30T17:00Z", known: "2027-01-31T17:00Z", result: "2027-01-31T17:00Z", deadline: "2027-02-14T17:00Z",
  settles: "needs me", why: "Arena refuses programs, and its public data file is some days behind the page.",
  lastChecked: "2026-12-24", checked: "the page opens with Style Control off and lists models of both companies",
});

/** Two artists, who has more monthly listeners */
const listeners = (key: string, a: string, b: string, idA: string, idB: string, title = `More Spotify listeners on 31 Jan: ${a} or ${b}?`): Listed => ({
  key, where: "real-world", country: null, topic: "Music", picture: { names: [a, b], icon: "microphone" }, title,
  question: `Who will have more monthly listeners on Spotify on 31 January 2027 at 17:00 UTC: ${a} or ${b}?`,
  rule: `The "monthly listeners" number on each artist's own Spotify page. ${a} is YES, ${b} is NO. Both pages are read and saved with the date and time in the same minute.`,
  tie: "If the two numbers are exactly the same, there is no result and everyone gets their stake back.",
  trouble: "If one page is down, both are read again in the first minute both work. If Spotify stops showing the number, there is no result.",
  short: "Result from Spotify", source: spotify(idA), alsoRead: spotify(idB),
  closes: "2027-01-30T17:00Z", known: "2027-01-31T17:00Z", result: "2027-01-31T17:00Z", deadline: "2027-02-14T17:00Z",
  settles: "needs me", why: "Spotify shows the number only in a real browser, and no second source has it for the same minute.",
  lastChecked: "2026-12-24", checked: "both artist pages open and show the number",
});

const grammy = (key: string, name: string, award: string, work: string, title: string): Listed => ({
  key, where: "real-world", country: null, topic: "Music", picture: "music", title,
  question: `Will ${name} win ${award} at the 2027 Grammy Awards?`,
  rule: `YES if the Recording Academy names ${name} as a winner of ${award} for ${work} at the 69th Grammy Awards on 7 February 2027, also when the award is shared. Any other outcome is NO.`,
  tie: "A shared award counts as a win.",
  trouble: `If the ceremony is moved, the new date counts as long as it is before the deadline. ${DOWN}`,
  short: "Result from grammy.com", source: GRAMMYS, alsoRead: null,
  closes: "2027-02-07T06:00Z", known: "2027-02-07T18:00Z", result: "2027-02-08T12:00Z", deadline: "2027-02-22T12:00Z",
  settles: "needs me", why: "Winners appear on one official page as text for people, with no second source a program can trust.",
  lastChecked: "2026-12-24", checked: "nominee and ceremony date on grammy.com. The start time is not published yet, so calls close the evening before in Los Angeles",
});

type League = { name: string; time: string; results: Link; table: Link };
const PREMIER: League = { name: "Premier League", time: "UK time", results: FIXTURES, table: PL };
const LALIGA: League = { name: "La Liga", time: "Madrid time", results: { name: "laliga.com", url: "https://www.laliga.com/en-GB/laliga-easports/results" }, table: { name: "laliga.com", url: "https://www.laliga.com/en-GB/laliga-easports/standing" } };
const SERIE_A: League = { name: "Serie A", time: "Rome time", results: { name: "legaseriea.it", url: "https://en.legaseriea.it/serie-a" }, table: { name: "legaseriea.it", url: "https://www.legaseriea.it/serie-a/classifica" } };
/** League matches only. A person reads the league's page: ESPN's terms refuse programs, and the Premier League's refuse business use of its data. */
const FOOTBALL_WHY = "ESPN's terms refuse programs, and the leagues offer no free data a business may read by program.";
const football = (key: string, league: League) => ({ key, where: "real-world", country: null, topic: "Football", source: league.results, alsoRead: null, settles: "needs me", why: FOOTBALL_WHY, lastChecked: "2026-12-25" }) as const;

/** One league match: does `team` win? `day`: "on 24 January 2027" */
const match = (league: League, key: string, home: string, away: string, team: string, day: string, known: string, closes: string, result: string, deadline: string, title: string, checked: string): Listed => ({
  ...football(key, league), picture: "football", title,
  question: `Will ${team} win the ${league.name} match ${home} v ${away} ${day}?`,
  rule: `The final score after 90 minutes and added time, as published by ${league === PREMIER ? "the " : ""}${league.name}. YES if ${team} wins. NO if ${team} loses.`,
  tie: "A draw is NO.",
  trouble: "If the match is postponed or stopped, it counts when it is finished before the deadline. If not, there is no result and everyone gets their stake back. If it is moved to an earlier time, Matchup cancels the market before kick-off and everyone gets their stake back.",
  short: `Result from ${league === PREMIER ? "the " : ""}${league.name}`,
  closes, known, result, deadline, checked,
});

/** Markets about a club's league matches in January: read on 1 February at noon, when every one of them is over */
const JANUARY = { result: "2027-02-01T12:00Z", deadline: "2027-02-15T12:00Z" };
const inJanuary = (league: League) => `${league.name} matches that kick off from 1 to 31 January 2027 (${league.time})`;
const MOVED = `A match moved to February, or stopped and not finished by the deadline, does not count. A match moved into January counts. ${DOWN}`;
const january = (key: string, league: League, known: string, closes: string, checked: string) => ({ ...football(key, league), ...JANUARY, short: `Result from ${league === PREMIER ? "the " : ""}${league.name}`, trouble: MOVED, closes, known, checked });

/** Two clubs: who takes more points in January? For pairs whose places in the table are too far apart to be close. */
const januaryRace = (key: string, league: League, names: readonly [string, string], clubs: readonly [string, string], known: string, closes: string, checked: string): Listed => ({
  ...january(key, league, known, closes, checked), picture: { names, icon: "football" },
  title: `More points in January: ${names[0]} or ${names[1]}?`,
  question: `Who will take more points from the ${inJanuary(league)}: ${clubs[0]} or ${clubs[1]}?`,
  rule: `The points of each club from its ${inJanuary(league)} are added up: 3 points for a win, 1 for a draw. ${clubs[0]} is YES, ${clubs[1]} is NO. Their places in the table do not matter.`,
  tie: "With the same points, the better goal difference in those matches wins, then more goals in them. If all of that is the same, there is no result and everyone gets their stake back.",
});
/** One club: does it take `n` points or more in January? */
const januaryPoints = (key: string, league: League, club: string, n: number, known: string, closes: string, checked: string): Listed => ({
  ...january(key, league, known, closes, checked), picture: "league-points",
  title: `${club} take ${n} or more points in January?`,
  question: `Will ${club} take ${n} or more points from the ${inJanuary(league)}?`,
  rule: `The points of ${club} from its ${inJanuary(league)} are added up: 3 points for a win, 1 for a draw. ${n} points or more is YES, ${n - 1} or fewer is NO.`,
  tie: `Exactly ${n} points is YES.`,
});
/** One club: does it win `n` league matches or more in January? */
const januaryWins = (key: string, league: League, club: string, n: number, title: string, known: string, closes: string, checked: string): Listed => ({
  ...january(key, league, known, closes, checked), picture: "league-wins", title,
  question: `Will ${club} win ${n === 1 ? "at least one" : `${n} or more`} of the ${inJanuary(league)}?`,
  rule: `Only the final scores of ${club}'s ${inJanuary(league)} count. ${n === 1 ? "One win or more is YES, no win is NO" : `${n} wins or more is YES, ${n - 1} or fewer is NO`}.`,
  tie: "A draw is not a win.",
});
/** Two clubs: who is higher in the table at the end of January? Only for pairs a few points apart. */
const higher = (key: string, league: League, names: readonly [string, string], clubs: readonly [string, string], title: string, known: string, closes: string, result: string, deadline: string, checked: string): Listed => ({
  ...football(key, league), source: league.table, picture: { names, icon: "football" }, title,
  question: `Who will be higher in the ${league.name} table at the end of 31 January 2027: ${clubs[0]} or ${clubs[1]}?`,
  rule: `The ${league.name} table at midnight ${league.time} at the end of 31 January 2027. ${clubs[0]} is YES, ${clubs[1]} is NO. ${COPY}`,
  tie: "With the same points, the place shown in the table decides. If the table gives both the same place, there is no result and everyone gets their stake back.",
  trouble: TABLE_TROUBLE, short: `Result from the ${league.name} table`,
  closes, known, result, deadline, checked,
});

/** Closing prices of US shares and funds. StockAnalysis lets others quote a number when it is named as the source, and wants people, not
 * programs, to read it. The S&P 500 and Nasdaq 100 index numbers themselves may not be used without their owners' permission, so the two
 * biggest funds that follow them are asked about. Chainlink has no share prices on Arc (its list of Arc feeds, 25 December 2026). */
const stockPage = (path: string): Link => ({ name: "stockanalysis.com", url: `https://stockanalysis.com/${path}/history/` });
const STOCK_WHY = "StockAnalysis, whose terms allow quoting a number with its name, does not allow programs.";
const CLOSE = "the regular closing price in US dollars, not trades after hours and not \"Adj. Close\"";
const closeAt = (key: string, picture: Art, name: string, what: string, page: string, target: number, title: string, day: string, closes: string, known: string, result: string, deadline: string, checked: string): Listed => ({
  key, where: "real-world", country: null, topic: "Stocks", picture, title,
  question: `Will ${name} close at or above $${target.toFixed(2)} on ${day}?`,
  rule: `The "Close" for that day on StockAnalysis: ${CLOSE}. $${target.toFixed(2)} or higher is YES, lower is NO.${what} If the shares are split before then, the price is worked back to the shares of 24 December 2026.`,
  tie: `Exactly $${target.toFixed(2)} is YES.`,
  trouble: `If the exchange is closed that day, the next closing price before the deadline counts. ${DOWN}`,
  short: "Result from StockAnalysis", source: stockPage(page), alsoRead: null,
  closes, known, result, deadline, settles: "needs me", why: STOCK_WHY, lastChecked: "2026-12-25", checked,
});

const TABLE_TROUBLE = `Postponed matches change nothing: the table counts as it stands at that time. ${DOWN}`;

export const MARKET_LIST: readonly Listed[] = [
  // ---------------------------------------------------------------- Real World: AI
  aiRace("google-or-openai", "Google", "OpenAI"),
  aiRace("anthropic-or-openai", "Anthropic", "OpenAI"),
  // ---------------------------------------------------------------- Real World: Music
  listeners("wizkid-or-davido", "Wizkid", "Davido", "3tVQdUvClmAT7URs9V3rsp", "0Y3agQaa6g2r0YmHPOO9rh"),
  listeners("burna-boy-or-rema", "Burna Boy", "Rema", "3wcj11K77LjEY1PkEazffa", "46pWGuE3dSwY3bMMXGBvVS"),
  // 24 Dec 2026: Drake 96.4 million, Lady Gaga 94.2. Sia, Mariah Carey and Ed Sheeran were between them, lifted by Christmas songs
  listeners("drake-or-lady-gaga", "Drake", "Lady Gaga", "3TVXtAsR1Inumwj472S9r4", "1HY2Jd0NmPuamShAr6KMms"),
  // 24 Dec 2026: Bruno Mars 122.2 million, The Weeknd 120.9
  listeners("bruno-mars-or-the-weeknd", "Bruno Mars", "The Weeknd", "0du5cEVh5yTK9QJze8zA0C", "1Xyo4u8uXC1ZmMpatF05PJ", "Bruno Mars or The Weeknd: more listeners on 31 Jan?"),
  grammy("tems-grammy", "Tems", "Best African Music Performance", "\"Big Daddy\"", "Tems wins the African Music Performance Grammy?"),
  grammy("davido-grammy", "Davido", "Best Global Music Album", "\"Oriadé\"", "Davido wins the Global Music Album Grammy?"),
  // ---------------------------------------------------------------- Real World: Football
  // At most 12, league matches only (lib/market-list.test.ts). Tables and fixtures read on 25 December 2026.
  januaryWins("man-united-win-january", PREMIER, "Manchester United", 1, "Man United win a league match in January?", "2027-01-02T12:30Z", "2027-01-02T10:30Z",
    "last with 2 wins in 16. Four matches: Brighton (away), Newcastle, Aston Villa (away), Liverpool. Three wins would be far from close"),
  // Arsenal are 6 points ahead in the table, so places are not close
  januaryRace("arsenal-or-man-city", PREMIER, ["Arsenal", "Man City"], ["Arsenal", "Manchester City"], "2027-01-02T15:00Z", "2027-01-02T13:00Z",
    "37 and 31 points. Five matches each in January, the last one against each other"),
  januaryWins("chelsea-three-wins", PREMIER, "Chelsea", 3, "Chelsea win 3 or more league matches in January?", "2027-01-03T14:00Z", "2027-01-03T12:00Z",
    "7 wins in 16. Five matches: Newcastle, Crystal Palace (away), Sunderland, Leeds (away), Nottingham Forest"),
  higher("chelsea-or-newcastle", PREMIER, ["Chelsea", "Newcastle"], ["Chelsea", "Newcastle United"], "Higher in the table on 31 Jan: Chelsea or Newcastle?", "2027-01-03T14:00Z", "2027-01-03T12:00Z", "2027-02-01T00:00Z", "2027-02-15T00:00Z",
    "23 and 25 points after 16 matches. They meet on 3 January, and calls close before that"),
  // Barcelona are 8 points ahead in the table, so places are not close
  januaryRace("real-madrid-or-barcelona", LALIGA, ["Real Madrid", "Barcelona"], ["Real Madrid", "Barcelona"], "2027-01-02T20:00Z", "2027-01-02T18:00Z",
    "43 and 51 points after 18 matches. Five matches each in January; the times from 17 January are not set yet"),
  januaryPoints("real-madrid-points", LALIGA, "Real Madrid", 12, "2027-01-03T15:15Z", "2027-01-03T13:15Z",
    "43 points in 18 matches, 12 for five. Five matches: Getafe, Levante, Málaga (away), Betis, Rayo Vallecano (away)"),
  januaryPoints("barcelona-points", LALIGA, "Barcelona", 12, "2027-01-02T20:00Z", "2027-01-02T18:00Z",
    "51 points in 18 matches, 14 for five. Five matches: Espanyol (away), Osasuna (away), Elche, Alavés (away), Valencia"),
  higher("inter-or-ac-milan", SERIE_A, ["Inter", "AC Milan"], ["Inter", "AC Milan"], "Higher in Serie A on 31 Jan: Inter or AC Milan?", "2027-01-02T19:45Z", "2027-01-02T17:45Z", "2027-01-31T23:00Z", "2027-02-14T23:00Z",
    "37 and 35 points after 16 matches, six matches each in January"),
  // Roma are 6 points ahead in the table, so places are not close
  januaryRace("juventus-or-roma", SERIE_A, ["Juventus", "Roma"], ["Juventus", "Roma"], "2027-01-02T17:00Z", "2027-01-02T15:00Z",
    "27 and 33 points after 16 matches, six matches each in January"),
  match(PREMIER, "man-united-liverpool", "Manchester United", "Liverpool", "Liverpool", "on 24 January 2027", "2027-01-24T16:30Z", "2027-01-24T14:30Z", "2027-01-24T19:30Z", "2027-02-07T19:30Z", "Man United v Liverpool, 24 Jan: does Liverpool win?", "date and kick-off time in ESPN's and the Premier League's fixtures"),
  match(PREMIER, "man-city-arsenal", "Manchester City", "Arsenal", "Arsenal", "on 31 January 2027", "2027-01-31T16:30Z", "2027-01-31T14:30Z", "2027-01-31T19:30Z", "2027-02-14T19:30Z", "Man City v Arsenal, 31 Jan: does Arsenal win?", "date and kick-off time in ESPN's and the Premier League's fixtures"),
  // The day and time are not set yet (a weekend round, 12 to 15 February), so calls close before the first day it can be on
  match(SERIE_A, "inter-ac-milan", "Inter", "AC Milan", "Inter", "of round 24, planned for 14 February 2027", "2027-02-12T17:00Z", "2027-02-12T12:00Z", "2027-02-15T23:00Z", "2027-03-01T23:00Z", "Inter v AC Milan, 14 Feb: does Inter win?", "round 24 at BBC Sport and ESPN, kick-off time to be confirmed. Check it again when Serie A sets the time"),
  // ---------------------------------------------------------------- Real World: Stocks on a set day (Amazon or Netflix is in STOCKS)
  closeAt("sp-500", "index-fund", "SPY, the biggest S&P 500 fund,", " SPY holds the shares of the S&P 500, and its price is about a tenth of the index.", "etf/spy", 740, "S&P 500 fund SPY at $740 or higher on 15 Jan?", "Friday 15 January 2027",
    "2027-01-14T21:00Z", "2027-01-15T21:00Z", "2027-01-15T22:00Z", "2027-01-29T22:00Z", "last close $740.23 on 24 December (S&P 500: 7,430.90). A trading day"),
  closeAt("nasdaq-100", "tech-fund", "QQQ, the biggest Nasdaq 100 fund,", " QQQ holds the shares of the Nasdaq 100. Its price is a small part of the index.", "etf/qqq", 680, "Nasdaq 100 fund QQQ at $680 or higher on 22 Jan?", "Friday 22 January 2027",
    "2027-01-21T21:00Z", "2027-01-22T21:00Z", "2027-01-22T22:00Z", "2027-02-05T22:00Z", "last close $680.84 on 24 December (Nasdaq 100: 28,003.51). A trading day"),
  closeAt("anthropic-shares", "shares", "Anthropic shares (Nasdaq: ANT)", "", "stocks/ant", 150, "Anthropic shares close at $150 or higher on 29 Jan?", "Friday 29 January 2027",
    "2027-01-28T21:00Z", "2027-01-29T21:00Z", "2027-01-29T22:00Z", "2027-02-12T22:00Z", "last close $157.05 on 24 December, between $82 and $157 in the last month"),
  // ---------------------------------------------------------------- Real World: Film
  {
    key: "odyssey-best-picture", where: "real-world", country: null, topic: "Film", picture: "film",
    title: "The Odyssey wins Best Picture at the 2027 Oscars?",
    question: "Will The Odyssey win Best Picture at the 99th Academy Awards on 14 March 2027?",
    rule: "YES if the Academy names The Odyssey as the winner of Best Picture. Any other film, or no nomination on 21 January, is NO. Calls close before the nominations, because a film that is not nominated cannot win.",
    tie: "A shared award counts as a win.",
    trouble: `If the ceremony is moved, the new date counts as long as it is before the deadline. ${DOWN}`,
    short: "Result from oscars.org", source: { name: "oscars.org", url: "https://www.oscars.org/oscars/ceremonies/2027" }, alsoRead: null,
    closes: "2027-01-20T12:00Z", known: "2027-01-21T12:00Z", result: "2027-03-15T12:00Z", deadline: "2027-03-29T12:00Z",
    settles: "needs me", why: "The winner appears on one official page as text for people.",
    lastChecked: "2026-12-24", checked: "nominations on 21 January and ceremony on 14 March, press.oscars.org",
  },
  {
    key: "avengers-doomsday-900", where: "real-world", country: null, topic: "Film", picture: "box-office",
    title: "Avengers: Doomsday at $900 million in the US by 31 Jan?",
    question: "Will Avengers: Doomsday have earned $900 million or more in cinemas in the United States and Canada by the end of 31 January 2027?",
    rule: "The film's total \"domestic box office\" (US and Canada together) through Sunday 31 January 2027 in the daily table of The Numbers, not worldwide. $900,000,000 or more is YES, less is NO. A final number counts before an estimate. The total is read on 2 February 2027 at 18:00 UTC. " + COPY,
    tie: "Exactly $900,000,000 is YES.",
    trouble: "If the number for 31 January is still missing or an estimate, the first final one before the deadline counts. " + DOWN,
    short: "Result from The Numbers", source: { name: "the-numbers.com", url: "https://www.the-numbers.com/movie/Avengers-Doomsday-(2026)" }, alsoRead: null,
    // even as strong as The Force Awakens after Christmas it cannot be there by 8 January
    closes: "2027-01-07T17:00Z", known: "2027-01-09T00:00Z", result: "2027-02-02T18:00Z", deadline: "2027-02-16T18:00Z",
    settles: "needs me", why: "Box Office Mojo, the second source, refuses programs.",
    lastChecked: "2026-12-25", checked: "$495.0 million through 23 December, the same at Box Office Mojo. The pace of Star Wars (2015) and Spider-Man (2021), with a weaker second weekend, gives about $900 to $950 million",
  },
  // ---------------------------------------------------------------- Real World: Internet
  {
    key: "elon-musk-posts", where: "real-world", country: null, topic: "Internet", picture: "internet",
    title: "Elon Musk posts 350 times or more from 8 to 15 Jan?",
    question: "Will Elon Musk (@elonmusk) post 350 times or more on X from 8 January 2027, 17:00 UTC, to 15 January 2027, 17:00 UTC?",
    rule: `The number the public counter XTracker shows for that week, whatever it counts as a post. 350 or more is YES, 349 or fewer is NO. ${COPY}`,
    tie: null,
    trouble: "If the counter is down, the first reading after it is back counts. If it closes, or shows no number for that week, there is no result and everyone gets their stake back.",
    short: "Result from the XTracker counter", source: { name: "xtracker.polymarket.com", url: "https://xtracker.polymarket.com/user/elonmusk" }, alsoRead: null,
    closes: "2027-01-08T15:00Z", known: "2027-01-08T17:00Z", result: "2027-01-15T18:00Z", deadline: "2027-01-29T18:00Z",
    settles: "needs me", why: "Only one public counter exists, so there is no second source to compare.",
    lastChecked: "2026-12-24", checked: "the counter works and showed 318 posts for its running week",
  },
  // ---------------------------------------------------------------- Real World: Crypto on a set day (the weekly ones are in WEEKLY)
  {
    key: "fear-and-greed", where: "real-world", country: null, topic: "Crypto", picture: "fear-greed",
    title: "Crypto Fear and Greed above 20 on 15 Jan?",
    question: "Will the Crypto Fear and Greed Index be above 20 on 15 January 2027?",
    rule: `The number from 0 (fear) to 100 (greed) that alternative.me publishes for 15 January 2027. 21 or higher is YES, 20 or lower is NO. Only this page counts, read at 12:00 UTC on 15 January 2027. ${COPY}`,
    tie: "Exactly 20 is NO.",
    trouble: ONE_PAGE,
    short: "Result from alternative.me", source: { name: "alternative.me", url: "https://alternative.me/crypto/fear-and-greed-index/" }, alsoRead: null,
    closes: "2027-01-14T00:00Z", known: "2027-01-15T00:00Z", result: "2027-01-15T12:00Z", deadline: "2027-01-29T12:00Z",
    settles: "needs me", why: "A program may read it, but the index has one publisher, so no second source can confirm it.",
    lastChecked: "2026-12-24", checked: "13 today, between 5 and 19 for 40 days. The site allows use, also commercial, when it is named beside the number",
  },
  {
    key: "arc-defi-total", where: "real-world", country: null, topic: "Crypto", picture: "arc-total",
    title: "Arc's DeFi total at $600 million or higher on 29 Jan?",
    question: "Will the total value locked in DeFi on Arc be $600 million or higher on 29 January 2027 at 17:00 UTC?",
    rule: `"Total Value Locked in DeFi" on DefiLlama's page for Arc, with its normal settings. $600.00 million or higher is YES, lower is NO. Only this page counts, read at 17:00 UTC on 29 January 2027. ${COPY}`,
    tie: "Exactly $600.00 million is YES.",
    trouble: ONE_PAGE, short: "Result from DefiLlama", source: { name: "defillama.com", url: "https://defillama.com/chain/arc" }, alsoRead: null,
    closes: "2027-01-28T17:00Z", known: "2027-01-29T17:00Z", result: "2027-01-29T17:00Z", deadline: "2027-02-12T17:00Z",
    settles: "needs me", why: "DefiLlama's terms ask for its permission before a business uses its data by program, and no second source has this total.",
    lastChecked: "2026-12-24", checked: "$576.66 million, between 528 and 643 in the last 35 days",
  },
  {
    key: "variational-fdv", where: "real-world", country: null, topic: "Crypto", picture: "var-token",
    title: "Variational (VAR) worth $1 billion a day after launch?",
    question: "Will the fully diluted value of Variational's VAR token be $1 billion or more on 21 January 2027 at 21:00 UTC?",
    rule: "The average VAR price in USDC from 20:00 to 21:00 UTC on 21 January 2027, one reading at each full minute (61), in the Uniswap VAR/USDC pool on Arc that holds the most USDC at 20:00 UTC. That price times 1 billion VAR, fixed, even if tokens are burned. $1.00 or more is YES, lower is NO. Pools with a hook or a fee above 1% do not count. A pool counts only if, at every reading, $10,000 of VAR could be bought there and $10,000 of VAR sold there, each at an average price within 5% of the pool's price, fee included. If a pool does not count, the one with the next most USDC is used. Only the VAR token address published by Variational counts. A dated copy of the readings is saved.",
    tie: "Exactly $1.00 is YES.",
    trouble: "If VAR has not launched, or no pool that counts holds at least $250,000 of USDC at 20:00 UTC that day, there is no result and everyone gets their full stake back.",
    short: "Result from Uniswap on Arc", source: { name: "app.uniswap.org", url: "https://app.uniswap.org/explore/pools/arc" }, alsoRead: null,
    // VAR is handed out on 20 January, and Variational names no hour
    closes: "2027-01-19T12:00Z", known: "2027-01-20T00:00Z", result: "2027-01-21T21:00Z", deadline: "2027-02-04T21:00Z",
    settles: "needs me", why: "For now a person runs the reading (docs/POST_A_RESULT.md). The price is public data on the Arc blockchain, and two different Arc RPC providers are compared.",
    lastChecked: "2026-12-26", checked: "docs.variational.io: VAR on Arc on 20 January 2027, 1,000,000,000 in all, no hour and no token address yet. Uniswap's own list has v3 and v4 on Arc. An hour of another USDC pool was read minute by minute, with $10,000 bought and sold in Uniswap's quoters, the same at both providers",
  },

  // ---------------------------------------------------------------- Local: Nigeria
  {
    key: "nigeria-election", where: "local", country: "Nigeria", topic: "Election", picture: "nigeria",
    title: "Bola Tinubu wins Nigeria's 2027 election?",
    question: "Will INEC declare Bola Tinubu the winner of Nigeria's 2027 presidential election?",
    rule: "Only the official declaration of Nigeria's Independent National Electoral Commission (INEC) counts, not media projections or partial results. YES if INEC declares Bola Tinubu elected, NO if it declares another person. Court cases after that change nothing.",
    tie: "A second round counts if INEC declares its winner before the deadline.",
    trouble: "If the vote is postponed and nobody is declared before the deadline, there is no result and everyone gets their stake back.",
    short: "Result from INEC", source: INEC, alsoRead: null,
    closes: "2027-01-15T22:00Z", known: "2027-01-16T07:30Z", result: "2027-01-17T23:00Z", deadline: "2027-02-15T23:00Z",
    settles: "needs me", why: "INEC announces the winner in words, and there is no second official source.",
    lastChecked: "2026-12-24", checked: "voting day and INEC's final list of candidates, inecnigeria.org",
  },
  {
    key: "tinubu-or-obi-lagos", where: "local", country: "Nigeria", topic: "Election", picture: { names: ["Tinubu", "Obi"], icon: "ballot" },
    title: "Who gets more votes in Lagos: Tinubu or Obi?",
    question: "Who will get more votes in Lagos State in Nigeria's presidential election of 16 January 2027: Bola Tinubu or Peter Obi?",
    rule: "The Lagos State result of the first round, as declared by Nigeria's Independent National Electoral Commission (INEC). Bola Tinubu is YES, Peter Obi is NO. Only these two count, also when another candidate has more votes. Court cases after that change nothing.",
    tie: "If both have exactly the same number of votes, there is no result and everyone gets their stake back.",
    trouble: "If INEC declares no Lagos result before the deadline, or one of the two is no longer a candidate on voting day, there is no result and everyone gets their stake back.",
    short: "Result from INEC", source: INEC, alsoRead: null,
    closes: "2027-01-15T22:00Z", known: "2027-01-16T07:30Z", result: "2027-01-17T23:00Z", deadline: "2027-02-15T23:00Z",
    settles: "needs me", why: "INEC announces the state result in words, and there is no second official source.",
    lastChecked: "2026-12-24", checked: "both are on INEC's final list of 31 October 2026 (Tinubu for APC, Obi for NDC), inecnigeria.org",
  },
  // ---------------------------------------------------------------- Local: United States
  {
    key: "fed-rate", where: "local", country: "United States", topic: "Economy", picture: "united-states",
    title: "Fed raises its top rate to 4.50% on 27 Jan?",
    question: "Will the Fed raise the top of its interest rate range to 4.50% on 27 January 2027?",
    rule: "The upper limit in the statement the US Federal Reserve publishes after its meeting of 26 and 27 January 2027. It is 4.25% before. 4.50% is YES. Any other number, or no change, is NO.",
    tie: null,
    trouble: `If the meeting is moved, the statement of the moved meeting counts. ${DOWN}`,
    short: "Result from federalreserve.gov", source: { name: "federalreserve.gov", url: "https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm" }, alsoRead: null,
    closes: "2027-01-26T14:00Z", known: "2027-01-27T19:00Z", result: "2027-01-27T19:00Z", deadline: "2027-02-10T19:00Z",
    settles: "needs me", why: "FRED, the second source, does not clearly allow programs. The New York Fed does.",
    lastChecked: "2026-12-24", checked: "meeting days on federalreserve.gov",
  },
  {
    key: "us-inflation", where: "local", country: "United States", topic: "Economy", picture: "economy",
    title: "US inflation exactly 3.3% for December?",
    question: "Will US yearly inflation (CPI) for December 2026 be exactly 3.3%?",
    rule: "The 12-month change printed in the first CPI news release of the US Bureau of Labor Statistics for that month. 3.3% is YES, any other number is NO. Later corrections do not count.",
    tie: null,
    trouble: `If the release is late, the first one published counts. ${DOWN}`,
    short: "Result from bls.gov", source: { name: "bls.gov", url: "https://www.bls.gov/news.release/cpi.htm" }, alsoRead: null,
    closes: "2027-01-12T13:30Z", known: "2027-01-13T13:30Z", result: "2027-01-13T13:30Z", deadline: "2027-02-10T13:30Z",
    settles: "needs me", why: "FRED, the second source, does not clearly allow programs. BLS does.",
    lastChecked: "2026-12-23", checked: "release day on bls.gov",
  },
  {
    key: "us-jobs", where: "local", country: "United States", topic: "Economy", picture: "united-states",
    title: "US unemployment exactly 4.0% for December?",
    question: "Will the US unemployment rate for December 2026 be exactly 4.0%?",
    rule: "The rate printed in the first Employment Situation news release of the US Bureau of Labor Statistics for that month. 4.0% is YES, any other number is NO. Later corrections do not count.",
    tie: null,
    trouble: `If the release is late, the first one published counts. ${DOWN}`,
    short: "Result from bls.gov", source: { name: "bls.gov", url: "https://www.bls.gov/news.release/empsit.htm" }, alsoRead: null,
    closes: "2027-01-07T13:30Z", known: "2027-01-08T13:30Z", result: "2027-01-08T13:30Z", deadline: "2027-02-05T13:30Z",
    settles: "needs me", why: "FRED, the second source, does not clearly allow programs. BLS does.",
    lastChecked: "2026-12-23", checked: "release day on bls.gov",
  },
  {
    key: "us-number-one-film", where: "local", country: "United States", topic: "Film", picture: "film",
    title: "Children of Blood and Bone tops US cinemas, 15-17 Jan?",
    question: "Will Children of Blood and Bone be the number one film in US cinemas on the weekend of 15 to 17 January 2027?",
    rule: "Box Office Mojo's domestic weekend chart, Friday to Sunday, with the final numbers and not the Sunday estimates. The Monday holiday does not count. First place is YES, any other place is NO.",
    tie: "If two films earned exactly the same, both count as first.",
    trouble: `If the film is not in cinemas that weekend, there is no result and everyone gets their stake back. ${DOWN}`,
    short: "Result from Box Office Mojo", source: { name: "boxofficemojo.com", url: "https://www.boxofficemojo.com/weekend/" }, alsoRead: null,
    closes: "2027-01-14T17:00Z", known: "2027-01-15T06:00Z", result: "2027-01-20T18:00Z", deadline: "2027-02-03T18:00Z",
    settles: "needs me", why: "Box Office Mojo refuses programs. The Numbers is the second source to compare.",
    lastChecked: "2026-12-24", checked: "release on 15 January at Box Office Mojo and The Numbers",
  },
  // ---------------------------------------------------------------- Local: United Kingdom
  {
    key: "bank-of-england", where: "local", country: "United Kingdom", topic: "Economy", picture: "united-kingdom",
    title: "Bank of England raises its rate to 4.25% on 4 Feb?",
    question: "Will the Bank of England raise Bank Rate to 4.25% on 4 February 2027?",
    rule: "Bank Rate in the decision the Bank of England publishes that day. It is 4% before. 4.25% is YES. Any other number, or no change, is NO.",
    tie: null,
    trouble: `If the decision is moved, the moved decision counts. ${DOWN}`,
    short: "Result from bankofengland.co.uk", source: { name: "bankofengland.co.uk", url: "https://www.bankofengland.co.uk/monetary-policy/the-interest-rate-bank-rate" }, alsoRead: null,
    closes: "2027-02-03T12:00Z", known: "2027-02-04T12:00Z", result: "2027-02-04T12:00Z", deadline: "2027-02-18T12:00Z",
    settles: "needs me", why: "The Bank of England allows business use of its rate history, but not of its rate page.",
    lastChecked: "2026-12-24", checked: "decision day and today's 4% on bankofengland.co.uk",
  },
  {
    key: "uk-album-chart", where: "local", country: "United Kingdom", topic: "Music", picture: { names: ["Dean", "Rodrigo"], icon: "disc" },
    title: "Higher UK album on 22 Jan: Olivia Dean or Rodrigo?",
    question: "Which album will be higher in the UK Official Albums Chart published on 22 January 2027: The Art of Loving by Olivia Dean, or You Seem Pretty Sad for a Girl So in Love by Olivia Rodrigo?",
    rule: "The Official Albums Chart Top 100 of the Official Charts Company, for the week that starts on 22 January 2027. Olivia Dean is YES, Olivia Rodrigo is NO. Only these two albums count.",
    tie: "An album outside the Top 100 is lower than one inside. If both are outside, there is no result and everyone gets their stake back.",
    trouble: `If the chart is late, the first one published for that week counts. ${DOWN}`,
    short: "Result from officialcharts.com", source: { name: "officialcharts.com", url: "https://www.officialcharts.com/charts/albums-chart/" }, alsoRead: null,
    // the chart counts sales from 15 to 21 January, and the first partial numbers come out during that week
    closes: "2027-01-14T22:00Z", known: "2027-01-15T00:00Z", result: "2027-01-22T20:00Z", deadline: "2027-02-05T20:00Z",
    settles: "needs me", why: "Only the Official Charts Company publishes this chart.",
    lastChecked: "2026-12-24", checked: "both albums in the current chart (places 5 and 2), officialcharts.com",
  },
];

/** One full week, Monday 00:00 UTC to the next Monday 00:00 UTC. Days as people write them: "28 Dec", "28 December 2026". */
export type Week = { from: string; to: string; friday: string; fromLong: string; toLong: string; fridayLong: string; endDay: string; endDayLong: string; closes: string; start: string; end: string; read: string; deadline: string };
type Shared = "where" | "country" | "topic" | "closes" | "known" | "result" | "deadline";
const LLAMA = "DefiLlama's terms ask for its permission before a business uses its data by program.";
const llama = (path: string): Link => ({ name: "defillama.com", url: `https://defillama.com/${path}` });
const LATE = "If a page is down or a day is still missing, the first reading with all days counts.";
const SAME = "If both numbers are exactly the same, there is no result and everyone gets their stake back.";

/** "$68.2 billion": the supply minus $500 million, rounded to $0.1 billion */
const usdcTarget = (supply: number | null) => `$${supply === null ? "X" : ((supply - 500e6) / 1e9).toFixed(1)} billion`;

/** Crypto markets about the next full week: they move on to the week after by themselves. Calls close two hours before the week starts. */
const weekly = (key: string, make: (w: Week, usdcSupply: number | null) => Omit<Listed, Shared | "key"> & { result?: string }) => ({
  key,
  /** `usdcSupply`: today's supply in dollars, only for the USDC market; without it the target reads "$X" */
  make: (w: Week, usdcSupply: number | null): Listed => ({ key, where: "real-world", country: null, topic: "Crypto", closes: w.closes, known: w.start, result: w.read, deadline: w.deadline, ...make(w, usdcSupply) }),
});
export const WEEKLY = [
  weekly("eth-or-sol", (w) => ({
    picture: { names: ["ETH", "SOL"], icon: "chart" },
    title: `ETH or SOL: bigger gain from ${w.from} to ${w.to}?`,
    question: `Which price will gain more from Monday ${w.fromLong}, 00:00 UTC, to the end of Sunday ${w.toLong} (UTC): ETH or SOL?`,
    rule: "Chainlink's ETH/USD and SOL/USD prices on Arc. For each coin: the last price at or before the start, the last one at or before the end, and the change in percent. ETH is YES, SOL is NO. If both fall, the smaller fall wins.",
    tie: "If both changes are exactly the same, there is no result and everyone gets their stake back.",
    trouble: "If one of the four prices is more than 25 hours old, there is no result and everyone gets their stake back.",
    short: "Result from Chainlink", source: { name: "Chainlink prices on Arc", url: "https://docs.chain.link/data-feeds/price-feeds/addresses?network=arc" }, alsoRead: null,
    result: w.end, // the two last prices are there at once
    settles: "automatic", why: "Chainlink's prices on Arc and Chainlink's prices on Ethereum.",
    lastChecked: "2026-12-24", checked: "both prices read on Arc and on Ethereum. In 13 weeks ETH did better 6 times and SOL 7 times",
  })),
  weekly("solana-or-base", (w) => ({
    picture: { names: ["Solana", "Base"], icon: "swap" },
    title: `Solana or Base: more DEX volume, ${w.from} to ${w.to}?`,
    question: `Which chain will have more DEX volume from Monday ${w.fromLong} to Sunday ${w.toLong} (UTC): Solana or Base?`,
    rule: `DEX volume is the value of all swaps on a chain's decentralized exchanges. The seven daily numbers on DefiLlama's page for each chain are added up. Solana is YES, Base is NO. ${COPY}`,
    tie: SAME, trouble: LATE, short: "Result from DefiLlama", source: llama("dexs/chain/solana"), alsoRead: llama("dexs/chain/base"),
    settles: "needs me", why: `${LLAMA} No free second source has the whole week.`,
    lastChecked: "2026-12-24", checked: "last 7 days Solana $6.35 billion, Base $6.82 billion",
  })),
  weekly("usdc-supply", (w, usdc) => ({
    picture: "usdc-supply",
    title: `USDC supply at ${usdcTarget(usdc)} or more on ${w.endDay}?`,
    question: `Will the USDC supply be ${usdcTarget(usdc)} or more at 00:00 UTC on Monday ${w.endDayLong}?`,
    rule: `The amount in circulation on DefiLlama's page for USDC at that time. ${usdcTarget(usdc)} or more is YES, less is NO. The target is the supply before the week starts, minus $500 million, rounded to $0.1 billion. ${COPY}`,
    tie: "Exactly the target is YES.", trouble: LATE, short: "Result from DefiLlama", source: llama("stablecoin/usd-coin"), alsoRead: null,
    settles: "needs me", why: `${LLAMA} Circle's own stablecoin API is the second source to compare.`,
    // the middle of the 8 weeks to 21 December is a fall of about $470 million: that is why the target is $500 million lower
    lastChecked: "2026-12-24", checked: "DefiLlama: it would have been YES in 4 of the last 8 weeks and NO in 4. Circle's API was read on 26 December ($69.36 billion). It has no past numbers, so those weeks were not compared with it, and it must be read at the result time",
  })),
  weekly("bitcoin-etf-flows", (w) => ({
    picture: "etf-flows",
    title: `Bitcoin ETFs: more money in than out, ${w.from} to ${w.friday}?`,
    question: `Will more money go into the US spot Bitcoin ETFs than out of them from Monday ${w.fromLong} to Friday ${w.fridayLong}?`,
    rule: `The "Total" column of Farside Investors' Bitcoin ETF table, added up for the trading days of that week. Above zero is YES, zero or below is NO. Days when US exchanges are closed do not count. ${COPY}`,
    tie: "Exactly zero is NO.", trouble: LATE, short: "Result from Farside Investors", source: { name: "farside.co.uk", url: "https://farside.co.uk/btc/" }, alsoRead: null,
    settles: "needs me", why: "Farside's page refuses programs. SoSoValue's weekly total, printed by The Block, is the second source to compare.",
    lastChecked: "2026-12-24", checked: "7 to 11 December plus $571 million, 14 to 18 December minus $902 million, the same in both sources",
  })),
] as const;

/** Days when metal and currency markets are open, always at 17:00 UTC (lib/previews.ts chooses them). Days as people write them: "4 Jan", "4 January 2027". */
export type OpenDays = {
  /** The first and the last open day of a week */
  from: string; to: string; fromLong: string; toLong: string; closes: string; start: string; end: string; deadline: string;
  /** 26 and 25 hours before the end, for a price that may be a day old when it decides */
  lateCloses: string; lateKnown: string;
  /** 22:00 UTC on the last open day: US shares have their closing price */
  usClose: string;
  /** One open day, for a market with a target */
  day: string; dayLong: string; dayCloses: string; dayAt: string; dayDeadline: string;
};
/** "$42.50": today's silver price, rounded to $0.50 */
const silverTarget = (price: number | null) => `$${price === null ? "X" : (Math.max(1, Math.round(price / 0.5)) * 0.5).toFixed(2)}`;
// Chainlink has no silver on Arc (its list of Arc feeds, 24 December 2026). Its gold and silver prices on Polygon are written every few
// minutes at most, on Ethereum only once a day or when the price moves 0.3%, so Polygon is read and Ethereum compared.
const METAL_SOURCE: Link = { name: "Chainlink prices on Polygon", url: "https://docs.chain.link/data-feeds/price-feeds/addresses?network=polygon" };
const METAL_WHY = "Chainlink's prices on Polygon and Chainlink's prices on Ethereum.";

/** Metal markets: they move on to the next open days by themselves. `silver`: today's price; without it the target reads "$X". */
export const METALS: readonly { key: string; make: (d: OpenDays, silver: number | null) => Listed }[] = [
  {
    key: "gold-or-silver",
    make: (d) => ({
      key: "gold-or-silver", where: "real-world", country: null, topic: "Metals", picture: { names: ["Gold", "Silver"], icon: "bars" },
      title: `Gold or Silver: which gains more, ${d.from} to ${d.to}?`,
      question: `Which price will gain more from ${d.fromLong}, 17:00 UTC, to ${d.toLong}, 17:00 UTC: gold or silver?`,
      rule: "Chainlink's XAU/USD (gold) and XAG/USD (silver) prices on Polygon, in dollars for one troy ounce. For each metal: the last price at or before the start, the last one at or before the end, and the change in percent, not rounded. Gold is YES, silver is NO. If both fall, the smaller fall wins.",
      tie: "If both changes are exactly the same, there is no result and everyone gets their stake back.",
      trouble: "If one of the four prices is more than 1 hour old at its time, there is no result and everyone gets their stake back.",
      short: "Result from Chainlink", source: METAL_SOURCE, alsoRead: null,
      closes: d.closes, known: d.start, result: d.end, deadline: d.deadline,
      settles: "automatic", why: METAL_WHY,
      lastChecked: "2026-12-24", checked: "both prices read on Polygon and on Ethereum. In 13 weeks gold did better 10 times and silver 3 times (3 of the last 4), the same on both",
    }),
  },
  {
    key: "silver",
    make: (d, silver) => ({
      key: "silver", where: "real-world", country: null, topic: "Metals", picture: "silver",
      title: `Silver at ${silverTarget(silver)} or higher on ${d.day}?`,
      question: `Will silver be at or above ${silverTarget(silver)} for one troy ounce on ${d.dayLong} at 17:00 UTC?`,
      rule: "The last Chainlink XAG/USD price on Polygon at or before that time decides, in dollars for one troy ounce, not rounded. At the target or above is YES, below it is NO.",
      tie: "Exactly the target is YES.",
      trouble: "If that price is more than 1 hour old, there is no result and everyone gets their stake back.",
      short: "Result from Chainlink", source: METAL_SOURCE, alsoRead: null,
      closes: d.dayCloses, known: d.dayAt, result: d.dayAt, deadline: d.dayDeadline,
      settles: "automatic", why: METAL_WHY,
      lastChecked: "2026-12-24", checked: "price read on Polygon and on Ethereum: $42.66 and $42.70",
    }),
  },
];

/**
 * Two currencies: which one is stronger at the end of the week than when the market opened. It fits the contract as it is: the starting
 * price is the one target price, and at or above it is YES. So YES is the currency the feed gives the price of, and it also wins when
 * both prices are equal.
 *
 * Chainlink's feeds on Arc, read on 24 December 2026: a new price every 24 hours, also at weekends (where it stands still), or as soon as
 * it moves 0.5% (euro, pound) or 0.3% (yen). The deciding price can be a day old, so calls close 26 hours before the end.
 */
const currencies = (key: string, feed: "EUR" | "GBP" | "JPY", one: string, names: readonly [string, string], yes: 0 | 1, words: { yes: string; no: string }, say: (price: number) => string, checked: string) => ({
  key,
  make: (d: OpenDays): Listed => ({
    key, where: "real-world", country: null, topic: "Currencies", picture: { names, icon: "note", yes },
    title: `${names[0]} or ${names[1]}: which is stronger, ${d.from} to ${d.to}?`,
    question: `Which will be stronger on ${d.toLong}, 17:00 UTC, than on ${d.fromLong}, 17:00 UTC: ${yes ? words.no : words.yes} or ${yes ? words.yes : words.no}?`,
    rule: `Chainlink's ${feed}/USD price on Arc: how many US dollars ${one} costs. The starting price is its last price when the market opens, on ${d.fromLong} at 17:00 UTC. It is fixed then. The last price at or before the end decides. Higher than the starting price: ${words.yes} wins (YES). Lower: ${words.no} wins (NO).`,
    tie: `If both prices are exactly equal, ${words.yes} wins, because the contract counts the starting price itself as YES.`,
    trouble: "Chainlink writes a new price at least once a day. If the last one is more than 25 hours old at the start, the market does not open. If it is that old at the end, there is no result and everyone gets their stake back.",
    short: "Settled by Chainlink", source: { name: `Chainlink ${feed}/USD on Arc`, url: "https://docs.chain.link/data-feeds/price-feeds/addresses?network=arc" }, alsoRead: null,
    start: { opens: d.start, feed, say },
    closes: d.lateCloses, known: d.lateKnown, result: d.end, deadline: d.deadline,
    settles: "automatic", why: "The contract reads Chainlink's price on Arc by itself.",
    lastChecked: "2026-12-24", checked,
  }),
});
export const CURRENCIES = [
  currencies("euro-or-dollar", "EUR", "one euro", ["Euro", "Dollar"], 0, { yes: "the euro", no: "the US dollar" }, (p) => `$${p.toFixed(5)} for one euro`,
    "all 216 prices of the feed since June read on Arc. In 13 weeks the euro was stronger 3 times and the dollar 10 times"),
  currencies("dollar-or-yen", "JPY", "one Japanese yen", ["Dollar", "Yen"], 1, { yes: "the yen", no: "the US dollar" }, (p) => `$${p.toFixed(8)} for one yen (${(1 / p).toFixed(2)} yen for one dollar)`,
    "all 376 prices of the feed since June read on Arc. In 13 weeks the yen was stronger 5 times and the dollar 8 times"),
  currencies("pound-or-dollar", "GBP", "one British pound", ["Pound", "Dollar"], 0, { yes: "the pound", no: "the US dollar" }, (p) => `$${p.toFixed(5)} for one pound`,
    "all 64 prices of the feed since October read on Arc. In 7 weeks the pound was stronger 2 times and the dollar 5 times"),
] as const;

/** Two shares over the same open days, from closing price to closing price: it moves on by itself and needs no target. */
export const STOCKS: readonly { key: string; make: (d: OpenDays) => Listed }[] = [
  {
    key: "amazon-or-netflix",
    make: (d) => ({
      key: "amazon-or-netflix", where: "real-world", country: null, topic: "Stocks", picture: { names: ["Amazon", "Netflix"], icon: "chart" },
      title: `Amazon or Netflix: which gains more, ${d.from} to ${d.to}?`,
      question: `Which share will gain more from the close on ${d.fromLong} to the close on ${d.toLong}: Amazon (AMZN) or Netflix (NFLX)?`,
      rule: `The "Close" for both days on StockAnalysis: ${CLOSE}. The change in percent is worked out for each share and not rounded. Amazon is YES, Netflix is NO. If both fall, the smaller fall wins. If a share is split in between, its first price is worked back.`,
      tie: "If both changes are exactly the same, there is no result and everyone gets their stake back.",
      trouble: `If the exchange is closed on one of the two days, the next closing price counts for both. ${DOWN}`,
      short: "Result from StockAnalysis", source: stockPage("stocks/amzn"), alsoRead: stockPage("stocks/nflx"),
      closes: d.closes, known: d.start, result: d.usClose, deadline: d.deadline,
      settles: "needs me", why: STOCK_WHY,
      lastChecked: "2026-12-25", checked: "both pages show the close. In 14 weeks Amazon did better 8 times and Netflix 6 times",
    }),
  },
];

/** The first turns of the two cards on the home page. The others follow by themselves (lib/big-markets.ts). */
export const HOME_FIRST: readonly (readonly [string, string])[] = [
  ["bitcoin", "google-or-openai"],
  ["real-madrid-or-barcelona", "euro-or-dollar"],
  ["wizkid-or-davido", "eth-or-sol"],
  ["avengers-doomsday-900", "tinubu-or-obi-lagos"],
  ["gold-or-silver", "elon-musk-posts"],
  ["sp-500", "anthropic-or-openai"],
];
/** These come near the end: a Local one after all other Local ones. */
export const HOME_LAST: readonly string[] = ["us-jobs"];

/** Coins and the gold token: the live Chainlink price makes the target, rounded to `step`. The addresses of the
 * Chainlink feeds are in app/api/market-prices/route.ts. */
export const COINS_CHECKED = "2026-12-24"; // the day these feeds were last checked on docs.chain.link and on Arc
export const COINS = [
  { coin: "BTC", key: "bitcoin", name: "Bitcoin", step: 500, topic: "Crypto", art: "bitcoin", note: null },
  { coin: "ETH", key: "ethereum", name: "Ethereum", step: 25, topic: "Crypto", art: "ethereum", note: null },
  { coin: "SOL", key: "solana", name: "Solana", step: 1, topic: "Crypto", art: "solana", note: null },
  { coin: "HYPE", key: "hype", name: "Hyperliquid (HYPE)", step: 1, topic: "Crypto", art: "hyperliquid", note: null },
  { coin: "XRP", key: "xrp", name: "XRP", step: 0.01, topic: "Crypto", art: "xrp", note: null },
  { coin: "PAXG", key: "gold", name: "Gold token PAXG", step: 25, topic: "Metals", art: "gold", note: "PAXG is a token backed by gold. Its price can differ a little from the price of gold itself." },
] as const;
export type CoinKey = (typeof COINS)[number]["coin"];
