import { Database } from "bun:sqlite";
import { join } from "node:path";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { createPictures } from "./pictures.ts";
import { DATA_DIR, settings } from "./settings.ts";
import { openStore, readHomes } from "./store.ts";
import { makeTestHomes, TEST_NOTE } from "./test-homes.ts";
import { createTools, type ToolCall } from "./tools.ts";

const REAL_NOTE = "These are real listings, last seen on each home's asOf date. Some may be gone by now.";

// Read once. Restart the server after a load.
const real = readHomes(openStore(DATA_DIR));
const { homes, note } = real.length ? { homes: real, note: REAL_NOTE } : { homes: makeTestHomes(), note: TEST_NOTE };
console.log(real.length ? `${real.length} real homes` : "No homes loaded, so using made-up ones");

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
  routes: {
    "/mcp": (request) => mcp.fetch(request),
    "/health": new Response("ok"),
  },
  fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`Dream House on ${server.url}mcp`);

process.on("SIGTERM", () => process.exit(0));
