/** The homes the tools search. Asking for a US place we don't have yet loads it live, with one RentCast call at most. */
import type { Database } from "bun:sqlite";
import { isIn, isZip } from "./core/search.ts";
import type { Deal, Feature, Home, NotLoaded } from "./core/types.ts";
import { AREAS } from "./loader/areas.ts";
import { type AroundSource, type Found, publicMaps } from "./loader/around/find-around.ts";
import { createMapQueue, type Need } from "./loader/around/map-queue.ts";
import { pickListings } from "./loader/listings.ts";
import { buildHome, homeId } from "./loader/profile.ts";
import { CallLimitError, fetchPlace } from "./loader/rentcast.ts";
import { readHomes, updateHomes } from "./store.ts";

export type Homes = {
  /** Searched when someone names no place */
  areas: string[];
  all: () => Home[];
  /** Makes sure these places are loaded, and says which ones aren't. Waits a little for map facts if a wish needs them. */
  load: (places: string[], deal: Deal, wishes?: Feature[]) => Promise<NotLoaded>;
};

/** After this, a place from a live search is loaded again when someone asks for it. */
const LIVE_DAYS = 31;
const MAP_FEATURES: Feature[] = [
  "near_park", "near_train", "near_cafe", "near_grocery", "quiet_street", "big_yard",
];

type Options = { db: Database; dataDir: string; key: string; liveLimit: number; fetch?: typeof fetch; maps?: AroundSource };

export function liveHomes({ maps = publicMaps, ...options }: Options): Homes {
  const { db } = options;
  const areas = AREAS.map((area) => area.name);
  let homes = readHomes(db);
  // Two people asking for the same place share one call.
  const loading = new Map<string, Promise<NotLoaded>>();
  const mapQueue = createMapQueue(db, maps);
  if (options.key) mapQueue.prepare(); // Without a key, no new place can load.

  const isPrepared = (h: Home) => areas.includes(h.area);
  const isRecent = (h: Home) => Date.now() - Date.parse(h.asOf) < LIVE_DAYS * 86_400_000;
  /** A ZIP that was loaded alone doesn't cover its whole city. */
  const covers = (h: Home, place: string) => isIn(h, place)
    && (isPrepared(h) || ((!isZip(h.area) || h.area === place) && isRecent(h)));

  /** Adds what is around them to homes already on show. */
  function saveAround(found: Found) {
    const better = new Map([...found].map(([offer, around]) =>
      [homeId(offer.deal, offer.listing.id), buildHome(offer, null, around)]));
    // Skips homes that were replaced or removed in the meantime.
    const current = (h: Home) => {
      const home = better.get(h.id);
      return home?.asOf === h.asOf ? home : undefined;
    };
    updateHomes(db, [], homes.flatMap((h) => current(h) ?? []));
    homes = homes.map((h) => current(h) ?? h);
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
      updateHomes(db, homes.filter(isOld), found);
      homes = [...homes.filter((h) => !isOld(h)), ...found];
      mapQueue.add(page.place ?? place, offers, saveAround);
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
      const need: Need | null = wishes.includes("low_flood_risk") ? "flood"
        : wishes.some((wish) => MAP_FEATURES.includes(wish)) ? "maps" : null;
      if (need) await mapQueue.wait(homes.filter((h) => places.some((place) => isIn(h, place))).map((h) => h.id), need);
      return notLoaded;
    },
  };
}
