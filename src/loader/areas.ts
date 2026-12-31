/** The two prepared areas, and how many RentCast calls each may use. See docs/SYSTEM_DESIGN.md, section 3. */
import type { Deal } from "../core/types.ts";
import { type Circle, milesBetween } from "./geo.ts";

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

export function areaAt(lat: number, lon: number): Area | undefined {
  return AREAS.find(({ circle }) => milesBetween(circle, { lat, lon }) <= circle.miles);
}
