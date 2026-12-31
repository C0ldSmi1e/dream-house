/** The only place that calls RentCast. Every call is counted first, and every response is saved. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Database } from "bun:sqlite";

export type Listing = {
  id: string;
  formattedAddress: string;
  addressLine1?: string;
  addressLine2?: string;
  zipCode?: string;
  latitude?: number;
  longitude?: number;
  propertyType?: string;
  bedrooms?: number;
  squareFootage?: number;
  yearBuilt?: number;
};
export type ListingPage = { fetchedAt: string; total: number | null; listings: Listing[] };

type Options = { dataDir: string; key: string | undefined; limit: number; fetch?: typeof fetch };

/** Sale listings in one city. A saved response is reused, so the same request is never paid for twice. */
export async function saleListings(city: string, state: string, options: Options): Promise<ListingPage> {
  const folder = join(options.dataDir, "rentcast");
  mkdirSync(folder, { recursive: true });
  const query = new URLSearchParams({ city, state, status: "Active", limit: "500", includeTotalCount: "true" }).toString();
  const file = join(folder, `sale-${city}-${state}.json`.replaceAll(" ", "-").toLowerCase());
  if (existsSync(file)) return JSON.parse(readFileSync(file, "utf8"));

  if (!options.key) throw new Error("RENTCAST_API_KEY is not set");
  const db = new Database(join(options.dataDir, "dream-house.db"));
  try {
    const call = countCall(db, query, options.limit);
    const response = await (options.fetch ?? fetch)(`https://api.rentcast.io/v1/listings/sale?${query}`, {
      headers: { Accept: "application/json", "X-Api-Key": options.key },
      signal: AbortSignal.timeout(120_000),
    });
    const body = await response.text();
    if (!response.ok) {
      // RentCast bills only 200s, so a refused call is taken off the count. A timeout stays on it.
      db.prepare("DELETE FROM rentcast_calls WHERE id = ?").run(call);
      throw new Error(`RentCast answered ${response.status}: ${body.slice(0, 300)}`);
    }

    const total = response.headers.get("X-Total-Count");
    const page: ListingPage = {
      fetchedAt: new Date().toISOString(),
      total: total === null ? null : Number(total),
      listings: JSON.parse(body),
    };
    writeFileSync(file, JSON.stringify(page));
    db.prepare("UPDATE rentcast_calls SET results = ?, file = ? WHERE id = ?").run(page.listings.length, file, call);
    return page;
  } finally {
    db.close();
  }
}

/** Counts before calling, so a call that never answers still counts. 31 days covers any billing month. */
function countCall(db: Database, query: string, limit: number): number {
  db.exec(`CREATE TABLE IF NOT EXISTS rentcast_calls (
    id INTEGER PRIMARY KEY, at TEXT NOT NULL, query TEXT NOT NULL, results INTEGER, file TEXT)`);
  const since = new Date(Date.now() - 31 * 86_400_000).toISOString();
  const { used } = db.prepare("SELECT count(*) AS used FROM rentcast_calls WHERE at > ?").get(since) as { used: number };
  if (used >= limit) throw new Error(`RentCast limit reached: ${used} of ${limit} calls used`);
  const { lastInsertRowid } = db
    .prepare("INSERT INTO rentcast_calls (at, query) VALUES (?, ?)")
    .run(new Date().toISOString(), query);
  return Number(lastInsertRowid);
}
