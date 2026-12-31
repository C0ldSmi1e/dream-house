import { Database } from "bun:sqlite";
import { mkdirSync } from "node:fs";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { z } from "zod";
import { createPictures } from "./pictures.ts";
import { makeTestHomes, TEST_NOTE } from "./test-homes.ts";
import { createTools, type ToolCall } from "./tools.ts";

const homes = makeTestHomes();
const screen = await Bun.file(new URL("../dist/index.html", import.meta.url)).text();

// Off unless asked for, because the input holds what people typed.
const onCall = process.env.LOG_CALLS === "1"
  ? (call: ToolCall) => console.log(JSON.stringify({ at: new Date().toISOString(), ...call }))
  : undefined;

// Without both, the screen shows free government aerial photos.
const settings = z.object({
  GOOGLE_MAPS_KEY: z.string().optional(),
  GOOGLE_MAPS_SECRET: z.string().optional(),
}).parse(process.env);
const { GOOGLE_MAPS_KEY: key, GOOGLE_MAPS_SECRET: secret } = settings;
if (!key !== !secret) throw new Error("Set both GOOGLE_MAPS_KEY and GOOGLE_MAPS_SECRET, or neither");

mkdirSync("data", { recursive: true });
const pictures = createPictures({
  db: new Database("data/pictures.sqlite"),
  google: key && secret ? { key, secret } : undefined,
});

const mcp = createMcpHandler(() => createTools({ homes, note: TEST_NOTE, pictures, screen, onCall }));

const server = Bun.serve({
  port: process.env.PORT ?? 3000,
  routes: {
    "/mcp": (request) => mcp.fetch(request),
    "/health": new Response("ok"),
  },
  fetch: () => new Response("Not found", { status: 404 }),
});
console.log(`Dream House on ${server.url}mcp`);

process.on("SIGTERM", () => process.exit(0));
