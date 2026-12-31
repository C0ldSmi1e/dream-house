/** San Francisco, California. */
import { z } from "zod";
import { addressKeys } from "./address.ts";
import { latestFullYear, newestRows, pages, text, Year } from "./socrata.ts";
import { type Facts, positive, type RecordSource, toFacts } from "./source.ts";

const SITE = "https://data.sf.gov/resource";

const Address = z.object({ row_id: z.string(), parcel_number: z.string(), property_location: text });
const Home = z.object({
  parcel_number: z.string(), closed_roll_year: Year, year_property_built: text, property_area: text,
  number_of_bedrooms: text, number_of_stories: text, basement_area: text, lot_area: text,
});

const roll = `${SITE}/wv5m-vpq2.json`;

export const sanFrancisco: RecordSource = {
  state: "CA",
  county: "San Francisco",
  name: "San Francisco Assessor",
  async *addresses() {
    const year = await latestFullYear(roll, "closed_roll_year");
    for await (const rows of pages(roll, Address, `closed_roll_year=${year}`)) {
      yield rows.map((row) => ({ id: row.parcel_number, keys: addressKeys(sfAddress(row.property_location ?? "")) }));
    }
  },
  async facts(ids) {
    return toFacts(await newestRows(roll, Home, "parcel_number", "closed_roll_year", ids), sfFacts);
  },
};

const STREET_TYPES: Record<string, string> = {
  AV: "AVE", BL: "BLVD", TE: "TER", WY: "WAY", CR: "CIR", HW: "HWY",
  PZ: "PLZ", PK: "PARK", AL: "ALY", HL: "HILL", RW: "ROW", WK: "WALK",
};

/** San Francisco packs addresses in fixed columns: "0329 0327 OAK                 ST0204". */
export function sfAddress(location: string): string {
  const number = (from: number) => location.slice(from, from + 5).trim().replace(/^0+/, "");
  const numbers = [number(0), number(5)].filter((n) => /^\d/.test(n)).join("-");
  const type = location.slice(30, 32).trim();
  return [numbers, location.slice(10, 30).trim(), STREET_TYPES[type] ?? type, location.slice(32)].join(" ");
}

function sfFacts(row: z.infer<typeof Home>): Facts {
  const stories = positive(row.number_of_stories);
  return {
    year: row.closed_roll_year,
    yearBuilt: positive(row.year_property_built),
    size: positive(row.property_area),
    beds: positive(row.number_of_bedrooms),
    lot: positive(row.lot_area),
    features: {
      single_story: stories === null ? null : stories === 1,
      // Zero could mean "no basement" or "not recorded".
      basement: positive(row.basement_area) ? true : null,
    },
  };
}
