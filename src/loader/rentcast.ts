/** The only place that calls RentCast. Every call is counted first, and every response is saved. */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Database } from "bun:sqlite";
import { z } from "zod";
import type { Deal } from "../core/types.ts";
import type { Area } from "./areas.ts";

const PAGE_SIZE = 500;
/** RentCast calls everything "active" until it notices otherwise, so we only trust what it saw lately. */
export const FRESH_DAYS = 7;
/** A load stops here. 50 calls are free, and this leaves some for live searches. */
const LOAD_LIMIT = 38;
/** How long the saved answer for one place is reused */
const LIVE_DAYS = 30;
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
  /** The city or ZIP a live search asked for. Missing for the prepared areas */
  place: z.string().optional(),
  listings: z.array(z.unknown()),
});
export type ListingPage = z.infer<typeof ListingPage>;

type Options = { db: Database; dataDir: string; key: string; fetch?: typeof fetch; pause?: number };

const ENDPOINT = { buy: "sale", rent: "rental/long-term" } satisfies Record<Deal, string>;
const FILE_START = { buy: "sale", rent: "rent" } satisfies Record<Deal, string>;

export class CallLimitError extends Error {}

/** Page `n` of an area's listings, newest seen first. A page saved under the same `load` name is never paid for twice. */
export async function fetchPage(area: Area, deal: Deal, n: number, load: string, options: Options): Promise<ListingPage> {
  const slug = area.name.toLowerCase().replaceAll(" ", "-");
  const file = join(options.dataDir, "rentcast", load, `${FILE_START[deal]}-${slug}-${n}.json`);
  if (existsSync(file)) return readPage(file);
  const { lat, lon, miles } = area.circle;
  return fetchListings(
    { deal, where: { latitude: `${lat}`, longitude: `${lon}`, radius: `${miles}` }, offset: n * PAGE_SIZE, file },
    { ...options, limit: LOAD_LIMIT, tries: TRIES, timeout: 300_000 },
  );
}

/** The newest listings in one US city ("Austin, TX") or ZIP, in one call at most. Saved for a month. */
export async function fetchPlace(place: string, deal: Deal, options: Options & { liveLimit: number }): Promise<ListingPage | null> {
  const where = parsePlace(place);
  if (!where) return null;
  const name = "zipCode" in where ? where.zipCode : `${where.city}, ${where.state}`;
  const slug = name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-");
  const file = join(options.dataDir, "rentcast", "live", `${FILE_START[deal]}-${slug}.json`);
  if (existsSync(file)) {
    const saved = readPage(file);
    if (Date.now() - Date.parse(saved.fetchedAt) < LIVE_DAYS * 86_400_000) return saved;
  }
  // Someone is waiting, so it gives up sooner and never tries twice.
  return fetchListings(
    { deal, where, place: name, offset: 0, file }, { ...options, limit: options.liveLimit, tries: 1, timeout: 45_000 });
}

/** RentCast only finds a city spelled with capitals. */
export function parsePlace(place: string): { zipCode: string } | { city: string; state: string } | null {
  if (/^\d{5}$/.test(place)) return { zipCode: place };
  const [, name, state] = /^([a-z][a-z .'-]+),\s*([a-z]{2})$/i.exec(place) ?? [];
  if (!name || !state) return null;
  const mixed = name !== name.toLowerCase() && name !== name.toUpperCase();
  const city = mixed ? name : name.toLowerCase().replaceAll(/(^|[ -])[a-z]/g, (letter) => letter.toUpperCase());
  return { city, state: state.toUpperCase() };
}

type Request = { deal: Deal; where: Record<string, string>; place?: string; offset: number; file: string };
type Limits = { limit: number; tries: number; timeout: number };

async function fetchListings({ deal, where, place, offset, file }: Request, options: Options & Limits): Promise<ListingPage> {
  if (!options.key) throw new Error("RENTCAST_API_KEY is not set");
  mkdirSync(dirname(file), { recursive: true });

  const query = new URLSearchParams({
    ...where,
    propertyType: "Single Family|Condo|Townhouse|Manufactured|Multi-Family|Apartment", // no empty land
    status: "Active",
    limit: String(PAGE_SIZE),
    offset: String(offset),
    // No includeTotalCount: it is slow, and the totals are far too high to use.
  }).toString();

  const { db } = options;
  const send = async (attempt = 1): Promise<{ call: number; response: Response }> => {
    const call = countCall(db, `${ENDPOINT[deal]}?${query}`, options.limit);
    try {
      const response = await (options.fetch ?? fetch)(`https://api.rentcast.io/v1/listings/${ENDPOINT[deal]}?${query}`, {
        headers: { Accept: "application/json", "X-Api-Key": options.key },
        signal: AbortSignal.timeout(options.timeout),
      });
      return { call, response };
    } catch (error) {
      const dropped = (error as { code?: string }).code === "ECONNRESET";
      if (!dropped || attempt === options.tries) throw error;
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
    place,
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
function countCall(db: Database, query: string, limit: number): number {
  db.exec(`CREATE TABLE IF NOT EXISTS rentcast_calls (
    id INTEGER PRIMARY KEY, at TEXT NOT NULL, query TEXT NOT NULL, results INTEGER, file TEXT)`);
  const now = Date.now();
  const since = new Date(now - 31 * 86_400_000).toISOString();
  const { used } = db.prepare("SELECT count(*) AS used FROM rentcast_calls WHERE at > ?").get(since) as { used: number };
  if (used >= limit) throw new CallLimitError(`RentCast limit reached: ${used} of ${limit} calls used`);
  const { lastInsertRowid } = db
    .prepare("INSERT INTO rentcast_calls (at, query) VALUES (?, ?)")
    .run(new Date(now).toISOString(), query);
  return Number(lastInsertRowid);
}
