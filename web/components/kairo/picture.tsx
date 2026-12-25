import type { ReactNode } from "react";

import type { Icon } from "@/lib/market-list";
import type { Versus } from "@/lib/previews";
import { cn } from "@/lib/utils";

import { INK } from "./tile";

/** Which part of a wide drawing a small square shows, when its subject is not in the middle. */
const FOCUS: Record<string, string> = { bitcoin: "88% 50%", economy: "78% 50%" };

/** The picture beside a question: one drawing from public/art, or two names for a "this or that" market. Only decoration. */
export function Picture({ art, versus = null, small = false, className }: { art: string | null; versus?: Versus | null; small?: boolean; className?: string }) {
  return (
    <span aria-hidden className={cn("relative flex shrink-0 overflow-hidden rounded-2xl bg-muted", className)}>
      {versus ? (
        <VersusPicture {...versus} small={small} />
      ) : art ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={`/art/${art}.svg`} alt="" width={480} height={270} draggable={false} style={{ objectPosition: FOCUS[art] }} className="h-full min-w-0 flex-1 object-cover" />
      ) : null}
    </span>
  );
}

/** Two halves in two colours, each with its name as large as fits, and a small drawing of the subject where they meet. */
function VersusPicture({ names, icon, small }: Versus & { small: boolean }) {
  return (
    <span className={cn("flex h-full w-full", small ? "flex-col" : "flex-row")}>
      {names.map((name, i) => (
        <span key={name} className={cn("flex min-h-0 min-w-0 flex-1 items-center justify-center", small ? (i ? "pt-[14%]" : "pb-[14%]") : "px-[2%] pb-[12%]")} style={{ background: i ? "var(--color-down)" : "var(--color-up)" }}>
          <Name text={name} small={small} />
        </span>
      ))}
      <span
        className={cn("absolute left-1/2 grid aspect-square -translate-x-1/2 place-items-center rounded-full", small ? "top-1/2 w-[34%] -translate-y-1/2" : "bottom-[7%] h-[36%] max-h-[84px]")}
        style={{ background: INK, color: "white" }}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="w-[62%]">
          {ICONS[icon]}
        </svg>
      </span>
    </span>
  );
}

/** The name fills its half whatever its length: two words go on two lines. */
function Name({ text, small }: { text: string; small: boolean }) {
  const lines = small ? [text] : text.split(" ");
  const longest = Math.max(...lines.map((l) => l.length));
  const width = Math.max(310, longest * 64); // short names often have wide letters (Rema, Dean, Amazon)
  return (
    <svg viewBox={`0 0 ${width} ${lines.length * 96}`} className={cn("h-full max-h-[78%] w-full overflow-visible", small && "max-w-[94%]")} fill={INK} fontWeight={800} fontSize={100} textAnchor="middle" letterSpacing={-3}>
      {lines.map((l, i) => (
        <text key={l} x={width / 2} y={i * 96 + 82}>
          {l}
        </text>
      ))}
    </svg>
  );
}

const ICONS: Record<Icon, ReactNode> = {
  bars: <path d="M9.500 5h5l2 6h-9zM5 13h4.500l2 6H3zM14.500 13H19l2 6h-8.500z" />,
  ballot: <path d="M4 12h16v8H4zM8 12l2-8h6l2 8M10.5 8l1.500 1.500 2.500-3" />,
  chart: <path d="M4 4v16h16M7.500 15.500l4-5 3 2.500 5-6.500M15.500 6.500h4v4" />,
  chip: <path d="M7 7h10v10H7zM10.500 10.500h3v3h-3zM9.500 7V4M14.500 7V4M9.500 20v-3M14.500 20v-3M7 9.500H4M7 14.500H4M20 9.500h-3M20 14.500h-3" />,
  disc: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM6.500 11a5.500 5.500 0 0 1 4-4.200" />,
  football: <path d="M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8.500l3.500 2.600-1.300 4.100H9.800l-1.300-4.100zM12 8.500V3.300M15.500 11.100l5-1.500M14.200 15.200l3 4.200M9.800 15.200l-3 4.200M8.500 11.100l-5-1.500" />,
  microphone: <path d="M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0zM5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M9 21h6" />,
  note: <path d="M3 7h18v10H3zM12 9.500a2.500 2.500 0 1 0 0 5 2.500 2.500 0 0 0 0-5zM6 12h.1M18 12h.1" />,
  swap: <path d="M4 8.500h15M15 4.500l4 4-4 4M20 15.500H5M9 11.500l-4 4 4 4" />,
};
