// All listings here are made up, in the format RentCast uses.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spyOn, test } from "bun:test";
import type { Feature } from "../src/core/types.ts";
import { searchHomes } from "../src/core/search.ts";
import { liveHomes } from "../src/homes.ts";
import { type AroundSource, circleAround } from "../src/loader/around/find-around.ts";
import type { Offer } from "../src/loader/listings.ts";
import { parsePlace } from "../src/loader/rentcast.ts";
import { openStore, replaceHomes } from "../src/store.ts";
import { makeUpHomes } from "./fixtures/made-up-homes.ts";

spyOn(console, "error").mockImplementation(() => {});
spyOn(console, "log").mockImplementation(() => {});

const facts = (offers: Offer[], lowFloodRisk: boolean | null) => new Map(offers.map((offer) => [offer, {
  nearby: [{ what: "Park", minutesWalk: 4 }], footprint: 1_000, quietStreet: true, lowFloodRisk,
  release: "2026-12-16.0", checkedOn: "2026-12-31",
}]));
const mapped: AroundSource["find"] = async function* (_db, offers) {
  yield facts(offers, null);
  yield facts(offers, true);
};

/** RentCast with 3 listings in any place, except where it fails. */
function setup(find: AroundSource["find"] = async function* () {}, liveLimit = 45) {
  const dataDir = mkdtempSync(join(tmpdir(), "dream-house-"));
  const db = openStore(dataDir);
  replaceHomes(db, makeUpHomes(6));
  const asked: string[] = [];
  const fake = async (url: string) => {
    const query = new URL(url).searchParams;
    const zipCode = query.get("zipCode") ?? "78701";
    asked.push(query.get("zipCode") ?? query.get("city")!);
    if (query.get("city") === "Slowville") throw new Error("timed out");
    if (query.get("city") === "Emptytown") return Response.json([]);
    return Response.json([1, 2, 3].map((n) => ({
      id: `${zipCode}-${n}`, addressLine1: `${n} Oak St`, city: "Austin", state: "TX", zipCode,
      status: "Active", price: 400_000 + n, lastSeenDate: new Date().toISOString(),
      latitude: 30.27, longitude: -97.74,
    })));
  };
  const start = () => liveHomes({ db, dataDir, key: "test", maps: { prepare: async () => {}, find }, liveLimit, fetch: fake as unknown as typeof fetch });
  return { db, asked, start, homes: start() };
}

test("a new city loads once, is found, and survives a restart", async () => {
  const { asked, start, homes } = setup();
  const [first, second] = await Promise.all([homes.load(["austin, tx"], "buy"), homes.load(["Austin, TX"], "buy")]);
  assert.deepEqual([first, second], [[], []]);
  assert.deepEqual(await homes.load(["Austin, TX"], "buy"), []);
  assert.deepEqual(asked, ["Austin"], "two people and a repeat share one call");

  for (const all of [homes.all(), start().all()]) {
    const result = searchHomes(all, { deal: "buy", places: ["Austin, TX"] });
    assert.equal(result.total, 3);
    assert.equal(result.homes[0]!.has.length, 0, "only listing facts are known");
  }
});

test("prepared areas and unclear names never cost a call", async () => {
  const { asked, homes } = setup();
  assert.deepEqual(await homes.load(["Bay Area", "chicago area", "Oakland, CA", "60614", "Texas"], "buy"), []);
  assert.deepEqual(asked, []);
});

test("one search loads one new place, and says so about the rest", async () => {
  const { asked, homes } = setup();
  assert.deepEqual(await homes.load(["78702", "Dallas, TX"], "buy"), [{ place: "Dallas, TX", status: "not_loaded" }]);
  assert.deepEqual(asked, ["78702"]);
});

test("a ZIP loaded alone doesn't stand for its city", async () => {
  const { asked, homes } = setup();
  await homes.load(["78702"], "buy");
  await homes.load(["Austin, TX"], "buy");
  assert.deepEqual(asked, ["78702", "Austin"]);
});

