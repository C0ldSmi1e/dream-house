import {
  type Choices, type Criteria, FEATURES, type Feature, type Home, type HomeSummary, HOMES_PER_PAGE, LOOSENABLE, type Loosenable,
  type NotLoaded, type PartialCriteria, type PlaceResult, type SearchResult,
} from "./types.ts";

/** Cities compared in one answer */
const MAX_CITIES = 10;

/** How far a home is from a filter, as a share of it. 0 means it fits. */
function miss(home: Home, c: PartialCriteria, filter: Loosenable): number {
  // Unknown is not a miss. Those homes stay, but rank last.
  const under = (value: number | null, min = 0) => (value !== null && value < min ? (min - value) / min : 0);
  const over = (value: number | null, max = Infinity) =>
    (value !== null && value > max ? (value - max) / Math.max(max, 1) : 0);
  switch (filter) {
    case "priceMin": return under(home.price, c.priceMin);
    case "priceMax": return over(home.price, c.priceMax);
    case "bedsMin": return under(home.beds, c.bedsMin);
    case "bedsMax": return over(home.beds, c.bedsMax);
    case "bathsMin": return under(home.baths, c.bathsMin);
    case "musts": {
      const musts = c.musts ?? [];
      const no = musts.filter((f) => home.facts[f].value === "no");
      return musts.length ? no.length / musts.length : 0;
    }
  }
}

const missed = (home: Home, c: PartialCriteria) => LOOSENABLE.filter((f) => miss(home, c, f) > 0);
const distance = (home: Home, c: PartialCriteria) =>
  LOOSENABLE.reduce((sum, f) => sum + miss(home, c, f), 0);

/** Homes for the chosen deal and places, before any other filter. */
const candidates = (homes: Home[], { deal, places = [] }: PartialCriteria) =>
  homes.filter((h) => (!deal || h.deal === deal) && (!places.length || places.some((p) => isIn(h, p))));

/** Homes that fit. If none do, the closest ones, and which filters had to give. */
export function findHomes(homes: Home[], c: PartialCriteria): { homes: Home[]; relaxed: Loosenable[] } {
  const inPlace = candidates(homes, c);
  const fits = inPlace.filter((h) => !missed(h, c).length);
  if (fits.length || !inPlace.length) return { homes: fits, relaxed: [] };

  const closest = inPlace.reduce((best, h) => {
    const fewer = missed(h, c).length - missed(best, c).length;
    return fewer < 0 || (fewer === 0 && distance(h, c) < distance(best, c)) ? h : best;
  });
  const relaxed = missed(closest, c);
  return { homes: inPlace.filter((h) => missed(h, c).every((f) => relaxed.includes(f))), relaxed };
}

/** Only offers what these homes have, so no choice is a dead end by itself. */
export function findChoices(homes: Home[], c: PartialCriteria, areas: string[]): Choices {
  const here = candidates(homes, c);
  const prices = here.map((h) => h.price).sort((a, b) => a - b);
  // A few extreme prices would make the slider useless.
  const at = (share: number) => prices[Math.floor(share * (prices.length - 1))]!;
  return {
    places: [...new Set([...areas, ...(c.places ?? [])])],
    price: c.deal && prices.length ? { min: at(0.05), max: at(0.95) } : null,
    features: FEATURES.filter((f) => here.some((h) => h.facts[f].value === "yes")),
  };
}

/** How many of the filters we can't check for this home. */
function countUnsure(home: Home, c: PartialCriteria): number {
  const musts = (c.musts ?? []).filter((f) => home.facts[f].value === "unknown").length;
  return musts + Number(!!(c.bedsMin || c.bedsMax !== undefined) && home.beds === null) + Number(!!c.bathsMin && home.baths === null);
}

/** Yes counts 1, unknown 0.5, no 0. Wants higher in the list weigh more. */
export function matchPercent(home: Home, wants: Feature[] = []): number | null {
  if (!wants.length) return null;
  const points = { yes: 1, unknown: 0.5, no: 0 };
  let score = 0;
  let most = 0;
  wants.forEach((want, i) => {
    const weight = wants.length - i;
    score += weight * points[home.facts[want].value];
    most += weight;
  });
  return Math.round((100 * score) / most);
}

