# The testnet demo on its own free address

A second copy of the site where all four kinds of market work with test USDC. Every page has a yellow line on top: "Testnet demo, no
real money". It is a separate Vercel project, so the live site is never touched.

## Try it on your PC first
In PowerShell:
```
cd C:\Users\Frank\Desktop\arc-arena\web
npm run build:demo
npm run start
```
Open http://localhost:3000. When you are done, put the address file back: `git checkout -- lib/deployment.generated.json`

## Put it online
1. The code must be on GitHub. Pushing the branch `real-world` gives the live project only a *preview* link. **First check** in the
   live project (Settings, then Git or Environments) that its Production Branch is **not** `real-world`.
2. On vercel.com: **Add New**, **Project**, pick the same GitHub repo. This makes a new project; do not open the live one.
3. **Project Name:** for example `matchup-testnet-demo`. Its address becomes that name plus `.vercel.app` if it is still free.
4. **Root Directory:** `web`. Leave "Include files outside the root directory" on: the build reads the `deployments` folder.
5. **Build Command:** switch on Override and type `npm run build:demo`. This fixes the network to testnet, whatever else is set.
6. **Environment Variables:** add only
   - `NEXT_PUBLIC_NETWORK` = `testnet`
   - `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (optional, the same public id as the live site). Also add the new address to the allowed
     domains of that project at dashboard.reown.com, or phone wallets may refuse to connect.

   Do **not** add the Circle or Google keys. A Google wallet is on mainnet with real money, so it stays out of the demo.
7. Press **Deploy**. The first build uses the repo's default branch. Then open the new project's settings, set the **Production Branch**
   to `real-world`, and redeploy.
8. Do **not** add playmatchup.xyz to this project under Domains.

## Check it
- The yellow line is on every page, and Real World and Local show markets with YES and NO.
- The wallet asks for **Arc Testnet**. Test USDC is free at https://faucet.circle.com.
- Search engines are asked to skip the demo.

## What has no result yet
Real World and Local work from start to end; Matchup posts their results.

Up or Down and Coin vs Coin take calls with test USDC, but **nothing settles them on testnet now**. The testnet arena is from 26 October
and answers only to the contract's old function names. The site speaks both (`web/onchain/arenaNames.ts`), the runner only the new ones.
A round without a result can be claimed back in full one hour after it ends. To get real results there, put the present contract on
testnet and run a testnet runner next to it. Both need the owner's yes.

## Take it down
Delete the demo project in Vercel (its own Settings, at the bottom). The live project is not affected.