test("a place with no homes is asked about once", async () => {
  const { asked, homes } = setup();
  await homes.load(["Emptytown, TX"], "buy");
  await homes.load(["Emptytown, TX"], "buy");
  assert.deepEqual(asked, ["Emptytown"]);
  const result = searchHomes(homes.all(), { deal: "buy", places: ["Emptytown, TX"] });
  assert.equal(result.byPlace[0]!.status, "unknown_place");
});

test("a failed or refused load is reported, never hidden", async () => {
  const { db, homes } = setup();
  const failed = await homes.load(["Slowville, TX"], "buy");
  assert.deepEqual(failed, [{ place: "Slowville, TX", status: "not_loaded" }]);

  const insert = db.prepare("INSERT INTO rentcast_calls (at, query) VALUES (?, '')");
  for (let i = 0; i < 44; i++) insert.run(new Date().toISOString());
  const refused = await homes.load(["Austin, TX"], "buy");
  assert.deepEqual(refused, [{ place: "Austin, TX", status: "live_limit_reached" }]);
  const result = searchHomes(homes.all(), { deal: "buy", places: ["Austin, TX"] }, 0, refused);
  assert.deepEqual([result.total, result.byPlace[0]!.status], [0, "live_limit_reached"]);
});

test("map facts arrive after the listings, and survive a restart", async () => {
  const { homes, start } = setup(mapped);
  await homes.load(["Austin, TX"], "buy");
  await Bun.sleep(20);
  for (const all of [homes.all(), start().all()]) {
    const austin = all.filter((h) => h.place === "Austin, TX");
    assert.deepEqual(austin.map((h) => [h.facts.near_park.value, h.facts.low_flood_risk.value]), Array(3).fill(["yes", "yes"]));
  }
});

test("a search waits only for the facts it needs", async () => {
  const maps = Promise.withResolvers<void>();
  const flood = Promise.withResolvers<void>();
  const { homes } = setup(async function* (_db, offers) {
    await maps.promise;
    yield facts(offers, null);
    await flood.promise;
    yield facts(offers, true);
  });
  const count = (feature: Feature) => homes.all()
    .filter((h) => h.place === "Austin, TX" && h.facts[feature].value === "yes").length;
  await homes.load(["Austin, TX"], "buy", ["garage"]);
  assert.equal(count("near_park"), 0);

  const parks = homes.load(["Austin, TX"], "buy", ["near_park"]).then(() => count("near_park"));
  const dry = homes.load(["Austin, TX"], "buy", ["low_flood_risk"]).then(() => count("low_flood_risk"));
  maps.resolve();
  assert.equal(await parks, 3);
  assert.equal(count("low_flood_risk"), 0, "parks don't wait for FEMA");
  flood.resolve();
  assert.equal(await dry, 3);
});

test("without map facts, the listings still show and later places still load", async () => {
  const { homes } = setup(async function* () { throw new Error("maps are down"); });
  await homes.load(["Austin, TX"], "buy");
  await homes.load(["78702"], "buy");
  await Bun.sleep(20);
  assert.equal(searchHomes(homes.all(), { deal: "buy", places: ["Austin, TX"] }).total, 6);
});

test("the monthly call limit can be changed", async () => {
  const { homes } = setup(undefined, 1);
  assert.deepEqual(await homes.load(["78701"], "buy"), []);
  assert.deepEqual(await homes.load(["78702"], "buy"), [{ place: "78702", status: "live_limit_reached" }]);
});

test("one wrong location doesn't stretch the map", () => {
  const at = (latitude: number, longitude: number) => ({ listing: { latitude, longitude } }) as Offer;
  const circle = circleAround([at(30.2, -97.7), at(30.3, -97.7), at(30.4, -97.7), at(45, -120)])!;
  assert.ok(circle.miles < 20);
  assert.equal(circleAround([]), null);
});

test("city names get the capitals RentCast needs", () => {
  assert.deepEqual(parsePlace("salt lake city, ut"), { city: "Salt Lake City", state: "UT" });
  assert.deepEqual(parsePlace("McAllen, TX"), { city: "McAllen", state: "TX" });
  assert.deepEqual(parsePlace("78701"), { zipCode: "78701" });
  assert.equal(parsePlace("somewhere warm"), null);
});
