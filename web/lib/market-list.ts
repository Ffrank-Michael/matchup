// THE LIST: every Real World and Local market the site shows as "Opening soon". To add one, copy a block and change it.
// docs/ADD_A_MARKET.md says what each line means and which checks run. `npm test` fails when something is missing, and warns when a date
// has passed.
//
// All times are UTC. A market leaves the site by itself when its calls would close. Coins and gold are at the bottom (COINS): their
// target comes from the live Chainlink price and their day is always the next Tuesday, so they never run out.
// Plain facts only: nothing here may name odds, players or money, or say that a person, club or company supports Matchup.

export type Topic = "AI" | "Music" | "Football" | "Film" | "Internet" | "Economy" | "Election";
export type Place = "Nigeria" | "United States" | "United Kingdom";
export type Art =
  | "ai" | "bitcoin" | "economy" | "ethereum" | "film" | "football" | "gold" | "hyperliquid" | "internet" | "music" | "news" | "nigeria" | "shares" | "solana" | "united-kingdom" | "united-states" | "xrp";
/** A small drawing in the middle of a "this or that" picture */
export type Icon = "ballot" | "chip" | "disc" | "football" | "microphone";
type Link = { name: string; url: string };

export type Listed = {
  /** The address: /preview/<key> */
  key: string;
  where: "real-world" | "local";
  /** Local only */
  country: Place | null;
  topic: Topic;
  /** The drawing (public/art), or two names for a picture split in two. The first name is YES in the contract, the second is NO. */
  picture: Art | { names: readonly [string, string]; icon: Icon };
  /** Short question: two lines on a card, so at most 56 characters */
  title: string;
  /** The exact question and rule, as they would be stored in the contract */
  question: string;
  rule: string;
  /** What happens on a tie. Needed for every "this or that" market. */
  tie: string | null;
  /** What happens when the page is down, a match is moved, or the source closes */
  trouble: string;
  /** One short line for the card: "Result from ...". Only Chainlink settles a market by itself, and it is not in this list. */
  short: string;
  source: Link;
  /** A second page of the same source, when both sides have their own */
  alsoRead: Link | null;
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
  /** Where the date, the names and the source were checked, and when */
  checked: string;
};

const DOWN = "If the page is down, the first reading after it is back counts.";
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
  checked: "24 Dec 2026: the page opens with Style Control off and lists models of both companies",
});

/** Two artists, who has more monthly listeners */
const listeners = (key: string, a: string, b: string, idA: string, idB: string): Listed => ({
  key, where: "real-world", country: null, topic: "Music", picture: { names: [a, b], icon: "microphone" },
  title: `More Spotify listeners on 31 Jan: ${a} or ${b}?`,
  question: `Who will have more monthly listeners on Spotify on 31 January 2027 at 17:00 UTC: ${a} or ${b}?`,
  rule: `The "monthly listeners" number on each artist's own Spotify page. ${a} is YES, ${b} is NO. Both pages are read and saved with the date and time in the same minute.`,
  tie: "If the two numbers are exactly the same, there is no result and everyone gets their stake back.",
  trouble: "If one page is down, both are read again in the first minute both work. If Spotify stops showing the number, there is no result.",
  short: "Result from Spotify", source: spotify(idA), alsoRead: spotify(idB),
  closes: "2027-01-30T17:00Z", known: "2027-01-31T17:00Z", result: "2027-01-31T17:00Z", deadline: "2027-02-14T17:00Z",
  settles: "needs me", why: "Spotify shows the number only in a real browser, and no second source has it for the same minute.",
  checked: "24 Dec 2026: both artist pages open and show the number",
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
  checked: "24 Dec 2026: nominee and ceremony date on grammy.com. The start time is not published yet, so calls close the evening before in Los Angeles",
});

/** One league match: does `team` win? */
const match = (key: string, home: string, away: string, team: string, day: string, kickoff: string, closes: string, result: string, deadline: string, title: string): Listed => ({
  key, where: "real-world", country: null, topic: "Football", picture: "football", title,
  question: `Will ${team} win the Premier League match ${home} v ${away} on ${day}?`,
  rule: `The final score after 90 minutes and added time, as published by the Premier League. YES if ${team} wins. NO if ${team} loses.`,
  tie: "A draw is NO.",
  trouble: "If the match is postponed or stopped, it counts when it is finished before the deadline. If not, there is no result and everyone gets their stake back. If it is moved to an earlier time, Matchup cancels the market before kick-off and everyone gets their stake back.",
  short: "Result from the Premier League", source: FIXTURES, alsoRead: null,
  closes, known: kickoff, result, deadline,
  settles: "automatic", why: "The Premier League's own data and ESPN's scores.",
  checked: "24 Dec 2026: date and kick-off time in the Premier League's own fixture data",
});

