// The checks every market in lib/market-list.ts must pass, and the warning when few are left. No React and no network.
import { MARKET_LIST, type Listed } from "./market-list.ts";

const HOUR = 3_600;
const DAY = 24 * HOUR;
export const at = (iso: string) => Date.parse(iso) / 1000;
export const TITLE_MAX = 56;
/** The contract stores at most this many bytes per text */
export const TEXT_MAX = 1_000;
/** A check of the date and the source is good for this many days */
export const CHECK_DAYS = 14;
export const MIN_LEFT = { "real-world": 8, local: 4 } as const;

const day = (iso: string) => `${new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })}, ${iso.slice(11, 16)} UTC`;

/** The whole rule in one text, as the contract would store it. */
export const fullRule = (m: Listed) =>
  [m.rule, m.tie && `Tie: ${m.tie}`, m.trouble, `Read at ${day(m.result)}. No result by ${day(m.deadline)}: everyone gets their full stake back.`, m.country && `Place: ${m.country}.`].filter(Boolean).join(" ");

const link = (url: string) => /^https:\/\/[^\s]+\.[^\s]+$/.test(url);

/** Everything wrong with a market, in plain words. [] = fine. */
export function problemsIn(m: Listed, nowSec: number): string[] {
  const no: string[] = [];
  const say = (bad: boolean, text: string) => {
    if (bad) no.push(`${m.key || "(no key)"}: ${text}`);
  };
  const [closes, known, result, deadline] = [m.closes, m.known, m.result, m.deadline].map((t) => (/^\d{4}-\d\d-\d\dT\d\d:\d\dZ$/.test(t ?? "") ? at(t) : NaN));
  say(!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(m.key ?? ""), "the key must be small letters, numbers and dashes");
  say(!m.source?.name || !link(m.source?.url ?? ""), "there is no source with an https link");
  say(Number.isNaN(closes), "there is no closing time");
  say(Number.isNaN(known), "it does not say when the answer can first be known");
  say(Number.isNaN(result), "there is no time to read the result");
  say(Number.isNaN(deadline), "there is no deadline");
  say(known - closes < HOUR, "calls must close at least 1 hour before the answer can be known");
  say(result - closes < HOUR || result < known, "the result time is too early");
  say(deadline - result < 7 * DAY, "the deadline must be at least 7 days after the result time");
  say(deadline - result > 30 * DAY, "the contract allows at most 30 days from the result time to the deadline");
  say(result - nowSec > 365 * DAY, "the contract allows at most a year until the result");
  const pair = typeof m.picture === "object";
  say(pair && !(m.tie ?? "").trim(), "a this-or-that market needs a tie rule");
  say(typeof m.picture === "object" && (m.picture.names.length !== 2 || m.picture.names[0] === m.picture.names[1] || m.picture.names.some((n) => !n.trim())), "it needs two different names");
  say(!m.title?.endsWith("?") || !m.question?.endsWith("?"), "the title and the question must end with a question mark");
  say((m.title ?? "").length > TITLE_MAX, `the title has more than ${TITLE_MAX} characters, too long for two lines`);
  say(!pair && !/\bYES\b[\s\S]*\bNO\b/.test(`${m.rule} ${m.tie ?? ""}`), "the rule must say what is YES and what is NO");
  say(!(m.trouble ?? "").trim(), "it does not say what happens when something goes wrong");
  say(!m.settles || !(m.why ?? "").trim() || !(m.checked ?? "").trim(), "it needs settles, why and checked");
  say(!/^\d{4}-\d\d-\d\d$/.test(m.lastChecked ?? "") || Number.isNaN(Date.parse(m.lastChecked)), "it does not say when it was last checked");
  say((m.where === "local") !== (m.country !== null), "a Local market needs a country, a Real World one has none");
  const bytes = (s: string) => new TextEncoder().encode(s).length;
  say(bytes(m.question ?? "") > TEXT_MAX || (!Number.isNaN(result) && !Number.isNaN(deadline) && bytes(fullRule(m)) > TEXT_MAX), `the question or the whole rule is longer than ${TEXT_MAX} bytes`);
  const words = [m.title, m.question, m.rule, m.tie, m.trouble, m.short].join(" ");
  say(/\u2014|\b(bets?|betting|wagers?|odds|sponsor\w*|partner\w*|endors\w*|official(ly)? support\w*)\b/i.test(words), "it uses a word we do not use on the site");
  return no;
}

/** Over: the site has stopped showing it. Only a warning, nothing breaks. */
export const expiredWarnings = (nowSec: number, list: readonly Listed[] = MARKET_LIST): string[] =>
  list.filter((m) => at(m.closes) <= nowSec).map((m) => `${m.key}: its closing time has passed (${m.closes}). The site no longer shows it. Delete it from the list`);

/** Markets still on the site whose date and source were last checked more than 14 days ago. */
export const staleWarnings = (nowSec: number, list: readonly Pick<Listed, "key" | "closes" | "lastChecked">[]): string[] =>
  list
    .filter((m) => at(m.closes) > nowSec && nowSec - Date.parse(m.lastChecked) / 1000 > CHECK_DAYS * DAY)
    .map((m) => `${m.key}: last checked on ${m.lastChecked}, more than ${CHECK_DAYS} days ago. Check its date and source again before it takes real money`);

/** How many markets with a date still take calls. */
export const marketsLeft = (nowSec: number, list: readonly Listed[] = MARKET_LIST) => ({
  "real-world": list.filter((m) => m.where === "real-world" && at(m.closes) > nowSec).length,
  local: list.filter((m) => m.where === "local" && at(m.closes) > nowSec).length,
});

const NAMES = { "real-world": "Real World", local: "Local" } as const;
/** The short warning when a tab runs low. `rolling`: Real World markets that never end (coins, metals, currencies, shares and weekly ones). */
export function lowWarnings(nowSec: number, rolling: number, list: readonly Listed[] = MARKET_LIST): string[] {
  const left = marketsLeft(nowSec, list);
  return (["real-world", "local"] as const).flatMap((w) => {
    const n = left[w] + (w === "real-world" ? rolling : 0);
    return n < MIN_LEFT[w] ? [`Only ${n} ${NAMES[w]} market${n === 1 ? "" : "s"} left. Add new ones: docs/ADD_A_MARKET.md`] : [];
  });
}
