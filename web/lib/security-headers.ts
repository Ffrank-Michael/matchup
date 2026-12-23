// The security headers every page and API answer carries (used by next.config.ts).
//
// ENFORCED now:
//   Content-Security-Policy: frame-ancestors 'none'   no other website can show ours inside its own page
//   X-Frame-Options: DENY                             the same, for old browsers
//   X-Content-Type-Options, Referrer-Policy, Permissions-Policy
//
// REPORT ONLY for now (the browser writes a line in its console, and blocks nothing): the full policy in CSP_REPORT_ONLY. It lists
// every address the site, WalletConnect, browser wallets and Circle's Google window are expected to use. docs/SECURITY_HEADERS.md
// says what to test on the live site before it is enforced.

/** Where the browser may load each kind of thing from. Kept as data so a test can check it. */
export const CSP_SOURCES: Record<string, string[]> = {
  "default-src": ["'self'"],
  // 'unsafe-inline': the pages are built ahead of time (cacheComponents), so Next's own small inline scripts cannot carry a one-time
  // code. No 'unsafe-eval': Circle's package tries it once to see what the browser can do, and carries on without it.
  "script-src": ["'self'", "'unsafe-inline'"],
  "style-src": ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
  "font-src": ["'self'", "data:", "https://fonts.gstatic.com", "https://fonts.reown.com"],
  // wallet icons: WalletConnect's list, and the icon each browser wallet announces (data:)
  "img-src": ["'self'", "data:", "blob:", "https://*.walletconnect.com", "https://*.walletconnect.org", "https://*.web3modal.org", "https://*.reown.com"],
  "connect-src": [
    "'self'",
    "https://rpc.mainnet.arc.io",
    "https://rpc.testnet.arc.io",
    "https://explorer.arc.io",
    "https://explorer.testnet.arc.io",
    "https://api-pub.bitfinex.com",
    "wss://api-pub.bitfinex.com",
    "https://*.walletconnect.com",
    "wss://*.walletconnect.com",
    "https://*.walletconnect.org",
    "wss://*.walletconnect.org",
    "https://*.web3modal.org",
    "https://*.reown.com",
    // Circle's sign-in package (it is built on Firebase)
    "https://*.circle.com",
    "https://*.googleapis.com",
  ],
  "frame-src": ["https://pw-auth.circle.com", "https://verify.walletconnect.com", "https://verify.walletconnect.org", "https://secure.walletconnect.com", "https://secure.walletconnect.org"],
  "worker-src": ["'self'", "blob:"],
  "manifest-src": ["'self'"],
  "object-src": ["'none'"],
  "base-uri": ["'self'"],
  "form-action": ["'self'"],
  "frame-ancestors": ["'none'"],
};

export const CSP_ENFORCED = "frame-ancestors 'none'";

/** The full policy as one header line. `dev`: `next dev` needs eval and its own reload socket. */
export function cspReportOnly(dev = false): string {
  return Object.entries(CSP_SOURCES)
    .map(([name, sources]) => {
      const extra = !dev ? [] : name === "script-src" ? ["'unsafe-eval'"] : name === "connect-src" ? ["ws://localhost:*"] : [];
      return [name, ...sources, ...extra].join(" ");
    })
    .join("; ");
}

/** Device features the site never uses, switched off for the page and anything inside it. The clipboard is left alone (copy buttons). */
export const PERMISSIONS_POLICY = ["camera", "microphone", "geolocation", "payment", "usb", "serial", "bluetooth", "midi", "accelerometer", "gyroscope", "magnetometer", "display-capture", "browsing-topics"]
  .map((f) => `${f}=()`)
  .join(", ");

export function securityHeaders(dev = false): { key: string; value: string }[] {
  return [
    { key: "Content-Security-Policy", value: CSP_ENFORCED },
    { key: "Content-Security-Policy-Report-Only", value: cspReportOnly(dev) },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "X-Content-Type-Options", value: "nosniff" },
    // other sites learn only that the visitor came from www.playmatchup.xyz, never which page (WalletConnect checks the site's name)
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
  ];
}
