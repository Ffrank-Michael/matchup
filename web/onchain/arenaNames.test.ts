// node --test onchain/arenaNames.test.ts
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ARENA_ABI } from "./abi.ts";
import { arenaNames } from "./arenaNames.ts";

const arena = (f: string): string => JSON.parse(fs.readFileSync(path.resolve(import.meta.dirname, "..", "..", "deployments", f), "utf8")).arena.address;
const NEW = { nextRound: "nextCallableRound", placeCall: "placeCall", callEvent: "CallPlaced" };

test("mainnet, an unknown arena and no arena use the contract's present names", () => {
  for (const a of [arena("arc-mainnet.json"), "0x1111111111111111111111111111111111111111", null]) assert.deepEqual(arenaNames(a), NEW);
});

test("the October testnet arena uses its old names, with the same inputs and outputs", () => {
  const old = arenaNames("0xC4F9032673b14d66eded44d1a9d939c42d027a02");
  const entry = (name: string) => { const e = ARENA_ABI.find((x) => x.name === name); assert.ok(e, name); return { ...e, name: "" }; };
  for (const k of ["nextRound", "placeCall"] as const) {
    assert.notEqual(old[k], NEW[k]);
    assert.deepEqual(entry(old[k]), entry(NEW[k]));
  }
  assert.notEqual(old.callEvent, NEW.callEvent);
});

test("nothing calls the arena by a fixed name", () => {
  for (const f of ["useMarkets.ts", "useMakeCall.ts", "useChainLog.ts", "useLiveCalls.ts", "useMyOlderRounds.ts", "useRoundCalls.ts"]) {
    assert.doesNotMatch(fs.readFileSync(path.join(import.meta.dirname, f), "utf8"), /functionName: "(nextCallableRound|placeCall)"|toEventSelector\("CallPlaced/, f);
  }
});
