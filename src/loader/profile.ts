/** Turns a listing, its public record and what is around it into a home profile. Pure functions. */
import { FEATURES, type Deal, type Fact, type Feature, type Home } from "../core/types.ts";
import type { Around } from "./around/find-around.ts";
import type { Offer } from "./listings.ts";
import type { HomeRecord } from "./records/find-records.ts";

const UNKNOWN: Fact = { value: "unknown", source: null, asOf: null };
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
export function buildHome({ deal, area, listing }: Offer, record: HomeRecord | null, around: Around | null): Home {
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
