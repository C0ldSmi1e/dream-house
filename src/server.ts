import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { toNodeHandler } from "@modelcontextprotocol/node";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { makeTestHomes, TEST_NOTE } from "./testHomes.ts";
import { createTools, type ToolCall } from "./tools.ts";

const port = Number(process.env.PORT ?? 3000);
const homes = makeTestHomes();
const screen = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");

// Off unless asked for, because the input holds what people typed.
const onCall = process.env.LOG_CALLS === "1"
  ? (call: ToolCall) => console.log(JSON.stringify({ at: new Date().toISOString(), ...call }))
  : undefined;

const mcp = toNodeHandler(
  createMcpHandler(() => createTools({ homes, note: TEST_NOTE, screen, onCall })),
  { onerror: console.error },
);

createServer((req, res) => {
  const { pathname } = new URL(req.url ?? "/", "http://localhost");
  if (pathname === "/mcp") return void mcp(req, res);
  if (pathname === "/health") return void res.end("ok");
  res.writeHead(404).end();
}).listen(port, () => console.log(`Dream House on http://localhost:${port}/mcp`));

process.on("SIGTERM", () => process.exit(0));
