import { Database } from "bun:sqlite";
import { createHmac } from "node:crypto";
import { z } from "zod";
import type { Home, HomePictures, PicturesResult } from "./core/types.ts";

/** Hosts the screen loads pictures from. */
export const PICTURE_HOSTS = ["https://maps.googleapis.com", "https://imagery.geoplatform.gov"];

// Google gives 10,000 of each type a month for free. 300 a day can't pass that.
export const DAILY_CAP = 300;
const LOT_METERS = 90;

type Place = NonNullable<Home["location"]>;
type Google = { key: string; secret: string };
type Options = { google?: Google; db: Database; fetch?: (url: string) => Promise<Response>; now?: () => Date };

const Metadata = z.object({ status: z.string(), date: z.string().optional() });

/**
 * Finds a front and a lot picture for each home. Google's terms don't allow Street View next to
 * another map, so one answer is all Google or all USDA, never a mix.
 */
export function createPictures({ google, db, fetch: get = fetch, now = () => new Date() }: Options) {
  db.run("CREATE TABLE IF NOT EXISTS google_pictures (day TEXT, kind TEXT, used INTEGER, PRIMARY KEY (day, kind))");

  /** Counts pictures before they load. False, and nothing counted, if any kind would pass the cap. */
  const reserve = db.transaction((counts: Record<"front" | "above", number>): boolean => {
    // Google's day starts at midnight in California.
    const day = now().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
    const used = (kind: string) =>
      db.query<{ used: number }, [string, string]>("SELECT used FROM google_pictures WHERE day = ? AND kind = ?")
        .get(day, kind)?.used ?? 0;
    const kinds = Object.entries(counts);
    if (kinds.some(([kind, n]) => used(kind) + n > DAILY_CAP)) return false;
    for (const [kind, n] of kinds) db.run("INSERT OR REPLACE INTO google_pictures VALUES (?, ?, ?)", [day, kind, used(kind) + n]);
    return true;
  });

  /** When Street View last passed this home, or null if it never did. Asking is free. */
  async function frontDate(place: Place, { key, secret }: Google): Promise<string | null> {
    const response = await get(googleUrl("/maps/api/streetview/metadata", front(place), key, secret));
    const { status, date } = Metadata.parse(await response.json());
    if (status === "ZERO_RESULTS" || status === "NOT_FOUND") return null;
    if (status !== "OK") throw new Error(`Street View answered ${status}`);
    return date ?? "";
  }

  async function fromGoogle(homes: Home[], { key, secret }: Google): Promise<HomePictures[] | null> {
    const dates = await Promise.all(homes.map((h) => h.location && frontDate(h.location, { key, secret })));
    const counts = {
      front: dates.filter((d) => d !== null).length,
      above: homes.filter((h) => h.location).length,
    };
    if (!reserve.immediate(counts)) return null;
    return homes.map(({ id, location }, i) => ({
      id,
      front: location && dates[i] != null ? googleUrl("/maps/api/streetview", front(location), key, secret) : null,
      frontDate: dates[i] || null,
      above: location && googleUrl("/maps/api/staticmap", above(location), key, secret),
    }));
  }

  return async (homes: Home[]): Promise<PicturesResult> => {
    if (google && homes.some((h) => h.location)) {
      try {
        const pictures = await fromGoogle(homes, google);
        if (pictures) return { source: "Google Maps", homes: pictures };
      } catch (error) {
        // Never log the URL: it holds the key.
        console.error("Google pictures failed, using USDA:", error instanceof Error ? error.message : error);
      }
    }
    return {
      source: "USDA",
      homes: homes.map(({ id, location }) => ({ id, front: null, frontDate: null, above: location && usdaUrl(location) })),
    };
  };
}

// Without a heading, Street View turns the camera toward the home.
const front = ({ lat, lon }: Place) => ({ location: `${lat},${lon}`, size: "640x480", source: "outdoor", return_error_code: "true" });
const above = ({ lat, lon }: Place) => ({
  center: `${lat},${lon}`, zoom: "19", size: "320x240", scale: "2", maptype: "satellite", markers: `size:tiny|${lat},${lon}`,
});

function googleUrl(path: string, params: Record<string, string>, key: string, secret: string): string {
  const unsigned = `${path}?${new URLSearchParams({ ...params, key })}`;
  return `https://maps.googleapis.com${unsigned}&signature=${sign(unsigned, secret)}`;
}

/** https://developers.google.com/maps/digital-signature */
export function sign(pathAndQuery: string, secret: string): string {
  return createHmac("sha1", Buffer.from(secret, "base64url")).update(pathAndQuery).digest("base64")
    .replaceAll("+", "-").replaceAll("/", "_");
}

/** Aerial photos by the USDA (NAIP): free, public domain, no key. Wide, because we show no street picture next to them. */
function usdaUrl({ lat, lon }: Place): string {
  const dLat = LOT_METERS / 2 / 2 / 111_320;
  const dLon = LOT_METERS / 2 / (111_320 * Math.cos((lat * Math.PI) / 180));
  return `https://imagery.geoplatform.gov/iipp/rest/services/NAIP/NAIP_plus/ImageServer/exportImage?${new URLSearchParams({
    bbox: [lon - dLon, lat - dLat, lon + dLon, lat + dLat].map((n) => n.toFixed(6)).join(),
    bboxSR: "4326", imageSR: "3857", size: "800,400", format: "jpg", f: "image",
  })}`;
}
