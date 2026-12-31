/**
 * What is around each home, from Overture Maps (free, https://docs.overturemaps.org). Read straight from their
 * public files with DuckDB, which takes seconds for a city.
 */
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Database } from "bun:sqlite";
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

const THEMES = {
  land: "theme=base/type=land_use",
  infrastructure: "theme=base/type=infrastructure",
  places: "theme=places/type=place",
  roads: "theme=transportation/type=segment",
  buildings: "theme=buildings/type=building",
};
type Theme = keyof typeof THEMES;

const FileRow = z.object({ file: z.string(), west: z.number(), east: z.number(), south: z.number(), north: z.number() });

async function releases(): Promise<string[]> {
  const response = await fetch(`${BUCKET}/?list-type=2&prefix=release/&delimiter=/`);
  if (!response.ok) throw new Error(`Overture answered ${response.status}`);
  const found = [...(await response.text()).matchAll(/<Prefix>release\/([\d.-]+)\/<\/Prefix>/g)].map((m) => m[1]!);
  if (!found.length) throw new Error("No Overture release found");
  return found.sort();
}

async function openMaps() {
  const db = await (await DuckDBInstance.create()).connect();
  await db.run(`
    SET memory_limit = '512MB'; SET temp_directory = '${join(tmpdir(), "dream-house-maps")}'; SET threads = 4;
    INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;
    CREATE SECRET (TYPE s3, PROVIDER config, REGION 'us-west-2');
  `);
  return db;
}

/**
 * Notes which part of the world each of the 700 map files covers, so a city only opens the few it needs.
 * Takes about a minute, once per release. We keep a release until Overture removes it, after about two months.
 */
export async function prepareMaps(store: Database): Promise<string> {
  store.exec(`CREATE TABLE IF NOT EXISTS map_files (
    release TEXT, theme TEXT, file TEXT, west REAL, east REAL, south REAL, north REAL)`);
  const available = await releases();
  const saved = store.prepare("SELECT max(release) AS release FROM map_files").get() as { release: string | null };
  if (saved.release && available.includes(saved.release)) return saved.release;

  const release = available.at(-1)!;
  console.log(`Preparing maps: ${release}`);
  const db = await openMaps();
  try {
    const found: [Theme, z.infer<typeof FileRow>][] = [];
    for (const [theme, path] of Object.entries(THEMES) as [Theme, string][]) {
      const edge = (pick: string, value: string, column: string) =>
        `${pick}(${value}::DOUBLE) FILTER (path_in_schema = 'bbox, ${column}')`;
      const result = await db.runAndReadAll(`
        SELECT file_name AS file, ${edge("min", "stats_min_value", "xmin")} AS west, ${edge("max", "stats_max_value", "xmax")} AS east,
          ${edge("min", "stats_min_value", "ymin")} AS south, ${edge("max", "stats_max_value", "ymax")} AS north
        FROM parquet_metadata('s3://overturemaps-us-west-2/release/${release}/${path}/*')
        WHERE path_in_schema LIKE 'bbox, %' GROUP BY file_name`);
      for (const row of z.array(FileRow).min(1).parse(result.getRowObjectsJson())) found.push([theme, row]);
    }
    const save = store.prepare("INSERT INTO map_files VALUES (?, ?, ?, ?, ?, ?, ?)");
    store.transaction(() => {
      store.exec("DELETE FROM map_files");
      for (const [theme, f] of found) save.run(release, theme, f.file, f.west, f.east, f.south, f.north);
    })();
  } finally {
    db.closeSync();
  }
  return release;
}

/** Needs `prepareMaps` first. */
export async function mapFacts(store: Database, circle: Circle, points: Point[], release: string): Promise<MapFacts> {
  const { lat, lon, miles } = circle;
  const south = lat - miles / 69;
  const west = lon - miles / (69 * Math.cos((lat * Math.PI) / 180));
  const [north, east] = [2 * lat - south, 2 * lon - west];
  const box = `bbox.xmin BETWEEN ${west} AND ${east} AND bbox.ymin BETWEEN ${south} AND ${north}`;
  const find = store.prepare(`SELECT file FROM map_files
    WHERE release = ? AND theme = ? AND west <= ? AND east >= ? AND south <= ? AND north >= ?`);
  const files = (theme: Theme) => {
    const found = find.all(release, theme, east, west, north, south) as { file: string }[];
    if (!found.length) throw new Error(`No ${theme} map covers ${lat}, ${lon}`);
    return `read_parquet([${found.map(({ file }) => `'${file}'`)}])`;
  };
  // Degrees become metres, close enough across one area to compare distances.
  const metres = (geometry: string) =>
    `ST_Affine(${geometry}, ${111_320 * Math.cos((lat * Math.PI) / 180)}, 0, 0, 111000, 0, 0)`;

  const unique = [...new Map(points.map((p) => [`${p.lat},${p.lon}`, p])).values()];
  const load = `
    CREATE TABLE homes AS SELECT lat, lon, ${metres("ST_Point(lon, lat)")} AS g
      FROM (VALUES ${unique.map((p) => `(${p.lat}::DOUBLE, ${p.lon}::DOUBLE)`)}) AS t(lat, lon);
    CREATE TABLE things AS
      SELECT 'Park' AS kind, ${metres("geometry")} AS g FROM ${files("land")}
        WHERE ${box} AND class = 'park'
      UNION ALL SELECT 'Train', ${metres("geometry")} FROM ${files("infrastructure")}
        WHERE ${box} AND class IN ('railway_station', 'subway_station', 'railway_halt')
      UNION ALL SELECT if(basic_category IN ('cafe', 'coffee_shop'), 'Cafe', 'Grocery'), ${metres("geometry")}
        FROM ${files("places")}
        WHERE ${box} AND confidence >= 0.7 AND coalesce(operating_status, 'open') = 'open'
          AND (basic_category IN ('cafe', 'coffee_shop') OR taxonomy.primary LIKE '%grocery_store'
            OR taxonomy.primary = 'supermarket');
    CREATE TABLE roads AS SELECT class, ${metres("geometry")} AS g FROM ${files("roads")}
      WHERE ${box} AND subtype = 'road' AND class IN ${BUSY_ROADS.replace(")", ", 'tertiary', 'residential', 'living_street', 'unclassified')")};
    CREATE TABLE buildings AS SELECT ${metres("geometry")} AS g FROM ${files("buildings")} WHERE ${box};
  `;

  const reach = MAX_MINUTES * METRES_PER_MINUTE;
  const measure = `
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
  `;

  const db = await openMaps();
  let result;
  try {
    await db.run(load);
    result = await db.runAndReadAll(measure);
  } finally {
    db.closeSync();
  }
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
