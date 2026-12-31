/** Cook County, Illinois. Has the most home features of any source we use. */
import { z } from "zod";
import { addressKeys } from "./address.ts";
import { flag, latestFullYear, newestRows, pages, text, Year } from "./socrata.ts";
import { type Facts, positive, type RecordSource, toFacts } from "./source.ts";

const SITE = "https://datacatalog.cookcountyil.gov/resource";

const Address = z.object({ row_id: z.string(), pin: z.string(), prop_address_full: text, prop_address_zipcode_1: text });
const House = z.object({
  pin: z.string(), year: Year, char_yrblt: text, char_bldg_sf: text, char_beds: text, char_porch: text,
  char_gar1_size: text, char_bsmt: text, char_frpl: text, char_air: text, char_type_resd: text, char_land_sf: text,
});
const Condo = z.object({
  pin: z.string(), year: Year, char_yrblt: text, char_unit_sf: text, char_bedrooms: text,
  is_parking_space: flag, is_common_area: flag,
});

const addresses = `${SITE}/3723-97qp.json`;

export const cookCounty: RecordSource = {
  state: "IL",
  county: "Cook",
  name: "Cook County Assessor",
  async *addresses() {
    const year = await latestFullYear(addresses, "year");
    // Never select the owner or taxpayer columns.
    for await (const rows of pages(addresses, Address, `year=${year}`)) {
      yield rows.flatMap((row) => {
        // The county has many streets with the same name, so an address without a ZIP could be the wrong town.
        const zip = row.prop_address_zipcode_1?.slice(0, 5);
        return zip ? [{ id: row.pin, keys: addressKeys(row.prop_address_full ?? ""), zip }] : [];
      });
    }
  },
  async facts(ids) {
    const condos = await newestRows(`${SITE}/3r7i-mrz4.json`, Condo, "pin", "year", ids);
    const houses = await newestRows(`${SITE}/x54s-btds.json`, House, "pin", "year", ids);
    return new Map([...toFacts(condos, condoFacts), ...toFacts(houses, houseFacts)]);
  },
};

const oneOf = (value: unknown, yes: string[], no: string[]) =>
  yes.includes(String(value)) ? true : no.includes(String(value)) ? false : null;

function houseFacts(row: z.infer<typeof House>): Facts {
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

function condoFacts(row: z.infer<typeof Condo>): Facts | null {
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
