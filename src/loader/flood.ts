/** Flood zones from FEMA's official map, saved per location, because its server is slow and rarely changes. */
import type { Database } from "bun:sqlite";
import { z } from "zod";
import type { Point } from "./maps.ts";

const URL = "https://hazards.fema.gov/arcgis/rest/services/public/NFHL/MapServer/28/query";
const BATCH = 50;

const Ring = z.array(z.tuple([z.number(), z.number()]).rest(z.number()));
const Answer = z.object({
  exceededTransferLimit: z.boolean().optional(),
  features: z.array(z.object({
    attributes: z.object({ FLD_ZONE: z.string().nullable(), ZONE_SUBTY: z.string().nullable() }),
    geometry: z.object({ rings: z.array(Ring) }),
  })),
});
export type Zone = z.infer<typeof Answer>["features"][number];

/** Fills in locations we don't know yet. If FEMA fails, those stay unknown, and it says how many. */
export async function fillFlood(db: Database, points: Point[]): Promise<number> {
  db.exec("CREATE TABLE IF NOT EXISTS flood (lat REAL, lon REAL, low INTEGER, PRIMARY KEY (lat, lon))");
  const known = db.prepare("SELECT 1 FROM flood WHERE lat = ? AND lon = ?");
  const save = db.prepare("INSERT OR REPLACE INTO flood (lat, lon, low) VALUES (?, ?, ?)");
  const missing = points.filter((p) => !known.get(p.lat, p.lon))
    // Neighbors share zones, so nearby homes in one batch keep the answers small.
    .sort((a, b) => Math.round(a.lat * 50) - Math.round(b.lat * 50) || a.lon - b.lon);
  const batches = Array.from({ length: Math.ceil(missing.length / BATCH) }, (_, i) => missing.slice(i * BATCH, (i + 1) * BATCH));
  if (batches.length) console.log(`Checking flood zones for ${missing.length} homes`);

  let failed = 0;
  let lastError: unknown;
  const work = async () => {
    for (let batch = batches.pop(); batch; batch = batches.pop()) {
      try {
        const zones = await zonesAt(batch);
        db.transaction(() => {
          for (const p of batch!) {
            const low = isLowRisk(zones.find((zone) => isInside(p, zone.geometry.rings)));
            save.run(p.lat, p.lon, low === null ? null : Number(low));
          }
        })();
      } catch (error) {
        failed += batch.length;
        lastError = error;
      }
    }
  };
  await Promise.all([work(), work(), work()]);
  if (failed) console.warn(`FEMA failed for ${failed} homes, so their flood risk is unknown. Last error:`, lastError);
  return failed;
}

export function floodAt(db: Database, { lat, lon }: Point): boolean | null {
  const row = db.prepare("SELECT low FROM flood WHERE lat = ? AND lon = ?").get(lat, lon) as { low: number | null } | null;
  return row?.low == null ? null : row.low === 1;
}

async function zonesAt(points: Point[]): Promise<Zone[]> {
  const body = new URLSearchParams({
    f: "json",
    geometry: JSON.stringify({ points: points.map((p) => [p.lon, p.lat]), spatialReference: { wkid: 4326 } }),
    geometryType: "esriGeometryMultipoint",
    inSR: "4326",
    outSR: "4326",
    spatialRel: "esriSpatialRelIntersects",
    outFields: "FLD_ZONE,ZONE_SUBTY",
    returnGeometry: "true",
    maxAllowableOffset: "0.00002", // about 2 metres
    geometryPrecision: "6",
  });
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(URL, { method: "POST", body, signal: AbortSignal.timeout(60_000) });
      if (!response.ok) throw new Error(`FEMA answered ${response.status}`);
      const answer = Answer.parse(await response.json());
      if (answer.exceededTransferLimit) throw new Error("FEMA left some zones out");
      return answer.features;
    } catch (error) {
      if (attempt === 3) throw error;
      await new Promise((done) => setTimeout(done, 2_000 * 2 ** attempt));
    }
  }
}

/** FEMA's lowest category. Moderate zones and ones behind a levee are not low. Zone D means nobody studied it. */
export function isLowRisk(zone: Zone | undefined): boolean | null {
  const name = zone?.attributes.FLD_ZONE;
  if (!name || name === "D" || name === "AREA NOT INCLUDED") return null;
  return name === "X" && (zone.attributes.ZONE_SUBTY ?? "").includes("MINIMAL");
}

/** Counts how many edges lie east of the point. Odd means inside, and holes work out by themselves. */
export function isInside({ lat, lon }: Point, rings: Zone["geometry"]["rings"]): boolean {
  let inside = false;
  for (const ring of rings) {
    ring.forEach(([x, y], i) => {
      const [px, py] = ring.at(i - 1)!;
      if (y > lat !== py > lat && lon < ((px - x) * (lat - y)) / (py - y) + x) inside = !inside;
    });
  }
  return inside;
}
