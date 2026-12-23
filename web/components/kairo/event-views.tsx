"use client";

import * as React from "react";

import { COUNTRIES, isFinished, phaseOf, placesOf, TOPICS, type EventTopic } from "@/lib/events";
import { cn } from "@/lib/utils";
import { EVENT_CONTRACT, type EventRow } from "@/onchain";

import { EventGrid, FeaturedEvent, PastResults, type OnCall } from "./event-cards";
import { MarketSection } from "./market-section";

type ViewProps = { events: EventRow[] | null; failed: boolean; nowSec: number | null; onCall: OnCall };

function Note({ children }: { children: React.ReactNode }) {
  return (
    <p role="status" className="rounded-[26px] border border-dashed border-border px-5 py-8 text-center text-[14px] text-muted-foreground">
      {children}
    </p>
  );
}
const waitText = (failed: boolean) => (failed ? "Could not read the markets from Arc. Trying again." : "Loading markets…");

function Choices<T extends string>({ label, options, value, onPick }: { label: string; options: readonly T[]; value: T; onPick: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => (
        <button
          key={o}
          type="button"
          aria-pressed={o === value}
          onClick={() => onPick(o)}
          className={cn(
            "h-10 rounded-full border px-3.5 text-[13px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
            o === value ? "border-up bg-up/15 text-up" : "border-border text-muted-foreground hover:text-foreground",
          )}
        >
          {o}
        </button>
      ))}
    </div>
  );
}

/** Markets that can be called come first, then those waiting for a result; each group by the time its calls close. */
const inOrder = (nowSec: number) => (a: EventRow, b: EventRow) =>
  Number(phaseOf(a.status, a.lockTime, nowSec) !== "open") - Number(phaseOf(b.status, b.lockTime, nowSec) !== "open") || a.lockTime - b.lockTime;
const isLive = (e: EventRow, nowSec: number) => !isFinished(phaseOf(e.status, e.lockTime, nowSec));

export function RealWorldView({ events, failed, nowSec, onCall }: ViewProps) {
  const [picked, setPicked] = React.useState<EventTopic | "All">("All");
  if (!events || nowSec === null) return <Note>{waitText(failed)}</Note>;
  const here = events.filter((e) => placesOf(e, EVENT_CONTRACT).world);
  const live = here.filter((e) => isLive(e, nowSec)).sort(inOrder(nowSec));
  const topics = TOPICS.filter((t) => live.some((e) => e.topic === t)); // a topic with nothing in it is not offered
  const topic = picked !== "All" && topics.includes(picked) ? picked : "All";
  return (
    <div className="flex flex-col gap-5">
      <MarketSection id="real-world" heading="Real World">
        {live.length ? (
          <>
            <FeaturedEvent events={live} nowSec={nowSec} onCall={onCall} />
            <div className="mt-1">
              <Choices label="Topic" options={["All", ...topics] as const} value={topic} onPick={setPicked} />
            </div>
            <EventGrid events={topic === "All" ? live : live.filter((e) => e.topic === topic)} nowSec={nowSec} onCall={onCall} />
          </>
        ) : (
          <Note>No open markets right now. New ones will show up here.</Note>
        )}
      </MarketSection>
      <PastResults events={here} nowSec={nowSec} />
    </div>
  );
}

export function LocalView({ events, failed, nowSec, onCall }: ViewProps) {
  const [picked, setPicked] = React.useState<string>("");
  if (!events || nowSec === null) return <Note>{waitText(failed)}</Note>;
  const inCountry = (e: EventRow) => placesOf(e, EVENT_CONTRACT).country;
  const here = events.filter((e) => inCountry(e) !== null);
  const live = here.filter((e) => isLive(e, nowSec)).sort(inOrder(nowSec));
  const countries = COUNTRIES.filter((c) => live.some((e) => inCountry(e) === c)); // only countries with an open market
  const country = countries.find((c) => c === picked) ?? countries[0];
  return (
    <div className="flex flex-col gap-5">
      <MarketSection id="local" heading="Local">
        {country ? (
          <>
            <Choices label="Country" options={countries} value={country} onPick={setPicked} />
            <EventGrid events={live.filter((e) => inCountry(e) === country)} nowSec={nowSec} onCall={onCall} />
          </>
        ) : (
          <Note>No open markets for any country right now.</Note>
        )}
      </MarketSection>
      <PastResults events={here} nowSec={nowSec} />
    </div>
  );
}
