/** Finds the one public record that belongs to a listing. */
import type { Facts } from "./source.ts";

export type Candidate = { id: string; zip: string | null };

/**
 * `candidates` are the records at the listing's address, and `facts` what we know about each.
 * Side lots and parking spaces can share a home's address, but have no facts.
 * If two records could fit, neither is used.
 */
export function pickRecord(
  candidates: Candidate[],
  listing: { zipCode: string; yearBuilt?: number | null },
  facts: Map<string, Facts>,
): Facts | null {
  const sameZip = candidates.filter((c) => !c.zip || c.zip === listing.zipCode);
  const homes = [...new Set(sameZip.map((c) => c.id))].flatMap((id) => facts.get(id) ?? []);
  const [only] = homes;
  return only && homes.length === 1 && !rebuiltSince(listing.yearBuilt, only.yearBuilt) ? only : null;
}

/**
 * A listing newer than the record means the record may describe a building that is gone.
 * Sources often differ by a few years on the same building, so small gaps are fine.
 */
function rebuiltSince(listingYear: number | null | undefined, recordYear: number | null): boolean {
  return !!listingYear && !!recordYear && listingYear - recordYear > 5;
}