const TABLE_TROUBLE = `Postponed matches change nothing: the table counts as it stands at that time. ${DOWN}`;

export const MARKET_LIST: readonly Listed[] = [
  // ---------------------------------------------------------------- Real World: AI
  aiRace("google-or-openai", "Google", "OpenAI"),
  aiRace("anthropic-or-openai", "Anthropic", "OpenAI"),
  {
    key: "anthropic-shares", where: "real-world", country: null, topic: "AI", picture: "shares",
    title: "Anthropic shares close at $150 or higher on 29 Jan?",
    question: "Will Anthropic shares (Nasdaq: ANT) close at or above $150.00 on Friday 29 January 2027?",
    rule: "The regular closing price on Nasdaq that day, not trades after hours. $150.00 or higher is YES, lower is NO. If the shares are split before then, the price is worked back to the shares of 24 December 2026.",
    tie: null,
    trouble: `If Nasdaq is closed or ANT does not trade that day, the next closing price before the deadline counts. ${DOWN}`,
    short: "Result from the Nasdaq close", source: { name: "stockanalysis.com", url: "https://stockanalysis.com/stocks/ant/history/" }, alsoRead: null,
    closes: "2027-01-28T21:00Z", known: "2027-01-29T21:00Z", result: "2027-01-29T22:00Z", deadline: "2027-02-12T22:00Z",
    settles: "automatic", why: "StockAnalysis and Yahoo Finance both publish the closing price.",
    checked: "24 Dec 2026: ticker on anthropic.com, trading days on nyse.com (Nasdaq has the same holidays), last close $152.91",
  },
  // ---------------------------------------------------------------- Real World: Music
  listeners("wizkid-or-davido", "Wizkid", "Davido", "3tVQdUvClmAT7URs9V3rsp", "0Y3agQaa6g2r0YmHPOO9rh"),
  listeners("burna-boy-or-rema", "Burna Boy", "Rema", "3wcj11K77LjEY1PkEazffa", "46pWGuE3dSwY3bMMXGBvVS"),
  grammy("tems-grammy", "Tems", "Best African Music Performance", "\"Big Daddy\"", "Tems wins the African Music Performance Grammy?"),
  grammy("davido-grammy", "Davido", "Best Global Music Album", "\"Oriadé\"", "Davido wins the Global Music Album Grammy?"),
  // ---------------------------------------------------------------- Real World: Football
  {
    key: "man-united-bottom-three", where: "real-world", country: null, topic: "Football", picture: "football",
    title: "Man United in the bottom three on 31 Jan?",
    question: "Will Manchester United be in the Premier League relegation zone at the end of 31 January 2027?",
    rule: `The Premier League table at midnight UK time at the end of 31 January 2027. Place 18, 19 or 20 is YES, place 17 or higher is NO. ${COPY}`,
    tie: "The place shown in the table decides, also when clubs have the same points.",
    trouble: TABLE_TROUBLE, short: "Result from the Premier League table", source: PL, alsoRead: null,
    // the soonest it can be certain in points: after three more matches, so not before 2 January, 14:20 UTC
    closes: "2027-01-02T10:00Z", known: "2027-01-02T14:00Z", result: "2027-02-01T00:00Z", deadline: "2027-02-15T00:00Z",
    settles: "automatic", why: "The Premier League's own table and ESPN's table.",
    checked: "24 Dec 2026: fixtures and table in the Premier League's own data (Man United 20th, 11 points from 16 matches)",
  },
  {
    key: "arsenal-or-man-city", where: "real-world", country: null, topic: "Football", picture: { names: ["Arsenal", "Man City"], icon: "football" },
    title: "Higher in the table on 31 Jan: Arsenal or Man City?",
    question: "Who will be higher in the Premier League table at the end of 31 January 2027: Arsenal or Manchester City?",
    rule: `The Premier League table at midnight UK time at the end of 31 January 2027. Arsenal is YES, Manchester City is NO. ${COPY}`,
    tie: "With the same points, the place shown in the table decides. If the table gives both the same place, there is no result and everyone gets their stake back.",
    trouble: TABLE_TROUBLE, short: "Result from the Premier League table", source: PL, alsoRead: null,
    // the soonest it can be certain in points: after Man City's match of 3 January, 16:30 UTC
    closes: "2027-01-02T10:00Z", known: "2027-01-03T18:00Z", result: "2027-02-01T00:00Z", deadline: "2027-02-15T00:00Z",
    settles: "automatic", why: "The Premier League's own table and ESPN's table.",
    checked: "24 Dec 2026: fixtures and table in the Premier League's own data (Arsenal 37 points, Man City 31)",
  },
  match("man-city-tottenham", "Manchester City", "Tottenham Hotspur", "Manchester City", "3 January 2027", "2027-01-03T16:30Z", "2027-01-03T14:30Z", "2027-01-03T19:30Z", "2027-01-17T19:30Z", "Man City v Tottenham, 3 Jan: does Man City win?"),
  match("man-united-newcastle", "Manchester United", "Newcastle United", "Manchester United", "7 January 2027", "2027-01-07T20:00Z", "2027-01-07T18:00Z", "2027-01-07T23:00Z", "2027-01-21T23:00Z", "Man United v Newcastle, 7 Jan: does United win?"),
  match("aston-villa-man-united", "Aston Villa", "Manchester United", "Aston Villa", "16 January 2027", "2027-01-16T17:30Z", "2027-01-16T15:30Z", "2027-01-16T20:30Z", "2027-01-30T20:30Z", "Aston Villa v Man United, 16 Jan: does Villa win?"),
  match("man-united-liverpool", "Manchester United", "Liverpool", "Liverpool", "24 January 2027", "2027-01-24T16:30Z", "2027-01-24T14:30Z", "2027-01-24T19:30Z", "2027-02-07T19:30Z", "Man United v Liverpool, 24 Jan: does Liverpool win?"),
  match("man-city-arsenal", "Manchester City", "Arsenal", "Arsenal", "31 January 2027", "2027-01-31T16:30Z", "2027-01-31T14:30Z", "2027-01-31T19:30Z", "2027-02-14T19:30Z", "Man City v Arsenal, 31 Jan: does Arsenal win?"),
  match("arsenal-liverpool", "Arsenal", "Liverpool", "Arsenal", "7 February 2027", "2027-02-07T16:30Z", "2027-02-07T14:30Z", "2027-02-07T19:30Z", "2027-02-21T19:30Z", "Arsenal v Liverpool, 7 Feb: does Arsenal win?"),
  match("tottenham-man-city", "Tottenham Hotspur", "Manchester City", "Manchester City", "10 February 2027", "2027-02-10T20:15Z", "2027-02-10T18:15Z", "2027-02-10T23:15Z", "2027-02-24T23:15Z", "Tottenham v Man City, 10 Feb: does Man City win?"),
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
    checked: "24 Dec 2026: nominations on 21 January and ceremony on 14 March, press.oscars.org",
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
    checked: "24 Dec 2026: the counter works and showed 318 posts for its running week",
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
    checked: "24 Dec 2026: voting day and INEC's final list of candidates, inecnigeria.org",
  },
  {
    key: "tinubu-16-states", where: "local", country: "Nigeria", topic: "Election", picture: "nigeria",
    title: "Tinubu wins 16 states or more on 16 Jan?",
    question: "Will Bola Tinubu get the most votes in 16 or more of Nigeria's 36 states in the presidential election of 16 January 2027?",
    rule: "The state results INEC declares for the first round. A state counts when Bola Tinubu has more votes there than every other candidate. Abuja (FCT) is not a state and does not count. 16 or more is YES, 15 or fewer is NO.",
    tie: "A state where he shares first place does not count.",
    trouble: "If INEC has not declared all 36 states before the deadline, there is no result and everyone gets their stake back, unless the missing states can no longer change the answer.",
    short: "Result from INEC", source: INEC, alsoRead: null,
    closes: "2027-01-15T22:00Z", known: "2027-01-16T07:30Z", result: "2027-01-17T23:00Z", deadline: "2027-02-15T23:00Z",
    settles: "needs me", why: "The state results have to be counted by hand from INEC's announcement.",
    checked: "24 Dec 2026: voting day and INEC's final list of candidates, inecnigeria.org",
  },
  {
    key: "lagos-governor", where: "local", country: "Nigeria", topic: "Election", picture: "nigeria",
    title: "Obafemi Hamzat wins the Lagos governor election?",
    question: "Will INEC declare Obafemi Hamzat the winner of the 2027 Lagos State governor election?",
    rule: "Only the official declaration of Nigeria's Independent National Electoral Commission (INEC) counts. YES if INEC declares Obafemi Hamzat elected, NO if it declares another person. Court cases after that change nothing.",
    tie: "A second vote counts if INEC declares its winner before the deadline.",
    trouble: "If the vote is postponed and nobody is declared before the deadline, there is no result and everyone gets their stake back.",
    short: "Result from INEC", source: INEC, alsoRead: null,
    closes: "2027-02-05T22:00Z", known: "2027-02-06T07:30Z", result: "2027-02-07T23:00Z", deadline: "2027-03-06T23:00Z",
    settles: "needs me", why: "INEC announces the winner in words, and there is no second official source.",
    checked: "24 Dec 2026: voting day (6 February) and INEC's final list for Lagos, inecnigeria.org",
  },
  {
    key: "headies-album", where: "local", country: "Nigeria", topic: "Music", picture: "music",
    title: "Wizkid wins Album of the Year at the Headies?",
    question: "Will Wizkid win Album of the Year at the 18th Headies Awards for \"Morayo\"?",
    rule: "YES if the Headies names Wizkid as a winner of Album of the Year at its Toronto finale of 10 and 11 April 2027, also when the award is shared. Any other outcome is NO.",
    tie: "A shared award counts as a win.",
    trouble: "If the finale is moved, the new date counts as long as it is before the deadline. If it is moved past the deadline, there is no result and everyone gets their stake back.",
    short: "Result from theheadies.com", source: { name: "theheadies.com", url: "https://theheadies.com/18th-headies-nominees/" }, alsoRead: null,
    closes: "2027-04-09T22:00Z", known: "2027-04-10T12:00Z", result: "2027-04-12T12:00Z", deadline: "2027-05-10T12:00Z",
    settles: "needs me", why: "The winner appears on one official page, often as a picture.",
    checked: "24 Dec 2026: nominees and the new date on theheadies.com. The finale has been moved once already",
  },
  {
    key: "nigeria-rate", where: "local", country: "Nigeria", topic: "Economy", picture: "economy",
    title: "Nigeria's central bank lowers its rate on 23 Feb?",
    question: "Will the Central Bank of Nigeria lower its main interest rate at its meeting of 22 and 23 February 2027?",
    rule: "The Monetary Policy Rate in the communique of the Central Bank of Nigeria. Lower than after the meeting of November 2026 is YES. The same or higher is NO. Other measures do not count.",
    tie: null,
    trouble: `If the meeting is moved, the moved meeting counts. ${DOWN}`,
    short: "Result from cbn.gov.ng", source: { name: "cbn.gov.ng", url: "https://www.cbn.gov.ng/MonetaryPolicy/decisions.html" }, alsoRead: null,
    closes: "2027-02-21T22:00Z", known: "2027-02-23T09:00Z", result: "2027-02-23T14:00Z", deadline: "2027-03-16T14:00Z",
    settles: "needs me", why: "The decision comes as a PDF, and there is no second source.",
    checked: "23 Dec 2026: meeting days in the bank's November communique, cbn.gov.ng",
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
    settles: "automatic", why: "The New York Fed and FRED. The desk can already read this one.",
    checked: "24 Dec 2026: meeting days on federalreserve.gov",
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
    settles: "automatic", why: "BLS and FRED. The desk can already read this one.",
    checked: "23 Dec 2026: release day on bls.gov",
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
    settles: "automatic", why: "BLS and FRED. The desk can already read this one.",
    checked: "23 Dec 2026: release day on bls.gov",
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
    settles: "automatic", why: "Box Office Mojo and The Numbers both publish the weekend chart.",
    checked: "24 Dec 2026: release on 15 January at Box Office Mojo and The Numbers",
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
    settles: "automatic", why: "Two separate pages of the Bank of England: the rate page and its rate history.",
    checked: "24 Dec 2026: decision day and today's 4% on bankofengland.co.uk",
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
    checked: "24 Dec 2026: both albums in the current chart (places 5 and 2), officialcharts.com",
  },
];