export function summarize(home: Home, c: PartialCriteria): HomeSummary {
  const asked = [...new Set([...(c.musts ?? []), ...(c.wants ?? [])])];
  const { id, address, place, location, type, price, beds, baths, sqft, yearBuilt, listedOn, asOf, facts } = home;
  return {
    id, address, place, location, type, price, beds, baths, sqft, yearBuilt, listedOn, asOf,
    match: matchPercent(home, c.wants),
    has: (Object.keys(facts) as Feature[]).filter((f) => facts[f].value === "yes"),
    lacks: asked.filter((f) => facts[f].value === "no"),
    unknown: asked.filter((f) => facts[f].value === "unknown"),
  };
}

/** Without being asked, cheapest first would open with the oddest listings. */
const newer = (a: Home, b: Home) => (b.listedOn ?? "").localeCompare(a.listedOn ?? "");

export function searchHomes(all: Home[], c: Criteria, offset = 0, notLoaded: NotLoaded = []): SearchResult {
  const found = findHomes(all, c);
  const best = found.homes
    .map((home) => ({
      home,
      far: distance(home, c),
      unsure: countUnsure(home, c),
      match: matchPercent(home, c.wants) ?? 0,
    }))
    .sort((a, b) =>
      a.far - b.far || a.unsure - b.unsure || (c.cheapest ? a.home.price - b.home.price : 0) || b.match - a.match || newer(a.home, b.home) || a.home.price - b.home.price);

  const fits = found.relaxed.length ? [] : found.homes;
  return {
    total: fits.length,
    relaxed: found.relaxed,
    homes: best.slice(offset, offset + HOMES_PER_PAGE).map(({ home }) => summarize(home, c)),
    byPlace: byPlace(all.filter((h) => h.deal === c.deal), fits, c, notLoaded),
  };
}

function byPlace(all: Home[], fits: Home[], c: Criteria, notLoaded: NotLoaded): PlaceResult[] {
  const asked = c.places?.length ? c.places : [...new Set(all.map((h) => h.area))];
  const rows = new Map<string, PlaceResult>();
  const best = new Map([...Map.groupBy(fits, (h) => h.place)].map(([place, homes]) =>
    [place, { match: Math.max(...homes.map((h) => matchPercent(h, c.wants) ?? 0)), total: homes.length }]));
  // An area can have a hundred cities. Only those with the best matches are compared, then those with the most homes.
  const cities = (here: Home[]) => [...new Set(here.map((h) => h.place))]
    .map((place) => ({ place, match: 0, total: 0, ...best.get(place) }))
    .sort((a, b) => b.match - a.match || b.total - a.total)
    .slice(0, MAX_CITIES).map(({ place }) => place);
  for (const name of asked) {
    const here = all.filter((h) => isIn(h, name));
    if (!here.length) {
      rows.set(name, {
        place: name, status: notLoaded.find((p) => p.place === name)?.status ?? "unknown_place", asOf: null, total: 0, medianPrice: null, topMatch: null,
      });
    }
    // An area is broken down into its cities, so they can be compared.
    for (const place of isZip(name) && here.length ? [name] : cities(here)) {
      const fitting = fits.filter((h) => isIn(h, place));
      const prices = fitting.map((h) => h.price).sort((a, b) => a - b);
      const matches = fitting.map((h) => matchPercent(h, c.wants)).filter((m) => m !== null);
      rows.set(place, {
        place,
        status: "ready",
        asOf: here.filter((h) => isIn(h, place)).map((h) => h.asOf).sort()[0] ?? null,
        total: fitting.length,
        medianPrice: median(prices),
        topMatch: matches.length ? Math.max(...matches) : null,
      });
    }
  }
  return [...rows.values()];
}

function median(sorted: number[]): number | null {
  const middle = sorted.length / 2;
  const low = sorted[Math.ceil(middle) - 1];
  const high = sorted[Math.floor(middle)];
  return low === undefined || high === undefined ? null : (low + high) / 2;
}

export const isZip = (name: string) => /^\d{5}$/.test(name);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
export const isIn = (h: Home, name: string) => same(h.place, name) || same(h.area, name) || h.zip === name;
