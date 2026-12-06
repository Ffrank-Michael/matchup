// Bitfinex's request budget, shared by everything in one runner process that asks Bitfinex for trades (review of 6 Dec 2026, finding 4).
//
// Bitfinex counts requests per IP: its documented limits are 10 to 90 a minute per endpoint, and an IP that goes over is blocked
// for 60 s. The BTC, ETH and SOL markets need Bitfinex for their prices, so a block makes their rounds refund. SOL/HYPE ("multi":
// a leg priced from several exchanges) can do without Bitfinex for a try, so it only gets the room the others leave:
//   - every Bitfinex trades request is counted here (sent), and every answer is looked at (answer) for "rate limited";
//   - a multi request may go only when, in the last 60 s, fewer than ROOM requests went in all (this one not counted),
//     fewer than MULTI_PER_MIN multi requests went, and no answer said "rate limited" in the last COOLDOWN_MS.
// So SOL/HYPE sends at most MULTI_PER_MIN (2) Bitfinex requests in any minute, only while the runner is otherwise quiet, and none for
// 2 minutes after a rate limit: under the lowest limit (10) the other markets keep at least 8 a minute for themselves. The budget
// cannot see other processes on the same server (the liquidity probe, the gap loggers): stop those before going live.
// When a multi leg is refused room it leaves Bitfinex out of that try, which counts as a failed exchange (the runner asks again).
// Pure apart from the clock it is given.

export const ROOM = 4;
export const MULTI_PER_MIN = 2;
export const COOLDOWN_MS = 120_000;
const MINUTE_MS = 60_000;
const RATE_LIMITED = /\b429\b|ratelimit|rate limit|ERR_RATE_LIMIT/i;

export function createBitfinexBudget({ nowMs = Date.now, room = ROOM, multiPerMin = MULTI_PER_MIN, cooldownMs = COOLDOWN_MS } = {}) {
  const sent = []; // { ms, multi } of each request, oldest first
  let blockedUntil = 0;
  const prune = () => { while (sent.length && nowMs() - sent[0].ms >= MINUTE_MS) sent.shift(); };
  return {
    /** Count one request, just before it is sent. */
    sent(multi = false) { sent.push({ ms: nowMs(), multi: !!multi }); },
    /** Look at an answer or an error text: "rate limited" (HTTP 429, Bitfinex's "ratelimit" error) starts the cooldown. */
    answer(detail) { if (RATE_LIMITED.test(String(detail ?? ''))) blockedUntil = nowMs() + cooldownMs; },
    /** null when a multi leg may ask Bitfinex now, else the reason it may not. Call it right before sent(true). */
    multiRefusal() {
      prune();
      if (nowMs() < blockedUntil) return `Bitfinex answered "rate limited" less than ${Math.round(cooldownMs / 60_000)} minutes ago`;
      if (sent.length >= room) return `the runner sent ${sent.length} Bitfinex requests in the last minute`;
      const multi = sent.filter((s) => s.multi).length;
      if (multi >= multiPerMin) return `SOL/HYPE already sent ${multi} Bitfinex requests in the last minute`;
      return null;
    },
    /** Requests in the last minute (all, and multi only): for tests and logs. */
    count() { prune(); return { all: sent.length, multi: sent.filter((s) => s.multi).length }; },
  };
}
