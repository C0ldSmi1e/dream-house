import assert from "node:assert/strict";
import { Database } from "bun:sqlite";
import { spyOn, test } from "bun:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { nextPair } from "../src/core/learn.ts";
import type { Pick } from "../src/core/types.ts";
import type { Homes } from "../src/homes.ts";
import { createPictures } from "../src/pictures.ts";
import { createTools } from "../src/tools.ts";
import { makeUpHomes } from "./fixtures/made-up-homes.ts";

spyOn(console, "error").mockImplementation(() => {});

const all = makeUpHomes();
const homes: Homes = { areas: ["Bay Area", "Chicago area"], all: () => all, load: async () => [] };
const pictures = createPictures({ db: new Database() });
const wantsAfter = (picks: unknown[]) => nextPair(all, {}, picks as Pick[], []).wants;

/** A real MCP client, talking to a server that keeps nothing between calls, like production. */
async function connect() {
  const handler = createMcpHandler(() => createTools({ homes, pictures, screen: "<p>screen</p>" }));
  const client = new Client({ name: "test", version: "1" });
  await client.connect(new StreamableHTTPClientTransport(new URL("http://test/mcp"), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  }));
  const call = async (name: string, args: Record<string, unknown>) => {
    const result = await client.callTool({ name, arguments: args });
    return { ...result, data: result.structuredContent as any };
  };
  return { client, call };
}

test("offers read-only tools, and hides the screen's own two from ChatGPT", async () => {
  const { client } = await connect();
  assert.ok(client.getInstructions()!.length <= 512, "ChatGPT cares most about the first 512 characters");
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map((t) => t.name).sort(),
    ["get_homes", "get_pictures", "next_pair", "search_homes", "show_homes", "start_picking"]);
  assert.ok(tools.every((t) => t.annotations?.readOnlyHint));
  const ui = (name: string) => (tools.find((t) => t.name === name)!._meta as any)?.ui;
  assert.deepEqual(ui("next_pair").visibility, ["app"]);
  assert.deepEqual(ui("get_pictures").visibility, ["app"]);

  const screen = await client.readResource({ uri: ui("show_homes").resourceUri });
  assert.equal(screen.contents[0]!.mimeType, "text/html;profile=mcp-app");
  assert.equal(ui("start_picking").resourceUri, ui("show_homes").resourceUri);
});

test("a whole conversation: pick, search, cheaper, show, details", async () => {
  const { call } = await connect();
  const criteria = { deal: "buy", places: ["Chicago area"] };
  const { note, ...opened } = (await call("start_picking", { criteria })).data;
  assert.match(note, /^Real listings/);
  assert.deepEqual(opened, { view: "picking", criteria, picks: [] });

  const picks: unknown[] = [];
  let wants: string[] = [];
  for (let i = 0; i < 6; i++) {
    const { data } = await call("next_pair", { criteria, picks });
    assert.equal(data.homes.length, data.pair.kind === "homes" ? 2 : 0);
    picks.push({ ...data.pair, answer: "a" });
    wants = data.wants;
  }
  assert.ok(wants.length > 0);

  // They type a new place while picking: same taps, new place.
  const moved = { ...criteria, places: ["Oak Park, IL"] };
  assert.deepEqual((await call("start_picking", { criteria: moved, picks })).data, { view: "picking", note, criteria: moved, picks });
  const pair = (await call("next_pair", { criteria: moved, picks })).data;
  assert.deepEqual(pair.wants, wantsAfter(picks));
  assert.ok(pair.total > 0);
  assert.ok(pair.choices.places.includes("Chicago area") && pair.choices.features.includes("garage"));
  assert.ok(pair.homes.every((h: any) => h.place === "Oak Park, IL"));

  const first = (await call("search_homes", { criteria: { ...criteria, wants } })).data;
  assert.ok(first.total > 0);
  const priceMax = first.byPlace[0].medianPrice;
  const cheaper = (await call("search_homes", { criteria: { ...criteria, wants, priceMax } })).data;
  assert.ok(cheaper.total < first.total);
  assert.ok(cheaper.homes.every((h: any) => h.price <= priceMax));

  const homeIds = cheaper.homes.slice(0, 3).map((h: any) => h.id);
  const shown = (await call("show_homes", { homeIds, criteria: cheaper.criteria })).data;
  assert.deepEqual(shown.homes, cheaper.homes.slice(0, 3));
  const details = (await call("get_homes", { homeIds })).data;
  assert.ok(Object.values(details.homes[0].facts).every((f: any) => f.value === "unknown" || f.source));
});

test("refuses made-up homes and features", async () => {
  const { call } = await connect();
  const home = await call("show_homes", { homeIds: ["h1", "h99999"], criteria: {} });
  assert.ok(home.isError);
  assert.match((home.content as any)[0].text, /h99999.*search_homes/);

  const pick = { kind: "homes", a: "h1", b: "h99999", answer: "a" };
  assert.ok((await call("start_picking", { criteria: {}, picks: [pick] })).isError);

  const feature = await call("search_homes", { criteria: { deal: "buy", wants: ["helipad"] } })
    .then((r) => r.isError, () => true);
  assert.ok(feature);
});
