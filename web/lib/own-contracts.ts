// Every Matchup contract on both Arc networks, and USDC itself. None of them can give back USDC that is simply sent to it, so the wallet
// menu refuses them as an address to send to. lib/wallet-send.test.ts checks this list against the files in deployments/.
export const OWN_CONTRACTS: readonly string[] = [
  "0x3600000000000000000000000000000000000000", // USDC, both networks
  "0xcA11bde05977b3631167028862bE2a173976CA11", // Multicall3, the reading helper the site uses
  // Arc mainnet
  "0xaebac196c76a2c9338a30aef663e4799ffa0d364", // arena
  "0x2dea2ea4cffd8a201d54d3ab1567f28c2ed49758", // first arena
  "0x15dbb61c92fd8c301a19b769d984491731afab60",
  "0xdbb8d2106f1e45aa5287b666a4c8841bead356c0",
  "0x5f6952050147e922c7aa1264896aa62bafbc5462",
  "0xcfa995124bad86aCd262518EE292De25E49A5A61",
  "0xE5f52107edd032ff42869465bDCD80821c5D30fE",
  "0x29c1Dd513338dc4D19c53b72Da00ad6d0a636888",
  "0x953E668F395a76283ff73CCd26ACaEC96a057F9A",
  "0xF1E294CB4a750156661667cbA69123f3279F9E5e",
  "0xfd32cf3e61b3aeaa76c29a59be7db450ebe7acc2",
  "0x765fc8acd7e11855da1ddb67b84cd57e0f80ee44",
  "0x1ff132b7bf86350651610b8c04ac5e76b7c86c0c",
  "0xa109B535C70C8Be9995be64Bb6751AcDB27e03De",
  "0x50FCDD99D6762D1C170DC6A9111db944AEE6D364",
  "0x2d04D354f5fDaE3De723df475745B0a9B4edf90C",
  // Arc testnet
  "0xc4f9032673b14d66eded44d1a9d939c42d027a02", // arena
  "0xec52762e8f91b2380d39cf2d03101412a8a3530c", // first arena
  "0x50269c4f947b46b4177b18848a9e3d13c2a7a2b9", // Real World and Local markets
  "0xbedb9f42fec4640fe77372f169e7a5be96fd3910",
  "0x0078011b069e45b60ad547d71b638a149b027f22",
  "0x5e036746221c450b6adc8c9c40bf12b8ebe86563",
  "0xf69f4d7d3638e9eee23c4e1732fe3368ef14c761",
  "0x4297d11db1cf2e8284fdc53c91cf9955f2746356",
  "0xf19da0665493500ebd12e9687dad487efb876447",
  "0xa333796b69bff21b8b3c813236f530bc125b5ace",
  "0x1d9dff093702d516b71317fa40532476b601dbb8",
  "0xf2b8852c17e140d3a130d159e98b2205855349fa",
  "0x433d105172d62e56dbeaa02d5a11c8d8bee73592",
  "0x223529d22029ad40c266efc8dcf7318949ed5f36",
  "0x817565f3dea6ad50e8bfb9f4835168d729012a17",
];
