import type { Feature, HomeSummary, Loosenable, PartialCriteria } from "../core/types.ts";
import { LABELS } from "./features.tsx";

export const count = (n: number, what: string) => `${n.toLocaleString("en-US")} ${what}${n === 1 ? "" : "s"}`;

/** $1.25M, $450k or $2,400 */
export function money(n: number): string {
  if (n >= 1_000_000) return `$${+(n / 1_000_000).toFixed(2)}M`;
  if (n >= 10_000) return `$${Math.round(n / 1000)}k`;
  return `$${n.toLocaleString("en-US")}`;
}

/** Dec 30, with the year only when it isn't this one */
export function day(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T00:00`);
  const year = d.getFullYear() === new Date().getFullYear() ? undefined : "numeric";
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year });
}

export function bedRange({ bedsMin: min, bedsMax: max }: PartialCriteria): string | undefined {
  if (max === undefined) return min ? `${min}+ beds` : undefined;
  if (min === max) return count(max, "bed");
  return min ? `${min} to ${max} beds` : `Up to ${count(max, "bed")}`;
}

export const wanted = (c: PartialCriteria): Feature[] => [...(c.musts ?? []), ...(c.wants ?? [])];

/** What they asked for comes first. */
export const goodFirst = (home: HomeSummary, asked: Feature[]): Feature[] =>
  [...new Set([...asked.filter((f) => home.has.includes(f)), ...home.has])];

export const LOOSENED: Record<Loosenable, string> = {
  priceMin: "lowest price", priceMax: "budget", bedsMin: "beds", bedsMax: "beds", bathsMin: "baths", musts: "musts",
};
