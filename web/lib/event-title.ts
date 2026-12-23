// Short titles for the Real World and Local markets, made from the exact question on the chain, with the day in the visitor's own
// time zone: "Bitcoin at $48,000 or higher on 29 Dec?". The exact question always stays on the market's page under "Exact rule".
// A question none of the patterns know keeps its own words, only shorter. No React and no network, so it can be tested.
import { plainQuestion } from "./events.ts";

/** "29 Dec" in the visitor's time zone. */
export const shortDay = (sec: number, timeZone?: string) => new Date(sec * 1000).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone }).replace("Sept", "Sep");

const MONTH = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";
const level = (word: string, n: string) => (word === "exactly" ? `exactly ${n}%` : `at ${n}% or higher`);

export function shortTitle(e: { question: string; resultTime: number }, timeZone?: string): string {
  const q = plainQuestion(e.question);
  const day = shortDay(e.resultTime, timeZone);
  let m: RegExpExecArray | null;
  if ((m = /^Will (.+?) be at or above (\$[\d,.]*\d) (?:on|at) .+UTC\?$/.exec(q))) return `${m[1]} at ${m[2].replace(/\.00$/, "")} or higher on ${day}?`;
  if ((m = /^Will (.+?) have the #1 AI model on .+UTC\?$/.exec(q))) return `${m[1]} has the #1 AI model on ${day}?`;
  if ((m = /^Will US yearly inflation \(CPI\) for (\w+) \d{4} be (exactly|at or above) ([\d.]+)%\?$/.exec(q))) return `US inflation ${level(m[2], m[3])} for ${m[1]}?`;
  if ((m = /^Will the US unemployment rate for (\w+) \d{4} be (exactly|at or above) ([\d.]+)%\?$/.exec(q))) return `US unemployment ${level(m[2], m[3])} for ${m[1]}?`;
  if ((m = /^Will INEC declare (.+?) the winner of Nigeria's (\d{4}) presidential election\?$/.exec(q))) return `${m[1]} wins Nigeria's ${m[2]} election?`;
  if ((m = /^Will INEC declare (.+?) the winner of the (\d{4}) (.+?) State governor election\?$/.exec(q))) return `${m[1]} wins the ${m[2]} ${m[3]} governor election?`;
  return q
    .replace(new RegExp(`\\b(on|at) \\d{1,2} ${MONTH} \\d{4} at \\d{2}:\\d{2} UTC`), `on ${day}`)
    .replace(new RegExp(`\\b(\\d{1,2}) (${MONTH}) \\d{4}\\b`), (_, d: string, month: string) => `${d} ${month.slice(0, 3)}`);
}
