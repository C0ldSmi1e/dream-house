/** Finds what is around newly loaded homes, in the background, so their listings can show at once. */
import type { Database } from "bun:sqlite";
import type { Offer } from "../listings.ts";
import { homeId } from "../profile.ts";
import { type AroundSource, circleAround, type Found } from "./find-around.ts";

/** Flood facts come last, because FEMA is slower. */
export type Need = "maps" | "flood";
type Job = { ids: Set<string> } & { [need in Need]: Promise<void> };

const MAX_WAIT_MS = 20_000;

export function createMapQueue(db: Database, source: AroundSource) {
  const jobs = new Set<Job>();
  // One place at a time, because reading the maps takes about 1 GB of memory.
  let turn: Promise<unknown> = Promise.resolve();

  /** Calls `save` with the map facts, then again with flood facts. What fails stays unknown. */
  async function findAround(place: string, offers: Offer[], save: (found: Found) => void) {
    const circle = circleAround(offers);
    if (!circle) return;
    const start = Date.now();
    try {
      for await (const found of source.find(db, offers, circle)) {
        const floodKnown = [...found.values()].filter((around) => around.lowFloodRisk !== null).length;
        const seconds = Math.round((Date.now() - start) / 1000);
        console.log(`${place}: map facts for ${found.size} homes, flood risk for ${floodKnown}, after ${seconds} s`);
        save(found);
      }
    } catch (error) {
      console.error(`Some map facts failed for ${place}:`, error instanceof Error ? error.message : error);
    }
  }

  return {
    /** Gets the maps ready, so the first new place has its facts sooner. */
    prepare() {
      turn = source.prepare(db).catch((error) => console.error("Maps aren't ready:", error));
    },

    add(place: string, offers: Offer[], save: (found: Found) => void) {
      const maps = Promise.withResolvers<void>();
      const flood = Promise.withResolvers<void>();
      const job: Job = {
        ids: new Set(offers.map(({ deal, listing }) => homeId(deal, listing.id))), maps: maps.promise, flood: flood.promise,
      };
      jobs.add(job);
      let next = maps;
      const work = turn.then(() => findAround(place, offers, (found) => {
        save(found);
        next.resolve();
        next = flood;
      }));
      void work.finally(() => { maps.resolve(); flood.resolve(); jobs.delete(job); });
      turn = maps.promise; // The next place needn't wait for FEMA.
    },

    /** Waits for these homes' facts, but not for long. */
    async wait(homeIds: string[], need: Need) {
      const running = [...jobs].filter(({ ids }) => homeIds.some((id) => ids.has(id)));
      if (running.length) await Promise.race([Promise.all(running.map((job) => job[need])), Bun.sleep(MAX_WAIT_MS)]);
    },
  };
}
