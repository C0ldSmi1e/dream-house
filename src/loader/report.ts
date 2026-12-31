/** Sums up the matching test. Pure functions, so saved results can be reported again. */
import type { Match } from "./match.ts";
import type { Facts } from "./records.ts";
import type { Listing } from "./rentcast.ts";

export type Result = { listing: Listing; match: Match; facts: Facts | null };
export type CityResult = { city: string; fetchedAt: string; total: number | null; results: Result[] };

const HOUSES = ["Single Family", "Townhouse"];

export function writeReport(cities: CityResult[]): string {
  return ["# Do listings match public records?", ...cities.map(citySection)].join("\n\n") + "\n";
}

function citySection({ city, fetchedAt, total, results }: CityResult): string {
  const isHouse = ({ listing }: Result) => HOUSES.includes(listing.propertyType ?? "");
  const matched = results.filter((r) => r.facts);
  const statuses = Object.entries(countBy(results, (r) => r.match.status)).sort((a, b) => b[1] - a[1]);
  const types = Object.keys(countBy(results, typeOf)).sort();
  const features = [...new Set(matched.flatMap((r) => Object.keys(r.facts!.features)))];
  const sample = spread(matched, 25);

  return [
    `## ${city}`,
    `- **Houses and townhouses matched: ${share(results.filter(isHouse), (r) => r.facts !== null)}**`,
    `- ${results.length} homes in the first page of listings, fetched ${fetchedAt.slice(0, 10)}. Empty land is left out. RentCast counts ${total ?? "an unknown number"} listings in total`,
    `- Results: ${statuses.map(([status, count]) => `${status} ${count}`).join(", ")}`,
    "",
    table(
      ["Home type", "Matched"],
      types.map((type) => [type, share(results.filter((r) => typeOf(r) === type), (r) => r.facts !== null)]),
    ),
    "",
    "How often each fact is filled in, for matched homes:",
    "",
    table(
      ["Fact", "Filled in", "Yes"],
      [
        ...(["yearBuilt", "size", "beds"] as const).map((name) => [name, share(matched, (r) => r.facts![name] !== null), ""]),
        ...features.map((name) => [
          name,
          share(matched, (r) => (r.facts!.features[name] ?? null) !== null),
          share(matched, (r) => r.facts!.features[name] === true),
        ]),
      ],
    ),
    "",
    `${sample.length} matches to check by hand (listing / record):`,
    "",
    table(
      ["Address", "Type", "Record", "Year", "Size", "Beds", "Metres apart"],
      sample.map(({ listing, match, facts }) => [
        listing.formattedAddress,
        listing.propertyType ?? "?",
        match.status === "matched" ? match.id : "",
        `${listing.yearBuilt ?? "?"} / ${facts!.yearBuilt ?? "?"}`,
        `${listing.squareFootage ?? "?"} / ${facts!.size ?? "?"}`,
        `${listing.bedrooms ?? "?"} / ${facts!.beds ?? "?"}`,
        metresApart(listing, facts!)?.toFixed(0) ?? "?",
      ]),
    ),
  ].join("\n");
}

const typeOf = (r: Result) => r.listing.propertyType ?? "Unknown type";

function share<T>(items: T[], test: (item: T) => boolean): string {
  if (!items.length) return "none";
  const yes = items.filter(test).length;
  return `${Math.round((yes / items.length) * 100)}% (${yes} of ${items.length})`;
}

function countBy<T>(items: T[], key: (item: T) => string): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of items) counts[key(item)] = (counts[key(item)] ?? 0) + 1;
  return counts;
}

/** Evenly spaced, so the sample isn't just the newest listings and stays the same on a rerun. */
function spread<T>(items: T[], count: number): T[] {
  if (items.length <= count) return items;
  return Array.from({ length: count }, (_, i) => items[Math.floor((i * items.length) / count)]!);
}

function metresApart({ latitude, longitude }: Listing, { location }: Facts): number | null {
  if (latitude === undefined || longitude === undefined || !location) return null;
  const metresPerDegree = 111_320;
  const north = (latitude - location.lat) * metresPerDegree;
  const east = (longitude - location.lon) * metresPerDegree * Math.cos((latitude * Math.PI) / 180);
  return Math.hypot(north, east);
}

function table(header: string[], rows: string[][]): string {
  return [header, header.map(() => "---"), ...rows].map((cells) => `| ${cells.join(" | ")} |`).join("\n");
}
