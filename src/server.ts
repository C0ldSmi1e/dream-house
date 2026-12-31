import { createMcpHandler } from "@modelcontextprotocol/server";
import { makeTestHomes, TEST_NOTE } from "./test-homes.ts";
import { createTools, type ToolCall } from "./tools.ts";

const homes = makeTestHomes();
const screen = await Bun.file(new URL("../dist/index.html", import.meta.url)).text();

// Off unless asked for, because the input holds what people typed.
const onCall = process.env.LOG_CALLS === "1"
  ? (call: ToolCall) => console.log(JSON.stringify({ at: new Date().toISOString(), ...call }))
  : undefined;

const mcp = createMcpHandler(() => createTools({ homes, note: TEST_NOTE, screen, onCall }));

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
