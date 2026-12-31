// All addresses here are made up, in the formats the real sources use.
import assert from "node:assert/strict";
import { spyOn, test } from "bun:test";
import { addressKeys } from "../../src/loader/address.ts";
import { pickRecord, rebuiltSince } from "../../src/loader/match.ts";
import { cookCounty, sfAddress } from "../../src/loader/records.ts";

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
  const here = [{ id: "house", zip: "60601" }, { id: "side lot", zip: "60601" }];
  const match = (zip: string, homes: string[], candidates: { id: string; zip: string | null }[] = here, rebuilt = false) =>
    pickRecord(candidates, zip, (id) => homes.includes(id), () => rebuilt);

  assert.deepEqual(match("60601", ["house"]), { status: "matched", id: "house" });
  assert.deepEqual(match("60601", ["house", "side lot"]), { status: "several records" });
  assert.deepEqual(match("60601", []), { status: "no home facts" });
  assert.deepEqual(match("60699", ["house"]), { status: "wrong ZIP" });
  assert.deepEqual(match("60601", ["house"], []), { status: "no address" });
  assert.deepEqual(match("60601", ["house"], here, true), { status: "rebuilt since" });
  assert.deepEqual(match("60601", ["no zip"], [{ id: "no zip", zip: null }]), { status: "matched", id: "no zip" });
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
        ? [{ pin: "2", year: "2026.0", is_parking_space: true }]
        : [
            { pin: "1", year: "2026.0", char_yrblt: "1920.0", char_beds: "3", char_porch: "None", char_gar1_size: "0 cars", char_bsmt: "Slab" },
            { pin: "1", year: "2026.0", char_yrblt: "1950.0", char_porch: "Frame Enclosed", char_gar1_size: "0 cars" },
            { pin: "1", year: "2025", char_yrblt: "1800.0", char_bsmt: "Full" },
          ],
    );
  const spy = spyOn(globalThis, "fetch").mockImplementation(fakeFetch as typeof fetch);
  const facts = await cookCounty().facts(["1", "2"]).finally(() => spy.mockRestore());
  assert.equal(facts.has("2"), false, "parking spaces are not homes");
  const home = facts.get("1")!;
  assert.equal(home.year, "2026");
  assert.equal(home.yearBuilt, 1920);
  assert.equal(home.size, null);
  assert.equal(home.features.enclosed_porch, true);
  assert.equal(home.features.garage, false);
  assert.equal(home.features.basement, null, "one building says no, the other is unknown");
});
