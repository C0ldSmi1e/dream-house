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
import { isInside, isLowRisk } from "../../src/loader/flood.ts";
import { isQuiet } from "../../src/loader/maps.ts";
import { openStore, readHomes, replaceHomes } from "../../src/store.ts";

const tempDir = () => mkdtempSync(join(tmpdir(), "dream-house-"));
const NOW = "2027-01-10T00:00:00.000Z";
const listing = (rest: Partial<Listing> = {}): Listing => ({
  id: "12-Oak-St", addressLine1: "12 Oak St", city: "Chicago", state: "IL", zipCode: "60601", county: "Cook",
  latitude: 41.88, longitude: -87.7, propertyType: "Single Family", status: "Active", price: 400_000,
  lastSeenDate: NOW, ...rest,
});
const page = (listings: unknown[], fetchedAt = NOW) => ({ deal: "buy" as const, page: { fetchedAt, listings } });

test("RentCast calls are saved, reused, counted and capped", async () => {
  const dataDir = tempDir();
  const db = openStore(dataDir);
  let calls = 0;
  const ask = (n: number, answer: () => Response) => {
    const fake = async () => (calls++, answer());
    return fetchPage(AREAS[0]!, "buy", n, "test", { db, dataDir, key: "test", fetch: fake as unknown as typeof fetch, pause: 0 });
  };
  const ok = () => Response.json([listing()]);
  const used = () => (db.prepare("SELECT count(*) AS n FROM rentcast_calls").get() as { n: number }).n;

  assert.equal((await ask(0, ok)).listings.length, 1);
  assert.equal((await ask(0, ok)).listings.length, 1);
  assert.equal(calls, 1, "the second request used the saved copy");
  assert.equal(savedPages(dataDir).length, 1);

  await assert.rejects(ask(1, () => new Response("no plan", { status: 403 })), /403/);
  assert.equal(used(), 1, "a refused call is not billed");
  await assert.rejects(ask(1, () => { throw new Error("timed out"); }), /timed out/);
  assert.equal(used(), 2, "a timeout may be billed");

  const drop = () => { throw Object.assign(new Error("dropped"), { code: "ECONNRESET" }); };
  await assert.rejects(ask(1, drop), /dropped/);
  assert.equal(used(), 5, "a dropped connection is tried 3 times, and each try counts");

  const insert = db.prepare("INSERT INTO rentcast_calls (at, query) VALUES (?, '')");
  while (used() < 38) insert.run(new Date().toISOString());
  await assert.rejects(ask(1, ok), /limit reached: 38 of 38/);
  assert.equal(calls, 6);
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
      listing({ id: "room", squareFootage: 88 }),
      listing({ id: "lot", propertyType: "Land" }),
      listing({ id: "gone", lastSeenDate: "2026-12-01T00:00:00.000Z" }),
      listing({ id: "austin", latitude: 30.27, longitude: -97.74 }),
      { id: "broken" },
    ]),
  ]);
  assert.deepEqual(offers.map((o) => o.listing.id), ["12-Oak-St", "near-1", "near-2", "near-3", "near-4"]);
  assert.equal(offers[0]!.listing.price, 400_000, "the newest copy wins");
  assert.equal(offers[0]!.area, "Chicago area");
  assert.deepEqual(Object.values(skipped), [1, 1, 1, 1, 2]);
});

test("a cheap rental with a whole building's beds is a room, and a fair family home is not", () => {
  const rent = (id: string, price: number, bedrooms: number) => listing({ id, price, bedrooms });
  const { offers } = pickListings([{ deal: "rent", page: { fetchedAt: NOW, listings: [
    ...[1, 2, 3, 4].map((n) => rent(`flat-${n}`, 2_000, 1)), rent("family", 4_000, 5), rent("room", 2_250, 10),
  ] } }]);
  assert.deepEqual(offers.map((o) => o.listing.id), ["flat-1", "flat-2", "flat-3", "flat-4", "family"]);
});

