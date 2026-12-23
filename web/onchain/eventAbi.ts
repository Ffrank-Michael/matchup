/** onchain/eventAbi.ts: the parts of contracts/EventMarket.sol the site uses. */
const TERMS = [
  { name: "question", type: "string" },
  { name: "rules", type: "string" },
  { name: "source", type: "string" },
  { name: "topic", type: "uint8" },
  { name: "settlement", type: "uint8" },
  { name: "startYesBps", type: "uint16" },
  { name: "lockTime", type: "uint40" },
  { name: "resultTime", type: "uint40" },
  { name: "deadline", type: "uint40" },
  { name: "lossLimit", type: "uint128" },
  { name: "maxStake", type: "uint128" },
  { name: "feed", type: "address" },
  { name: "strike", type: "int256" },
  { name: "maxPriceAge", type: "uint32" },
  { name: "resolver", type: "address" },
  { name: "challengeBond", type: "uint128" },
] as const;
const STATE = [
  { name: "status", type: "uint8" },
  { name: "proposedYes", type: "bool" },
  { name: "bondState", type: "uint8" },
  { name: "proposedAt", type: "uint40" },
  { name: "challengedAt", type: "uint40" },
  { name: "challenger", type: "address" },
  { name: "yesShares", type: "uint128" },
  { name: "noShares", type: "uint128" },
  { name: "totalStake", type: "uint128" },
  { name: "liquidity", type: "uint256" },
  { name: "feedRoundId", type: "uint80" },
  { name: "feedPrice", type: "int256" },
  { name: "evidence", type: "string" },
  { name: "rulingEvidence", type: "string" },
] as const;
const ID = { name: "marketId", type: "uint256" } as const;
const error = <const N extends string>(name: N) => ({ type: "error", name, inputs: [] }) as const;

export const EVENT_ABI = [
  { type: "function", name: "marketCount", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "getMarket", stateMutability: "view", inputs: [ID], outputs: [{ name: "terms", type: "tuple", components: TERMS }, { name: "state", type: "tuple", components: STATE }] },
  { type: "function", name: "currentStatus", stateMutability: "view", inputs: [ID], outputs: [{ type: "uint8" }] },
  { type: "function", name: "yesPrice", stateMutability: "view", inputs: [ID], outputs: [{ type: "uint256" }] },
  {
    type: "function", name: "positions", stateMutability: "view", inputs: [ID, { name: "player", type: "address" }],
    outputs: [{ name: "stake", type: "uint128" }, { name: "shares", type: "uint128" }, { name: "yes", type: "bool" }, { name: "claimed", type: "bool" }],
  },
  {
    type: "function", name: "claimable", stateMutability: "view", inputs: [ID, { name: "player", type: "address" }],
    outputs: [{ name: "paid", type: "uint256" }, { name: "fee", type: "uint256" }, { name: "bondShare", type: "uint256" }],
  },
  {
    type: "function", name: "quoteCall", stateMutability: "view",
    inputs: [ID, { name: "player", type: "address" }, { name: "yes", type: "bool" }, { name: "amount", type: "uint256" }],
    outputs: [{ name: "shares", type: "uint256" }, { name: "payoutIfWin", type: "uint256" }, { name: "newPrice", type: "uint256" }],
  },
  {
    type: "function", name: "placeCall", stateMutability: "nonpayable",
    inputs: [ID, { name: "yes", type: "bool" }, { name: "amount", type: "uint256" }, { name: "minShares", type: "uint256" }],
    outputs: [{ name: "shares", type: "uint256" }],
  },
  { type: "function", name: "claim", stateMutability: "nonpayable", inputs: [ID], outputs: [{ name: "paid", type: "uint256" }] },
  { type: "error", name: "MarketNotFound", inputs: [ID] },
  { type: "error", name: "WrongStatus", inputs: [{ name: "status", type: "uint8" }] },
  { type: "error", name: "OverWalletLimit", inputs: [{ name: "total", type: "uint256" }, { name: "limit", type: "uint256" }] },
  { type: "error", name: "SharesBelowMinimum", inputs: [{ name: "shares", type: "uint256" }, { name: "minShares", type: "uint256" }] },
  error("CallsClosed"),
  error("OwnerCannotCall"),
  error("CallTooSmall"),
  error("OneSidePerWallet"),
  error("NoProfitPossible"),
  error("LossLimitBroken"),
  error("NothingToClaim"),
] as const;
