/**
 * Fetches current listings. The only command that uses RentCast calls.
 *
 *   bun src/loader/fetch-listings.ts <load> [pages]
 *
 * <load> names this refresh, such as 2027-01. Running the same name again reuses what is saved.
 * [pages] stops after that many pages per area, to look before spending the rest.
 */
import { z } from "zod";
import { Deal } from "../core/types.ts";
import { DATA_DIR, settings } from "../settings.ts";
import { openStore } from "../store.ts";
import { AREAS } from "./areas.ts";
import { fetchPage, FRESH_DAYS, isLastPage } from "./rentcast.ts";

const [load, maxPages] = z.tuple([
  z.string("Name this load, such as 2027-01").regex(/^[\w-]+$/),
  z.coerce.number().int().positive().default(Infinity),
]).parse([Bun.argv[2], Bun.argv[3]]);

const options = { db: openStore(DATA_DIR), dataDir: DATA_DIR, key: settings.RENTCAST_API_KEY };

for (const area of AREAS) {
  for (const deal of Deal.options) {
    const pages = Math.min(area.maxCalls[deal], maxPages);
    let count = 0;
    let complete = false;
    for (let n = 0; n < pages && !complete; n++) {
      const page = await fetchPage(area, deal, n, load, options);
      if (n === 0) console.log(`${area.name}, ${deal}: RentCast counts ${page.total ?? "an unknown number"}`);
      count += page.listings.length;
      complete = isLastPage(page);
    }
    console.log(`${area.name}, ${deal}: ${count} saved, ${complete ? `all seen in the last ${FRESH_DAYS} days` : "more exist"}`);
  }
}
