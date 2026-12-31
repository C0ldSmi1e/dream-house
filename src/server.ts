import { Database } from "bun:sqlite";
import { join } from "node:path";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { fixedHomes, liveHomes } from "./homes.ts";
import { findAround } from "./loader/around.ts";
import { prepareMaps } from "./loader/maps.ts";
import { createPictures } from "./pictures.ts";
import { DATA_DIR, settings } from "./settings.ts";
import { openStore } from "./store.ts";
import { makeTestHomes, TEST_NOTE } from "./test-homes.ts";
import { createTools, type ToolCall } from "./tools.ts";

const REAL_NOTE = "Real listings, but some may be gone by now. Outside the Bay Area and Chicago area, we only know what the listing and maps say.";

// Prepared areas are read once, so restart the server after a load.
const real = liveHomes({
  db: openStore(DATA_DIR), dataDir: DATA_DIR,
  key: settings.RENTCAST_API_KEY, liveLimit: settings.RENTCAST_MONTHLY_CALLS, findAround, prepareMaps,
});
const count = real.all().length;
const { homes, note } = count ? { homes: real, note: REAL_NOTE } : { homes: fixedHomes(makeTestHomes()), note: TEST_NOTE };
console.log(count ? `${count} real homes` : "No homes loaded, so using made-up ones");

const screen = await Bun.file(new URL("../dist/index.html", import.meta.url)).text();
const onCall = settings.LOG_CALLS
  ? (call: ToolCall) => console.log(JSON.stringify({ at: new Date().toISOString(), ...call }))
  : undefined;

const { GOOGLE_MAPS_KEY: key, GOOGLE_MAPS_SECRET: secret } = settings;
if (!key !== !secret) throw new Error("Set both GOOGLE_MAPS_KEY and GOOGLE_MAPS_SECRET, or neither");
const pictures = createPictures({
  db: new Database(join(DATA_DIR, "pictures.sqlite")),
  google: key ? { key, secret } : undefined,
});

const mcp = createMcpHandler(() => createTools({ homes, note, pictures, screen, onCall }));

const server = Bun.serve({
  port: settings.PORT,
  // A new place can take 45 s for its listings and 20 s for its maps. Bun gives up after 10 s by default.
  idleTimeout: 90,
  routes: {
    "/mcp": (request) => mcp.fetch(request),
    "/health": new Response("ok"),
  },
  fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`Dream House on ${server.url}mcp`);

process.on("SIGTERM", () => process.exit(0));
