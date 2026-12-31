import { z } from "zod";

/** Everything we can check about a home. Order is how the screen lists them. */
export const FEATURES = [
  "enclosed_porch", "garage", "basement", "fireplace", "central_air", "big_yard",
  "older_home", "newer_home", "single_story", "no_hoa",
  "near_park", "near_train", "near_cafe", "near_grocery",
  "quiet_street", "low_flood_risk",
] as const;

export const Feature = z.enum(FEATURES);
export type Feature = z.infer<typeof Feature>;

export const Deal = z.enum(["buy", "rent"]);
export type Deal = z.infer<typeof Deal>;

export const MAX_MUSTS = 5;
export const MAX_WANTS = 10;
export const MAX_PICKS = 40;
export const HOMES_PER_PAGE = 8;

/** Everything a person wants. Typing and tapping both edit it. */
export const Criteria = z.object({
  deal: Deal.describe("buy or rent"),
  places: z.array(z.string().trim().min(1).max(60)).max(5).optional()
    .describe('Up to 5 of "City, ST", a ZIP code, "Bay Area" or "Chicago area". Any US city works, but a new one takes a few seconds and we know less about its homes. Leave out to search both areas'),
  priceMin: z.number().positive().optional().describe("Dollars. Per month for rent"),
  priceMax: z.number().positive().optional().describe("Dollars. Per month for rent"),
  bedsMin: z.number().min(0).max(10).optional()
    .describe('"2 bed" is bedsMin 2 and bedsMax 2. "2+ beds" or "at least 2" is only bedsMin 2'),
  bedsMax: z.number().min(0).max(10).optional(),
  bathsMin: z.number().min(0).max(10).optional(),
  musts: z.array(Feature).max(MAX_MUSTS).optional()
    .describe("Only features the person says they must have. These remove homes"),
  wants: z.array(Feature).max(MAX_WANTS).optional()
    .describe("Features the person would like, most important first. These set the % match"),
  cheapest: z.boolean().optional()
    .describe('Lowest price first. Only when they ask for the cheapest, or for "something cheaper" without a price'),
  cannotCheck: z.array(z.string().max(80)).max(5).optional()
    .describe('Wishes that fit no feature, in a few words, such as "sunny kitchen"'),
});
export type Criteria = z.infer<typeof Criteria>;

/** Criteria while someone is still working out what they want. */
export const PartialCriteria = Criteria.partial();
export type PartialCriteria = z.infer<typeof PartialCriteria>;

export const Fact = z.object({
  value: z.enum(["yes", "no", "unknown"]),
  source: z.string().nullable(),
  asOf: z.string().nullable(),
});
export type Fact = z.infer<typeof Fact>;

export const HOME_TYPES = ["House", "Townhouse", "Condo", "Apartment", "Multi-family", "Manufactured"] as const;

/** Many real listings leave details out. null means unknown, never zero. */
export const Home = z.object({
  id: z.string(),
  address: z.string(),
  place: z.string().describe('"City, ST"'),
  zip: z.string(),
  area: z.string().describe("The prepared area it belongs to, or the place a live search asked for"),
  location: z.object({ lat: z.number(), lon: z.number() }).nullable(),
  type: z.enum(HOME_TYPES).nullable(),
  deal: Deal,
  price: z.number().positive(),
  beds: z.number().nullable().describe("0 is a studio, null is unknown"),
  baths: z.number().nullable().describe("null is unknown"),
  sqft: z.number().nullable().describe("null is unknown"),
  yearBuilt: z.number().nullable().describe("null is unknown"),
  listedOn: z.string().nullable().describe("Date it went on the market"),
  asOf: z.string().describe("Date the listing was last seen"),
  listingOffice: z.string().nullable(),
  nearby: z.array(z.object({ what: z.string(), minutesWalk: z.number() })),
  facts: z.record(Feature, Fact),
});
export type Home = z.infer<typeof Home>;

