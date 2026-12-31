// All listings here are made up, in the format RentCast uses.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spyOn, test } from "bun:test";
import { searchHomes } from "../src/core/search.ts";
import { liveHomes } from "../src/homes.ts";
import { parsePlace } from "../src/loader/rentcast.ts";
import { openStore, replaceHomes } from "../src/store.ts";
import { makeTestHomes } from "../src/test-homes.ts";

spyOn(console, "error").mockImplementation(() => {});

/** RentCast with 3 listings in any place, except where it fails. */
function setup() {
  const dataDir = mkdtempSync(join(tmpdir(), "dream-house-"));
  const db = openStore(dataDir);
  replaceHomes(db, makeTestHomes(6));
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
    })));
  };
  const start = () => liveHomes({ db, dataDir, key: "test", fetch: fake as unknown as typeof fetch });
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

test("city names get the capitals RentCast needs", () => {
  assert.deepEqual(parsePlace("salt lake city, ut"), { city: "Salt Lake City", state: "UT" });
  assert.deepEqual(parsePlace("McAllen, TX"), { city: "McAllen", state: "TX" });
  assert.deepEqual(parsePlace("78701"), { zipCode: "78701" });
  assert.equal(parsePlace("somewhere warm"), null);
});
