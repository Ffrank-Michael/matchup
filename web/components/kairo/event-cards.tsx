"use client";

import * as React from "react";

import { artOf, chances, countryOf, isFinished, localDate, PHASE_TEXT, phaseOf, plainQuestion, usesTestPrices, type Phase } from "@/lib/events";
import { IS_MAINNET } from "@/lib/network";
import { HEADING } from "@/lib/text-styles";
import { cn } from "@/lib/utils";
import { EVENT_CONTRACT, type EventRow } from "@/onchain";

import { INK } from "./tile";

/** Opens the call panel for a market with a side already chosen. */
export type OnCall = (id: number, yes: boolean) => void;

export function EventPicture({ event, className }: { event: EventRow; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={`/art/${artOf(event, countryOf(event, EVENT_CONTRACT))}.svg`} alt="" width={480} height={270} draggable={false} className={cn("object-cover", className)} />
  );
}

const tag = "whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold leading-tight";
export function EventTags({ event, phase, className }: { event: EventRow; phase: Phase; className?: string }) {
  return (
    <span className={cn("flex flex-wrap gap-1.5", className)}>
      <span className={cn(tag, "border-border text-muted-foreground")}>{event.topic}</span>
      {IS_MAINNET ? null : <span className={cn(tag, "border-amber-300/40 text-amber-200")}>Testnet</span>}
      {usesTestPrices(event) ? <span className={cn(tag, "border-amber-300/40 text-amber-200")}>Test prices</span> : null}
      {phase === "open" ? null : <span className={cn(tag, "border-border bg-muted text-foreground")}>{PHASE_TEXT[phase]}</span>}
    </span>
  );
}

/** YES in green, NO in purple, each with its chance. Clicking opens the call panel with that side chosen. */
export function ChanceButtons({ event, phase, onCall, big }: { event: EventRow; phase: Phase; onCall: OnCall; big?: boolean }) {
  const c = chances(event.yes);
  return (
    <div className="grid grid-cols-2 gap-2">
      {([[true, "YES", c.yes, "var(--color-up)"], [false, "NO", c.no, "var(--color-down)"]] as const).map(([yes, word, chance, colour]) => (
        <button
          key={word}
          type="button"
          disabled={phase !== "open"}
          onClick={() => onCall(event.id, yes)}
          aria-label={`Call ${word}, ${chance}% chance: ${plainQuestion(event.question)}`}
          className={cn(
            "flex items-center justify-center gap-2 rounded-2xl font-bold tabular-nums transition-[filter,transform] hover:brightness-110 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:brightness-100",
            big ? "h-16 text-[20px]" : "h-11 text-[14px]",
          )}
          style={{ background: colour, color: INK }}
        >
          {word} <span className="font-mono">{chance}%</span>
        </button>
      ))}
    </div>
  );
}

const closeLine = (e: EventRow, phase: Phase) =>
  phase === "open" ? `Calls close ${localDate(e.lockTime)}` : phase === "waiting" ? `Result from ${localDate(e.resultTime)}` : `Calls closed ${localDate(e.lockTime)}`;

const SWIPE = 40; // px sideways that count as a swipe

/** The large card at the top of Real World. It moves only when someone uses the arrows or swipes. */
export function FeaturedEvent({ events, nowSec, onCall }: { events: EventRow[]; nowSec: number; onCall: OnCall }) {
  const [at, setAt] = React.useState(0);
  const from = React.useRef<{ x: number; y: number } | null>(null);
  const i = Math.min(at, events.length - 1);
  const e = events[i];
  const phase = phaseOf(e.status, e.lockTime, nowSec);
  const move = (by: number) => setAt((i + by + events.length) % events.length);
  const arrow =
    "grid size-11 place-items-center rounded-full border border-border bg-background/70 text-[18px] leading-none backdrop-blur-sm transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";
  return (
    <section
      aria-roledescription="carousel"
      aria-label="Featured markets"
      data-testid="featured-event"
      onTouchStart={(t) => {
        from.current = { x: t.touches[0].clientX, y: t.touches[0].clientY };
      }}
      onTouchEnd={(t) => {
        const start = from.current;
        from.current = null;
        if (!start || events.length < 2) return;
        const dx = t.changedTouches[0].clientX - start.x;
        const dy = t.changedTouches[0].clientY - start.y;
        if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5) move(dx < 0 ? 1 : -1);
      }}
      className="kairo-rise grid touch-pan-y overflow-hidden rounded-[26px] border border-border bg-card lg:grid-cols-[1.15fr_1fr]"
    >
      <div className="relative">
        <EventPicture event={e} className="aspect-[16/9] w-full lg:absolute lg:inset-0 lg:aspect-auto lg:h-full" />
        {events.length > 1 ? (
          <div className="absolute bottom-3 right-3 flex items-center gap-2">
            <button type="button" aria-label="Previous market" onClick={() => move(-1)} className={arrow}>
              ←
            </button>
            <span className="rounded-full bg-background/70 px-2.5 py-1 font-mono text-[12px] tabular-nums backdrop-blur-sm">
              {i + 1} / {events.length}
            </span>
            <button type="button" aria-label="Next market" onClick={() => move(1)} className={arrow}>
              →
            </button>
          </div>
        ) : null}
      </div>
      <div className="flex flex-col p-5 lg:min-h-[340px] lg:p-7">
        <EventTags event={e} phase={phase} />
        <h3 aria-live="polite" className="mb-2 mt-3 min-h-[4lh] text-[20px] font-semibold leading-snug tracking-[-0.02em] sm:min-h-0 lg:text-[26px]">
          {plainQuestion(e.question)}
        </h3>
        <p className="mb-5 text-[13px] text-muted-foreground">{closeLine(e, phase)}</p>
        <div className="mt-auto">
          <ChanceButtons event={e} phase={phase} onCall={onCall} big />
        </div>
      </div>
    </section>
  );
}

