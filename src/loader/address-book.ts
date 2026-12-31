/** County addresses, saved apart from the homes, in data/records.db. Downloading them takes minutes, so we do it once a tax year. */
import { Database } from "bun:sqlite";
import { join } from "node:path";
import type { Candidate } from "./match.ts";
import type { RecordSource } from "./records.ts";

export function openAddressBook(dataDir: string) {
  const db = new Database(join(dataDir, "records.db"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS sources (name TEXT PRIMARY KEY, savedAt TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS addresses (source TEXT NOT NULL, key TEXT NOT NULL, id TEXT NOT NULL, zip TEXT);
    CREATE INDEX IF NOT EXISTS by_key ON addresses (source, key);
  `);
  const insert = db.prepare("INSERT INTO addresses (source, key, id, zip) VALUES (?, ?, ?, ?)");
  const find = db.prepare("SELECT DISTINCT id, zip FROM addresses WHERE source = ? AND key = ?");

  return {
    db,
    /** Downloads a source the first time. A download that stopped halfway starts over. */
    async fill(source: RecordSource) {
      if (db.prepare("SELECT 1 FROM sources WHERE name = ?").get(source.name)) return;
      console.log(`Downloading addresses: ${source.name}`);
      db.prepare("DELETE FROM addresses WHERE source = ?").run(source.name);
      let count = 0;
      for await (const records of source.addresses()) {
        db.transaction(() => {
          for (const { id, keys, zip } of records) for (const key of keys) insert.run(source.name, key, id, zip ?? null);
        })();
        count += records.length;
      }
      if (!count) throw new Error(`No addresses found: ${source.name}`);
      db.prepare("INSERT INTO sources (name, savedAt) VALUES (?, ?)").run(source.name, new Date().toISOString());
      console.log(`Saved ${count} addresses: ${source.name}`);
    },
    at: (source: RecordSource, keys: string[]) => keys.flatMap((key) => find.all(source.name, key) as Candidate[]),
  };
}
