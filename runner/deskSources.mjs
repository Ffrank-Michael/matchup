// Where the market desk reads numbers. Two separate addresses for each, and no number at all unless both give the same one.
//
// Honest note: FRED (the St. Louis Fed) copies the BLS numbers, so for US inflation and jobs the second source catches a broken
// page, a wrong month or a reading mistake, but not a mistake made by BLS itself. That is fine: the rules of those markets say BLS decides.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Reads a public address, trying again when the connection drops. */
export async function readText(url, { fetchFn = fetch, tries = 4, wait = 1000 } = {}) {
  for (let i = 1; ; i++) {
    try {
      const res = await fetchFn(url, { signal: AbortSignal.timeout(8_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (e) {
      if (i >= tries) throw new Error(`could not read ${new URL(url).host} (${e.cause?.code || e.message})`);
      await sleep(wait * i);
    }
  }
}

const bls = async (series, year, month, o) => {
  const j = JSON.parse(await readText(`https://api.bls.gov/publicAPI/v2/timeseries/data/${series}`, o));
  const v = j?.Results?.series?.[0]?.data?.find((d) => d.year === String(year) && d.period === `M${String(month).padStart(2, '0')}`)?.value;
  return /^\d+(\.\d+)?$/.test(v ?? '') ? v : null;
};
const fred = async (series, date, o) => {
  const text = await readText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${series}&cosd=${date}&coed=${date}`, o);
  const v = text.split(/\r?\n/).map((l) => l.split(',')).find((l) => l[0] === date)?.[1];
  return /^\d+(\.\d+)?$/.test(v ?? '') ? v : null;
};

/** The 12-month change with one decimal, from two index numbers, in whole numbers. null when it is too close to a rounding edge. */
export function yearlyChange(now, before) {
  const n = BigInt(Math.round(Number(now) * 1000)), b = BigInt(Math.round(Number(before) * 1000));
  const tenThousandths = Number(((n - b) * 1_000_000n) / b); // 33412 = 3.3412 %
  const tenth = Math.round(tenThousandths / 1000);
  if (Math.abs(Math.abs(tenThousandths - tenth * 1000) - 500) <= 2) return null;
  return (tenth / 10).toFixed(1);
}

const day = (y, m) => `${y}-${String(m).padStart(2, '0')}-01`;

/** The kinds of question the desk can read by itself. Everything else is checked by hand. */
export const READERS = [
  {
    name: 'US inflation', source: 'https://www.bls.gov/news.release/cpi.htm', names: ['BLS', 'FRED'],
    match: /^Will US yearly inflation \(CPI\) for (\w+) (\d{4}) be (exactly|at or above) (\d+\.\d)%\?$/,
    async read([, month, year], o) {
      const m = MONTHS.indexOf(month) + 1, y = Number(year);
      const pair = async (f) => { const [a, b] = await Promise.all([f(y), f(y - 1)]); return a && b ? yearlyChange(a, b) : null; };
      return Promise.all([pair((yy) => bls('CUUR0000SA0', yy, m, o)), pair((yy) => fred('CPIAUCNS', day(yy, m), o))]);
    },
    yes: ([, , , kind, target], n) => (kind === 'exactly' ? Number(n) === Number(target) : Number(n) >= Number(target)),
  },
  {
    name: 'US unemployment', source: 'https://www.bls.gov/news.release/empsit.htm', names: ['BLS', 'FRED'],
    match: /^Will the US unemployment rate for (\w+) (\d{4}) be (exactly|at or above) (\d+\.\d)%\?$/,
    async read([, month, year], o) {
      const m = MONTHS.indexOf(month) + 1;
      return Promise.all([bls('LNS14000000', year, m, o), fred('UNRATE', day(year, m), o)]);
    },
    yes: ([, , , kind, target], n) => (kind === 'exactly' ? Number(n) === Number(target) : Number(n) >= Number(target)),
  },
  {
    name: 'Fed rate', source: 'https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm', names: ['New York Fed', 'FRED'],
    match: /^Will the Fed raise the top of its interest rate range to (\d+\.\d\d)% on (\d+) (\w+) (\d{4})\?$/,
    async read([, , d, month, year], o) {
      // a new range starts the day after the decision
      const next = new Date(Date.UTC(Number(year), MONTHS.indexOf(month), Number(d) + 1)).toISOString().slice(0, 10);
      const ny = async () => {
        const j = JSON.parse(await readText('https://markets.newyorkfed.org/api/rates/unsecured/effr/last/10.json', o));
        const v = j?.refRates?.find((r) => r.effectiveDate === next)?.targetRateTo;
        return typeof v === 'number' ? v.toFixed(2) : null;
      };
      const second = async () => { const v = await fred('DFEDTARU', next, o); return v === null ? null : Number(v).toFixed(2); };
      return Promise.all([ny(), second()]);
    },
    yes: ([, target], n) => Number(n) === Number(target),
  },
];

const FRESH = 3 * 86_400; // later than this a corrected number could be online: check by hand

/**
 * The result of a market, only when two sources agree. { ok: true, yes, detail } or { ok: false, wait, detail }.
 * wait: true means the number is just not out yet, so looking again later can help.
 */
export async function readResult(m, now, o) {
  const kind = READERS.find((r) => r.match.test(m.question));
  if (!kind || m.source !== kind.source) return { ok: false, wait: false, detail: 'this kind of result has no automatic reader' };
  if (now <= m.resultTime) return { ok: false, wait: true, detail: 'it is too early' };
  if (now > m.resultTime + FRESH) return { ok: false, wait: false, detail: 'it is more than 3 days old, so a corrected number could be online' };
  const parts = kind.match.exec(m.question);
  let got;
  try { got = await kind.read(parts, o); } catch (e) { return { ok: false, wait: true, detail: e.message }; }
  const said = kind.names.map((n, i) => `${n}: ${got[i] ?? 'nothing yet'}`).join(', ');
  if (got.some((n) => n === null)) return { ok: false, wait: true, detail: said };
  if (got[0] !== got[1]) return { ok: false, wait: false, detail: `the two sources disagree. ${said}` };
  return { ok: true, yes: kind.yes(parts, got[0]), detail: said };
}

/** Polymarket's YES price for one exact question, in hundredths of a percent, or null when it has none. */
export async function readOdds(odds, o) {
  if (!odds) return null;
  const [event] = JSON.parse(await readText(`https://gamma-api.polymarket.com/events?slug=${encodeURIComponent(odds.slug)}`, o));
  const m = event?.markets?.find((x) => x.question === odds.question && x.active && !x.closed);
  const yes = m ? Number(JSON.parse(m.outcomePrices)[0]) : NaN;
  return yes > 0 && yes < 1 ? Math.round(yes * 100) * 100 : null;
}

/** The last trade on Bitfinex, only when a second exchange (Gemini, else Kraken, else Coinbase) is within 2%. In dollars. */
export async function readCoin(coin, o) {
  const from = async (url, pick, tries) => {
    const n = Number(pick(JSON.parse(await readText(url, { tries, ...o }))));
    if (!(n > 0)) throw new Error(`no ${coin} price at ${new URL(url).host}`);
    return n;
  };
  // One after the other on purpose: Node looks up only four addresses at a time, so asking all at once lets a dead one block the rest.
  const second = async () => {
    for (const [url, pick] of [
      [`https://api.gemini.com/v1/pubticker/${coin.toLowerCase()}usd`, (j) => j?.last],
      [`https://api.kraken.com/0/public/Ticker?pair=${coin}USD`, (j) => Object.values(j?.result ?? {})[0]?.c?.[0]],
      [`https://api.exchange.coinbase.com/products/${coin}-USD/ticker`, (j) => j?.price],
    ]) { try { return await from(url, pick, 2); } catch { /* the next one */ } }
    throw new Error(`no second exchange answered for ${coin}`);
  };
  const [a, b] = await Promise.all([from(`https://api-pub.bitfinex.com/v2/ticker/t${coin}USD`, (j) => j?.[6], 4), second()]);
  if (Math.abs(a - b) / b > 0.02) throw new Error(`the ${coin} price differs too much between Bitfinex (${a}) and a second exchange (${b})`);
  return a;
}
