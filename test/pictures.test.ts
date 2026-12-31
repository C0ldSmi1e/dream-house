import assert from "node:assert/strict";
import { Database } from "bun:sqlite";
import { test } from "bun:test";
import { createPictures, DAILY_CAP, sign } from "../src/pictures.ts";
import { makeUpHomes } from "./fixtures/made-up-homes.ts";

const google = { key: "test-key", secret: "vNIXE0xscrmjlyV-12Nj_BvUPaw=" };
const homes = makeUpHomes().slice(0, 2).map((h) => ({ ...h, location: { lat: 41.94, lon: -87.73 } }));

/** Google, with a street picture of every home unless told otherwise. */
function fakeGoogle(answer: object = { status: "OK", date: "2022-06" }) {
  const urls: string[] = [];
  return { urls, fetch: async (url: string) => { urls.push(url); return Response.json(answer); } };
}

test("signs like Google's own example", () => {
  assert.equal(sign("/maps/api/geocode/json?address=New+York&client=clientID", google.secret), "chaRF2hTJKOScPr-RQCEhZbSzIE=");
});

test("gives signed Google pictures, and never sends the secret", async () => {
  const { urls, fetch } = fakeGoogle();
  const result = await createPictures({ google, db: new Database(), fetch })(homes);
  assert.equal(result.source, "Google Maps");
  assert.match(result.homes[0]!.front!, /streetview\?.*&key=test-key&signature=/);
  assert.match(result.homes[0]!.above!, /staticmap\?.*maptype=satellite.*&signature=/);
  assert.equal(result.homes[0]!.frontDate, "2022-06");
  assert.ok(urls.every((u) => u.includes("/streetview/metadata?")), "Only the free check runs on our server");
  assert.ok(!JSON.stringify([result, urls]).includes(google.secret));
});

test("stops at the daily cap, even after a restart, and starts again the next day", async () => {
  const db = new Database();
  let at = new Date("2026-06-01T12:00:00Z");
  const start = () => createPictures({ google, db, fetch: fakeGoogle().fetch, now: () => at });
  let pictures = start();
  for (let i = 0; i < DAILY_CAP / 2; i++) assert.equal((await pictures(homes)).source, "Google Maps");

  pictures = start();
  const over = await pictures(homes);
  assert.equal(over.source, "USDA");
  assert.ok(over.homes.every((h) => h.front === null && h.above!.startsWith("https://imagery.geoplatform.gov/")));

  at = new Date("2026-06-02T06:00:00Z"); // Still June 1 in California, where Google's day starts
  assert.equal((await pictures(homes)).source, "USDA");
  at = new Date("2026-06-02T08:00:00Z");
  assert.equal((await pictures(homes)).source, "Google Maps");
});

test("shows no front when Street View has none, and doesn't count it", async () => {
  const db = new Database();
  const result = await createPictures({ google, db, fetch: fakeGoogle({ status: "ZERO_RESULTS" }).fetch })(homes);
  assert.equal(result.source, "Google Maps");
  assert.ok(result.homes.every((h) => h.front === null && h.above));
  assert.deepEqual(db.query("SELECT kind, used FROM google_pictures ORDER BY kind").all(), [
    { kind: "above", used: 2 }, { kind: "front", used: 0 },
  ]);
});

test("uses USDA without a key or when Google refuses, and nothing without a location", async () => {
  const db = new Database();
  assert.equal((await createPictures({ db })(homes)).source, "USDA");
  assert.equal((await createPictures({ google, db, fetch: fakeGoogle({ status: "REQUEST_DENIED" }).fetch })(homes)).source, "USDA");
  const nowhere = await createPictures({ google, db })(homes.map((h) => ({ ...h, location: null })));
  assert.ok(nowhere.homes.every((h) => h.front === null && h.above === null));
});
