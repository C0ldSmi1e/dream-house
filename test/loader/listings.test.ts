// All listings here are made up, in the format RentCast uses.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "bun:test";
import { AREAS } from "../../src/loader/areas.ts";
import { openAddressBook } from "../../src/loader/address-book.ts";
import { buildHome, pickListings } from "../../src/loader/profile.ts";
import { fetchPage, isLastPage, Listing, savedPages } from "../../src/loader/rentcast.ts";
import { openStore, readHomes, replaceHomes } from "../../src/store.ts";

const tempDir = () => mkdtempSync(join(tmpdir(), "dream-house-"));
const NOW = "2027-01-10T00:00:00.000Z";
const listing = (rest: Partial<Listing> = {}): Listing => ({
  id: "12-Oak-St", addressLine1: "12 Oak St", city: "Chicago", state: "IL", zipCode: "60601", county: "Cook",
  latitude: 41.88, longitude: -87.7, propertyType: "Single Family", status: "Active", price: 400_000,
  lastSeenDate: NOW, ...rest,
});
const page = (listings: unknown[], fetchedAt = NOW) => ({ deal: "buy" as const, page: { fetchedAt, total: null, listings } });

test("RentCast calls are saved, reused, counted and capped", async () => {
  const dataDir = tempDir();
  const db = openStore(dataDir);
  let calls = 0;
  const ask = (n: number, answer: () => Response) => {
    const fake = async () => (calls++, answer());
    return fetchPage(AREAS[0]!, "buy", n, "test", { db, dataDir, key: "test", fetch: fake as unknown as typeof fetch });
  };
  const ok = () => Response.json([listing()], { headers: { "X-Total-Count": "1234" } });
  const used = () => (db.prepare("SELECT count(*) AS n FROM rentcast_calls").get() as { n: number }).n;

  assert.equal((await ask(0, ok)).total, 1234);
  assert.equal((await ask(0, ok)).listings.length, 1);
  assert.equal(calls, 1, "the second request used the saved copy");
  assert.equal(savedPages(dataDir).length, 1);

  await assert.rejects(ask(1, () => new Response("no plan", { status: 403 })), /403/);
  assert.equal(used(), 1, "a refused call is not billed");
  await assert.rejects(ask(1, () => { throw new Error("timed out"); }), /timed out/);
  assert.equal(used(), 2, "a timeout may be billed");

  const insert = db.prepare("INSERT INTO rentcast_calls (at, query) VALUES (?, '')");
  while (used() < 45) insert.run(new Date().toISOString());
  await assert.rejects(ask(1, ok), /limit reached: 45 of 45/);
  assert.equal(calls, 3);
});

test("paging stops at a short page or at homes not seen lately", () => {
  const full = (lastSeenDate: string) => page(Array.from({ length: 500 }, () => listing({ lastSeenDate }))).page;
  assert.equal(isLastPage(full("2027-01-09T00:00:00.000Z")), false);
  assert.equal(isLastPage(full("2027-01-01T00:00:00.000Z")), true);
  assert.equal(isLastPage(page([listing()]).page), true);
});

test("only current, whole homes in the two areas are kept, once each", () => {
  const { offers, skipped } = pickListings([
    page([listing({ price: 500_000 })], "2027-01-09T00:00:00.000Z"),
    page([
      listing(),
      ...[1, 2, 3, 4].map((n) => listing({ id: `near-${n}` })),
      listing({ id: "parking", price: 20_000 }),
      listing({ id: "lot", propertyType: "Land" }),
      listing({ id: "gone", lastSeenDate: "2026-12-01T00:00:00.000Z" }),
      listing({ id: "austin", latitude: 30.27, longitude: -97.74 }),
      { id: "broken" },
    ]),
  ]);
  assert.deepEqual(offers.map((o) => o.listing.id), ["12-Oak-St", "near-1", "near-2", "near-3", "near-4"]);
  assert.equal(offers[0]!.listing.price, 400_000, "the newest copy wins");
  assert.equal(offers[0]!.area, "Chicago area");
  assert.deepEqual(Object.values(skipped), [1, 1, 1, 1, 1]);
});

test("the listing comes first, records fill gaps, and the rest stays unknown", () => {
  const facts = { year: "2026", yearBuilt: 1920, size: 1800, beds: 4, features: { garage: true, basement: null } };
  const home = buildHome(
    { deal: "buy", area: "Chicago area", listing: listing({ bedrooms: 3 }) }, { source: "County", facts });
  assert.deepEqual([home.beds, home.sqft, home.yearBuilt, home.baths], [3, 1800, 1920, null]);
  assert.deepEqual(home.facts.garage, { value: "yes", source: "County", asOf: "2026" });
  assert.deepEqual(home.facts.older_home, { value: "yes", source: "County", asOf: "2026" });
  assert.equal(home.facts.basement.value, "unknown");
  assert.equal(home.facts.no_hoa.value, "unknown", "a missing fee is not proof of no fee");
});

test("zero beds is a studio only in a unit, and a unit is not a house", () => {
  const build = (rest: Partial<Listing>) =>
    buildHome({ deal: "rent", area: "Chicago area", listing: listing({ bedrooms: 0, ...rest }) }, null);
  assert.deepEqual([build({}).beds, build({}).type], [null, "House"]);
  const unit = build({ addressLine2: "Apt 2" });
  assert.deepEqual([unit.beds, unit.type, unit.address], [0, null, "12 Oak St, Apt 2"]);
});

test("a failed save keeps the old homes", () => {
  const db = openStore(tempDir());
  const home = buildHome({ deal: "buy", area: "Chicago area", listing: listing() }, null);
  replaceHomes(db, [home]);
  assert.throws(() => replaceHomes(db, [{ ...home, id: "new" }, { ...home, id: "bad", price: -1 }]));
  assert.deepEqual(readHomes(db), [home]);
});

test("the address book downloads once, and starts over after a half download", async () => {
  const book = openAddressBook(tempDir());
  let downloads = 0;
  const source = (fails: boolean) => ({
    name: "County",
    async *addresses() {
      downloads++;
      yield [{ id: "1", keys: ["12|OAKST", "14|OAKST"], zip: "60601" }];
      if (fails) throw new Error("cut off");
    },
    facts: async () => new Map(),
  });
  await assert.rejects(book.fill(source(true)), /cut off/);
  await book.fill(source(false));
  await book.fill(source(false));
  assert.equal(downloads, 2);
  assert.deepEqual(book.at(source(false), ["12|OAKST"]), [{ id: "1", zip: "60601" }]);
});
