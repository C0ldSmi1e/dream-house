/** Reads public tables from Socrata, the site many counties publish on. https://dev.socrata.com */
import { z } from "zod";

// Tables leave empty fields out, and send most numbers as text.
export const text = z.union([z.string(), z.number().transform(String)]).nullish();
export const flag = z.boolean().nullish();
/** Some rows say "2026.0" */
export const Year = z.coerce.number().transform(String);
const YearCount = z.object({ year: z.coerce.number(), rows: z.coerce.number() });

/** The newest year, unless it is still being filled in. */
export async function latestFullYear(url: string, column: string): Promise<number> {
  const [newest, previous] = await getRows(url, YearCount, {
    $select: `${column} AS year,count(*) AS rows`,
    $group: column,
    $order: `${column} DESC`,
    $limit: "2",
  });
  if (!newest) throw new Error(`No years found at ${url}`);
  return previous && newest.rows < previous.rows * 0.95 ? previous.year : newest.year;
}

export async function* pages<T extends { row_id: string }>(url: string, schema: z.ZodObject & z.ZodType<T>, where: string) {
  const pageSize = 50_000;
  for (let last = ""; ;) {
    const page: T[] = await getRows(url, schema, {
      $select: Object.keys(schema.shape).join(),
      $where: `${where} AND row_id>'${last}'`,
      $order: "row_id",
      $limit: String(pageSize),
    });
    yield page;
    if (page.length < pageSize) return;
    last = page.at(-1)!.row_id;
  }
}

/** Each record's rows from its newest year. */
export async function newestRows<T extends Record<string, unknown>>(
  url: string, schema: z.ZodObject & z.ZodType<T>, idColumn: string & keyof T, yearColumn: string & keyof T, ids: string[],
): Promise<Map<string, T[]>> {
  const newest = new Map<string, T[]>();
  for (let start = 0; start < ids.length; start += 100) {
    const batch = ids.slice(start, start + 100).map((id) => `'${id}'`);
    const rows = await getRows(url, schema, {
      $select: Object.keys(schema.shape).join(),
      $where: `${idColumn} in(${batch})`,
      $order: `${yearColumn} DESC,row_id`,
      $limit: "50000",
    });
    for (const row of rows) {
      const id = String(row[idColumn]);
      const kept = newest.get(id);
      if (!kept) newest.set(id, [row]);
      else if (kept[0]![yearColumn] === row[yearColumn]) kept.push(row);
    }
  }
  return newest;
}

async function getRows<T>(url: string, schema: z.ZodType<T>, params: Record<string, string>): Promise<T[]> {
  for (let attempt = 1; ; attempt++) {
    let body: string;
    try {
      const response = await fetch(`${url}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(180_000) });
      body = await response.text();
      if (!response.ok) throw new Error(`${url} answered ${response.status}: ${body.slice(0, 300)}`);
    } catch (error) {
      if (attempt === 4) throw error;
      await Bun.sleep(2_000 * 2 ** attempt);
      continue;
    }
    // A changed format won't fix itself, so it fails at once.
    return z.array(schema).parse(JSON.parse(body));
  }
}
