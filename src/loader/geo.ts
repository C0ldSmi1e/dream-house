/** Distances on the map. */
export type Point = { lat: number; lon: number };
export type Circle = Point & { miles: number };

export function milesBetween(a: Point, b: Point): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  const north = radians(b.lat - a.lat);
  const east = radians(b.lon - a.lon) * Math.cos(radians((a.lat + b.lat) / 2));
  return 3_959 * Math.hypot(north, east);
}
