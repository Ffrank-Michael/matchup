// node --test lib/security-headers.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

import { CSP_SOURCES, cspReportOnly, securityHeaders } from "./security-headers.ts";

const get = (name: string, dev = false) => securityHeaders(dev).find((h) => h.key === name)?.value ?? "";
const web = path.resolve(import.meta.dirname, "..");

test("no other site can frame ours, enforced (not only reported)", () => {
  assert.equal(get("Content-Security-Policy"), "frame-ancestors 'none'");
  assert.equal(get("X-Frame-Options"), "DENY");
  assert.equal(get("X-Content-Type-Options"), "nosniff");
  assert.equal(get("Referrer-Policy"), "strict-origin-when-cross-origin");
  assert.match(get("Permissions-Policy"), /camera=\(\).*geolocation=\(\).*payment=\(\)/);
  assert.doesNotMatch(get("Permissions-Policy"), /clipboard/); // the copy buttons need it
});

test("the full policy is report only: nothing it lists can break sign-in yet", () => {
  assert.doesNotMatch(get("Content-Security-Policy"), /script-src|connect-src|default-src/);
  assert.match(get("Content-Security-Policy-Report-Only"), /default-src 'self'; script-src/);
});

test("the policy is valid: one line, no eval or plain http outside development, no bare wildcard", () => {
  const live = cspReportOnly();
  assert.doesNotMatch(live, /[\r\n]|unsafe-eval|http:|ws:|localhost/);
  assert.match(cspReportOnly(true), /'unsafe-eval'/);
  for (const [name, list] of Object.entries(CSP_SOURCES)) for (const s of list) assert.notEqual(s, "*", name);
});

test("next.config.ts sends them on every path", () => {
  const config = fs.readFileSync(path.join(web, "next.config.ts"), "utf8");
  assert.match(config, /source: "\/:path\*", headers: securityHeaders\(/);
});

test("the site's own addresses are allowed to be called", () => {
  const connect = CSP_SOURCES["connect-src"];
  const chains = fs.readFileSync(path.join(web, "onchain", "chains.ts"), "utf8");
  for (const [, url] of chains.matchAll(/(?:http: \[|url: )"(https:\/\/[^"]+)"/g)) assert.ok(connect.includes(url), url);
  const google = fs.readFileSync(path.join(web, "lib", "use-google-wallet.tsx"), "utf8");
  const ui = /CIRCLE_UI_ORIGIN = "([^"]+)"/.exec(google)?.[1] ?? "missing";
  assert.ok(CSP_SOURCES["frame-src"].includes(ui), ui);
});
