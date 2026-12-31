/** The homes the tools search. Asking for a US place we don't have yet loads it live, with one RentCast call at most. */
import type { Database } from "bun:sqlite";
import { isIn, isZip } from "./core/search.ts";
import type { Deal, Feature, Home, NotLoaded } from "./core/types.ts";
import { AREAS } from "./loader/areas.ts";
import { circleAround, type FindAround } from "./loader/around.ts";
import { buildHome, homeId, pickListings, type Offer } from "./loader/profile.ts";
import { CallLimitError, fetchPlace } from "./loader/rentcast.ts";
import { readHomes, updateHomes } from "./store.ts";

export type Homes = {
  /** Searched when someone names no place */
  areas: string[];
  all: () => Home[];
  /** Makes sure these places are loaded, and says which ones aren't. Waits a little for map facts if a wish needs them. */
  load: (places: string[], deal: Deal, wishes?: Feature[]) => Promise<NotLoaded>;
};

export const fixedHomes = (homes: Home[]): Homes => ({
  areas: [...new Set(homes.map((h) => h.area))],
  all: () => homes,
  load: async () => [],
});

/** After this, a place from a live search is loaded again when someone asks for it. */
const LIVE_DAYS = 31;
const MAP_FEATURES: Feature[] = [
  "near_park", "near_train", "near_cafe", "near_grocery", "quiet_street", "big_yard", "low_flood_risk",
];
const MAP_WAIT_MS = 20_000;

type Options = {
  db: Database; dataDir: string; key: string; liveLimit?: number; fetch?: typeof fetch;
  findAround: FindAround;
  /** Done once at the start, so the first new place gets its map facts sooner */
  prepareMaps?: (db: Database) => Promise<unknown>;
};

export function liveHomes(options: Options): Homes {
  const areas = AREAS.map((area) => area.name);
  let homes = readHomes(options.db);
  // Two people asking for the same place share one call.
  const loading = new Map<string, Promise<NotLoaded>>();
  // One place at a time, because reading the maps takes about 1 GB of memory.
  let mapQueue: Promise<unknown> = options.key && options.prepareMaps
    ? options.prepareMaps(options.db).catch((error) => console.error("Maps aren't ready:", error)) : Promise.resolve();
  const mapping = new Set<{ ids: Set<string>; done: Promise<void> }>();

  const isPrepared = (h: Home) => areas.includes(h.area);
  /** A ZIP that was loaded alone doesn't cover its whole city. */
  const covers = (h: Home, place: string) => isIn(h, place)
    && (isPrepared(h) || ((!isZip(h.area) || h.area === place) && isRecent(h)));
  const isRecent = (h: Home) => Date.now() - Date.parse(h.asOf) < LIVE_DAYS * 86_400_000;

  /** Adds map and flood facts to homes already on show. If it fails, those facts stay unknown. */
  async function addAround(place: string, offers: Offer[]) {
    const circle = circleAround(offers);
    if (!circle) return;
    const start = Date.now();
    try {
      const around = await options.findAround(options.db, offers, circle);
      const better = new Map([...around].map(([offer, facts]) => [homeId(offer.deal, offer.listing.id), buildHome(offer, null, facts)]));
      // Skips homes that were replaced or removed in the meantime.
      const ready = homes.flatMap((h) => {
        const home = better.get(h.id);
        return home?.asOf === h.asOf ? [home] : [];
      });
      updateHomes(options.db, [], ready);
      const byId = new Map(ready.map((h) => [h.id, h]));
      homes = homes.map((h) => byId.get(h.id) ?? h);
      console.log(`${place}: map facts for ${ready.length} homes in ${Math.round((Date.now() - start) / 1000)} s`);
    } catch (error) {
      console.error(`No map facts for ${place}:`, error instanceof Error ? error.message : error);
    }
  }

  async function waitForMaps(places: string[]) {
    const here = homes.filter((h) => places.some((place) => isIn(h, place)));
    const jobs = [...mapping].filter(({ ids }) => here.some((h) => ids.has(h.id)));
    if (jobs.length) await Promise.race([Promise.all(jobs.map(({ done }) => done)), Bun.sleep(MAP_WAIT_MS)]);
  }

  async function loadPlace(place: string, deal: Deal): Promise<NotLoaded> {
    try {
      const page = await fetchPlace(place, deal, options);
      if (!page) return [];
      // Homes in a prepared area already have more facts, so those stay as they are.
      const known = new Set(homes.filter(isPrepared).map((h) => h.id));
      const offers = pickListings([{ deal, page }]).offers.filter((o) => !known.has(homeId(o.deal, o.listing.id)));
      const found = offers.map((offer) => buildHome(offer, null, null));
      const ids = new Set(found.map((h) => h.id));
      const isOld = (h: Home) => ids.has(h.id) || (h.deal === deal && h.area === page.place);
      updateHomes(options.db, homes.filter(isOld), found);
      homes = [...homes.filter((h) => !isOld(h)), ...found];
      // Takes a while, so only searches that need these facts wait for them.
      const done = mapQueue.then(() => addAround(page.place ?? place, offers));
      const job = { ids, done };
      mapping.add(job);
      mapQueue = done.finally(() => mapping.delete(job));
      return [];
    } catch (error) {
      const status = error instanceof CallLimitError ? "live_limit_reached" : "not_loaded";
      console.error(`Live search failed (${status}):`, error instanceof Error ? error.message : error);
      return [{ place, status }];
    }
  }

  async function loadMissing(places: string[], deal: Deal): Promise<NotLoaded> {
    const missing = [...new Set(places)].filter((place) =>
      !areas.some((area) => area.toLowerCase() === place.toLowerCase())
      && !homes.some((h) => h.deal === deal && covers(h, place)));
    const [first, ...later] = missing;
    if (!first) return [];
    const key = `${deal} ${first.toLowerCase()}`;
    const load = loading.get(key) ?? loadPlace(first, deal).finally(() => loading.delete(key));
    loading.set(key, load);
    // One call per search. Asking again loads the next place.
    return [...await load, ...later.map((place) => ({ place, status: "not_loaded" as const }))];
  }

  return {
    areas,
    all: () => homes,
    async load(places, deal, wishes = []) {
      const notLoaded = await loadMissing(places, deal);
      if (wishes.some((wish) => MAP_FEATURES.includes(wish))) await waitForMaps(places);
      return notLoaded;
    },
  };
}
