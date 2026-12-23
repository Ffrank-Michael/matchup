// node --test onchain/approval.test.ts
import test from "node:test";
import assert from "node:assert/strict";

import { approvalToAsk, DEFAULT_APPROVAL_RAW, MAX_APPROVAL_RAW } from "./approval.ts";
import { MAX_APPROVAL_MICRO, MAX_CALL_MICRO } from "../lib/circle-api.ts";

const usd = (n: number) => BigInt(Math.round(n * 1_000_000));

test("the default is 10 USDC, it covers the largest single call, and the server accepts it", () => {
  assert.equal(DEFAULT_APPROVAL_RAW, usd(10));
  assert.ok(DEFAULT_APPROVAL_RAW >= MAX_CALL_MICRO);
  assert.equal(MAX_APPROVAL_RAW, MAX_APPROVAL_MICRO);
});

test("asks only when what is left is below the call", () => {
  assert.equal(approvalToAsk(usd(5), usd(5)), null);
  assert.equal(approvalToAsk(usd(50), usd(10)), null); // someone who gave 50 before the change is not asked again
  assert.equal(approvalToAsk(usd(4.999999), usd(5)), usd(10));
  assert.equal(approvalToAsk(0n, usd(1), usd(3)), usd(3));
  assert.equal(approvalToAsk(0n, usd(5), usd(3)), usd(5)); // never below the call
  assert.equal(approvalToAsk(0n, usd(5), usd(1000)), usd(50)); // never above the maximum
});

test("several calls in a row all go through, and the permission never passes 10 USDC", () => {
  // an ERC-20 as the chain does it: approve sets the permission, a call takes its amount from it (or reverts)
  let allowance = 0n;
  let asked = 0;
  for (const call of [3, 3, 3, 3, 10, 0.5, 10, 7.25, 2.75, 1].map(usd)) {
    const ask = approvalToAsk(allowance, call);
    if (ask !== null) {
      allowance = ask;
      asked++;
    }
    assert.ok(allowance <= usd(10));
    assert.ok(allowance >= call, "the call would revert");
    allowance -= call;
  }
  assert.equal(asked, 7);
});
