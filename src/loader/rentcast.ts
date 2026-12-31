/** The only place that calls RentCast. Every call is counted first, and every response is saved. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Database } from "bun:sqlite";
import { z } from "zod";
import type { Deal } from "../core/types.ts";
import type { Area } from "./areas.ts";

export const PAGE_SIZE = 500;
/** RentCast calls everything "active" until it notices otherwise, so we only trust what it saw lately. */
export const FRESH_DAYS = 7;
/** Hard stop. 50 calls are free, and this leaves some for live searches. Extra calls cost money. */
const CALL_LIMIT = 38;
/** A dropped connection is worth another try. A slow or refused call is not. */
const TRIES = 3;

// Only what we use. Agent names and contacts are never read.
export const Listing = z.object({
  id: z.string(),
  addressLine1: z.string(),
  addressLine2: z.string().nullish(),
  city: z.string(),
  state: z.string(),
  zipCode: z.string(),
  county: z.string().nullish(),
  latitude: z.number().nullish(),
  longitude: z.number().nullish(),
  propertyType: z.string().nullish(),
  bedrooms: z.number().nullish(),
  bathrooms: z.number().nullish(),
  squareFootage: z.number().nullish(),
  lotSize: z.number().nullish(),
  yearBuilt: z.number().nullish(),
  hoa: z.object({ fee: z.number().nullish() }).nullish(),
  status: z.string(),
  price: z.number().positive(),
  listedDate: z.string().nullish(),
  lastSeenDate: z.iso.datetime(),
  listingOffice: z.object({ name: z.string().nullish() }).nullish(),
});
export type Listing = z.infer<typeof Listing>;

/** Rows stay unchecked here, so one odd listing can't lose a page we paid for. */
export const ListingPage = z.object({
  fetchedAt: z.iso.datetime(),
  listings: z.array(z.unknown()),
});
export type ListingPage = z.infer<typeof ListingPage>;

type Options = { db: Database; dataDir: string; key: string; fetch?: typeof fetch; pause?: number };

const ENDPOINT = { buy: "sale", rent: "rental/long-term" } satisfies Record<Deal, string>;
const FILE_START = { buy: "sale", rent: "rent" } satisfies Record<Deal, string>;

/** Page `n` of an area's listings, newest seen first. A page saved under the same `load` name is never paid for twice. */
export async function fetchPage(area: Area, deal: Deal, n: number, load: string, options: Options): Promise<ListingPage> {
  const slug = area.name.toLowerCase().replaceAll(" ", "-");
  const file = join(options.dataDir, "rentcast", load, `${FILE_START[deal]}-${slug}-${n}.json`);
  if (existsSync(file)) return readPage(file);
  if (!options.key) throw new Error("RENTCAST_API_KEY is not set");
  mkdirSync(dirname(file), { recursive: true });

  const query = new URLSearchParams({
    latitude: String(area.circle.lat),
    longitude: String(area.circle.lon),
    radius: String(area.circle.miles),
    propertyType: "Single Family|Condo|Townhouse|Manufactured|Multi-Family|Apartment", // no empty land
    status: "Active",
    limit: String(PAGE_SIZE),
    offset: String(n * PAGE_SIZE),
    // No includeTotalCount: it is slow, and the totals are far too high to use.
  }).toString();

  const { db } = options;
  const send = async (attempt = 1): Promise<{ call: number; response: Response }> => {
    const call = countCall(db, `${ENDPOINT[deal]}?${query}`);
    try {
      const response = await (options.fetch ?? fetch)(`https://api.rentcast.io/v1/listings/${ENDPOINT[deal]}?${query}`, {
        headers: { Accept: "application/json", "X-Api-Key": options.key },
        signal: AbortSignal.timeout(300_000),
      });
      return { call, response };
    } catch (error) {
      const dropped = (error as { code?: string }).code === "ECONNRESET";
      if (!dropped || attempt === TRIES) throw error;
      await Bun.sleep(options.pause ?? 5_000);
      return send(attempt + 1);
    }
  };
  const { call, response } = await send();
  const body = await response.text();
  if (!response.ok) {
    // RentCast bills only 200s, so a refused call is taken off the count. A timeout stays on it.
    db.prepare("DELETE FROM rentcast_calls WHERE id = ?").run(call);
    throw new Error(`RentCast answered ${response.status}: ${body.slice(0, 300)}`);
  }

  const page = ListingPage.parse({
    fetchedAt: new Date().toISOString(),
    listings: JSON.parse(body),
  });
  writeFileSync(file, JSON.stringify(page));
  db.prepare("UPDATE rentcast_calls SET results = ?, file = ? WHERE id = ?").run(page.listings.length, file, call);
  return page;
}

/** Every saved page, whichever load it came from. */
export function savedPages(dataDir: string): { deal: Deal; page: ListingPage }[] {
  const folder = join(dataDir, "rentcast");
  if (!existsSync(folder)) return [];
  return readdirSync(folder, { recursive: true, encoding: "utf8" })
    .filter((name) => name.endsWith(".json"))
    .sort()
    .map((name) => ({
      deal: name.split("/").at(-1)!.startsWith(FILE_START.rent) ? "rent" : "buy",
      page: readPage(join(folder, name)),
    }));
}

const readPage = (file: string) => ListingPage.parse(JSON.parse(readFileSync(file, "utf8")));

/** True when nothing fresh can follow: a short page, or one that ends with a home not seen lately. */
export function isLastPage(page: ListingPage): boolean {
  if (page.listings.length < PAGE_SIZE) return true;
  const last = Listing.pick({ lastSeenDate: true }).parse(page.listings.at(-1));
  return !isFresh(last.lastSeenDate, page.fetchedAt);
}

export const isFresh = (lastSeen: string, asOf: string) =>
  Date.parse(asOf) - Date.parse(lastSeen) <= FRESH_DAYS * 86_400_000;

/** Counts before calling, so a call that never answers still counts. 31 days covers any billing month. */
function countCall(db: Database, query: string): number {
  const now = Date.now();
  const since = new Date(now - 31 * 86_400_000).toISOString();
  const { used } = db.prepare("SELECT count(*) AS used FROM rentcast_calls WHERE at > ?").get(since) as { used: number };
  if (used >= CALL_LIMIT) throw new Error(`RentCast limit reached: ${used} of ${CALL_LIMIT} calls used`);
  const { lastInsertRowid } = db
    .prepare("INSERT INTO rentcast_calls (at, query) VALUES (?, ?)")
    .run(new Date(now).toISOString(), query);
  return Number(lastInsertRowid);
}
