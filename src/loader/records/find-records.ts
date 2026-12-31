/** Free public property records for homes for sale or rent. */
import type { Database } from "bun:sqlite";
import type { Offer } from "../listings.ts";
import { addressKeys } from "./address.ts";
import { openAddressBook } from "./address-book.ts";
import { cookCounty } from "./cook-county.ts";
import { pickRecord } from "./match.ts";
import { sanFrancisco } from "./san-francisco.ts";
import type { Facts, RecordSource } from "./source.ts";

export type HomeRecord = { source: string; facts: Facts };

const SOURCES = [cookCounty, sanFrancisco];

/** The public record of each home we can match for sure. The first run takes minutes, to download every address. */
export async function findRecords(db: Database, offers: Offer[], sources: RecordSource[] = SOURCES): Promise<Map<Offer, HomeRecord>> {
  const book = openAddressBook(db);
  const records = new Map<Offer, HomeRecord>();
  for (const source of sources) {
    const here = offers.filter(({ listing }) => listing.state === source.state && listing.county === source.county);
    if (!here.length) continue;
    await book.fill(source);
    const found = here.map((offer) => {
      const { addressLine1, addressLine2 } = offer.listing;
      return { offer, candidates: book.at(source, addressKeys([addressLine1, addressLine2].join(" "))) };
    });
    const facts = await source.facts([...new Set(found.flatMap(({ candidates }) => candidates.map((c) => c.id)))]);
    let matched = 0;
    for (const { offer, candidates } of found) {
      const match = pickRecord(candidates, offer.listing, facts);
      if (!match) continue;
      records.set(offer, { source: source.name, facts: match });
      matched++;
    }
    console.log(`${source.name}: matched ${matched} of ${here.length}`);
  }
  return records;
}
