// The testnet demo: the normal build with the network fixed to Arc Testnet, whatever the settings around it say. Every market works
// with test USDC, and a yellow "Testnet demo, no real money" line is on every page. For its own Vercel project (docs/TESTNET_DEMO.md).
import { spawnSync } from "node:child_process";

const { status } = spawnSync("npm run build", { shell: true, stdio: "inherit", env: { ...process.env, NEXT_PUBLIC_NETWORK: "testnet" } });
process.exit(status ?? 1);