test("the listing comes first, records fill gaps, and the rest stays unknown", () => {
  const facts = { year: "2026", yearBuilt: 1920, size: 1800, beds: 4, lot: 6000, features: { garage: true, basement: null } };
  const home = buildHome(
    { deal: "buy", area: "Chicago area", listing: listing({ bedrooms: 3 }) }, { source: "County", facts }, null);
  assert.deepEqual([home.beds, home.sqft, home.yearBuilt, home.baths], [3, 1800, 1920, null]);
  assert.deepEqual(home.facts.garage, { value: "yes", source: "County", asOf: "2026" });
  assert.deepEqual(home.facts.older_home, { value: "yes", source: "County", asOf: "2026" });
  assert.equal(home.facts.basement.value, "unknown");
  assert.equal(home.facts.no_hoa.value, "unknown", "a missing fee is not proof of no fee");
});

test("floors are unknown for a flat, because records may mean the flat or the building", () => {
  const facts = { year: "2026", yearBuilt: null, size: null, beds: null, lot: null, features: { single_story: true } };
  const build = (propertyType: string) =>
    buildHome({ deal: "buy", area: "Bay Area", listing: listing({ propertyType }) }, { source: "County", facts }, null);
  assert.equal(build("Single Family").facts.single_story.value, "yes");
  assert.equal(build("Condo").facts.single_story.value, "unknown");
});

test("map facts: walks, yards and flood risk", () => {
  const around = {
    nearby: [{ what: "Park", minutesWalk: 10 }, { what: "Cafe", minutesWalk: 11 }],
    footprint: 1_000, quietStreet: null, release: "2026-12-16.0", lowFloodRisk: true, checkedOn: "2026-12-31",
  };
  const build = (rest: Partial<Listing>) =>
    buildHome({ deal: "buy", area: "Chicago area", listing: listing(rest) }, null, around).facts;
  const house = build({ lotSize: 5_000 });
  assert.deepEqual(
    [house.near_park.value, house.near_cafe.value, house.near_train.value, house.quiet_street.value, house.big_yard.value],
    ["yes", "no", "no", "unknown", "yes"]);
  assert.deepEqual(house.low_flood_risk, { value: "yes", source: "FEMA", asOf: "2026-12-31" });
  assert.equal(build({ lotSize: 4_000 }).big_yard.value, "no");
  assert.equal(build({ lotSize: 5_000, addressLine2: "Apt 2" }).big_yard.value, "unknown", "the lot is shared");
});

test("a quiet street is small and away from busy roads", () => {
  assert.equal(isQuiet("residential", null, null), true);
  assert.equal(isQuiet("residential", 40, null), false);
  assert.equal(isQuiet("residential", 150, 150), false);
  assert.equal(isQuiet(null, null, null), null);
});

test("flood zones: only FEMA's lowest category is low, and holes don't count", () => {
  const zone = (FLD_ZONE: string, ZONE_SUBTY: string | null) => ({ attributes: { FLD_ZONE, ZONE_SUBTY }, geometry: { rings: [] } });
  assert.equal(isLowRisk(zone("X", "AREA OF MINIMAL FLOOD HAZARD")), true);
  assert.equal(isLowRisk(zone("X", "0.2 PCT ANNUAL CHANCE FLOOD HAZARD")), false);
  assert.equal(isLowRisk(zone("AE", null)), false);
  assert.equal(isLowRisk(zone("D", null)), null);
  assert.equal(isLowRisk(undefined), null);

  const square = (from: number, to: number): [number, number][] => [[from, from], [to, from], [to, to], [from, to], [from, from]];
  const rings = [square(0, 10), square(4, 6)];
  assert.equal(isInside({ lat: 2, lon: 2 }, rings), true);
  assert.equal(isInside({ lat: 5, lon: 5 }, rings), false);
  assert.equal(isInside({ lat: 12, lon: 2 }, rings), false);
});

test("zero beds is a studio only in a unit, and a unit is not a house", () => {
  const build = (rest: Partial<Listing>) =>
    buildHome({ deal: "rent", area: "Chicago area", listing: listing({ bedrooms: 0, ...rest }) }, null, null);
  assert.deepEqual([build({}).beds, build({}).type], [null, "House"]);
  const unit = build({ addressLine2: "Apt 2" });
  assert.deepEqual([unit.beds, unit.type, unit.address], [0, null, "12 Oak St, Apt 2"]);
});

test("a failed save keeps the old homes", () => {
  const db = openStore(tempDir());
  const home = buildHome({ deal: "buy", area: "Chicago area", listing: listing() }, null, null);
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
