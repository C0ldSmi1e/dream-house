import type { App } from "@modelcontextprotocol/ext-apps/react";
import { useEffect, useState } from "react";
import type { Answer, Criteria, Deal, PartialCriteria, Pick, SearchResult } from "../core/types.ts";
import type { NextPair } from "../tools.ts";
import { Chips, LABELS } from "./features.tsx";
import { HomeCard } from "./home-card.tsx";
import { Homes } from "./homes.tsx";
import { call, goFullscreen, messageOf, tellChatGPT } from "./host.ts";

type Props = { app: App; start: PartialCriteria; startPicks: Pick[]; fullscreen: boolean };

export function Picker({ app, start, startPicks, fullscreen }: Props) {
  const [deal, setDeal] = useState(start.deal);
  const [picks, setPicks] = useState(startPicks);
  const [next, setNext] = useState<NextPair>();
  const [found, setFound] = useState<SearchResult>();
  const [inChat, setInChat] = useState(false);
  const [tapMs, setTapMs] = useState<number>();
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<{ message: string; again: () => void }>();

  /** `start` holds only what the person said. Learned wants are added when we search. */
  const criteria = { ...start, deal, wants: next?.wants ?? start.wants };

  /** One request at a time, with errors shown and a way to try again. */
  async function run(work: () => Promise<void>) {
    setBusy(true);
    setRetry(undefined);
    try {
      await work();
    } catch (e) {
      setRetry({ message: messageOf(e), again: () => run(work) });
    } finally {
      setBusy(false);
    }
  }

  const load = (newPicks: Pick[], newDeal: Deal) => run(async () => {
    const said = { ...start, deal: newDeal };
    const before = performance.now();
    const result = await call<NextPair>(app, "next_pair", { criteria: said, picks: newPicks });
    setTapMs(Math.round(performance.now() - before));
    setDeal(newDeal);
    setPicks(newPicks);
    setNext(result);
    await tellChatGPT(app, { search: { ...said, wants: result.wants }, said, picks: newPicks });
  });

  // Reopened after a change: carry on from the same taps.
  useEffect(() => { if (start.deal && startPicks.length) load(startPicks, start.deal); }, []);

  const begin = (newDeal: Deal) => run(async () => {
    setInChat(!(await goFullscreen(app)));
    if (!next) await load(picks, newDeal);
  });

  const seeHomes = (criteria: Criteria) => run(async () => {
    const result = await call<SearchResult>(app, "search_homes", { criteria });
    setFound(result);
    await tellChatGPT(app, { search: criteria, said: { ...start, deal: criteria.deal }, picks, shown: result.homes });
  });

  const problem = retry && (
    <p role="alert">{retry.message} <button onClick={retry.again}>Try again</button></p>
  );

  // In the chat: a short card that opens the full screen.
  if (!next || (!fullscreen && !inChat)) {
    return (
      <section className="intro">
        <h2>{next ? "Your picks so far" : "What feels like home?"}</h2>
        {next && <Chips features={next.wants} numbered />}
        {problem}
        <div className="row">
          {deal
            ? <button className="main" disabled={busy} onClick={() => begin(deal)}>{next ? "Continue" : "Start picking"}</button>
            : (["buy", "rent"] as const).map((d) => (
              <button key={d} className="main" disabled={busy} onClick={() => begin(d)}>{d === "buy" ? "Buy" : "Rent"}</button>
            ))}
        </div>
      </section>
    );
  }
  if (!deal) return null;

  if (found) {
    return (
      <Homes app={app} homes={found.homes} criteria={criteria}>
        <button onClick={() => setFound(undefined)}>Keep picking</button>
        {!!found.relaxed.length && <p>Nothing fits exactly. These are the closest.</p>}
      </Homes>
    );
  }

  const { pair, homes, wants } = next;
  const tap = (answer: Answer) => pair && load([...picks, { ...pair, answer }], deal);
  const [a, b] = homes;
  const title = pair?.kind === "homes" ? "Which home?"
    : pair ? "Which matters more?"
    : picks.length ? "That's all we need" : "We have no homes to compare there";
  return (
    <section aria-busy={busy}>
      <h2>{title}</h2>
      {pair?.kind === "homes" && a && b && (
        <div className="pair">
          {([["a", a, b], ["b", b, a]] as const).map(([side, home, other]) => (
            <button key={side} className="card" disabled={busy} onClick={() => tap(side)}>
              <HomeCard home={{ ...home, match: null }} features={home.has.filter((f) => !other.has.includes(f))} />
            </button>
          ))}
        </div>
      )}
      {pair?.kind === "features" && (
        <div className="pair">
          {(["a", "b"] as const).map((side) => {
            const [name, Icon] = LABELS[pair[side]];
            return (
              <button key={side} className="card feature" disabled={busy} onClick={() => tap(side)}>
                <Icon size={72} strokeWidth={1.25} aria-hidden />{name}
              </button>
            );
          })}
        </div>
      )}
      {problem}
      <div className="row">
        {pair && <button disabled={busy} onClick={() => tap("both")}>Both</button>}
        {pair && <button disabled={busy} onClick={() => tap("neither")}>Neither</button>}
        {!!picks.length && <button disabled={busy} onClick={() => load(picks.slice(0, -1), deal)}>Undo</button>}
        {!!picks.length && (
          <button className="main" disabled={busy} onClick={() => seeHomes({ ...criteria, deal })}>See homes</button>
        )}
      </div>
      {!!wants.length && <><h3>Your ranking</h3><Chips features={wants} numbered /></>}
      {!!picks.length && <p className="quiet timing">{picks.length} taps. Last one took {tapMs} ms.</p>}
    </section>
  );
}
