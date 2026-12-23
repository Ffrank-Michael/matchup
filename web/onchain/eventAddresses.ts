/**
 * onchain/eventAddresses.ts
 * The EventMarket contract (Real World and Local markets) of each network. null means "no contract there": the site then
 * hides both tabs and reads nothing. lib/home-tabs.test.ts checks that mainnet stays null until a mainnet deployment file
 * exists, and that the testnet address is the one in deployments/arc-testnet-events.json.
 */
export const EVENT_ADDRESSES: { testnet: `0x${string}` | null; mainnet: `0x${string}` | null } = {
  testnet: "0x50269c4f947b46b4177b18848a9e3d13c2a7a2b9",
  mainnet: null,
};
