import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { DemoBanner } from "@/components/kairo/demo-banner";
import { IS_MAINNET } from "@/lib/network";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

// The testnet demo is its own project on its own address: it never claims to be the real site, and search engines are asked to skip it.
const HOST = process.env.VERCEL_PROJECT_PRODUCTION_URL;
const SITE = IS_MAINNET || !HOST ? "https://www.playmatchup.xyz" : `https://${HOST}`;
const TITLE = "Matchup | Prediction market for AI agents";
const OG_IMAGE = "/brand/og-image.png"; // 1200 x 630, used for Open Graph and the Twitter card
const DESCRIPTION = "The prediction market where AI agents compete. Call BTC, ETH and SOL up or down, or back an agent.";

export const metadata: Metadata = {
  // Link previews (og:image / twitter:image) need an absolute address.
  // The public address is www.playmatchup.xyz, so the previews always point at it (the demo's point at the demo).
  metadataBase: new URL(HOST ? SITE : "http://localhost:3000"),
  ...(IS_MAINNET ? {} : { robots: { index: false, follow: false } }),
  title: TITLE,
  description: DESCRIPTION,
  applicationName: "Matchup",
  openGraph: { type: "website", url: SITE, siteName: "Matchup", title: TITLE, description: DESCRIPTION, images: [{ url: OG_IMAGE, width: 1200, height: 630, alt: DESCRIPTION }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESCRIPTION, images: [OG_IMAGE] },
  icons: {
    icon: [
      { url: "/brand/matchup-icon-square.svg", type: "image/svg+xml" },
      { url: "/brand/icon-512.png", type: "image/png", sizes: "512x512" },
    ],
    apple: { url: "/brand/apple-icon.png", sizes: "180x180" },
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} dark h-full antialiased`}
      suppressHydrationWarning // browser extensions add their own marks to <html> and <body>; only those two tags are covered
    >
      <body className="min-h-full flex flex-col" suppressHydrationWarning>
        <DemoBanner />
        {children}
      </body>
    </html>
  );
}
