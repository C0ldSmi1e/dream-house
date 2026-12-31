/** What is around each home: free map and flood facts, for anywhere in the US. */
import type { Database } from "bun:sqlite";
import { milesBetween, type Circle } from "./areas.ts";
import { fillFlood, floodAt } from "./flood.ts";
import { mapFacts, prepareMaps, type Point } from "./maps.ts";
import type { Around, Offer } from "./profile.ts";

export type FindAround = (db: Database, offers: Offer[], circle: Circle) => Promise<Map<Offer, Around>>;

export const findAround: FindAround = async (db, offers, circle) => {
  const homes = offers.flatMap((offer) => {
    const point = pointOf(offer);
    return point && milesBetween(circle, point) <= circle.miles ? [{ offer, point }] : [];
  });
  if (!homes.length) return new Map();
  const points = homes.map(({ point }) => point);
  const release = await prepareMaps(db);
  const [maps] = await Promise.all([mapFacts(db, circle, points, release), fillFlood(db, points)]);
  const checkedOn = new Date().toISOString().slice(0, 10);
  return new Map(homes.flatMap(({ offer, point }): [Offer, Around][] => {
    const found = maps.at(point);
    return found ? [[offer, { ...found, release, lowFloodRisk: floodAt(db, point), checkedOn }]] : [];
  }));
};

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
