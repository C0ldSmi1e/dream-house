/** Finds the one public record that belongs to a listing, or says why there isn't one. */

export type AddressRecord = { id: string; keys: string[]; zip?: string };
export type AddressIndex = Map<string, AddressRecord[]>;
export type Match =
  | { status: "matched"; id: string }
  | { status: "no address" | "wrong ZIP" | "no home facts" | "several records" | "rebuilt since" };

export function indexAddresses(records: AddressRecord[]): AddressIndex {
  const index: AddressIndex = new Map();
  for (const record of records) {
    for (const key of record.keys) {
      const sameKey = index.get(key);
      if (sameKey) sameKey.push(record);
      else index.set(key, [record]);
    }
  }
  return index;
}

/** Records at the listing's address, before looking at ZIP. */
export function recordsAt(keys: string[], index: AddressIndex): AddressRecord[] {
  return [...new Set(keys.flatMap((key) => index.get(key) ?? []))];
}

/**
 * ZIP is compared only when both sides have one.
 * `hasFacts` leaves out side lots and parking spaces that share a home's address.
 * If two records could fit, neither is used.
 */
export function pickRecord(
  records: AddressRecord[],
  zip: string | undefined,
  hasFacts: (id: string) => boolean,
  isRebuilt: (id: string) => boolean,
): Match {
  if (!records.length) return { status: "no address" };
  const sameZip = records.filter((r) => !r.zip || !zip || r.zip === zip);
  if (!sameZip.length) return { status: "wrong ZIP" };
  const homes = [...new Set(sameZip.map((r) => r.id))].filter(hasFacts);
  if (!homes.length) return { status: "no home facts" };
  if (homes.length > 1) return { status: "several records" | "rebuilt since" };
  if (isRebuilt(homes[0]!)) return { status: "rebuilt since" };
  return { status: "matched", id: homes[0]! };
}

/**
 * A listing newer than the record means the record may describe a building that is gone.
 * Sources often differ by a few years on the same building, so small gaps are fine.
 */
export function rebuiltSince(listingYear: number | null | undefined, recordYear: number | null): boolean {
  return !!listingYear && !!recordYear && listingYear - recordYear > 5;
}
