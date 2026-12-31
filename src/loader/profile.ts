/** Turns listings and public records into home profiles. Pure functions. */
import { FEATURES, type Deal, type Fact, type Feature, type Home } from "../core/types.ts";
import { areaAt } from "./areas.ts";
import type { Surroundings } from "./maps.ts";
import { isFresh, Listing, type ListingPage } from "./rentcast.ts";
import type { Facts } from "./records.ts";

export type Offer = { deal: Deal; area: string; listing: Listing };
export type Record = { source: string; facts: Facts };
export type Around = Surroundings & { release: string; lowFloodRisk: boolean | null; checkedOn: string };

/** The usable listings from all saved pages, and why the others were left out. */
export function pickListings(pages: { deal: Deal; page: ListingPage }[]) {
  const skipped = { unreadable: 0, "outside the areas": 0, "empty land": 0, "not seen lately": 0, "not a whole home": 0 };
  const newest = new Map<string, Offer & { fetchedAt: string; group: string }>();
  const latestFetch = new Map<string, string>();

  for (const { deal, page: { fetchedAt, place, listings } } of pages) {
    for (const row of listings) {
      const { data: listing } = Listing.safeParse(row);
      if (!listing) { skipped.unreadable++; continue; }
      const area = listing.latitude != null && listing.longitude != null
        ? areaAt(listing.latitude, listing.longitude)?.name ?? place : place;
      if (!area) { skipped["outside the areas"]++; continue; }
      if (listing.propertyType === "Land") { skipped["empty land"]++; continue; }

      // A live search covers one place, so it says nothing about the rest of its area.
      const group = `${deal} ${place ?? area}`;
      if (fetchedAt > (latestFetch.get(group) ?? "")) latestFetch.set(group, fetchedAt);
      const key = `${deal} ${listing.id}`;
      if (fetchedAt >= (newest.get(key)?.fetchedAt ?? "")) newest.set(key, { deal, area, listing, fetchedAt, group });
    }
  }

  const fresh = [...newest.values()].filter(({ group, listing }) =>
    listing.status === "Active" && isFresh(listing.lastSeenDate, latestFetch.get(group)!));
  skipped["not seen lately"] = newest.size - fresh.length;
  const whole = wholeHomes(fresh);
  skipped["not a whole home"] = fresh.length - whole.length;
  return { offers: whole.map(({ deal, area, listing }): Offer => ({ deal, area, listing })), skipped };
}

/**
 * Leaves out what isn't a whole home:
 * - Parking spots and shares of a holiday flat, at a tiny part of the usual price in their ZIP.
 * - Single rooms, which are tiny, or rent for far too little for the beds listed, because those are the whole building's.
 */
function wholeHomes<T extends Offer>(offers: T[]): T[] {
  const perBed = ({ listing }: Offer) => listing.price / Math.max(1, listing.bedrooms ?? 1);
  const usual = new Map([...Map.groupBy(offers, zipOf)].map(([zip, here]) =>
    [zip, here.length < 5 ? null : { price: middle(here.map((o) => o.listing.price)), perBed: middle(here.map(perBed)) }]));
  return offers.filter((o) => {
    if (o.listing.squareFootage && o.listing.squareFootage < SMALLEST_SQFT) return false;
    const here = usual.get(zipOf(o));
    if (!here) return true;
    return o.listing.price >= here.price * 0.1 && (o.deal === "buy" || perBed(o) >= here.perBed * 0.25);
  });
}

const zipOf = ({ deal, listing }: Offer) => `${deal} ${listing.zipCode}`;
const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;

const UNKNOWN: Fact = { value: "unknown", source: null, asOf: null };
const SMALLEST_SQFT = 150;
const OLD_BEFORE = 1940;
const NEW_FROM = 2000;
const BIG_YARD_SQFT = 4_000;
const NEAR_MINUTES = 10;
const NEARBY: [Feature, string][] = [
  ["near_park", "Park"], ["near_train", "Train"], ["near_cafe", "Cafe"], ["near_grocery", "Grocery"],
];
const TYPES: { [type: string]: Home["type"] } = {
  "Single Family": "House", Townhouse: "Townhouse", Condo: "Condo",
  Apartment: "Apartment", "Multi-Family": "Multi-family", Manufactured: "Manufactured",
};

