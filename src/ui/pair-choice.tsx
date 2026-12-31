import type { Answer, Feature, HomeSummary, Pair } from "../core/types.ts";
import { FeaturePicture } from "./feature-picture.tsx";
import { LABELS } from "./features.tsx";
import { HomeCard } from "./home-card.tsx";
import type { Pictures } from "./home-pictures.tsx";

type Props = {
  pair: Pair;
  /** The two homes, when the pair is homes */
  homes: HomeSummary[];
  pictures: Pictures;
  asked: Feature[];
  busy: boolean;
  tap: (answer: Answer) => void;
  showDetails: (home: HomeSummary) => void;
};

/** Two homes or two features to tap. */
export function PairChoice({ pair, homes: [a, b], pictures, asked, busy, tap, showDetails }: Props) {
  if (pair.kind === "features") {
    return (
      <div className="pair features">
        {(["a", "b"] as const).map((side) => (
          <button key={pair[side]} className="card" disabled={busy} onClick={() => tap(side)}>
            <FeaturePicture feature={pair[side]} /><strong>{LABELS[pair[side]]}</strong>
          </button>
        ))}
      </div>
    );
  }
  if (!a || !b) return null;
  return (
    <div className="pair">
      {([["a", a, b], ["b", b, a]] as const).map(([side, home, other]) => (
        <HomeCard key={home.id} home={home} pictures={pictures} asked={asked} busy={busy}
          only={home.has.filter((f) => !other.has.includes(f))} pick={() => tap(side)}>
          <button className="link" disabled={busy} onClick={() => showDetails(home)} aria-label={`Details for ${home.address}`}>Details</button>
        </HomeCard>
      ))}
    </div>
  );
}
