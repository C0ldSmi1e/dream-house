/**
 * What is around each home, from Overture Maps (free, https://docs.overturemaps.org). Read straight from their
 * public files with DuckDB, which takes about 20 seconds for a city and a minute for a prepared area.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DuckDBInstance } from "@duckdb/node-api";
import { z } from "zod";
import type { Circle } from "./areas.ts";

export type Point = { lat: number; lon: number };
export type Surroundings = {
  /** Minutes on foot to the nearest one, up to 20 */
  nearby: { what: string; minutesWalk: number }[];
  /** Ground covered by the building here, in square feet */
  footprint: number | null;
  quietStreet: boolean | null;
};
export type MapFacts = { release: string; at: (point: Point) => Surroundings | undefined };

const BUCKET = "https://overturemaps-us-west-2.s3.amazonaws.com";
const MAX_MINUTES = 20;
/** Metres a minute on foot. Streets aren't straight lines, so 1 metre on the map is about 1.3 on foot. */
const METRES_PER_MINUTE = 80 / 1.3;
const BUSY_ROADS = "('motorway', 'trunk', 'primary', 'secondary')";

const Row = z.object({
  lat: z.number(), lon: z.number(),
  Park: z.number().nullable(), Train: z.number().nullable(), Cafe: z.number().nullable(), Grocery: z.number().nullable(),
  footprint: z.number().nullable(),
  roadClass: z.string().nullable(), busy: z.number().nullable(), motorway: z.number().nullable(),
});

export async function latestRelease(): Promise<string> {
  const response = await fetch(`${BUCKET}/?list-type=2&prefix=release/&delimiter=/`);
  if (!response.ok) throw new Error(`Overture answered ${response.status}`);
  const releases = [...(await response.text()).matchAll(/<Prefix>release\/([\d.-]+)\/<\/Prefix>/g)].map((m) => m[1]!);
  const newest = releases.sort().at(-1);
  if (!newest) throw new Error("No Overture release found");
  return newest;
}

export async function mapFacts(circle: Circle, points: Point[], release: string): Promise<MapFacts> {
  const db = await (await DuckDBInstance.create()).connect();
  const { lat, lon, miles } = circle;
  const south = lat - miles / 69;
  const west = lon - miles / (69 * Math.cos((lat * Math.PI) / 180));
  const box = `bbox.xmin BETWEEN ${west} AND ${2 * lon - west} AND bbox.ymin BETWEEN ${south} AND ${2 * lat - south}`;
  const files = (path: string) => `read_parquet('s3://overturemaps-us-west-2/release/${release}/${path}/*')`;
  // Degrees become metres, close enough across one area to compare distances.
  const metres = (geometry: string) =>
    `ST_Affine(${geometry}, ${111_320 * Math.cos((lat * Math.PI) / 180)}, 0, 0, 111000, 0, 0)`;

  const unique = [...new Map(points.map((p) => [`${p.lat},${p.lon}`, p])).values()];
  await db.run(`
    SET memory_limit = '512MB'; SET temp_directory = '${join(tmpdir(), "dream-house-maps")}'; SET threads = 2;
    INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;
    CREATE SECRET (TYPE s3, PROVIDER config, REGION 'us-west-2');
    CREATE TABLE homes AS SELECT lat, lon, ${metres("ST_Point(lon, lat)")} AS g
      FROM (VALUES ${unique.map((p) => `(${p.lat}::DOUBLE, ${p.lon}::DOUBLE)`)}) AS t(lat, lon);
    CREATE TABLE things AS
      SELECT 'Park' AS kind, ${metres("geometry")} AS g FROM ${files("theme=base/type=land_use")}
        WHERE ${box} AND class = 'park'
      UNION ALL SELECT 'Train', ${metres("geometry")} FROM ${files("theme=base/type=infrastructure")}
        WHERE ${box} AND class IN ('railway_station', 'subway_station', 'railway_halt')
      UNION ALL SELECT if(basic_category IN ('cafe', 'coffee_shop'), 'Cafe', 'Grocery'), ${metres("geometry")}
        FROM ${files("theme=places/type=place")}
        WHERE ${box} AND confidence >= 0.7 AND coalesce(operating_status, 'open') = 'open'
          AND (basic_category IN ('cafe', 'coffee_shop') OR taxonomy.primary LIKE '%grocery_store'
            OR taxonomy.primary = 'supermarket');
    CREATE TABLE roads AS SELECT class, ${metres("geometry")} AS g FROM ${files("theme=transportation/type=segment")}
      WHERE ${box} AND subtype = 'road' AND class IN ${BUSY_ROADS.replace(")", ", 'tertiary', 'residential', 'living_street', 'unclassified')")};
    CREATE TABLE buildings AS SELECT ${metres("geometry")} AS g FROM ${files("theme=buildings/type=building")} WHERE ${box};
  `);

  const reach = MAX_MINUTES * METRES_PER_MINUTE;
  const result = await db.runAndReadAll(`
    WITH near AS (
      SELECT h.lat, h.lon, kind, min(ST_Distance(h.g, t.g)) AS d
      FROM homes h JOIN things t ON ST_DWithin(h.g, t.g, ${reach}) GROUP BY ALL
    ), around AS (
      SELECT lat, lon, min(d) FILTER (kind = 'Park') AS Park, min(d) FILTER (kind = 'Train') AS Train,
        min(d) FILTER (kind = 'Cafe') AS Cafe, min(d) FILTER (kind = 'Grocery') AS Grocery
      FROM near GROUP BY ALL
    ), built AS (
      SELECT h.lat, h.lon, arg_min(ST_Area(b.g), ST_Distance(h.g, b.g)) * 10.7639 AS footprint
      FROM homes h JOIN buildings b ON ST_DWithin(h.g, b.g, 10) GROUP BY ALL
    ), streets AS (
      SELECT h.lat, h.lon, arg_min(class, ST_Distance(h.g, r.g)) AS roadClass,
        min(ST_Distance(h.g, r.g)) FILTER (class IN ${BUSY_ROADS}) AS busy,
        min(ST_Distance(h.g, r.g)) FILTER (class = 'motorway') AS motorway
      FROM homes h JOIN roads r ON ST_DWithin(h.g, r.g, 200) GROUP BY ALL
    )
    SELECT lat, lon, Park, Train, Cafe, Grocery, footprint, roadClass, busy, motorway
    FROM homes LEFT JOIN around USING (lat, lon) LEFT JOIN built USING (lat, lon) LEFT JOIN streets USING (lat, lon)
  `);
  db.closeSync();

  const rows = new Map(z.array(Row).parse(result.getRowObjectsJson()).map((row) => [`${row.lat},${row.lon}`, row]));
  return {
    release,
    at(point) {
      const row = rows.get(`${point.lat},${point.lon}`);
      return row && {
        nearby: (["Park", "Train", "Cafe", "Grocery"] as const).flatMap((what) =>
          row[what] === null ? [] : [{ what, minutesWalk: Math.max(1, Math.ceil(row[what] / METRES_PER_MINUTE)) }]),
        footprint: row.footprint,
        quietStreet: isQuiet(row.roadClass, row.busy, row.motorway),
      };
    },
  };
}

/** An estimate from the map, not a noise measurement: on a small street, away from busy ones. */
export function isQuiet(roadClass: string | null, busy: number | null, motorway: number | null): boolean | null {
  if (roadClass === null) return null;
  return ["residential", "living_street"].includes(roadClass) && (busy ?? Infinity) > 60 && (motorway ?? Infinity) > 200;
}
