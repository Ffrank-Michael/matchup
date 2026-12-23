import { coinArt } from "@/lib/market-titles";
import { cn } from "@/lib/utils";

/** Which part of a wide drawing a small square shows, when its subject is not in the middle. */
const FOCUS: Record<string, string> = { bitcoin: "88% 50%", economy: "78% 50%" };

/** The small picture beside a question: one drawing from public/art, or two side by side for Coin vs Coin. Only decoration. */
export function Picture({ arts, className }: { arts: readonly string[]; className?: string }) {
  return (
    <span aria-hidden className={cn("flex shrink-0 overflow-hidden rounded-2xl bg-muted", className)}>
      {arts.map((art) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={art} src={`/art/${art}.svg`} alt="" width={480} height={270} draggable={false} style={{ objectPosition: FOCUS[art] }} className="h-full min-w-0 flex-1 object-cover" />
      ))}
    </span>
  );
}

/** The pictures of a coin market. A coin without a drawing (HYPE) is left out. */
export const coinArts = (m: { kind: string; key: string; pair: string }) =>
  (m.kind === "ratio" ? m.pair.split("/") : [m.key]).map(coinArt).filter((a): a is string => a !== null);
