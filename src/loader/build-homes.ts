/**
 * Builds the homes in the database from saved listings and free public data. Never calls RentCast.
 *
 *   bun src/loader/build-homes.ts
 */
import { Database } from "bun:sqlite";
import { join } from "node:path";
import { DATA_DIR } from "../settings.ts";
import { openStore, replaceHomes } from "../store.ts";
import { AREAS } from "./areas.ts";
import { type Around, publicMaps } from "./around/find-around.ts";
import { type Offer, pickListings } from "./listings.ts";
import { buildHome } from "./profile.ts";
import { findRecords } from "./records/find-records.ts";
import { savedPages } from "./rentcast.ts";

const { offers, skipped } = pickListings(savedPages(DATA_DIR));
if (!offers.length) throw new Error("No saved listings. Run src/loader/fetch-listings.ts first");
console.log(`${offers.length} homes. Left out:`, skipped);

// Large, and only needed here, so it stays out of the file the server uses.
const downloads = new Database(join(DATA_DIR, "records.db"));
const records = await findRecords(downloads, offers);

const around = new Map<Offer, Around>();
for (const { name, circle } of AREAS) {
  const here = offers.filter((offer) => offer.area === name);
  for await (const found of publicMaps.find(downloads, here, circle)) {
    for (const [offer, facts] of found) around.set(offer, facts);
  }
  console.log(`${name}: map facts for ${here.filter((offer) => around.has(offer)).length} homes`);
}

const homes = offers.map((offer) => buildHome(offer, records.get(offer) ?? null, around.get(offer) ?? null));
replaceHomes(openStore(DATA_DIR), homes);
console.log(`Saved ${homes.length} homes`);
