/** The two prepared areas, and how many RentCast calls each may use. See docs/SYSTEM_DESIGN.md, section 3. */
import type { Deal } from "../core/types.ts";
import { cookCounty, sanFrancisco, type RecordSource } from "./records.ts";

export type Circle = { lat: number; lon: number; miles: number };
export type Area = {
  name: string;
  /** Listings are fetched in one circle, because RentCast can't search by county. */
  circle: Circle;
  maxCalls: Record<Deal, number>;
};

export const AREAS: Area[] = [
  { name: "Bay Area", circle: { lat: 37.6, lon: -122.15, miles: 40 }, maxCalls: { buy: 14, rent: 2 } },
  { name: "Chicago area", circle: { lat: 41.84, lon: -87.75, miles: 25 }, maxCalls: { buy: 16, rent: 3 } },
];

/** Free public records, by the county they cover. */
export const RECORDS: { state: string; county: string; source: RecordSource }[] = [
  { state: "IL", county: "Cook", source: cookCounty() },
  { state: "CA", county: "San Francisco", source: sanFrancisco() },
];

export function areaAt(lat: number, lon: number): Area | undefined {
  return AREAS.find(({ circle }) => milesBetween(circle, { lat, lon }) <= circle.miles);
}

type Point = { lat: number; lon: number };

export function milesBetween(a: Point, b: Point): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const north = radians(b.lat - a.lat);
  const east = radians(b.lon - a.lon) * Math.cos(radians((a.lat + b.lat) / 2));
  return 3_959 * Math.hypot(north, east);
}
