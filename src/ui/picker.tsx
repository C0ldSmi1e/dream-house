import type { App } from "@modelcontextprotocol/ext-apps/react";
import { useEffect, useState } from "react";
import { type Answer, type Feature, NextPair, type PartialCriteria, type Pick, SearchResult } from "../core/types.ts";
import { FeaturePicture } from "./feature-picture.tsx";
import { LABELS, Ranking } from "./features.tsx";
import { Filters } from "./filters.tsx";
import { count } from "./format.ts";
import { HomeCard } from "./home-card.tsx";
import { Credit, usePictures } from "./home-pictures.tsx";
import { Asked, type Found, Homes } from "./homes.tsx";
import { call, goFullscreen, tellChatGPT, useRun, useTop } from "./host.ts";
import { Problem } from "./problem.tsx";
import { useDetails } from "./use-details.tsx";
import { YourList } from "./your-list.tsx";

/** Taps before we show the list. */
const ROUND = 6;

type Props = { app: App; start: PartialCriteria; startPicks: Pick[]; fullscreen: boolean };

export function Picker({ app, start, startPicks, fullscreen }: Props) {
  /** Only what the person said or set by hand. Learned wants are added when we search. */
  const [said, setSaid] = useState(start);
  const [picks, setPicks] = useState(startPicks);
  const [next, setNext] = useState<NextPair>();
  /** Learned wants the person took off the list */
  const [removed, setRemoved] = useState<Feature[]>([]);
  const [view, setView] = useState<"start" | "pick" | "list">("start");
  const [found, setFound] = useState<Found>();
  const [inChat, setInChat] = useState(false);
  const running = useRun();
  const { run, busy, retry } = running;

  const homes = next?.homes ?? [];
  const pictures = usePictures(app, view === "pick" ? homes : []);
  const musts = said.musts ?? [];
  const wants = (next?.wants ?? said.wants ?? []).filter((f) => !removed.includes(f));
  const criteria = { ...said, wants };
  const details = useDetails({ app, criteria, pictures, running, found: showHomes });

  const load = (newSaid: PartialCriteria, newPicks: Pick[], off = removed) => run(async (current) => {
    const result = await call(app, "next_pair", { criteria: newSaid, picks: newPicks }, NextPair);
    if (!current()) return;
    setPicks(newPicks);
    setNext(result);
    if (view === "pick" && (!result.pair || (newPicks.length > picks.length && newPicks.length % ROUND === 0))) setView("list");
    const search = { ...newSaid, wants: result.wants.filter((f) => !off.includes(f)) };
    await tellChatGPT(app, { search, picking: { said: newSaid, picks: newPicks } });
  });

  // Also carries on from earlier taps, when the screen reopens after a change.
  useEffect(() => { load(said, picks); }, []);

  const roundDone = picks.length > 0 && picks.length % ROUND === 0;
  const begin = () => run(async () => {
    setInChat(!(await goFullscreen(app)));
    if (view === "start") setView(next?.pair && !roundDone ? "pick" : "list");
  });

  /** A change by hand wins over what the taps taught. It shows at once, so quick taps in a row all count. */
  function change(changes: PartialCriteria) {
    const list = [...(changes.musts ?? musts), ...(changes.wants ?? wants)];
    const off = [...new Set([...removed, ...musts, ...(next?.wants ?? [])])].filter((f) => !list.includes(f));
    const newSaid = { ...said, ...changes };
    const newRemoved = changes.wants || changes.musts ? off : removed;
    setSaid(newSaid);
    setRemoved(newRemoved);
    if (next && changes.wants) setNext({ ...next, wants: changes.wants });
    load(newSaid, picks, newRemoved);
  }

  async function showHomes(homes: Found) {
    setFound(homes);
    await tellChatGPT(app, { search: homes.criteria, picking: { said, picks }, shown: homes.result.homes });
  }
  const seeHomes = () => run(async () => {
    const small = !fullscreen && !(await goFullscreen(app));
    const result = await call(app, "search_homes", { criteria }, SearchResult);
    setInChat(small);
    setView("list");
    await showHomes({ criteria, result });
  });
  const see = next && (
    <button className="main" disabled={busy || !said.deal} onClick={seeHomes}>
      {next.total ? `Show ${count(next.total, "home")}` : "Show closest homes"}
    </button>
  );

  useTop(`${view} ${view === "pick" && picks.length} ${!!found} ${!!details.view}`);

  const problem = <Problem retry={retry} />;

  const places = said.places ?? [];
  const missing = next?.notLoaded ?? [];
  const noHomes = missing.length > 0 && places.every((place) => missing.some((m) => m.place === place));

  if (view === "start" || (!fullscreen && !inChat)) {
    const started = picks.length > 0;
    return (
      <section className="intro" aria-busy={busy}>
        <h2>{started ? "Your picks so far" : "What feels like home?"}</h2>
        {started ? <><Asked criteria={said} /><Ranking features={[...musts, ...wants]} /></> : <Filters criteria={said} choices={next?.choices} change={change} />}
        {problem}
        {busy && !!places.length && <p className="quiet wait" role="status">Finding homes in {places.join(" and ")}</p>}
        {!busy && missing.map(({ place, status }) => (
          <p key={place} role="alert">
            {status === "live_limit_reached" ? `We can't add ${place} until next month. Try another place.` : <>
              Homes in {place} didn't load. <button onClick={() => load(said, picks)}>Try again</button>
            </>}
          </p>
        ))}
        {started
          ? <div className="row">{!noHomes && see}<button disabled={busy || !next} onClick={begin}>{roundDone ? "Your list" : "Keep picking"}</button></div>
          : <button className="main" disabled={busy || !said.deal || !next || noHomes} onClick={begin}>Start</button>}
      </section>
    );
  }
  if (!next) return problem;

  if (found) {
    return (
      <Homes key={found.title} app={app} start={found} picking={{ said, picks }}>
        <button onClick={() => setFound(undefined)}>Back</button>
      </Homes>
    );
  }
  if (details.view) return <>{details.view}{problem}</>;

  const { pair } = next;
  if (view === "list" || !pair) {
    return (
      <section aria-busy={busy}>
        <h2>{musts.length || wants.length ? "Your list" : "What matters to you?"}</h2>
        <YourList musts={musts} wants={wants} criteria={said} choices={next.choices} change={change} />
        {problem}
        <div className="bar">
          <button disabled={busy || !pair} onClick={() => setView("pick")}>Keep picking</button>
          {see}
        </div>
      </section>
    );
  }

  const tap = (answer: Answer) => load(said, [...picks, { ...pair, answer }]);
  const [a, b] = homes;
  return (
    <section aria-busy={busy}>
      <div className="top">
        <h2>{pair.kind === "homes" ? "Which home?" : "Which matters more?"}</h2>
        <span className="quiet">{(picks.length % ROUND) + 1} of {ROUND}</span>
      </div>
      {pair.kind === "homes" && a && b && (
        <div className="pair">
          {([["a", a, b], ["b", b, a]] as const).map(([side, home, other]) => (
            <HomeCard key={home.id} home={home} pictures={pictures} asked={[...musts, ...wants]} busy={busy}
              only={home.has.filter((f) => !other.has.includes(f))} pick={() => tap(side)}>
              <button className="link" disabled={busy} onClick={() => details.show(home)} aria-label={`Details for ${home.address}`}>Details</button>
            </HomeCard>
          ))}
        </div>
      )}
      {pair.kind === "features" && (
        <div className="pair features">
          {(["a", "b"] as const).map((side) => (
            <button key={pair[side]} className="card" disabled={busy} onClick={() => tap(side)}>
              <FeaturePicture feature={pair[side]} /><strong>{LABELS[pair[side]]}</strong>
            </button>
          ))}
        </div>
      )}
      {problem}
      <div className="row">
        <button disabled={busy} onClick={() => tap("both")}>Both</button>
        <button disabled={busy} onClick={() => tap("neither")}>Neither</button>
        {!!picks.length && <button className="link" disabled={busy} onClick={() => load(said, picks.slice(0, -1))}>Undo</button>}
        {!!picks.length && <button className="last" disabled={busy} onClick={() => setView("list")}>Your list</button>}
      </div>
      <Ranking features={[...musts, ...wants]} />
      {pair.kind === "homes" ? <Credit pictures={pictures} /> : <p className="quiet">Example pictures, not a listed home.</p>}
    </section>
  );
}
