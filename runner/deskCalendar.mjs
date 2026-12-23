// The market desk's calendar: ideas for AI, economy, news and country markets, 23 Dec 2026 to 21 Feb 2027 (a few days more for Nigeria's
// next rate meeting). Every date was read on its official page (`dates`) on 23 Dec 2026. The same list, in words, is in
// docs/REAL_WORLD_PLAN.md, section 7.
//
// These are only DRAFTS. The desk sends them to the phone and creates one only after you approve that exact text.
//
//   dates    the official page the date was read on. null: a day we chose ourselves
//   known    the first moment the answer can be public. Calls must stop at least 1 hour earlier.
//   from     do not suggest it before this time (the question needs a number that comes out first)
//   odds     the matching Polymarket question for the starting chance. null: you give the chance when you approve it
//   anyDay   the answer could become clear on any earlier day, so the desk always refuses it. Kept here to say why.
const at = (iso) => Math.floor(Date.parse(iso) / 1000);
const DAY = 86_400;
const AI = 1, ECONOMY = 2, NEWS = 3;
const US = ' Place: United States.', NG = ' Place: Nigeria.';

const long = (t) => `${new Date(t * 1000).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })}, ${new Date(t * 1000).toISOString().slice(11, 16)} UTC`;
const noResult = (who, day) => `If ${who} by ${day}, there is no result and everyone gets their stake back.`;

const arena = (key, company, day, iso) => ({
  key, topic: AI,
  question: `Will ${company} have the #1 AI model on the Arena text leaderboard on ${day} at 17:00 UTC?`,
  rules: `Read at ${day}, 17:00 UTC: the "Rank" column of the Arena leaderboard Text > Overall, tab "Models", Style Control on. Models marked `
    + `AutoEval are left out. YES if the first-placed model belongs to ${company}. If models tie on rank, the higher Arena score is first. If `
    + `${company} still shares first place with another company, the result is NO. If the page is down, the first reading after it is back counts. `
    + noResult('it cannot be read', long(at(iso) + 7 * DAY)),
  source: 'https://arena.ai/leaderboard/text/overall',
  dates: null, // our own reading day: a leaderboard has no official release date
  lockTime: at(iso) - DAY, known: at(iso), resultTime: at(iso), deadline: at(iso) + 7 * DAY, odds: null,
});

const governor = (key, name, state, resultIso, slug) => ({
  key, topic: NEWS,
  question: `Will INEC declare ${name} the winner of the 2027 ${state} State governor election?`,
  rules: `Only the official declaration by Nigeria's Independent National Electoral Commission (INEC) counts, not media projections or partial `
    + `results. The vote is planned for 6 February 2027. YES if INEC declares ${name} elected. NO if INEC declares another person elected. A `
    + `supplementary vote or second round counts if INEC declares its winner in time. Court cases after that change nothing. `
    + `${noResult('INEC has declared nobody elected', '6 March 2027, 23:00 UTC')}${NG}`,
  source: 'https://www.inecnigeria.org/',
  dates: 'https://inecnigeria.org/elections/calendar',
  lockTime: at('2027-02-05T22:00:00Z'), known: at('2027-02-06T07:30:00Z'), resultTime: at(resultIso), deadline: at('2027-03-06T23:00:00Z'),
  odds: { slug, question: `Will ${name} win the 2027 ${state} State gubernatorial election?` },
});

const unemployment = (key, month, exact, number, iso, from, odds) => ({
  key, topic: ECONOMY,
  question: `Will the US unemployment rate for ${month} be ${exact ? 'exactly' : 'at or above'} ${number}%?`,
  rules: `The number is the US unemployment rate, seasonally adjusted, for ${month}, as printed with one decimal in the first Employment Situation `
    + `news release for that month by the US Bureau of Labor Statistics (BLS). YES if it is ${exact ? `${number} percent. Any other number is NO` : `${number} percent or higher. A lower number is NO`}; `
    + `nothing is rounded again. Later corrections do not count. If the release is late, the first one published counts. `
    + `${noResult('BLS has not published it', long(at(iso) + 28 * DAY))}${US}`,
  source: 'https://www.bls.gov/news.release/empsit.htm',
  dates: 'https://www.bls.gov/schedule/news_release/empsit.htm',
  lockTime: at(iso) - DAY, known: at(iso), resultTime: at(iso), deadline: at(iso) + 28 * DAY, from: from && at(from), odds,
});

