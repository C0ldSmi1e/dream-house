/** Learns what someone wants from their taps, and picks what to ask next. */
import { findChoices, findHomes, summarize } from "./search.ts";
import {
  FEATURES, type Feature, type Home, MAX_PICKS, MAX_WANTS, type NextPair, type Pair, type PartialCriteria, type Pick,
} from "./types.ts";

const HOMES_COMPARED = 60;
/** More than one person can see in all their pairs */
const ENOUGH_HOMES = 2 * MAX_PICKS + 20;

type Taste = Record<Feature, { weight: number; asked: number }>;

const yes = (h: Home, f: Feature) => h.facts[f].value === "yes";
const no = (h: Home, f: Feature) => h.facts[f].value === "no";
/** Features `a` has and `b` is known to lack. */
const onlyIn = (a: Home, b: Home) => FEATURES.filter((f) => yes(a, f) && no(b, f));

/** What the taps taught so far, and the next pair to show. `areas` are always offered as places. */
export function nextPair(homes: Home[], c: PartialCriteria, picks: Pick[], areas: string[]): Omit<NextPair, "notLoaded"> {
  const taste = learnTaste(homes, picks);
  const found = findHomes(homes, c);
  const pair = choosePair(found.homes, c, picks, taste);
  const shown = pair?.kind === "homes" ? [pair.a, pair.b] : [];
  return {
    pair,
    homes: shown.map((id) => summarize(homes.find((h) => h.id === id)!, c)),
    wants: rankWants(taste, c),
    total: found.relaxed.length ? 0 : found.homes.length,
    choices: findChoices(homes, c, areas),
  };
}

/** Replays every tap from the start, so undo is just removing the last one. */
function learnTaste(homes: Home[], picks: Pick[]): Taste {
  const byId = new Map(homes.map((h) => [h.id, h]));
  const taste = Object.fromEntries(FEATURES.map((f) => [f, { weight: 0, asked: 0 }])) as Taste;
  const sum = (features: Feature[]) => features.reduce((s, f) => s + taste[f].weight, 0);
  const add = (features: Feature[], by: number) => {
    // Shared credit: a pick between very different homes says less about each feature.
    const share = 1 / Math.sqrt(features.length || 1);
    for (const f of features) {
      taste[f].weight += by * share;
      taste[f].asked += share;
    }
  };

  for (const pick of picks) {
    let a: Feature[];
    let b: Feature[];
    if (pick.kind === "features") {
      [a, b] = [[pick.a], [pick.b]];
    } else {
      const [homeA, homeB] = [byId.get(pick.a), byId.get(pick.b)];
      if (!homeA || !homeB) throw new Error(`Unknown home in picks: ${pick.a} or ${pick.b}`);
      [a, b] = [onlyIn(homeA, homeB), onlyIn(homeB, homeA)];
    }
    if (pick.answer === "both" || pick.answer === "neither") {
      const by = pick.answer === "both" ? 0.5 : -0.5;
      add(a, by);
      add(b, by);
    } else {
      const [won, lost] = pick.answer === "a" ? [a, b] : [b, a];
      // The more surprising the tap, the more it teaches.
      const surprise = 1 / (1 + Math.exp(sum(won) - sum(lost)));
      add(won, 1.5 * surprise);
      add(lost, -1.5 * surprise);
    }
  }
  return taste;
}

/** No home can be both, so we learn only the stronger one, and neither on a tie. */
const OPPOSITE: Partial<Record<Feature, Feature>> = { older_home: "newer_home", newer_home: "older_home" };

/** What the person typed or placed by hand stays first, in order. Learned wants follow. */
function rankWants(taste: Taste, c: PartialCriteria): Feature[] {
  const set = c.wants ?? [];
  const byHand = [...set, ...(c.musts ?? [])];
  const loses = (f: Feature) => {
    const other = OPPOSITE[f];
    return !!other && (byHand.includes(other) || taste[other].weight >= taste[f].weight);
  };
  const learned = FEATURES
    .filter((f) => taste[f].weight > 0 && !byHand.includes(f) && !loses(f))
    .sort((a, b) => taste[b].weight - taste[a].weight);
  return [...set, ...learned].slice(0, MAX_WANTS);
}

/** The pair that best tests the features we are least sure about, or null when there is nothing left to ask. */
function choosePair(pool: Home[], c: PartialCriteria, picks: Pick[], taste: Taste): Pair | null {
  if (picks.length >= MAX_PICKS) return null;
  // Only ask about features that some of these homes have and some lack.
  const askable = FEATURES.filter((f) =>
    !c.musts?.includes(f) && pool.some((h) => yes(h, f)) && pool.some((h) => no(h, f)));
  const doubt = (f: Feature) => (askable.includes(f) ? 1 / (1 + taste[f].asked) : 0);

  const homePair = () => chooseHomes(nearBudget(pool, c), picks, doubt);
  const featurePair = () => chooseFeatures(askable, picks, taste, doubt);
  // Two pairs of homes, then one of features.
  return picks.length % 3 === 2 ? featurePair() ?? homePair() : homePair() ?? featurePair();
}

/** Someone with $500k learns little from $125k homes, so those only show when there is not much else. */
function nearBudget(pool: Home[], { priceMax }: PartialCriteria): Home[] {
  const near = priceMax ? pool.filter((h) => h.price >= priceMax / 2) : [];
  return near.length >= ENOUGH_HOMES ? near : pool;
}

function chooseHomes(pool: Home[], picks: Pick[], doubt: (f: Feature) => number): Pair | null {
  const seen = new Set(picks.flatMap((p) => (p.kind === "homes" ? [p.a, p.b] : [])));
  const unseen = pool.filter((h) => !seen.has(h.id));
  const step = Math.max(1, unseen.length / HOMES_COMPARED);
  const sample = unseen.filter((_, i) => Math.floor(i / step) !== Math.floor((i - 1) / step));
  const value = (features: Feature[]) =>
    features.reduce((s, f) => s + doubt(f), 0) / Math.sqrt(features.length || 1);

  let best: Pair | null = null;
  let bestScore = 0;
  sample.forEach((a, i) => {
    for (const b of sample.slice(i + 1)) {
      // Each home needs something the other lacks, at a similar price, or the choice is obvious.
      const score = Math.min(value(onlyIn(a, b)), value(onlyIn(b, a)))
        * (Math.min(a.price, b.price) / Math.max(a.price, b.price));
      if (score > bestScore) {
        bestScore = score;
        best = { kind: "homes", a: a.id, b: b.id };
      }
    }
  });
  return best;
}

function chooseFeatures(
  askable: Feature[], picks: Pick[], taste: Taste, doubt: (f: Feature) => number,
): Pair | null {
  const key = (a: string, b: string) => [a, b].sort().join();
  const asked = new Set(picks.map((p) => key(p.a, p.b)));

  let best: Pair | null = null;
  let bestScore = -Infinity;
  askable.forEach((a, i) => {
    for (const b of askable.slice(i + 1)) {
      if (asked.has(key(a, b))) continue;
      // Settle the order of liked features first: that is what ranks homes.
      const liked = taste[a].weight + taste[b].weight - Math.abs(taste[a].weight - taste[b].weight);
      const score = liked + doubt(a) + doubt(b);
      if (score > bestScore) {
        bestScore = score;
        best = { kind: "features", a, b };
      }
    }
  });
  return best;
}