/** Listing first for size, beds and year. Records fill the gaps and add the features. */
export function buildHome({ deal, area, listing }: Offer, record: Record | null, around: Around | null): Home {
  const asOf = listing.lastSeenDate.slice(0, 10);
  const facts = Object.fromEntries(FEATURES.map((f): [Feature, Fact] =>
    [f, UNKNOWN])) as Home["facts"];
  const set = (f: Feature, value: boolean | null | undefined, source: string, date: string) => {
    if (value != null) facts[f] = { value: value ? "yes" : "no", source, asOf: date };
  };

  // Some flats are listed as "Single Family". A unit number says otherwise.
  const listedType = TYPES[listing.propertyType ?? ""] ?? null;
  const type = listedType === "House" && listing.addressLine2 ? null : listedType;
  const isFlat = !!listing.addressLine2 || type === "Condo" || type === "Apartment";

  if (record) {
    for (const f of FEATURES) set(f, record.facts.features[f], record.source, record.facts.year);
    // For a flat, the record may count the floors of the flat or of the building.
    if (isFlat) facts.single_story = UNKNOWN;
  }
  const listedYear = known(listing.yearBuilt);
  const yearBuilt = listedYear ?? record?.facts.yearBuilt ?? null;
  if (yearBuilt) {
    const [source, date] = listedYear || !record ? ["Listing", asOf] : [record.source, record.facts.year];
    set("older_home", yearBuilt < OLD_BEFORE, source, date);
    set("newer_home", yearBuilt >= NEW_FROM, source, date);
  }
  // A listing without a fee may just leave it out, so that stays unknown.
  if (listing.hoa?.fee != null) set("no_hoa", listing.hoa.fee === 0, "Listing", asOf);

  if (around) {
    const map = (f: Feature, value: boolean | null) => set(f, value, "Overture Maps", around.release.slice(0, 10));
    for (const [f, what] of NEARBY) {
      map(f, around.nearby.some((n) => n.what === what && n.minutesWalk <= NEAR_MINUTES));
    }
    map("quiet_street", around.quietStreet);
    // An estimate: the lot minus the building on it. A flat's lot is shared, so it stays unknown.
    const lot = known(listing.lotSize) ?? record?.facts.lot;
    if (!isFlat && lot && around.footprint) {
      map("big_yard", lot - around.footprint >= BIG_YARD_SQFT);
    }
    set("low_flood_risk", around.lowFloodRisk, "FEMA", around.checkedOn);
  }

  // Zero beds is a studio in a flat, and a gap anywhere else.
  const beds = listing.bedrooms === 0 && !isFlat ? null : listing.bedrooms;

  return {
    id: homeId(deal, listing.id),
    address: [listing.addressLine1, listing.addressLine2].filter(Boolean).join(", "),
    place: `${listing.city}, ${listing.state}`,
    zip: listing.zipCode,
    area,
    location: listing.latitude != null && listing.longitude != null
      ? { lat: listing.latitude, lon: listing.longitude } : null,
    type,
    deal,
    price: listing.price,
    beds: beds ?? record?.facts.beds ?? null,
    baths: known(listing.bathrooms),
    sqft: known(listing.squareFootage) ?? record?.facts.size ?? null,
    yearBuilt,
    listedOn: listing.listedDate?.slice(0, 10) ?? null,
    asOf,
    listingOffice: listing.listingOffice?.name ?? null,
    nearby: around?.nearby ?? [],
    facts,
  };
}

const known = (value: number | null | undefined) => value || null;

/** Short, so ChatGPT can repeat it, and the same after every load. */
export const homeId = (deal: Deal, listingId: string) => `h${Bun.hash(`${deal} ${listingId}`).toString(36).slice(0, 9)}`;