/** The order of the two cards on the home page: these first, then the others (Nigeria before other countries, soonest result first), then `last`. */
export const HOME_ORDER: { first: readonly string[]; last: readonly string[] } = {
  first: ["wizkid-or-davido", "man-united-bottom-three", "google-or-openai", "bitcoin", "arsenal-or-man-city", "nigeria-election"],
  last: ["nigeria-rate", "fed-rate", "bank-of-england", "us-jobs"],
};

/** Coins and gold: the live Chainlink price makes the target, rounded to `step`. The addresses of the
 * Chainlink feeds are in app/api/market-prices/route.ts. */
export const COINS = [
  { coin: "BTC", key: "bitcoin", name: "Bitcoin", step: 500, topic: "Crypto", art: "bitcoin", note: null },
  { coin: "ETH", key: "ethereum", name: "Ethereum", step: 25, topic: "Crypto", art: "ethereum", note: null },
  { coin: "SOL", key: "solana", name: "Solana", step: 1, topic: "Crypto", art: "solana", note: null },
  { coin: "HYPE", key: "hype", name: "Hyperliquid (HYPE)", step: 1, topic: "Crypto", art: "hyperliquid", note: null },
  { coin: "XRP", key: "xrp", name: "XRP", step: 0.01, topic: "Crypto", art: "xrp", note: null },
  { coin: "PAXG", key: "gold", name: "Gold token PAXG", step: 25, topic: "Gold", art: "gold", note: "PAXG is a token backed by gold. Its price can differ a little from the price of gold itself." },
] as const;
export type CoinKey = (typeof COINS)[number]["coin"];
