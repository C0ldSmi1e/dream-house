/** What is around each home: free map and flood facts, for anywhere in the US. */
import type { Database } from "bun:sqlite";
import { type Circle, milesBetween, type Point } from "../geo.ts";
import type { Offer } from "../listings.ts";
import { fillFlood, floodAt } from "./flood.ts";
import { mapFacts, prepareMaps, type Surroundings } from "./maps.ts";

export type Around = Surroundings & { release: string; lowFloodRisk: boolean | null; checkedOn: string };
export type Found = Map<Offer, Around>;
export type AroundSource = {
  /** Slow the first time. `find` does it too if needed. */
  prepare: (db: Database) => Promise<unknown>;
  /** Gives the map facts first, then the same with flood facts, because FEMA is slower and fails more often. */
  find: (db: Database, offers: Offer[], circle: Circle) => AsyncIterable<Found>;
};

const FLOOD_RETRY_MS = 60_000;

/** Overture Maps and FEMA. Saves what it downloads in `db`. */
export const publicMaps: AroundSource = { prepare: prepareMaps, find: findAround };

async function* findAround(db: Database, offers: Offer[], circle: Circle): AsyncGenerator<Found> {
  const homes = offers.flatMap((offer) => {
    const point = pointOf(offer);
    return point && milesBetween(circle, point) <= circle.miles ? [{ offer, point }] : [];
  });
  if (!homes.length) return;
  const points = homes.map(({ point }) => point);
  const release = await prepareMaps(db);
  const flood = fillFlood(db, points);
  flood.catch(() => {}); // Reported below, unless the maps fail first
  const factsAt = await mapFacts(db, circle, points, release);
  const checkedOn = new Date().toISOString().slice(0, 10);
  const found = (): Found => new Map(homes.flatMap(({ offer, point }): [Offer, Around][] => {
    const facts = factsAt(point);
    return facts ? [[offer, { ...facts, release, lowFloodRisk: floodAt(db, point), checkedOn }]] : [];
  }));

  yield found();
  const failed = await flood;
  yield found();
  if (failed) {
    await Bun.sleep(FLOOD_RETRY_MS);
    await fillFlood(db, points);
    yield found();
  }
}

/** A circle around one city's homes. A home with a wrong location can't stretch it past 25 miles. */
export function circleAround(offers: Offer[]): Circle | null {
  const points = offers.flatMap((offer) => pointOf(offer) ?? []);
  if (!points.length) return null;
  const middle = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]!;
  const center = { lat: middle(points.map((p) => p.lat)), lon: middle(points.map((p) => p.lon)) };
  const farthest = Math.max(...points.map((p) => milesBetween(center, p)).filter((miles) => miles <= 25));
  return { ...center, miles: farthest + 1.5 }; // 20 minutes on foot is about a mile
}

const pointOf = ({ listing: { latitude: lat, longitude: lon } }: Offer): Point | null =>
  lat == null || lon == null ? null : { lat, lon };
