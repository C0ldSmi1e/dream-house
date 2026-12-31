/** Free public property records. Each source gives addresses, then facts for the records we ask about. */
import { z } from "zod";
import type { Feature } from "../core/types.ts";
import { addressKeys } from "./address.ts";
import type { AddressRecord } from "./match.ts";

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
  /** Every address in the county, in batches, because there can be millions. */
  addresses(): AsyncGenerator<AddressRecord[]>;
  facts(ids: string[]): Promise<Map<string, Facts>>;
};

const COOK = "https://datacatalog.cookcountyil.gov/resource";
const SF = "https://data.sf.gov/resource";

// The sources leave empty fields out, and send most numbers as text.
const text = z.union([z.string(), z.number().transform(String)]).nullish();
/** Some rows say "2026.0" */
const Year = z.coerce.number().transform(String);
const flag = z.boolean().nullish();
const YearCount = z.object({ year: z.coerce.number(), rows: z.coerce.number() });
const CookAddress = z.object({ row_id: z.string(), pin: z.string(), prop_address_full: text, prop_address_zipcode_1: text });
const CookHouse = z.object({
  pin: z.string(), year: Year, char_yrblt: text, char_bldg_sf: text, char_beds: text, char_porch: text,
  char_gar1_size: text, char_bsmt: text, char_frpl: text, char_air: text, char_type_resd: text, char_land_sf: text,
});
const CookCondo = z.object({
  pin: z.string(), year: Year, char_yrblt: text, char_unit_sf: text, char_bedrooms: text,
  is_parking_space: flag, is_common_area: flag,
});
const SfAddress = z.object({ row_id: z.string(), parcel_number: z.string(), property_location: text });
const SfHome = z.object({
  parcel_number: z.string(), closed_roll_year: Year, year_property_built: text, property_area: text,
  number_of_bedrooms: text, number_of_stories: text, basement_area: text, lot_area: text,
});

export function cookCounty(): RecordSource {
  const addresses = `${COOK}/3723-97qp.json`;
  return {
    name: "Cook County Assessor",
    async *addresses() {
      const year = await latestFullYear(addresses, "year");
      // Never select the owner or taxpayer columns.
      for await (const rows of pages(addresses, CookAddress, `year=${year}`)) {
        yield rows.flatMap((row) => {
          // The county has many streets with the same name, so an address without a ZIP could be the wrong town.
          const zip = row.prop_address_zipcode_1?.slice(0, 5);
          return zip ? [{ id: row.pin, keys: addressKeys(row.prop_address_full ?? ""), zip }] : [];
        });
      }
    },
    async facts(ids) {
      const condos = await newestRows(`${COOK}/3r7i-mrz4.json`, CookCondo, "pin", "year", ids);
      const houses = await newestRows(`${COOK}/x54s-btds.json`, CookHouse, "pin", "year", ids);
      return new Map([...toFacts(condos, cookCondoFacts), ...toFacts(houses, cookHouseFacts)]);
    },
  };
}

export function sanFrancisco(): RecordSource {
  const roll = `${SF}/wv5m-vpq2.json`;
  return {
    name: "San Francisco Assessor",
    async *addresses() {
      const year = await latestFullYear(roll, "closed_roll_year");
      for await (const rows of pages(roll, SfAddress, `closed_roll_year=${year}`)) {
        yield rows.map((row) => ({ id: row.parcel_number, keys: addressKeys(sfAddress(row.property_location ?? "")) }));
      }
    },
    async facts(ids) {
      return toFacts(await newestRows(roll, SfHome, "parcel_number", "closed_roll_year", ids), sfFacts);
    },
  };
}

const SF_STREET_TYPES: Record<string, string> = {
  AV: "AVE", BL: "BLVD", TE: "TER", WY: "WAY", CR: "CIR", HW: "HWY",
  PZ: "PLZ", PK: "PARK", AL: "ALY", HL: "HILL", RW: "ROW", WK: "WALK",
};

/** San Francisco packs addresses in fixed columns: "0329 0327 OAK                 ST0204". */
export function sfAddress(location: string): string {
  const number = (from: number) => location.slice(from, from + 5).trim().replace(/^0+/, "");
  const numbers = [number(0), number(5)].filter((n) => /^\d/.test(n)).join("-");
  const type = location.slice(30, 32).trim();
  return [numbers, location.slice(10, 30).trim(), SF_STREET_TYPES[type] ?? type, location.slice(32)].join(" ");
}

