/**
 * Builds the homes in the database from saved listings and free public data. Never calls RentCast.
 *
 *   bun src/loader/build-homes.ts
 */
import { DATA_DIR } from "../settings.ts";
import { openStore, replaceHomes } from "../store.ts";
import { openAddressBook } from "./address-book.ts";
import { addressKeys } from "./address.ts";
import { AREAS, RECORDS } from "./areas.ts";
import { fillFlood, floodAt } from "./flood.ts";
import { latestRelease, mapFacts } from "./maps.ts";
import { pickRecord, rebuiltSince } from "./match.ts";
import { buildHome, pickListings, type Around, type Offer, type Record } from "./profile.ts";
import { savedPages } from "./rentcast.ts";

const { offers, skipped } = pickListings(savedPages(DATA_DIR));
if (!offers.length) throw new Error("No saved listings. Run src/loader/fetch-listings.ts first");
console.log(`${offers.length} homes. Left out:`, skipped);

const book = openAddressBook(DATA_DIR);
const records = new Map<Offer, Record>();
for (const { state, county, source } of RECORDS) {
  const here = offers.filter(({ listing }) => listing.state === state && listing.county === county);
  if (!here.length) continue;
  await book.fill(source);
  const found = here.map((offer) => {
    const { addressLine1, addressLine2 } = offer.listing;
    return { offer, candidates: book.at(source, addressKeys([addressLine1, addressLine2].join(" "))) };
  });
  const facts = await source.facts([...new Set(found.flatMap(({ candidates }) => candidates.map((c) => c.id)))]);
  for (const { offer, candidates } of found) {
    const match = pickRecord(
      candidates,
      offer.listing.zipCode,
      (id) => facts.has(id),
      (id) => rebuiltSince(offer.listing.yearBuilt, facts.get(id)!.yearBuilt),
    );
    if (match.status === "matched") records.set(offer, { source: source.name, facts: facts.get(match.id)! });
  }
  const matched = here.filter((offer) => records.has(offer)).length;
  console.log(`${source.name}: matched ${matched} of ${here.length}`);
}

const around = new Map<Offer, Around>();
const places = [...Map.groupBy(offers, (offer) => offer.area)].map(([name, here]) => ({
  area: AREAS.find((area) => area.name === name)!,
  homes: here.map((offer) => ({ offer, point: { lat: offer.listing.latitude!, lon: offer.listing.longitude! } })),
}));
const release = await latestRelease();
const checkedOn = new Date().toISOString().slice(0, 10);
for (const { area, homes } of places) {
  const points = homes.map(({ point }) => point);
  await fillFlood(book.db, points);
  const maps = await mapFacts(area, points, release);
  for (const { offer, point } of homes) {
    const found = maps.at(point);
    if (found) around.set(offer, { ...found, release, lowFloodRisk: floodAt(book.db, point), checkedOn });
  }
  console.log(`${area.name}: map facts for ${homes.length} homes`);
}

const homes = offers.map((offer) => buildHome(offer, records.get(offer) ?? null, around.get(offer) ?? null));
replaceHomes(openStore(DATA_DIR), homes);
console.log(`Saved ${homes.length} homes`);
