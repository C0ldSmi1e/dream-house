import { Check, CircleHelp, X } from "lucide-react";
import { type Fact, type Feature, type Home, type HomeSummary, MAX_WANTS, type PartialCriteria } from "../core/types.ts";
import { LABELS, Tiles, WEAK } from "./features.tsx";
import { day, goodFirst, wanted } from "./format.ts";
import { Credit, HomePictures, type Pictures } from "./home-pictures.tsx";

type Props = {
  home: Home;
  summary: HomeSummary;
  pictures: Pictures;
  criteria: PartialCriteria;
  busy: boolean;
  close: () => void;
  alike: () => void;
  /** Missing when ChatGPT can't open links */
  lookUp?: () => void;
};

const MARKS: Record<Fact["value"], [says: string, icon: typeof Check]> = {
  yes: ["Has", Check], no: ["Doesn't have", X], unknown: ["Unknown", CircleHelp],
};

/** Everything we know, weak points and unknowns included. */
export function Details({ home, summary, pictures, criteria, busy, close, alike, lookUp }: Props) {
  const asked = wanted(criteria);
  const others = (value: Fact["value"]) =>
    (Object.keys(home.facts) as Feature[]).filter((f) => home.facts[f].value === value && !asked.includes(f));
  const weak = [
    // Many stand on a rented lot.
    ...(home.type === "Manufactured" ? ["Price may not include the land"] : []),
    ...others("no").flatMap((f) => WEAK[f] ?? []),
  ];
  const unknown = others("unknown").filter((f) => WEAK[f]).map((f) => (f === "no_hoa" ? "HOA" : LABELS[f]));
  const front = typeof pictures === "object" && pictures.homes.find((p) => p.id === home.id)?.frontDate;
  const stats = [
    [`$${home.price.toLocaleString("en-US")}`, home.deal === "rent" ? "a month" : "price"],
    home.beds === 0 ? ["Studio", "layout"] : [home.beds, "beds"], [home.baths, "baths"], [home.sqft?.toLocaleString("en-US"), "sq ft"],
    [home.yearBuilt, "built"], [home.type, "type"],
  ];
  return (
    <section className="details">
      <div className="top">
        <h2>{home.address}<small>{home.place} {home.zip}</small></h2>
        <button onClick={close}>Close</button>
      </div>
      <div className="columns">
        <div>
          <HomePictures home={summary} pictures={pictures} />
          {front && <p className="quiet">Street picture from {front}</p>}
          <dl className="stats">
            {stats.map(([value, name]) => <div key={name}><dd>{value ?? "Unknown"}</dd><dt>{name}</dt></div>)}
          </dl>
          <div className="row">
            <button className="main" disabled={busy} onClick={alike}>More like this</button>
            {lookUp && <button onClick={lookUp}>Look it up</button>}
          </div>
        </div>
        <div>
          {!!asked.length && (
            <>
              <h3>Your list {summary.match !== null && <span className="match">{summary.match}% match</span>}</h3>
              <ul className="checks">
                {asked.map((f) => {
                  const [says, Icon] = MARKS[home.facts[f].value];
                  return <li key={f} className={home.facts[f].value}><Icon size={18} aria-label={says} />{LABELS[f]}</li>;
                })}
              </ul>
            </>
          )}
          {!!others("yes").length && <><h3>Also has</h3><Tiles features={goodFirst(summary, []).filter((f) => !asked.includes(f))} /></>}
          {!!home.nearby.length && (
            <><h3>Walk to</h3><p>{home.nearby.map((n) => `${n.what} ${n.minutesWalk} min`).join(" · ")}</p></>
          )}
          {!!weak.length && <><h3>Weak points</h3><p>{weak.join(" · ")}</p></>}
          {!!unknown.length && <><h3>Not on record</h3><p>{unknown.join(" · ")}</p></>}
          <p className="quiet">
            {[home.listingOffice ?? "Listing office unknown", home.listedOn && `Listed ${day(home.listedOn)}`, `Last seen ${day(home.asOf)}`]
              .filter(Boolean).join(" · ")}
          </p>
          <Credit pictures={pictures} />
        </div>
      </div>
    </section>
  );
}

/** The best features to search by when someone wants more homes like this one. */
export const likeThis = (home: Home, summary: HomeSummary, criteria: PartialCriteria) => ({
  deal: home.deal, places: criteria.places, wants: goodFirst(summary, wanted(criteria)).slice(0, MAX_WANTS),
});
