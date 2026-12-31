/**
 * Checks if real listings match free public records. See docs/SYSTEM_DESIGN.md, section 7.
 * Uses 2 RentCast calls the first time and none after that, because everything is saved in data/.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { addressKeys } from "./address.ts";
import { indexAddresses, pickRecord, rebuiltSince, recordsAt, type AddressRecord } from "./match.ts";
import { cookCounty, sanFrancisco, type RecordSource } from "./records.ts";
import { saleListings } from "./rentcast.ts";
import { writeReport, type CityResult } from "./report.ts";

const DATA_DIR = "data";
const CALL_LIMIT = 2;
const CITIES = [
  { city: "Chicago", state: "IL", source: cookCounty("Chicago") },
  { city: "San Francisco", state: "CA", source: sanFrancisco() },
];

const folder = join(DATA_DIR, "matching-test");
mkdirSync(folder, { recursive: true });

async function loadAddresses(city: string, source: RecordSource): Promise<AddressRecord[]> {
  const file = join(folder, `${city.toLowerCase().replaceAll(" ", "-")}-addresses.json`);
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));
  console.log(`Downloading ${city} addresses`);
  const records = await source.addresses();
  if (!records.length) throw new Error(`No ${city} addresses found`);
  writeFileSync(file, JSON.stringify(records));
  return records;
}

// All free downloads come first, so a problem there can't waste a RentCast call.
const cities = [];
for (const place of CITIES) {
  const records = await loadAddresses(place.city, place.source);
  console.log(`${place.city}: ${records.length} address records`);
  cities.push({ ...place, index: indexAddresses(records) });
}

const results: CityResult[] = [];
for (const { city, state, source, index } of cities) {
  const page = await saleListings(city, state, {
    dataDir: DATA_DIR,
    key: process.env.RENTCAST_API_KEY,
    limit: CALL_LIMIT,
  });
  const homes = page.listings.filter((listing) => listing.propertyType !== "Land");
  const found = homes.map((listing) => ({
    listing,
    records: recordsAt(addressKeys([listing.addressLine1, listing.addressLine2].join(" ")), index),
  }));
  const facts = await source.facts([...new Set(found.flatMap(({ records }) => records.map((r) => r.id)))]);
  results.push({
    city,
    fetchedAt: page.fetchedAt,
    total: page.total,
    results: found.map(({ listing, records }) => {
      const match = pickRecord(
        records,
        listing.zipCode,
        (id) => facts.has(id),
        (id) => rebuiltSince(listing.yearBuilt, facts.get(id)!.yearBuilt),
      );
      return { listing, match, facts: match.status === "matched" ? facts.get(match.id)! : null };
    }),
  });
}

writeFileSync(join(folder, "results.json"), JSON.stringify(results, null, 1));
writeFileSync(join(folder, "report.md"), writeReport(results));
console.log(`Report saved to ${join(folder, "report.md")}`);
