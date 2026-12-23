// The door in front of every API route (app/api/*): refuses requests that come from other websites, and limits how many requests
// one visitor can make.
//
// OTHER WEBSITES: a browser says where a request comes from (Sec-Fetch-Site, Origin). If that is not this site, the answer is 403.
// Programs such as curl can leave those headers out or make them up, so this stops other people's web PAGES, not scripts; the limit
// below is what slows scripts down. POST (Circle) must name our own address; GET may leave it out (old browsers do).
//
// THE LIMIT: a count per visitor, per route group, per minute.
//   1. In Upstash, so all of Vercel's servers share one count. The visitor is a keyed hash of the IP address that changes every day,
//      never the address itself, and each count deletes itself after two minutes.
//   2. If Upstash is not set up, is down, is slow (over UPSTASH_TIMEOUT_MS), or its token may only read, a count in this server's
//      own memory is used instead. It is weaker (each server counts alone) but never blocks sign-in: people within the limit go on.
//      After a failure Upstash is left alone for UPSTASH_REST_MS, so an outage does not slow every request down.
import { createHmac } from "node:crypto";

export const WINDOW_SEC = 60;
export const UPSTASH_TIMEOUT_MS = 800;
export const UPSTASH_REST_MS = 30_000;

/** Requests per visitor per minute. One Google player uses about 10 Circle requests to sign in, and one every few seconds while a
 *  call is being confirmed; many people can share one address (a school, a phone network), so these are generous. */
export const LIMITS = { circle: 120, notes: 240, guide: 240, prices: 60 } as const;
export type RouteGroup = keyof typeof LIMITS;

const PRODUCTION = new Set(["www.playmatchup.xyz", "playmatchup.xyz"]);

const hostOf = (value: string | null): string | null => {
  if (!value) return null;
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return null;
  }
};

/** True when the request comes from this site's own pages. Pure. */
export function fromThisSite(request: Request): boolean {
  const own = (request.headers.get("host") ?? hostOf(request.url) ?? "").toLowerCase(); // also right for previews and localhost
  const ok = (host: string | null) => host !== null && (host === own || (PRODUCTION.has(host) && PRODUCTION.has(own)));
  const origin = request.headers.get("origin");
  if (origin !== null) return ok(hostOf(origin)); // "null" (a sandboxed page) is refused too
  const site = request.headers.get("sec-fetch-site");
  if (site !== null && site !== "same-origin") {
    // "none" is a person typing the address: fine for reading
    return site === "none" && request.method === "GET";
  }
  if (request.method === "GET") return true;
  return site === "same-origin" || ok(hostOf(request.headers.get("referer")));
}

/** The visitor's address as Vercel gives it (x-real-ip and x-forwarded-for are set by Vercel itself; a visitor cannot choose them). */
export function visitorAddress(request: Request): string {
  return request.headers.get("x-real-ip")?.trim() || request.headers.get("x-forwarded-for")?.split(",")[0].trim() || "unknown";
}

/** A short code for the visitor that is different every day and cannot be turned back into the address without the server's secret. */
export function visitorCode(address: string, secret: string, nowMs: number): string {
  const day = new Date(nowMs).toISOString().slice(0, 10);
  return createHmac("sha256", secret || "matchup").update(`${day}:${address}`).digest("hex").slice(0, 24);
}

type Env = Record<string, string | undefined>;
type Deps = { fetch?: typeof fetch; now?: () => number; env?: Env };

/** Counts in this server's memory: the fallback. */
export function memoryCounter() {
  const counts = new Map<string, number>();
  let window = -1;
  return (key: string, w: number): number => {
    if (w !== window) {
      counts.clear(); // a new minute
      window = w;
    }
    if (counts.size > 20_000 && !counts.has(key)) counts.clear(); // never let it grow without end
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n;
  };
}

export function createGuard(deps: Deps = {}) {
  const now = deps.now ?? (() => Date.now());
  const inMemory = memoryCounter();
  let restUntil = 0;
  let warnedAt = -Infinity;

  async function inUpstash(url: string, token: string, key: string): Promise<number> {
    const res = await (deps.fetch ?? fetch)(`${url}/pipeline`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify([
        ["INCR", key],
        ["EXPIRE", key, String(WINDOW_SEC * 2)],
      ]),
      signal: AbortSignal.timeout(UPSTASH_TIMEOUT_MS),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body: unknown = await res.json();
    const first = Array.isArray(body) ? (body[0] as { result?: unknown } | null) : null;
    if (typeof first?.result !== "number") throw new Error("it refused to count (is the token read-only?)");
    return first.result;
  }

  /** null: let the request through. A Response: send that instead. Never throws. */
  return async function guard(request: Request, group: RouteGroup): Promise<Response | null> {
    const headers = { "cache-control": "no-store" };
    if (!fromThisSite(request)) return Response.json({ error: "This address only answers the Matchup site" }, { status: 403, headers });

    const env = deps.env ?? process.env;
    const url = (env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL ?? "").replace(/\/+$/, "");
    const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN ?? "";
    const ms = now();
    const window = Math.floor(ms / 1000 / WINDOW_SEC);
    const who = visitorCode(visitorAddress(request), env.CIRCLE_API_KEY || token, ms);
    let count = inMemory(`${group}:${who}`, window); // always kept, so a failure in the middle of a minute does not start from zero
    if (url && token && ms >= restUntil && count <= LIMITS[group]) {
      try {
        count = Math.max(count, await inUpstash(url, token, `matchup:limit:${group}:${window}:${who}`));
      } catch (e) {
        restUntil = now() + UPSTASH_REST_MS;
        if (now() - warnedAt > 10 * 60_000) {
          warnedAt = now();
          console.warn(`[limit] Upstash did not count (${e instanceof Error ? e.message.slice(0, 80) : "error"}): counting in memory instead`);
        }
      }
    }
    if (count <= LIMITS[group]) return null;
    const wait = Math.max(1, (window + 1) * WINDOW_SEC - Math.floor(ms / 1000));
    return Response.json({ error: "Too many requests. Please wait a minute and try again." }, { status: 429, headers: { ...headers, "retry-after": String(wait) } });
  };
}

/** The guard the routes use. */
export const guard = createGuard();
