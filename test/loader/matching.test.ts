// All addresses here are made up, in the formats the real sources use.
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spyOn, test } from "bun:test";
import { addressKeys } from "../../src/loader/address.ts";
import { indexAddresses, pickRecord, rebuiltSince, recordsAt } from "../../src/loader/match.ts";
import { cookCounty, sfAddress } from "../../src/loader/records.ts";
import { saleListings } from "../../src/loader/rentcast.ts";
import { writeReport } from "../../src/loader/report.ts";

const same = (a: string, b: string) => assert.deepEqual(addressKeys(a).sort(), addressKeys(b).sort(), `${a} = ${b}`);

test("the same address written two ways gives the same key", () => {
  same("12 North Oak Street", "12 N OAK ST");
  same("12 N Oak St Apt 2B", "12 N OAK ST 2B");
  same("12 N Oak St # 11-D", "12 N OAK ST 11 D");
  same("12 S La Salle St", "12 S LASALLE ST");
  same("12 3rd Ave", "12 03RD AVE");
  same("12 O'Hara Blvd.", "12 OHARA BOULEVARD");
  same("12 S Avenue O", "12 S AVE O");
  same("12 N Oak St", "12 N OAK ST HSE");
  same("12 Broadway St Apt 3", "12 BROADWAY 3");
});

test("different homes give different keys", () => {
  assert.notDeepEqual(addressKeys("12 N Oak St"), addressKeys("12 S Oak St"));
  assert.notDeepEqual(addressKeys("12 Oak St"), addressKeys("12 Oak Ave"));
  assert.notDeepEqual(addressKeys("12 Oak St"), addressKeys("12 Oak St 2"));
  assert.notDeepEqual(addressKeys("1 23rd St"), addressKeys("12 3rd St"));
  assert.deepEqual(addressKeys("UNKNOWN"), []);
  assert.deepEqual(addressKeys("Oak St"), []);
});

test("San Francisco's fixed columns become normal addresses", () => {
  same(sfAddress("0000 1234 OAK                 ST0000"), "1234 Oak St");
  same(sfAddress("0000 0012 3RD                 AV0204"), "12 3rd Ave Unit 204");
  same(sfAddress("0000 0249BOAK                 TE0018C"), "249B Oak Ter 18C");
  same(sfAddress("0329 0327 LONG OAK            WY0000"), "327-329 Long Oak Way");
  same(sfAddress("0000 0012 BROADWAY              0003"), "12 Broadway #3");
  assert.deepEqual(addressKeys(sfAddress("0000 0000 OAK                 ST0000")), []);
});

test("a match needs exactly one possible home", () => {
  const index = indexAddresses([
    { id: "house", keys: addressKeys("12 OAK ST"), zip: "60601" },
    { id: "side lot", keys: addressKeys("12 OAK ST"), zip: "60601" },
    { id: "no zip", keys: addressKeys("14-16 OAK ST") },
  ]);
  const match = (address: string, zip: string, homes: string[], rebuilt = false) =>
    pickRecord(recordsAt(addressKeys(address), index), zip, (id) => homes.includes(id), () => rebuilt);

  assert.deepEqual(match("12 Oak St", "60601", ["house"]), { status: "matched", id: "house" });
  assert.deepEqual(match("12 Oak St", "60601", ["house", "side lot"]), { status: "several records" });
  assert.deepEqual(match("12 Oak St", "60601", []), { status: "no home facts" });
  assert.deepEqual(match("12 Oak St", "60699", ["house"]), { status: "wrong ZIP" });
  assert.deepEqual(match("13 Oak St", "60601", ["house"]), { status: "no address" });
  assert.deepEqual(match("12 Oak St", "60601", ["house"], true), { status: "rebuilt since" });
  assert.deepEqual(match("14-16 Oak St", "60601", ["no zip"]), { status: "matched", id: "no zip" });
});

test("a record much older than the listing describes a building that is gone", () => {
  assert.equal(rebuiltSince(2026, 1888), true);
  assert.equal(rebuiltSince(1919, 1918), false);
  assert.equal(rebuiltSince(1888, 2026), false);
  assert.equal(rebuiltSince(undefined, 1888), false);
});

test("Cook County facts use the newest year and combine buildings", async () => {
  const fakeFetch = async (url: string) =>
    Response.json(
      url.includes("3r7i-mrz4")
        ? [{ pin: "2", year: "2026", is_parking_space: true }]
        : [
            { pin: "1", year: "2026", char_yrblt: "1920.0", char_beds: "3", char_porch: "None", char_gar1_size: "0 cars", char_bsmt: "Slab" },
            { pin: "1", year: "2026", char_yrblt: "1950.0", char_porch: "Frame Enclosed", char_gar1_size: "0 cars" },
            { pin: "1", year: "2025", char_yrblt: "1800.0", char_bsmt: "Full" },
          ],
    );
  const spy = spyOn(globalThis, "fetch").mockImplementation(fakeFetch as typeof fetch);
  const facts = await cookCounty("Chicago").facts(["1", "2"]).finally(() => spy.mockRestore());
  assert.equal(facts.has("2"), false, "parking spaces are not homes");
  const home = facts.get("1")!;
  assert.equal(home.yearBuilt, 1920);
  assert.equal(home.size, null);
  assert.equal(home.features.enclosed_porch, true);
  assert.equal(home.features.garage, false);
  assert.equal(home.features.basement, null, "one building says no, the other is unknown");
});

test("RentCast calls are saved, reused and capped", async () => {
  const dataDir = mkdtempSync(join(tmpdir(), "rentcast-"));
  const ok = () => Response.json([{ id: "a" }], { headers: { "X-Total-Count": "1234" } });
  let calls = 0;
  const ask = (city: string, answer: () => Response) => {
    const fake = async () => (calls++, answer());
    return saleListings(city, "IL", { dataDir, key: "test", limit: 2, fetch: fake as unknown as typeof fetch });
  };

  assert.equal((await ask("Oakville", ok)).total, 1234);
  assert.equal((await ask("Oakville", ok)).listings.length, 1);
  assert.equal(calls, 1, "the second request used the saved copy");

  await assert.rejects(ask("Elmville", () => new Response("no plan", { status: 403 })), /403/);
  const timeout = () => { throw new Error("timed out"); };
  await assert.rejects(ask("Elmville", timeout), /timed out/, "the refused call was not counted");
  await assert.rejects(ask("Elmville", ok), /limit reached/, "the timeout was counted");
  assert.equal(calls, 3);
});

test("the report counts houses apart from condos", () => {
  const listing = (propertyType: string) => ({ id: "x", formattedAddress: "12 Oak St", propertyType });
  const facts = { yearBuilt: 1920, size: null, beds: 3, location: null, features: { garage: false } };
  const report = writeReport([{
    city: "Oakville", fetchedAt: "2026-01-02T00:00:00Z", total: 9,
    results: [
      { listing: listing("Single Family"), match: { status: "matched", id: "1" }, facts },
      { listing: listing("Townhouse"), match: { status: "no address" }, facts: null },
      { listing: listing("Condo"), match: { status: "no address" }, facts: null },
    ],
  }]);
  assert.match(report, /Houses and townhouses matched: 50% \(1 of 2\)/);
  assert.match(report, /\| garage \| 100% \(1 of 1\) \| 0% \(0 of 1\) \|/);
});
