import type { App } from "@modelcontextprotocol/ext-apps/react";
import { type ReactNode, useState } from "react";
import type { Feature, Home, HomeSummary, PartialCriteria } from "../core/types.ts";
import { Chips, LABELS } from "./features.tsx";
import { HomeCard } from "./home-card.tsx";
import { call, goFullscreen, messageOf } from "./host.ts";
import { HouseDrawing } from "./house-drawing.tsx";

type Props = { app: App; homes: HomeSummary[]; criteria: PartialCriteria; children?: ReactNode };

export function Homes({ app, homes, criteria, children }: Props) {
  const [open, setOpen] = useState<{ home: Home; summary: HomeSummary }>();
  const [error, setError] = useState("");
  const asked = [...(criteria.musts ?? []), ...(criteria.wants ?? [])];
  const goodFirst = (h: HomeSummary) =>
    [...new Set([...asked.filter((f) => h.has.includes(f)), ...h.has])];

  async function details(summary: HomeSummary) {
    setError("");
    try {
      const { homes: [home] } = await call<{ homes: Home[] }>(app, "get_homes", { homeIds: [summary.id] });
      if (!home) throw new Error("Home not found");
      setOpen({ home, summary });
      await goFullscreen(app);
    } catch (e) {
      setError(messageOf(e));
    }
  }

  if (open) return <Details {...open} close={() => setOpen(undefined)} />;
  return (
    <section className="homes">
      {children}
      <Asked criteria={criteria} />
      {error && <p role="alert">{error}</p>}
      <ul className="track">
        {homes.map((h) => (
          <li key={h.id} className="card">
            <HomeCard home={h} features={goodFirst(h)}>
              <button onClick={() => details(h)} aria-label={`Details for ${h.address}`}>Details</button>
            </HomeCard>
          </li>
        ))}
      </ul>
    </section>
  );
}

const count = (n: number, what: string) => `${n} ${what}${n === 1 ? "" : "s"}`;

function bedRange({ bedsMin: min, bedsMax: max }: PartialCriteria) {
  if (max === undefined) return min && `${min}+ beds`;
  if (min === max) return count(max, "bed");
  return min ? `${min} to ${max} beds` : `Up to ${count(max, "bed")}`;
}

/** Shows what was searched, so a wrong repeat by ChatGPT is easy to spot. */
function Asked({ criteria: c }: { criteria: PartialCriteria }) {
  const money = (n: number) => `$${n.toLocaleString("en-US")}`;
  const parts = [
    c.deal === "buy" ? "Buy" : c.deal === "rent" && "Rent",
    ...(c.places ?? []),
    c.priceMin && `From ${money(c.priceMin)}`,
    c.priceMax && `Up to ${money(c.priceMax)}`,
    bedRange(c),
    c.bathsMin && `${c.bathsMin}+ baths`,
    ...(c.musts ?? []).map((f) => `Must: ${LABELS[f][0]}`),
  ].filter(Boolean);
  return (
    <header>
      <p className="asked">{parts.join(" · ")}</p>
      {!!c.wants?.length && <Chips features={c.wants} numbered />}
      {!!c.cannotCheck?.length && <p className="quiet">Can't check: {c.cannotCheck.join(", ")}</p>}
    </header>
  );
}

function Details({ home, summary, close }: { home: Home; summary: HomeSummary; close: () => void }) {
  const list = (value: string) =>
    (Object.keys(home.facts) as Feature[]).filter((f) => home.facts[f].value === value);
  return (
    <section className="details">
      <button onClick={close}>Back</button>
      <h2>{home.address}<small>{home.place} {home.zip}</small></h2>
      <HouseDrawing home={summary} />
      <p className="facts">
        <strong>${home.price.toLocaleString("en-US")}</strong>
        <span>{home.beds === null ? "Beds unknown" : count(home.beds, "bed")}</span>
        <span>{home.baths === null ? "Baths unknown" : count(home.baths, "bath")}</span>
        <span>{home.sqft === null ? "Size unknown" : `${home.sqft.toLocaleString("en-US")} sq ft`}</span>
        <span>{home.yearBuilt === null ? "Year unknown" : `Built ${home.yearBuilt}`}</span>
      </p>
      <h3>Has</h3>
      <Chips features={list("yes")} />
      <h3>Doesn't have</h3>
      <Chips features={list("no")} />
      {!!list("unknown").length && <><h3>We don't know</h3><Chips features={list("unknown")} /></>}
      <h3>Walk to</h3>
      <p>{home.nearby.map((n) => `${n.what} ${n.minutesWalk} min`).join(" · ")}</p>
      <p className="quiet">{home.listingOffice ?? "Listing office unknown"}. As of {home.asOf}.</p>
    </section>
  );
}
