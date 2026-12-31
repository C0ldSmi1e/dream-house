import assert from "node:assert/strict";
import { test } from "bun:test";
import { choosePair, learnTaste, MAX_PICKS, rankWants } from "../src/core/learn.ts";
import { findChoices, matchPercent, searchHomes } from "../src/core/search.ts";
import { FEATURES, type Feature, type Home, type Pick } from "../src/core/types.ts";

type Facts = Partial<Record<Feature, "yes" | "no" | "unknown">>;

let next = 0;
/** A home where every feature is "no" unless said otherwise. */
function home(facts: Facts = {}, rest: Partial<Home> = {}): Home {
  return {
    id: `t${next++}`, address: "1 Test St", place: "Springfield, IL", zip: "62701", area: "Test area",
    deal: "buy", price: 500_000, beds: 3, baths: 2, sqft: 1500, yearBuilt: 1980, asOf: "2026-01-01",
    location: null, type: "House", listedOn: null,
    listingOffice: "Office", nearby: [],
    facts: Object.fromEntries(FEATURES.map((f) =>
      [f, { value: facts[f] ?? "no", source: "test", asOf: null }])) as Home["facts"],
    ...rest,
  };
}
const ids = (homes: { id: string }[]) => homes.map((h) => h.id);

test("wants higher in the list weigh more, and unknown counts half", () => {
  assert.equal(matchPercent(home({ enclosed_porch: "yes" }), ["enclosed_porch", "garage"]), 67);
  assert.equal(matchPercent(home({ garage: "yes" }), ["enclosed_porch", "garage"]), 33);
  assert.equal(matchPercent(home({ enclosed_porch: "unknown" }), ["enclosed_porch"]), 50);
  assert.equal(matchPercent(home(), []), null);
});

test("a Must removes homes without it, and keeps unknown ones last", () => {
  const has = home({ garage: "yes" });
  const unsure = home({ garage: "unknown", enclosed_porch: "yes" });
  const result = searchHomes([unsure, home({ enclosed_porch: "yes" }), has], { deal: "buy", musts: ["garage"], wants: ["enclosed_porch"] });
  assert.deepEqual(ids(result.homes), [has.id, unsure.id]);
  assert.deepEqual(result.homes[1]!.unknown, ["garage"]);
});

test("homes with unknown beds stay, but rank last and never become zero", () => {
  const unsure = home({}, { beds: null, price: 100_000 });
  const fits = home({}, { beds: 3 });
  const result = searchHomes([unsure, home({}, { beds: 1 }), fits], { deal: "buy", bedsMin: 2 });
  assert.deepEqual(ids(result.homes), [fits.id, unsure.id]);
  assert.equal(result.homes[1]!.beds, null);
});

test("when nothing fits, it shows the closest homes and says what gave", () => {
  const near = home({}, { price: 550_000 });
  const far = home({}, { price: 900_000 });
  const small = home({}, { price: 550_000, beds: 1 });
  const result = searchHomes([far, small, near], { deal: "buy", priceMax: 500_000, bedsMin: 3 });
  assert.equal(result.total, 0);
  assert.deepEqual(result.relaxed, ["priceMax"]);
  assert.deepEqual(ids(result.homes), [near.id, far.id]);
});

test("bedsMax gives exactly 2 beds, and loosens like other filters", () => {
  const homes = [home({}, { beds: 2 }), home({}, { beds: 3 }), home({}, { beds: 5 })];
  const two = searchHomes(homes, { deal: "buy", bedsMin: 2, bedsMax: 2 });
  assert.deepEqual(two.homes.map((h) => h.beds), [2]);
  const none = searchHomes(homes.slice(1), { deal: "buy", bedsMin: 2, bedsMax: 2 });
  assert.deepEqual([none.relaxed, none.homes.map((h) => h.beds)], [["bedsMax"], [3, 5]]);
});

test("places match a city, ZIP or area in any case, and unknown ones say so", () => {
  const homes = [home(), home({}, { place: "Peoria, IL", zip: "61602", price: 300_000 })];
  const search = (...places: string[]) => searchHomes(homes, { deal: "buy", places });
  assert.equal(search("springfield, il").total, 1);
  assert.equal(search("61602").byPlace[0]!.medianPrice, 300_000);
  assert.deepEqual(search("Test area").byPlace.map((p) => p.place), ["Springfield, IL", "Peoria, IL"]);

  const nowhere = search("Austin, TX");
  assert.deepEqual([nowhere.total, nowhere.homes, nowhere.relaxed], [0, [], []]);
  assert.equal(nowhere.byPlace[0]!.status, "unknown_place");
});

test("equal homes come newest first, not cheapest first", () => {
  const old = home({}, { listedOn: "2026-01-01", price: 100_000 });
  const fresh = home({}, { listedOn: "2026-12-01" });
  assert.deepEqual(ids(searchHomes([old, home({}, { listedOn: null }), fresh], { deal: "buy" }).homes).slice(0, 2), [fresh.id, old.id]);
});

