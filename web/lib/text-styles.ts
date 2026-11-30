// The few text styles the home page uses, defined once so every block looks the same (Tailwind classes, no React).
//   SECTION_HEADING  the page's sections ("Up or Down", "Coin vs Coin"): big, medium weight
//   SECTION_NOTE     the smaller, lighter words next to a section heading ("· 1 hour rounds")
//   HEADING          the tiles ("Who's calling?", "Your call", "Live calls" ...)
//   CARD_TITLE       the name on a market card ("BTC") or a Coin vs Coin panel ("ETH")
//   CAPTION          small grey text on a card ("last hour")
// The section headings use the site's sans font (Geist): the "matchup" wordmark is drawn as outlines in a wide geometric face
// the site does not load, so there is no matching web font to use.
// Headings never get side padding: their left edge is the left edge of the cards (or the tile content) under them.

export const SECTION_HEADING = "text-[22px] font-medium leading-tight tracking-[-0.02em] lg:text-[26px]";
export const SECTION_NOTE = "text-[14px] font-normal tracking-normal text-muted-foreground lg:text-[16px]";
export const HEADING = "text-[17px] font-semibold leading-tight tracking-tight lg:text-[19px]";
export const CARD_TITLE = "text-[13px] font-semibold leading-tight tracking-tight lg:text-[15px]";
export const CAPTION = "text-[11px] font-medium leading-tight text-muted-foreground";
