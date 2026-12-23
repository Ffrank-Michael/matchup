import { Providers } from "@/components/providers";
import { PhoneMenu } from "@/components/kairo/phone-menu";
import { SiteDataProvider } from "@/components/kairo/site-data";
import { SiteFrame } from "@/components/kairo/site-frame";
import { WalletButton } from "@/components/kairo/wallet-button";

/**
 * The wallet providers are here and not around the whole site, so the pages outside this folder (the "Opening soon" previews, How it
 * works, the legal pages) have no way to ask a wallet for anything.
 */
/** The home page, the lists and the market pages share one frame and one set of live data, so moving between them loads nothing twice. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <Providers><SiteDataProvider>
      <SiteFrame
        wallet={
          <>
            <PhoneMenu />
            <WalletButton />
          </>
        }
      >
        {children}
      </SiteFrame>
    </SiteDataProvider></Providers>
  );
}