/** The smaller picture cards. */
export function EventGrid({ events, nowSec, onCall }: { events: EventRow[]; nowSec: number; onCall: OnCall }) {
  return (
    <ul data-testid="event-grid" className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {events.map((e, i) => {
        const phase = phaseOf(e.status, e.lockTime, nowSec);
        return (
          <li
            key={e.id}
            data-testid={`event-${e.id}`}
            className="kairo-rise flex flex-col overflow-hidden rounded-[26px] border border-border bg-card"
            style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}
          >
            <div className="flex flex-1 gap-3 p-4 sm:flex-col sm:gap-0 sm:p-0">
              <EventPicture event={e} className="size-[84px] shrink-0 rounded-2xl sm:aspect-[16/9] sm:h-auto sm:w-full sm:rounded-none" />
              <div className="min-w-0 flex-1 sm:p-4 sm:pb-3">
                <EventTags event={e} phase={phase} />
                <h3 className="mt-2 text-[14px] font-semibold leading-snug tracking-[-0.01em] sm:text-[15px]">{plainQuestion(e.question)}</h3>
                <p className="mt-1.5 text-[12px] text-muted-foreground">{closeLine(e, phase)}</p>
              </div>
            </div>
            <div className="px-4 pb-4">
              <ChanceButtons event={e} phase={phase} onCall={onCall} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Finished markets, newest first: the question and how it ended. Nothing when there are none. */
export function PastResults({ events, nowSec }: { events: EventRow[]; nowSec: number }) {
  const [all, setAll] = React.useState(false);
  const done = events.filter((e) => isFinished(phaseOf(e.status, e.lockTime, nowSec))).sort((a, b) => b.resultTime - a.resultTime);
  if (!done.length) return null;
  return (
    <section aria-labelledby="past-results" data-testid="past-results" className="rounded-[26px] border border-border bg-card p-5">
      <h2 id="past-results" className={cn(HEADING, "mb-2")}>
        Past results
      </h2>
      <ul className="divide-y divide-border">
        {(all ? done : done.slice(0, 6)).map((e) => {
          const phase = phaseOf(e.status, e.lockTime, nowSec);
          return (
            <li key={e.id} className="flex items-center gap-3 py-3">
              <EventPicture event={e} className="size-11 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1">
                <p className="text-[13px] font-medium leading-snug">{plainQuestion(e.question)}</p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {countryOf(e, EVENT_CONTRACT) ?? e.topic} · {localDate(e.resultTime)}
                </p>
              </div>
              <span
                className="shrink-0 rounded-full px-2.5 py-1 text-[12px] font-bold"
                style={phase === "refunded" ? { background: "var(--color-muted)" } : { background: phase === "yes" ? "var(--color-up)" : "var(--color-down)", color: INK }}
              >
                {phase === "refunded" ? "Refunded" : phase === "yes" ? "YES" : "NO"}
              </span>
            </li>
          );
        })}
      </ul>
      {done.length > 6 && !all ? (
        <button type="button" onClick={() => setAll(true)} className="mt-2 text-[13px] font-semibold underline underline-offset-2">
          Show all {done.length}
        </button>
      ) : null}
    </section>
  );
}
