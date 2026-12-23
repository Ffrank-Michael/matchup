/**
 * onchain/arenaNames.ts
 * The testnet arena was deployed on 26 October 2026, three days before two functions and one event of the contract got new names. It
 * takes the same inputs, gives the same answers and has the same money rules, but answers only to the old names. Everything that calls
 * the arena or reads its events takes the names from here. The choice hangs on that one address: a newer arena uses the new names.
 */
const OLD_NAMES_ARENA = "0xc4f9032673b14d66eded44d1a9d939c42d027a02";

export function arenaNames(arena: string | null) {
  const old = arena?.toLowerCase() === OLD_NAMES_ARENA;
  return {
    // typed as the new names: both are in ARENA_ABI with the same inputs and outputs
    nextRound: (old ? "nextBettableRound" : "nextCallableRound") as "nextCallableRound",
    placeCall: (old ? "placeBet" : "placeCall") as "placeCall",
    /** The name of the event a call leaves behind: name(uint256 marketId, uint256 roundIndex, address player, bool up, uint256 amount) */
    callEvent: (old ? "BetPlaced" : "CallPlaced") as "CallPlaced",
  };
}