/** A parcel can hold several buildings. One yes is a yes, and "no" needs every building to say no. */
function toFacts<Row>(rowsPerId: Map<string, Row[]>, read: (row: Row) => Facts | null): Map<string, Facts> {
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
const positive = (value: unknown) => (Number(value) > 0 ? Number(value) : null);
const oneOf = (value: unknown, yes: string[], no: string[]) =>
  yes.includes(String(value)) ? true : no.includes(String(value)) ? false : null;

export function cookHouseFacts(row: z.infer<typeof CookHouse>): Facts {
  return {
    year: row.year,
    yearBuilt: positive(row.char_yrblt),
    size: positive(row.char_bldg_sf),
    beds: positive(row.char_beds),
    lot: positive(row.char_land_sf),
    features: {
      // "None" can still mean an open porch.
      enclosed_porch: oneOf(row.char_porch, ["Frame Enclosed", "Masonry Enclosed"], ["None"]),
      garage: row.char_gar1_size == null ? null : row.char_gar1_size !== "0 cars",
      basement: oneOf(row.char_bsmt, ["Full", "Partial"], ["Slab", "Crawl"]),
      fireplace: row.char_frpl == null ? null : Number(row.char_frpl) > 0,
      central_air: oneOf(row.char_air, ["Central A/C"], ["No Central A/C"]),
      single_story: row.char_type_resd == null ? null : row.char_type_resd === "1 Story",
    },
  };
}

export function cookCondoFacts(row: z.infer<typeof CookCondo>): Facts | null {
  if (row.is_parking_space || row.is_common_area) return null;
  return {
    year: row.year,
    yearBuilt: positive(row.char_yrblt),
    size: positive(row.char_unit_sf),
    beds: positive(row.char_bedrooms),
    lot: null,
    features: {},
  };
}

export function sfFacts(row: z.infer<typeof SfHome>): Facts {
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

/** The newest year, unless it is still being filled in. */
async function latestFullYear(url: string, column: string): Promise<number> {
  const [newest, previous] = await getRows(url, YearCount, {
    $select: `${column} AS year,count(*) AS rows`,
    $group: column,
    $order: `${column} DESC`,
    $limit: "2",
  });
  if (!newest) throw new Error(`No years found at ${url}`);
  return previous && newest.rows < previous.rows * 0.95 ? previous.year : newest.year;
}

async function* pages<T extends { row_id: string }>(url: string, schema: z.ZodObject & z.ZodType<T>, where: string) {
  const pageSize = 50_000;
  for (let last = ""; ;) {
    const page: T[] = await getRows(url, schema, {
      $select: Object.keys(schema.shape).join(),
      $where: `${where} AND row_id>'${last}'`,
      $order: "row_id",
      $limit: String(pageSize),
    });
    yield page;
    if (page.length < pageSize) return;
    last = page.at(-1)!.row_id;
  }
}

/** Each record's rows from its newest year. */
async function newestRows<T extends Record<string, unknown>>(
  url: string, schema: z.ZodObject & z.ZodType<T>, idColumn: string & keyof T, yearColumn: string & keyof T, ids: string[],
): Promise<Map<string, T[]>> {
  const newest = new Map<string, T[]>();
  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100).map((id) => `'${id}'`);
    const rows = await getRows(url, schema, {
      $select: Object.keys(schema.shape).join(),
      $where: `${idColumn} in(${batch})`,
      $order: `${yearColumn} DESC,row_id`,
      $limit: "50000",
    });
    for (const row of rows) {
      const id = String(row[idColumn]);
      const kept = newest.get(id);
      if (!kept) newest.set(id, [row]);
      else if (kept[0]![yearColumn] === row[yearColumn]) kept.push(row);
    }
  }
  return newest;
}

async function getRows<T>(url: string, schema: z.ZodType<T>, params: Record<string, string>): Promise<T[]> {
  for (let attempt = 1; ; attempt++) {
    let body: string;
    try {
      const response = await fetch(`${url}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(180_000) });
      body = await response.text();
      if (!response.ok) throw new Error(`${url} answered ${response.status}: ${body.slice(0, 300)}`);
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((done) => setTimeout(done, 2_000 * 2 ** attempt));
      continue;
    }
    // A changed format won't fix itself, so it fails at once.
    return z.array(schema).parse(JSON.parse(body));
  }
}
