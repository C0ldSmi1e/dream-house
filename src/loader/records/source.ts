/** What every county gives us. To add a county, write a file like cook-county.ts and list it in find-records.ts. */
import type { Feature } from "../../core/types.ts";

/** An address in the records, as comparable keys. See address.ts. */
type AddressRecord = { id: string; keys: string[]; zip?: string };

export type Facts = {
  /** The tax year the record describes */
  year: string;
  yearBuilt: number | null;
  size: number | null;
  beds: number | null;
  /** Land, in square feet */
  lot: number | null;
  /** true = yes, false = no, null = unknown */
  features: Partial<Record<Feature, boolean | null>>;
};
export type RecordSource = {
  name: string;
  /** The homes it covers */
  state: string;
  county: string;
  /** Every address in the county, in batches, because there can be millions. */
  addresses(): AsyncGenerator<AddressRecord[]>;
  facts(ids: string[]): Promise<Map<string, Facts>>;
};

/** A parcel can hold several buildings. One yes is a yes, and "no" needs every building to say no. */
export function toFacts<Row>(rowsPerId: Map<string, Row[]>, read: (row: Row) => Facts | null): Map<string, Facts> {
  const result = new Map<string, Facts>();
  for (const [id, rows] of rowsPerId) {
    const [first, ...others] = rows.map(read).filter((facts) => facts !== null);
    if (!first) continue;
    for (const { features } of others) {
      for (const [name, value] of Object.entries(features) as [Feature, boolean | null][]) {
        const known = first.features[name];
        first.features[name] = known || value || (known === false && value === false ? false : null);
      }
    }
    result.set(id, first);
  }
  return result;
}

/** Zero means "not recorded" for size, year and bedrooms. */
export const positive = (value: unknown) => (Number(value) > 0 ? Number(value) : null);
