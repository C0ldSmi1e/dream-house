import type { Choices, Feature, NotLoaded, PartialCriteria } from "../core/types.ts";
import { Ranking } from "./features.tsx";
import { Filters } from "./filters.tsx";
import { Asked } from "./homes.tsx";

type Props = {
  criteria: PartialCriteria;
  /** Their ranking so far. Missing before the first tap */
  ranking?: Feature[];
  choices: Choices | undefined;
  change: (change: PartialCriteria) => void;
  missing: NotLoaded;
  busy: boolean;
  reload: () => void;
  problem: React.ReactNode;
  /** The buttons */
  children: React.ReactNode;
};

/** What shows in the chat: the filters before the first tap, and the ranking after. */
export function Intro({ criteria, ranking, choices, change, missing, busy, reload, problem, children }: Props) {
  const places = criteria.places ?? [];
  return (
    <section className="intro" aria-busy={busy}>
      <h2>{ranking ? "Your picks so far" : "What feels like home?"}</h2>
      {ranking ? <><Asked criteria={criteria} /><Ranking features={ranking} /></> : <Filters criteria={criteria} choices={choices} change={change} />}
      {problem}
      {busy && !!places.length && <p className="quiet wait" role="status">Finding homes in {places.join(" and ")}</p>}
      {!busy && missing.map(({ place, status }) => (
        <p key={place} role="alert">
          {status === "live_limit_reached" ? `We can't add ${place} until next month. Try another place.` : <>
            Homes in {place} didn't load. <button onClick={reload}>Try again</button>
          </>}
        </p>
      ))}
      {children}
    </section>
  );
}