test("offset pages through without repeats", () => {
  const homes = Array.from({ length: 12 }, () => home());
  const page = (offset: number) => ids(searchHomes(homes, { deal: "buy" }, offset).homes);
  assert.equal(new Set([...page(0), ...page(8)]).size, 12);
});

test("cheapest first only when asked, and still after homes that fit for sure", () => {
  const [dear, cheap] = [home({ garage: "yes" }, { price: 400_000 }), home({}, { price: 100_000 })];
  const unsure = home({}, { price: 50_000, beds: null });
  const order = (cheapest?: boolean) =>
    ids(searchHomes([cheap, unsure, dear], { deal: "buy", bedsMin: 3, wants: ["garage"], cheapest }).homes);
  assert.deepEqual(order(), [dear.id, cheap.id, unsure.id]);
  assert.deepEqual(order(true), [cheap.id, dear.id, unsure.id]);
});

test("compares the towns with the best matches, not only the biggest", () => {
  const big = Array.from({ length: 12 }, (_, i) => [0, 1].map(() => home({}, { place: `Big ${i}, IL` }))).flat();
  const gem = home({ garage: "yes" }, { place: "Gem, IL" });
  const { byPlace } = searchHomes([...big, gem], { deal: "buy", places: ["Test area"], wants: ["garage"] }, 0);
  assert.equal(byPlace[0]!.place, "Gem, IL");
  assert.equal(byPlace.length, 10);
});

test("pairs show homes near the budget when there are enough", () => {
  const sides: Facts[] = [{ garage: "yes" }, { basement: "yes" }];
  const cheap = sides.map((f) => home(f, { price: 100_000 }));
  const near = Array.from({ length: 100 }, (_, i) => home(sides[i % 2], { price: 400_000 + i }));
  const pick = (homes: Home[]) => choosePair(homes, { deal: "buy", priceMax: 500_000 }, [], learnTaste(homes, []));
  assert.ok(near.some((h) => h.id === pick([cheap[0]!, ...near, cheap[1]!])!.a));
  assert.equal(pick(cheap)!.a, cheap[0]!.id);
});

test("taps teach wants, and what the person set stays first", () => {
  const a = home({ enclosed_porch: "yes" });
  const b = home({ garage: "yes" });
  const picks: Pick[] = [{ kind: "homes", a: a.id, b: b.id, answer: "a" }];
  const wants = (typed: Feature[]) => rankWants(learnTaste([a, b], picks), { wants: typed });
  assert.deepEqual(wants([]), ["enclosed_porch"]);
  assert.deepEqual(wants(["garage"]), ["garage", "enclosed_porch"]);
});

test("never learns both older and newer", () => {
  const old = home({ older_home: "yes" });
  const fresh = home({ newer_home: "yes" });
  const both: Pick = { kind: "homes", a: old.id, b: fresh.id, answer: "both" };
  const wants = (picks: Pick[], set: Feature[] = []) => rankWants(learnTaste([old, fresh], picks), { wants: set });
  assert.deepEqual(wants([both]), []);
  assert.ok(!wants([both, { ...both, answer: "b" }]).includes("older_home"));
  assert.deepEqual(wants([both], ["older_home"]), ["older_home"]);
});

test("pairs never repeat, skip Musts and features no home has, and end", () => {
  const some: Feature[] = ["enclosed_porch", "garage", "fireplace"];
  const homes = Array.from({ length: 20 }, (_, i) =>
    home(Object.fromEntries(some.map((f, bit) => [f, (i >> bit) & 1 ? "yes" : "no"]))));
  const criteria = { deal: "buy" as const, musts: ["garage" as const] };
  const picks: Pick[] = [];
  for (;;) {
    const pair = choosePair(homes, criteria, picks, learnTaste(homes, picks));
    if (!pair) break;
    picks.push({ ...pair, answer: "a" });
    assert.ok(picks.length <= MAX_PICKS);
  }
  const keys = picks.map((p) => [p.a, p.b].sort().join());
  assert.ok(keys.length > 2);
  assert.equal(new Set(keys).size, keys.length);
  for (const p of picks.filter((p) => p.kind === "features")) {
    assert.deepEqual([p.a, p.b].sort(), ["enclosed_porch", "fireplace"]);
  }
});

test("offers only features the homes have, and prices for the chosen deal", () => {
  const all = [home({ garage: "yes" }), home({}, { price: 700_000 }), home({ basement: "yes" }, { deal: "rent", price: 2_000 })];
  assert.deepEqual(findChoices(all, { deal: "buy" }, ["Test area"]).features, ["garage"]);
  assert.deepEqual(findChoices(all, { deal: "rent" }, ["Test area"]).price, { min: 2_000, max: 2_000 });
  assert.equal(findChoices(all, {}, ["Test area"]).price, null);
  assert.equal(findChoices([], { deal: "buy" }, ["Test area"]).price, null);
});