export const HomeSummary = Home.pick({
  id: true, address: true, place: true, location: true, type: true, price: true,
  beds: true, baths: true, sqft: true, yearBuilt: true, listedOn: true, asOf: true,
}).extend({
  match: z.number().nullable().describe("% match with the wants. null when there are no wants"),
  has: z.array(Feature).describe("Every feature we know this home has"),
  lacks: z.array(Feature).describe("Musts and wants this home does not have"),
  unknown: z.array(Feature).describe("Musts and wants we have no data on for this home"),
});
export type HomeSummary = z.infer<typeof HomeSummary>;

/** Filters we may loosen when nothing fits. */
export const LOOSENABLE = ["priceMin", "priceMax", "bedsMin", "bedsMax", "bathsMin", "musts"] as const;
export type Loosenable = (typeof LOOSENABLE)[number];

const PlaceStatus = z.enum(["ready", "unknown_place", "live_limit_reached", "not_loaded"]).describe(
  "unknown_place: we found no homes there. live_limit_reached: no new places until next month, so offer the Bay Area, "
  + "the Chicago area or a place already loaded. not_loaded: its homes didn't load this time, so offer to search again");

/** Places asked for that we couldn't load, and why. */
export const NotLoaded = z.array(z.object({ place: z.string(), status: PlaceStatus.extract(["live_limit_reached", "not_loaded"]) }));
export type NotLoaded = z.infer<typeof NotLoaded>;

const PlaceResult = z.object({
  place: z.string(),
  status: PlaceStatus,
  asOf: z.string().nullable().describe("Date of the oldest listing"),
  total: z.number(),
  medianPrice: z.number().nullable(),
  topMatch: z.number().nullable(),
});
export type PlaceResult = z.infer<typeof PlaceResult>;

export const SearchResult = z.object({
  total: z.number().describe("How many homes fit everything"),
  relaxed: z.array(z.enum(LOOSENABLE))
    .describe("Filters we loosened because no home fit. If not empty, these homes are the closest, not exact"),
  homes: z.array(HomeSummary).describe("Best first"),
  byPlace: z.array(PlaceResult),
});
export type SearchResult = z.infer<typeof SearchResult>;

const homePair = z.object({ kind: z.literal("homes"), a: z.string(), b: z.string() });
const featurePair = z.object({ kind: z.literal("features"), a: Feature, b: Feature });
const answer = z.enum(["a", "b", "both", "neither"]);

export const Pair = z.discriminatedUnion("kind", [homePair, featurePair]);
export type Pair = z.infer<typeof Pair>;

/** A pair the person saw, and what they tapped. */
export const Pick = z.discriminatedUnion("kind", [
  homePair.extend({ answer }),
  featurePair.extend({ answer }),
]);
export type Pick = z.infer<typeof Pick>;
export type Answer = Pick["answer"];

/** What the person can choose from, taken from the homes we have. */
export const Choices = z.object({
  places: z.array(z.string()),
  price: z.object({ min: z.number(), max: z.number() }).nullable().describe("Where most prices fall"),
  features: z.array(Feature).describe("Features at least one of these homes has"),
});
export type Choices = z.infer<typeof Choices>;

export const NextPair = z.object({
  pair: Pair.nullable(),
  homes: z.array(HomeSummary).describe("The two homes, when the pair is homes"),
  wants: z.array(Feature),
  total: z.number().describe("How many homes fit so far"),
  choices: Choices,
  notLoaded: NotLoaded,
});
export type NextPair = z.infer<typeof NextPair>;

export const HomePictures = z.object({
  id: z.string(),
  front: z.url().nullable(),
  frontDate: z.string().nullable().describe('"2022-06"'),
  above: z.url().nullable(),
});
export type HomePictures = z.infer<typeof HomePictures>;

export const PicturesResult = z.object({ source: z.enum(["Google Maps", "USDA"]), homes: z.array(HomePictures) });
export type PicturesResult = z.infer<typeof PicturesResult>;

/** What the screen gets from the two tools that open it. */
export const ScreenData = z.discriminatedUnion("view", [
  z.object({ view: z.literal("picking"), criteria: PartialCriteria, picks: z.array(Pick), note: z.string() }),
  z.object({ view: z.literal("homes"), criteria: PartialCriteria, homes: z.array(HomeSummary), note: z.string() }),
]);
export type ScreenData = z.infer<typeof ScreenData>;
