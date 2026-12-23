// node --test lib/request-guard.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { createGuard, fromThisSite, LIMITS, UPSTASH_REST_MS, visitorCode } from "./request-guard.ts";

const SITE = "https://www.playmatchup.xyz";
const req = (method: string, headers: Record<string, string>, url = `${SITE}/api/circle`) => new Request(url, { method, headers: { host: new URL(url).host, ...headers } });
const post = (ip = "1.1.1.1") => req("POST", { origin: SITE, "x-real-ip": ip });

const ENV = { UPSTASH_REDIS_REST_URL: "https://upstash.test/", UPSTASH_REDIS_REST_TOKEN: "tok", CIRCLE_API_KEY: "server-secret" };
/** A fake Upstash that counts, or fails the way `mode` says. */
function upstash() {
  const counts = new Map<string, number>();
  const u = {
    mode: "ok" as "ok" | "down" | "500" | "readonly",
    sent: [] as string[],
    fetch: (async (_url: string, init: RequestInit) => {
      u.sent.push(String(init.body));
      if (u.mode === "down") throw new TypeError("fetch failed");
      if (u.mode === "500") return new Response("no", { status: 500 });
      if (u.mode === "readonly") return Response.json([{ error: "NOPERM this user has no permissions to run the 'incr' command" }, { error: "NOPERM" }]);
      const key = JSON.parse(String(init.body))[0][1] as string;
      counts.set(key, (counts.get(key) ?? 0) + 1);
      return Response.json([{ result: counts.get(key) }, { result: 1 }]);
    }) as unknown as typeof fetch,
  };
  return u;
}

test("requests from this site pass; other websites are refused", () => {
  assert.ok(fromThisSite(req("POST", { origin: SITE })));
  assert.ok(fromThisSite(req("POST", { origin: "https://playmatchup.xyz" })));
  assert.ok(fromThisSite(req("GET", { "sec-fetch-site": "same-origin" })));
  assert.ok(fromThisSite(req("GET", {}))); // an old browser says nothing on a plain read
  assert.ok(fromThisSite(req("GET", { "sec-fetch-site": "none" }))); // typed in the address bar
  assert.ok(fromThisSite(req("POST", { origin: "http://localhost:3000" }, "http://localhost:3000/api/circle")));
  assert.ok(fromThisSite(req("POST", { origin: "https://web-abc.vercel.app" }, "https://web-abc.vercel.app/api/circle")));

  for (const origin of ["https://evil.test", "https://www.playmatchup.xyz.evil.test", "https://evil.test/?https://www.playmatchup.xyz", "null", ""]) {
    assert.equal(fromThisSite(req("POST", { origin })), false, `POST ${origin}`);
    assert.equal(fromThisSite(req("GET", { origin })), false, `GET ${origin}`);
  }
  assert.equal(fromThisSite(req("GET", { "sec-fetch-site": "cross-site" })), false);
  assert.equal(fromThisSite(req("GET", { "sec-fetch-site": "same-site" })), false);
  assert.equal(fromThisSite(req("POST", {})), false); // a write must say where it comes from
  assert.equal(fromThisSite(req("POST", { "sec-fetch-site": "none" })), false);
  assert.equal(fromThisSite(req("POST", { origin: SITE }, "https://web-abc.vercel.app/api/circle")), false);
});

test("another website gets 403 and nothing is counted", async () => {
  const u = upstash();
  const r = await createGuard({ fetch: u.fetch, env: ENV })(req("POST", { origin: "https://evil.test" }), "circle");
  assert.equal(r?.status, 403);
  assert.equal(u.sent.length, 0);
});

test("over the limit: 429 with a wait; another visitor and the next minute are not affected", async () => {
  const u = upstash();
  let ms = Date.UTC(2026, 11, 23, 12, 0, 10);
  const guard = createGuard({ fetch: u.fetch, env: ENV, now: () => ms });
  for (let i = 0; i < LIMITS.circle; i++) assert.equal(await guard(post(), "circle"), null, `request ${i + 1}`);
  const r = await guard(post(), "circle");
  assert.equal(r?.status, 429);
  assert.equal(r?.headers.get("retry-after"), "50");
  assert.equal(await guard(post("2.2.2.2"), "circle"), null);
  assert.equal(await guard(post(), "notes"), null); // each group has its own count
  ms += 60_000;
  assert.equal(await guard(post(), "circle"), null);
});

test("two servers share the count through Upstash", async () => {
  const u = upstash();
  const now = () => Date.UTC(2026, 11, 23, 12, 0, 0);
  const a = createGuard({ fetch: u.fetch, env: ENV, now });
  const b = createGuard({ fetch: u.fetch, env: ENV, now });
  for (let i = 0; i < LIMITS.circle / 2; i++) {
    assert.equal(await a(post(), "circle"), null);
    assert.equal(await b(post(), "circle"), null);
  }
  assert.equal((await b(post(), "circle"))?.status, 429);
});

for (const mode of ["down", "500", "readonly"] as const) {
  test(`Upstash ${mode}: sign-in still works, the count goes on in memory, and Upstash is left alone for a while`, async () => {
    const u = upstash();
    u.mode = mode;
    let ms = Date.UTC(2026, 11, 23, 12, 0, 0);
    const guard = createGuard({ fetch: u.fetch, env: ENV, now: () => ms });
    for (let i = 0; i < LIMITS.circle; i++) assert.equal(await guard(post(), "circle"), null);
    assert.equal(u.sent.length, 1);
    assert.equal((await guard(post(), "circle"))?.status, 429);
    ms += UPSTASH_REST_MS + 60_000;
    u.mode = "ok";
    assert.equal(await guard(post(), "circle"), null);
    assert.equal(u.sent.length, 2); // it is asked again
  });
}

test("no Upstash settings at all: memory only", async () => {
  const guard = createGuard({ env: {}, fetch: (() => assert.fail("no request expected")) as unknown as typeof fetch });
  assert.equal(await guard(post(), "circle"), null);
});

test("the visitor's address is never sent to Upstash, and its code changes every day", async () => {
  const u = upstash();
  await createGuard({ fetch: u.fetch, env: ENV })(post("203.0.113.77"), "circle");
  assert.doesNotMatch(u.sent[0], /203\.0\.113\.77|server-secret/);
  const day = Date.UTC(2026, 11, 23);
  assert.notEqual(visitorCode("1.1.1.1", "s", day), visitorCode("1.1.1.1", "s", day + 86_400_000));
  assert.notEqual(visitorCode("1.1.1.1", "s", day), visitorCode("1.1.1.1", "t", day));
});

test("every API route has the guard as its first step", () => {
  const api = path.resolve(import.meta.dirname, "..", "app", "api");
  const routes = fs.readdirSync(api);
  assert.ok(routes.length >= 5);
  for (const r of routes) {
    const text = fs.readFileSync(path.join(api, r, "route.ts"), "utf8");
    const handlers = [...text.matchAll(/export async function (GET|POST|PUT|PATCH|DELETE)\(request: Request\) \{\n {2}const refused = await guard\(request, "/g)];
    assert.equal(handlers.length, [...text.matchAll(/export (async )?function (GET|POST|PUT|PATCH|DELETE)\b/g)].length, r);
    assert.ok(handlers.length > 0, r);
  }
});
