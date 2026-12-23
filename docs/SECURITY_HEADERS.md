# The site's security headers, and what to test before enforcing the full policy

The headers are in `web/lib/security-headers.ts` and go out with every page and API answer.

| Header | State | What it does |
|---|---|---|
| `Content-Security-Policy: frame-ancestors 'none'`, `X-Frame-Options: DENY` | **Enforced** | No other website can show ours inside its own page and trick people into clicking. |
| `X-Content-Type-Options: nosniff` | **Enforced** | The browser does not guess file types. |
| `Referrer-Policy: strict-origin-when-cross-origin` | **Enforced** | Other sites learn only our address, never which page. |
| `Permissions-Policy` | **Enforced** | Camera, microphone, location, payments and others are off. |
| `Content-Security-Policy-Report-Only` (the full policy) | **Report only** | Lists every address the site may load from or talk to. For now the browser only writes a line in its console, and blocks nothing. |

## Test on the live site, after the next deploy

Do this on a computer in Chrome, with the console open (F12 > Console, filter: `Content Security`). Each line in red or yellow that says
"violates the following Content Security Policy directive" names an address. **Copy every such line**: it is either something the policy
must allow, or something that should not be there. Then repeat 1 to 6 on a phone, to see that nothing broke.

1. Home page, a market, How it works, Terms and Privacy: open each, wait a minute. Prices move, the chart is drawn.
2. **MetaMask** (and one other browser wallet, such as Rabby): connect, reload, disconnect. Its icon shows in the list.
3. **WalletConnect on a computer**: the QR window opens with wallet icons and its own font; scan it with a phone; connect.
4. **WalletConnect on a phone**: the list of wallets opens, a wallet app opens and comes back connected.
5. **Continue with Google**: Google's page, back to the site, Circle's window opens **inside** the page, the wallet and balance show.
6. **A real small call (0.50 USDC), a claim, and Send**, once with a browser wallet, once with WalletConnect, once with Google: every confirmation
   screen opens. This spends real USDC.
7. Share a market link, and use a copy button.
8. Leave the page open for 10 minutes with a wallet connected through WalletConnect.
9. Framing: on https://www.w3schools.com/html/tryit.asp?filename=tryhtml_iframe_height_width put `https://www.playmatchup.xyz` in the
   `src`. The frame must stay empty ("refused to connect").

**One line is expected and fine:** "Evaluating a string as JavaScript ... 'unsafe-eval'" when you press Continue with Google. Circle's package tries
this once to see what the browser can do, and carries on when it is refused.

Browser add-ons can cause lines too: test in a window with only the wallet add-on switched on.

**To enforce it:** when all of this gives no line for two or three days, make `CSP_ENFORCED` the full policy (the text `cspReportOnly()` returns)
and test the list again right after the deploy. If something breaks, Vercel's Instant Rollback puts the old site back in seconds.

**One honest limit:** the policy allows small scripts written inside the page (`'unsafe-inline'`), because the pages are built ahead of time. So
it limits where a bad script could send things, but does not by itself stop one that got into the page.
