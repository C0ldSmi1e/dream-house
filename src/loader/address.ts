/**
 * Turns an address into comparable keys, such as "12|WOAKST2B".
 * Both sides go through the same steps, so it only matters that they end up equal.
 */

const SHORT: Record<string, string> = {
  NORTH: "N", SOUTH: "S", EAST: "E", WEST: "W",
  NORTHEAST: "NE", NORTHWEST: "NW", SOUTHEAST: "SE", SOUTHWEST: "SW",
  STREET: "ST", SAINT: "ST", AVENUE: "AVE", AV: "AVE", BOULEVARD: "BLVD", ROAD: "RD",
  DRIVE: "DR", COURT: "CT", PLACE: "PL", LANE: "LN", TERRACE: "TER", PARKWAY: "PKWY",
  HIGHWAY: "HWY", CIRCLE: "CIR", SQUARE: "SQ", PLAZA: "PLZ", ALLEY: "ALY", MOUNT: "MT",
};
const UNIT_WORDS = new Set(["APT", "APARTMENT", "UNIT", "STE", "SUITE", "NO"]);

/** Spaces are dropped so "LA SALLE" equals "LASALLE". Zeros are padding: "03RD", unit "0204". */
function squash(text: string): string {
  return text
    .toUpperCase()
    .replace(/['.]/g, "")
    .split(/[^A-Z0-9]+/)
    .filter((word) => !UNIT_WORDS.has(word))
    .map((word) => word.replace(/^0+/, ""))
    .map((word) => SHORT[word] ?? word)
    .join("");
}

/** A range such as "327-329 Oak St" gives one key per end. No house number gives no keys. */
export function addressKeys(address: string): string[] {
  const parts = /^\s*(\d+[A-Z]?)(?:\s*-\s*(\d+[A-Z]?))?\s+(.+)$/i.exec(address);
  if (!parts) return [];
  const [, low, high, rest = ""] = parts;
  const street = squash(rest);
  const numbers = new Set([low, high].map((n) => squash(n ?? "")).filter(Boolean));
  return street ? [...numbers].map((number) => `${number}|${street}`) : [];
}