export const CALENDAR = [
  // ---- United States ----
  unemployment('us-jobs-dec', 'December 2026', true, '4.0', '2027-01-08T13:30:00Z', null,
    { slug: 'december-unemployment-rate-20270108', question: 'Will the December 2026 unemployment rate be 4.0%?' }),
  unemployment('us-jobs-jan', 'January 2027', false, '4.1', '2027-02-05T13:30:00Z', '2027-01-08T14:00:00Z', null),
  {
    key: 'fed-jan', topic: ECONOMY,
    question: 'Will the Fed raise the top of its interest rate range to 4.50% on 27 January 2027?',
    rules: 'The number is the upper limit of the target range for the federal funds rate in the statement the US Federal Reserve publishes after its '
      + 'meeting of 26 and 27 January 2027, due 27 January, 19:00 UTC (2:00 PM ET). It is 4.25 percent before the meeting. YES if the statement sets '
      + 'the upper limit at 4.50 percent. Any other number, or no change, is NO. If the meeting is moved, the statement of the moved meeting counts. '
      + `${noResult('no statement is published', '10 February 2027, 19:00 UTC')}${US}`,
    source: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',
    dates: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',
    lockTime: at('2027-01-26T14:00:00Z'), known: at('2027-01-27T19:00:00Z'), resultTime: at('2027-01-27T19:00:00Z'), deadline: at('2027-02-10T19:00:00Z'),
    odds: { slug: 'fed-decision-in-january-20260729233815502', question: 'Will the Fed increase interest rates by 25 bps after the January 2027 meeting?' },
  },
  {
    key: 'us-gdp-q4', topic: ECONOMY,
    question: 'Will US GDP growth for the fourth quarter of 2026 be below 1.5%?',
    rules: 'The number is the growth of US real GDP in the fourth quarter of 2026, as a yearly rate, as printed with one decimal in the first (advance) '
      + 'estimate by the US Bureau of Economic Analysis (BEA), due 28 January 2027, 13:30 UTC. YES if it is below 1.5 percent, also when it is '
      + 'negative. Exactly 1.5 percent or more is NO. Later estimates do not count. If the release is late, the first one published counts. '
      + `${noResult('BEA has not published it', '25 February 2027, 13:30 UTC')}${US}`,
    source: 'https://www.bea.gov/data/gdp/gross-domestic-product',
    dates: 'https://www.bea.gov/news/schedule/next-year',
    lockTime: at('2027-01-27T13:30:00Z'), known: at('2027-01-28T13:30:00Z'), resultTime: at('2027-01-28T13:30:00Z'), deadline: at('2027-02-25T13:30:00Z'),
    odds: { slug: 'us-gdp-growth-in-q4-2026', question: 'Will US GDP growth in Q4 2026 be less than 1.5%?' },
  },
  {
    key: 'us-cpi-jan', topic: ECONOMY,
    question: 'Will US yearly inflation (CPI) for January 2027 be at or above 3.3%?',
    rules: 'The number is the 12-month change of the US Consumer Price Index, all items, not seasonally adjusted, for January 2027, as printed with one '
      + 'decimal in the first CPI news release for that month by the US Bureau of Labor Statistics (BLS), due 11 February 2027, 13:30 UTC. YES if it is '
      + '3.3 percent or higher. A lower number is NO; nothing is rounded again. Later corrections do not count. If the release is late, the first one '
      + `published counts. ${noResult('BLS has not published it', '11 March 2027, 13:30 UTC')}${US}`,
    source: 'https://www.bls.gov/news.release/cpi.htm',
    dates: 'https://www.bls.gov/schedule/news_release/cpi.htm',
    lockTime: at('2027-02-10T13:30:00Z'), known: at('2027-02-11T13:30:00Z'), resultTime: at('2027-02-11T13:30:00Z'), deadline: at('2027-03-11T13:30:00Z'),
    from: at('2027-01-13T14:00:00Z'), odds: null,
  },

  // ---- Nigeria ----
  {
    key: 'ng-senate', topic: NEWS,
    question: 'Will the APC win the most seats in the 2027 Nigerian Senate election?',
    rules: "Only official declarations by Nigeria's Independent National Electoral Commission (INEC) count. The vote is planned for 16 January 2027. The "
      + 'seats are counted when INEC has declared a winner in at least 100 of the 109 Senate districts. YES if the All Progressives Congress (APC) then '
      + 'has more seats than every other party. NO if another party has as many or more. Court cases after that change nothing. '
      + `${noResult('INEC has not declared 100 districts', '14 February 2027, 23:00 UTC')}${NG}`,
    source: 'https://www.inecnigeria.org/',
    dates: 'https://inecnigeria.org/elections/calendar',
    lockTime: at('2027-01-15T22:00:00Z'), known: at('2027-01-16T07:30:00Z'), resultTime: at('2027-01-17T23:00:00Z'), deadline: at('2027-02-14T23:00:00Z'),
    odds: { slug: 'nigerian-senate-election-winner', question: 'Will the All Progressives Congress (APC) win the most seats in the 2027 Nigerian Senate election?' },
  },
  governor('ng-lagos', 'Obafemi Hamzat', 'Lagos', '2027-02-07T23:00:00Z', 'lagos-nigeria-governor-election-winner'),
  governor('ng-oyo', 'Sharafadeen Abiodun Alli', 'Oyo', '2027-02-08T23:00:00Z', 'oyo-nigeria-governor-election-winner'),
  {
    key: 'ng-cbn-feb', topic: ECONOMY,
    question: 'Will the Central Bank of Nigeria lower its main interest rate on 23 February 2027?',
    rules: 'The number is the Monetary Policy Rate (MPR) in the communique the Central Bank of Nigeria (CBN) publishes after its meeting of 22 and 23 '
      + 'February 2027. YES if it is lower than the MPR set at the meeting of 23 and 24 November 2026. The same rate or a higher one is NO. Other '
      + 'measures, such as the cash reserve requirement, do not count. If the meeting is moved, the moved meeting counts. '
      + `${noResult('no communique is published', '16 March 2027, 12:00 UTC')}${NG}`,
    source: 'https://www.cbn.gov.ng/MonetaryPolicy/decisions.html',
    dates: 'https://www.cbn.gov.ng/Out/2026/CCD/MPC%20Communique%20No%20165%20of%20November%202026.pdf',
    lockTime: at('2027-02-21T22:00:00Z'), known: at('2027-02-23T09:00:00Z'), resultTime: at('2027-02-23T12:00:00Z'), deadline: at('2027-03-16T12:00:00Z'), odds: null,
  },

  // ---- The world economy ----
  {
    key: 'boe-feb', topic: ECONOMY,
    question: 'Will the Bank of England raise Bank Rate to 4.25% on 4 February 2027?',
    rules: 'The number is Bank Rate in the decision the Bank of England publishes on 4 February 2027, due 12:00 UTC. It is 4 percent before. YES if the '
      + 'decision sets it at 4.25 percent. Any other number, or no change, is NO. If the decision is moved, the moved decision counts. '
      + noResult('no decision is published', '18 February 2027, 12:00 UTC'),
    source: 'https://www.bankofengland.co.uk/monetary-policy',
    dates: 'https://www.bankofengland.co.uk/monetary-policy/upcoming-mpc-dates',
    lockTime: at('2027-02-03T12:00:00Z'), known: at('2027-02-04T12:00:00Z'), resultTime: at('2027-02-04T12:00:00Z'), deadline: at('2027-02-18T12:00:00Z'),
    odds: { slug: 'bank-of-england-decision-in-february-2027', question: 'Will the Bank of England increase the Bank Rate by 25 bps at the February meeting?' },
  },
  {
    key: 'ecb-feb', topic: ECONOMY,
    question: 'Will the European Central Bank keep its deposit rate unchanged on 4 February 2027?',
    rules: 'The number is the deposit facility rate in the decision the European Central Bank (ECB) publishes on 4 February 2027, due 13:15 UTC. YES if '
      + 'the decision keeps it the same as before the meeting. Any change is NO. If the decision is moved, the moved decision counts. '
      + noResult('no decision is published', '18 February 2027, 13:15 UTC'),
    source: 'https://www.ecb.europa.eu/press/govcdec/mopo/html/index.en.html',
    dates: 'https://www.ecb.europa.eu/press/calendars/mgcgc/html/index.en.html',
    lockTime: at('2027-02-03T13:15:00Z'), known: at('2027-02-04T13:15:00Z'), resultTime: at('2027-02-04T13:15:00Z'), deadline: at('2027-02-18T13:15:00Z'),
    odds: { slug: 'ecb-interest-rates-february-2027', question: 'Will the ECB make no change to the deposit facility rate at the February meeting?' },
  },

  // ---- AI ----
  arena('ai-anthropic-jan', 'Anthropic', '15 January 2027', '2027-01-15T17:00:00Z'),
  arena('ai-google-feb', 'Google', '15 February 2027', '2027-02-15T17:00:00Z'),

  // ---- Crypto: weekly price markets are made by the desk itself (deskChecks.mjs). This one shows a refusal. ----
  {
    key: 'eth-glamsterdam', topic: 0, anyDay: true,
    question: "Will Ethereum's Glamsterdam upgrade go live on mainnet on 26 January 2027?",
    rules: 'YES if the upgrade activates on Ethereum mainnet on 26 January 2027 (UTC). Any other day is NO. If this cannot be read, there is no result and everyone gets their stake back.',
    source: 'https://ethereum.org/roadmap/glamsterdam/',
    dates: 'https://ethereum.org/roadmap/glamsterdam/',
    lockTime: at('2027-01-25T14:00:00Z'), known: at('2027-01-26T14:40:23Z'), resultTime: at('2027-01-27T00:00:00Z'), deadline: at('2027-02-03T00:00:00Z'), odds: null,
  },
];
