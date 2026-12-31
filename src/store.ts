/** The SQLite file: homes, and the count of RentCast calls. */
import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { Home } from "./core/types.ts";

export function openStore(dataDir: string): Database {
  mkdirSync(dataDir, { recursive: true });
  const db = new Database(join(dataDir, "dream-house.db"));
  db.exec(`
    CREATE TABLE IF NOT EXISTS homes (id TEXT PRIMARY KEY, home TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS rentcast_calls (
      id INTEGER PRIMARY KEY, at TEXT NOT NULL, query TEXT NOT NULL, results INTEGER, file TEXT);
  `);
  return db;
}

/** Swaps in a whole new set at once, so a failed load leaves the old homes in place. */
export function replaceHomes(db: Database, homes: Home[]) {
  const insert = db.prepare("INSERT INTO homes (id, home) VALUES (?, ?)");
  db.transaction(() => {
    db.exec("DELETE FROM homes");
    for (const home of homes) insert.run(home.id, JSON.stringify(Home.parse(home)));
  })();
}

/** Swaps the homes a live search found before for the ones it found now. */
export function updateHomes(db: Database, old: Home[], homes: Home[]) {
  const remove = db.prepare("DELETE FROM homes WHERE id = ?");
  const save = db.prepare("INSERT OR REPLACE INTO homes (id, home) VALUES (?, ?)");
  db.transaction(() => {
    for (const home of old) remove.run(home.id);
    for (const home of homes) save.run(home.id, JSON.stringify(Home.parse(home)));
  })();
}

export function readHomes(db: Database): Home[] {
  const rows = db.prepare("SELECT home FROM homes ORDER BY id").all() as { home: string }[];
  return rows.map((row) => Home.parse(JSON.parse(row.home)));
}
