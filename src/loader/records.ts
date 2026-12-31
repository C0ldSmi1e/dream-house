/** Free public property records. Each source gives addresses, then facts for the records we ask about. */
import { addressKeys } from "./address.ts";
import type { AddressRecord } from "./match.ts";

export type Facts = {
  yearBuilt: number | null;
  size: number | null;
  beds: number | null;
  location: { lat: number; lon: number } | null;
  /** true = yes, false = no, null = unknown */
  features: Record<string, boolean | null>;
};
export type RecordSource = {
  addresses(): Promise<AddressRecord[]>;
  facts(ids: string[]): Promise<Map<string, Facts>>;
};
export type Row = Record<string, any>;

const COOK = "https://datacatalog.cookcountyil.gov/resource";
const SF = "https://data.sf.gov/resource";

export function cookCounty(city: string): RecordSource {
  const addresses = `${COOK}/3723-97qp.json`;
  return {
    async addresses() {
      const year = await latestFullYear(addresses, "year");
      const rows = await allRows(addresses, {
        // Never select the owner or taxpayer columns.
        select: "row_id,pin,prop_address_full,prop_address_zipcode_1",
        where: `year=${year} AND prop_address_city_name='${city.toUpperCase()}'`,
      });
      return rows.map((row) => ({
        id: row.pin,
        keys: addressKeys(row.prop_address_full ?? ""),
        zip: row.prop_address_zipcode_1,
      }));
    },
    async facts(ids) {
      const [houses, condos] = [`${COOK}/x54s-btds.json`, `${COOK}/3r7i-mrz4.json`];
      return new Map([
        ...toFacts(await rowsById(condos, "pin", "year", ids), cookCondoFacts),
        ...toFacts(await rowsById(houses, "pin", "year", ids), cookHouseFacts),
      ]);
    },
  };
}

export function sanFrancisco(): RecordSource {
  const roll = `${SF}/wv5m-vpq2.json`;
  return {
    async addresses() {
      const year = await latestFullYear(roll, "closed_roll_year");
      const rows = await allRows(roll, {
        select: "row_id,parcel_number,property_location",
        where: `closed_roll_year=${year}`,
      });
      return rows.map((row) => ({
        id: row.parcel_number,
        keys: addressKeys(sfAddress(row.property_location ?? "")),
      }));
    },
    async facts(ids) {
      return toFacts(await rowsById(roll, "parcel_number", "closed_roll_year", ids), sfFacts);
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
function toFacts(rowsPerId: Map<string, Row[]>, read: (row: Row) => Facts | null): Map<string, Facts> {
  const result = new Map<string, Facts>();
  for (const [id, rows] of rowsPerId) {
    const [first, ...others] = rows.map(read).filter((facts) => facts !== null);
    if (!first) continue;
    for (const { features } of others) {
      for (const [name, value] of Object.entries(features)) {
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

export function cookHouseFacts(row: Row): Facts {
  return {
    yearBuilt: positive(row.char_yrblt),
    size: positive(row.char_bldg_sf),
    beds: positive(row.char_beds),
    location: null,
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

export function cookCondoFacts(row: Row): Facts | null {
  if (row.is_parking_space || row.is_common_area) return null;
  return {
    yearBuilt: positive(row.char_yrblt),
    size: positive(row.char_unit_sf),
    beds: positive(row.char_bedrooms),
    location: null,
    features: {},
  };
}

export function sfFacts(row: Row): Facts {
  const [lon, lat] = row.the_geom?.coordinates ?? [];
  const stories = positive(row.number_of_stories);
  return {
    yearBuilt: positive(row.year_property_built),
    size: positive(row.property_area),
    beds: positive(row.number_of_bedrooms),
    location: lat === undefined ? null : { lat, lon },
    features: {
      single_story: stories === null ? null : stories === 1,
      // Zero could mean "no basement" or "not recorded".
      basement: positive(row.basement_area) ? true : null,
    },
  };
}

/** The newest year, unless it is still being filled in. */
async function latestFullYear(url: string, column: string): Promise<number> {
  const years = await getRows(url, {
    $select: `${column} AS year,count(*) AS rows`,
    $group: column,
    $order: `${column} DESC`,
    $limit: "2",
  });
  const [newest, previous] = years.map((y) => ({ year: Number(y.year), rows: Number(y.rows) }));
  if (!newest) throw new Error(`No years found at ${url}`);
  return previous && newest.rows < previous.rows * 0.95 ? previous.year : newest.year;
}

async function allRows(url: string, query: { select: string; where: string }): Promise<Row[]> {
  const pageSize = 50_000;
  const rows: Row[] = [];
  for (let last = ""; ; last = rows.at(-1)!.row_id) {
    const page = await getRows(url, {
      $select: query.select,
      $where: `${query.where} AND row_id>'${last}'`,
      $order: "row_id",
      $limit: String(pageSize),
    });
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

/** Each record's rows from its newest year. */
async function rowsById(url: string, idColumn: string, yearColumn: string, ids: string[]): Promise<Map<string, Row[]>> {
  const newest = new Map<string, Row[]>();
  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100).map((id) => `'${id}'`);
    const rows = await getRows(url, {
      $where: `${idColumn} in(${batch})`,
      $order: `${yearColumn} DESC,row_id`,
      $limit: "50000",
    });
    for (const row of rows) {
      const kept = newest.get(row[idColumn]);
      if (!kept) newest.set(row[idColumn], [row]);
      else if (kept[0]![yearColumn] === row[yearColumn]) kept.push(row);
    }
  }
  return newest;
}

async function getRows(url: string, params: Record<string, string>): Promise<Row[]> {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(`${url}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(180_000) });
      const body = await response.text();
      if (response.ok) return JSON.parse(body);
      throw new Error(`${url} answered ${response.status}: ${body.slice(0, 300)}`);
    } catch (error) {
      if (attempt === 4) throw error;
      await new Promise((done) => setTimeout(done, 2_000 * 2 ** attempt));
    }
  }
}
