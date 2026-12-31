// All addresses here are made up, in the formats the real sources use.
import assert from "node:assert/strict";
import { Database } from "bun:sqlite";
import { spyOn, test } from "bun:test";
import type { Offer } from "../../src/loader/listings.ts";
import { addressKeys } from "../../src/loader/records/address.ts";
import { cookCounty } from "../../src/loader/records/cook-county.ts";
import { findRecords } from "../../src/loader/records/find-records.ts";
import { pickRecord } from "../../src/loader/records/match.ts";
import { sfAddress } from "../../src/loader/records/san-francisco.ts";
import type { Facts, RecordSource } from "../../src/loader/records/source.ts";

spyOn(console, "log").mockImplementation(() => {});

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

const facts = (yearBuilt: number | null = null): Facts =>
  ({ year: "2026", yearBuilt, size: null, beds: null, lot: null, features: {} });

test("a match needs exactly one possible home", () => {
  const here = [{ id: "house", zip: "60601" }, { id: "side lot", zip: "60601" }];
  const known = new Map([["house", facts()]]);
  const match = (zipCode: string, candidates: { id: string; zip: string | null }[], records = known) =>
    pickRecord(candidates, { zipCode }, records);

  assert.equal(match("60601", here), known.get("house"));
  assert.equal(match("60601", here, new Map([["house", facts()], ["side lot", facts()]])), null, "either could be it");
  assert.equal(match("60601", here, new Map()), null);
  assert.equal(match("60699", here), null, "wrong ZIP");
  assert.equal(match("60601", []), null);
  assert.equal(match("60601", [{ id: "house", zip: null }]), known.get("house"));
});

test("a record much older than the listing describes a building that is gone", () => {
  const matches = (listed: number | undefined, recorded: number) =>
    !!pickRecord([{ id: "1", zip: null }], { zipCode: "60601", yearBuilt: listed }, new Map([["1", facts(recorded)]]));
  assert.equal(matches(2026, 1888), false);
  assert.equal(matches(1919, 1918), true);
  assert.equal(matches(1888, 2026), true);
  assert.equal(matches(undefined, 1888), true);
});

test("homes get the facts of the record at their address, downloaded once", async () => {
  let downloads = 0;
  const source = (fails: boolean): RecordSource => ({
    name: "County", state: "IL", county: "Cook",
    async *addresses() {
      downloads++;
      yield [{ id: "1", keys: ["12|OAKST", "14|OAKST"], zip: "60601" }];
      if (fails) throw new Error("cut off");
    },
    facts: async (ids) => new Map(ids.map((id) => [id, facts(1950)])),
  });
  const offer = (addressLine1: string, county = "Cook") =>
    ({ deal: "buy", area: "Chicago area", listing: { addressLine1, county, state: "IL", zipCode: "60601" } }) as Offer;
  const [oak, elm, elsewhere] = [offer("12 Oak Street"), offer("12 Elm St"), offer("12 Oak St", "Lake")];
  const db = new Database();
  const find = (fails: boolean) => findRecords(db, [oak, elm, elsewhere], [source(fails)]);

  await assert.rejects(find(true), /cut off/);
  assert.deepEqual([...await find(false)], [[oak, { source: "County", facts: facts(1950) }]]);
  await find(false);
  assert.equal(downloads, 2, "a half download starts over, a full one is kept");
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
  const facts = await cookCounty.facts(["1", "2"]).finally(() => spy.mockRestore());
  assert.equal(facts.has("2"), false, "parking spaces are not homes");
  const home = facts.get("1")!;
  assert.equal(home.year, "2026");
  assert.equal(home.yearBuilt, 1920);
  assert.equal(home.size, null);
  assert.equal(home.features.enclosed_porch, true);
  assert.equal(home.features.garage, false);
  assert.equal(home.features.basement, null, "one building says no, the other is unknown");
});
