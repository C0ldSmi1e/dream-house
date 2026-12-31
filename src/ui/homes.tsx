import type { App } from "@modelcontextprotocol/ext-apps/react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";
import { HOMES_PER_PAGE, type PartialCriteria, SearchResult } from "../core/types.ts";
import { LABELS, Ranking } from "./features.tsx";
import { bedRange, count, LOOSENED, money, wanted } from "./format.ts";
import { HomeCard } from "./home-card.tsx";
import { Credit, usePictures } from "./home-pictures.tsx";
import { call, type Picking, tellChatGPT, useRun, useTop } from "./host.ts";
import { Problem } from "./problem.tsx";
import { useDetails } from "./use-details.tsx";

export type Found = { criteria: PartialCriteria; result: SearchResult; offset?: number; title?: string };
type Props = { app: App; start: Found; picking?: Picking; children?: ReactNode };

export function Homes({ app, start, picking, children }: Props) {
  const [found, setFound] = useState(start);
  const { criteria, result, title, offset = 0 } = found;
  const pictures = usePictures(app, result.homes);
  const running = useRun();
  const { run, busy, retry } = running;

  const show = (next: Found) => {
    setFound(next);
    return tellChatGPT(app, { search: next.criteria, picking, shown: next.result.homes });
  };
  const search = (criteria: PartialCriteria, offset = 0) => run(async () =>
    show({ criteria, offset, result: await call(app, "search_homes", { criteria, offset }, SearchResult) }));
  const details = useDetails({ app, criteria, pictures, running, found: show });

  useTop(details.view ? "details" : JSON.stringify(result.homes.map((h) => h.id)));

  if (details.view) return <>{details.view}<Problem retry={retry} /></>;
  const places = result.byPlace.filter((p) => p.total > 0)
    .sort((a, b) => (b.topMatch ?? 0) - (a.topMatch ?? 0) || b.total - a.total).slice(0, 6);
  return (
    <section className="homes" aria-busy={busy}>
      {children}
      <header>
        {title && <h2>{title}</h2>}
        <Asked criteria={criteria} />
        {!title && <Ranking features={wanted(criteria)} />}
      </header>
      {!!result.relaxed.length && (
        <p>Nothing fits exactly. The closest, without your {[...new Set(result.relaxed.map((f) => LOOSENED[f]))].join(" and ")}:</p>
      )}
      {!result.homes.length && <p>No homes there yet.</p>}
      {places.length > 1 && (
        <div className="row" role="group" aria-label="Places">
          {places.map((p) => (
            <button key={p.place} className="chip" disabled={busy} onClick={() => search({ ...criteria, places: [p.place] })}>
              {p.place}{p.topMatch !== null ? <b>{p.topMatch}%</b> : <b>{p.total}</b>}
            </button>
          ))}
        </div>
      )}
      <Problem retry={retry} />
      <ul className="track" key={result.homes[0]?.id}>
        {result.homes.map((h) => (
          <li key={h.id}>
            <HomeCard home={h} pictures={pictures} asked={wanted(criteria)}>
              <button className="link" disabled={busy} onClick={() => details.show(h)} aria-label={`Details for ${h.address}`}>Details</button>
            </HomeCard>
          </li>
        ))}
      </ul>
      {result.total > HOMES_PER_PAGE && (
        <div className="row">
          <button className="icon" aria-label="Previous homes" disabled={busy || !offset} onClick={() => search(criteria, offset - HOMES_PER_PAGE)}><ChevronLeft size={20} /></button>
          <button className="icon" aria-label="More homes" disabled={busy || offset + HOMES_PER_PAGE >= result.total} onClick={() => search(criteria, offset + HOMES_PER_PAGE)}><ChevronRight size={20} /></button>
          <span className="quiet">{offset + 1} to {Math.min(offset + HOMES_PER_PAGE, result.total)} of {count(result.total, "home")}</span>
        </div>
      )}
      <Credit pictures={pictures} />
    </section>
  );
}

/** Shows what was searched, so a wrong repeat by ChatGPT is easy to spot. */
export function Asked({ criteria: c }: { criteria: PartialCriteria }) {
  const parts = [
    c.deal === "buy" ? "Buy" : c.deal === "rent" && "Rent",
    ...(c.places ?? []),
    c.priceMin && `From ${money(c.priceMin)}`,
    c.priceMax && `Up to ${money(c.priceMax)}`,
    bedRange(c),
    c.bathsMin && `${c.bathsMin}+ baths`,
    c.cheapest && "Cheapest first",
    ...(c.musts ?? []).map((f) => `Must: ${LABELS[f]}`),
  ].filter(Boolean);
  return (
    <>
      <p className="asked">{parts.join(" · ")}</p>
      {!!c.cannotCheck?.length && <p className="quiet">Can't check: {c.cannotCheck.join(", ")}</p>}
    </>
  );
}
