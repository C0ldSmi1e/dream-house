import { Database } from "bun:sqlite";
import { join } from "node:path";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { liveHomes } from "./homes.ts";
import { createPictures } from "./pictures.ts";
import { DATA_DIR, settings } from "./settings.ts";
import { openStore } from "./store.ts";
import { createTools } from "./tools.ts";

// Prepared areas are read once, so restart the server after a load.
const homes = liveHomes({
  db: openStore(DATA_DIR), dataDir: DATA_DIR, key: settings.RENTCAST_API_KEY, liveLimit: settings.RENTCAST_MONTHLY_CALLS,
});
const count = homes.all().length;
console.log(count ? `${count} real homes` : "No homes loaded yet. README.md says how to load them");

const { GOOGLE_MAPS_KEY: key, GOOGLE_MAPS_SECRET: secret } = settings;
if (!key !== !secret) throw new Error("Set both GOOGLE_MAPS_KEY and GOOGLE_MAPS_SECRET, or neither");
const pictures = createPictures({
  db: new Database(join(DATA_DIR, "pictures.sqlite")),
  google: key ? { key, secret } : undefined,
});

const screen = await Bun.file(new URL("../dist/index.html", import.meta.url)).text();
const mcp = createMcpHandler(() => createTools({ homes, pictures, screen }));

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
