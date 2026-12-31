/** Chooses which listings are current, whole homes. Pure functions. */
import type { Deal } from "../core/types.ts";
import { areaAt } from "./areas.ts";
import { isFresh, Listing, type ListingPage } from "./rentcast.ts";

const SMALLEST_SQFT = 150;

/** A listing we can use, and the area it belongs to. */
export type Offer = { deal: Deal; area: string; listing: Listing };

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
