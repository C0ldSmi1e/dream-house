import { FEATURES, type Fact, type Feature, type Home, HOME_TYPES } from "./core/types.ts";

// Made-up homes for trying the tools inside ChatGPT. The real product searches real homes.

export const TEST_NOTE = "These homes are made up, for testing. Say so when you talk about them.";

const AS_OF = "2026-12-31";
const STREETS = ["Sample St", "Example Ave", "Placeholder Ln", "Mockup Rd", "Test Ct"];

type City = { place: string; area: string; zips: string[]; price: number; rent: number };
const CITIES: City[] = [
  { place: "San Francisco, CA", area: "Bay Area", zips: ["94110", "94122"], price: 1_300_000, rent: 3_900 },
  { place: "Oakland, CA", area: "Bay Area", zips: ["94601", "94610"], price: 780_000, rent: 2_700 },
  { place: "Berkeley, CA", area: "Bay Area", zips: ["94702", "94705"], price: 1_200_000, rent: 3_100 },
  { place: "San Jose, CA", area: "Bay Area", zips: ["95112", "95125"], price: 1_150_000, rent: 3_200 },
  { place: "Chicago, IL", area: "Chicago area", zips: ["60614", "60647"], price: 420_000, rent: 2_200 },
  { place: "Evanston, IL", area: "Chicago area", zips: ["60201", "60202"], price: 460_000, rent: 2_300 },
  { place: "Oak Park, IL", area: "Chicago area", zips: ["60302", "60304"], price: 450_000, rent: 2_100 },
  { place: "Cicero, IL", area: "Chicago area", zips: ["60804"], price: 270_000, rent: 1_600 },
];

// Like the real sources: the Bay Area has no free records for these.
const NOT_IN_BAY_AREA: Feature[] = ["enclosed_porch", "garage", "basement", "fireplace", "central_air"];

const NEARBY = {
  near_park: "Park", near_train: "Train", near_cafe: "Cafe", near_grocery: "Grocery",
} satisfies Partial<Record<Feature, string>>;

/** The same homes every time, so an ID from an earlier chat still works. */
export function makeTestHomes(perCity = 60): Home[] {
  const random = seededRandom(7);
  const chance = (p: number) => random() < p;
  const between = (min: number, max: number) => min + Math.floor(random() * (max - min + 1));
  const pick = <T>(items: T[]) => items[between(0, items.length - 1)]!;

  return CITIES.flatMap((city, c) => Array.from({ length: perCity }, (_, i): Home => {
    const deal = i % 3 === 2 ? "rent" : "buy";
    const beds = between(1, 5);
    const baths = between(1, Math.max(1, beds - 1));
    const sqft = 450 + beds * between(280, 480);
    const yearBuilt = between(1900, 2024);
    const size = 0.45 + beds * 0.2 + random() * 0.4;
    const round = deal === "buy" ? 1_000 : 10;
    const price = Math.round(((deal === "buy" ? city.price : city.rent) * size) / round) * round;

    const nearby = Object.values(NEARBY).map((what) => ({ what, minutesWalk: between(2, 35) }));
    const near = (what: string) => nearby.find((n) => n.what === what)!.minutesWalk <= 10;

    const is: Record<Feature, boolean> = {
      enclosed_porch: chance(0.45),
      garage: chance(0.5),
      basement: chance(0.5),
      fireplace: chance(0.35),
      central_air: chance(0.5),
      big_yard: chance(0.4),
      older_home: yearBuilt < 1940,
      newer_home: yearBuilt >= 2000,
      single_story: chance(0.4),
      no_hoa: chance(0.6),
      near_park: near(NEARBY.near_park),
      near_train: near(NEARBY.near_train),
      near_cafe: near(NEARBY.near_cafe),
      near_grocery: near(NEARBY.near_grocery),
      quiet_street: chance(0.5),
      low_flood_risk: chance(0.8),
    };
    const facts = Object.fromEntries(FEATURES.map((f): [Feature, Fact] => {
      const missing = city.area === "Bay Area" && NOT_IN_BAY_AREA.includes(f);
      return [f, missing || chance(0.1)
        ? { value: "unknown", source: null, asOf: null }
        : { value: is[f] ? "yes" : "no", source: "made up", asOf: AS_OF }];
    })) as Home["facts"];

    return {
      // No real place, so no real street picture can be shown for a made-up home.
      location: null,
      type: HOME_TYPES[i % HOME_TYPES.length]!,
      listedOn: AS_OF,
      id: `h${c * perCity + i + 1}`,
      address: `${between(10, 999)} ${pick(STREETS)}`,
      place: city.place,
      zip: pick(city.zips),
      area: city.area,
      deal, price, beds, baths, sqft, yearBuilt,
      asOf: AS_OF,
      listingOffice: "Made-up listing office",
      nearby, facts,
    };
  }));
}

/** mulberry32 */
function seededRandom(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}
