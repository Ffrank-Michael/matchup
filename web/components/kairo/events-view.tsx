"use client";

import * as React from "react";

import { COUNTRIES, isFinished, phaseOf, placesOf, TOPICS } from "@/lib/events";
import { tabLabel } from "@/lib/market-links";
import { EVENT_CONTRACT, type EventRow } from "@/onchain";

import { Choices } from "./choices";
import { ListNote, RowList } from "./list";
import { MarketRow } from "./market-row";
import { MarketSection } from "./market-section";
import { PastEvents } from "./past-events";
import { PreviewCards } from "./preview-cards";
import { useSite } from "./site-data";

type Where = "real-world" | "local";

/** The Real World tab and the Local tab: only their own markets, or their previews where the contract does not exist yet. */
export function EventsView({ where }: { where: Where }) {
  return EVENT_CONTRACT ? (
    <OpenEvents where={where} />
  ) : (
    <MarketSection id={where} heading={tabLabel(where)} note="Opening soon">
      <p className="-mt-1 text-[14px] text-muted-foreground">A first look at the markets we are preparing. You cannot call them yet.</p>
      <PreviewCards where={where} />
    </MarketSection>
  );
}

function OpenEvents({ where }: { where: Where }) {
  const { events, eventsFailed, now } = useSite();
  const [picked, setPicked] = React.useState("All");
  if (!events || now === null) return <ListNote>{eventsFailed ? "Could not read the markets from Arc. Trying again." : "Loading"}</ListNote>;
  const place = (e: EventRow) => placesOf(e, EVENT_CONTRACT);
  const here = events.filter((e) => (where === "local" ? place(e).country !== null : place(e).world));
  const groupOf = (e: EventRow): string => (where === "local" ? place(e).country! : e.topic);
  const live = here
    .filter((e) => !isFinished(phaseOf(e.status, e.lockTime, now)))
    // the ones that can be called come first, then those waiting for a result
    .sort((a, b) => Number(phaseOf(a.status, a.lockTime, now) !== "open") - Number(phaseOf(b.status, b.lockTime, now) !== "open") || a.lockTime - b.lockTime);
  const groups = (where === "local" ? COUNTRIES : TOPICS).filter((g) => live.some((e) => groupOf(e) === g));
  const group = (groups as readonly string[]).includes(picked) ? picked : "All";
  return (
    <>
      <MarketSection id={where} heading={tabLabel(where)}>
        {groups.length > 1 ? <Choices label={where === "local" ? "Country" : "Topic"} options={["All", ...groups]} value={group} onPick={setPicked} /> : null}
        {live.length ? (
          <RowList>
            {live.filter((e) => group === "All" || groupOf(e) === group).map((e) => (
              <MarketRow key={e.id} event={e} nowSec={now} />
            ))}
          </RowList>
        ) : (
          <ListNote>No open markets right now. New ones will show up here.</ListNote>
        )}
      </MarketSection>
      <MarketSection id="past-results" heading="Past results">
        <PastEvents events={here} nowSec={now} />
      </MarketSection>
    </>
  );
}
