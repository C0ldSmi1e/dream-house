import { registerAppResource, registerAppTool, RESOURCE_MIME_TYPE } from "@modelcontextprotocol/ext-apps/server";
import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { choosePair, learnTaste, MAX_PICKS, rankWants } from "./core/learn.ts";
import { findChoices, findHomes, searchHomes, summarize } from "./core/search.ts";
import {
  Criteria, type Home, NextPair, PartialCriteria, Pick, PicturesResult, type ScreenData, SearchResult,
} from "./core/types.ts";
import { PICTURE_HOSTS } from "./pictures.ts";

export type ToolCall = { tool: string; ms: number; input: unknown; error?: string };

type Options = {
  homes: Home[];
  /** Where the homes come from, such as "These homes are made up". Shown on screen, and said by ChatGPT. */
  note: string;
  pictures: (homes: Home[]) => Promise<PicturesResult>;
  /** The built screen, as one HTML string */
  screen: string;
  onCall?: (call: ToolCall) => void;
};

const INSTRUCTIONS = `Dream House helps people find a US home to buy or rent.
- Unsure what they want? Call start_picking, don't ask many questions.
- They know? Call search_homes, then show_homes once with the best IDs.
- Send all criteria every time, starting from the newest, including the screen's.
- They change something while picking? Call start_picking with the change and their picks.
- Only mention homes the tools return, and their note.
- Wishes that fit no feature go in cannotCheck; say so.
- Never ask about kids or family.`;

const READ_ONLY = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };

export function createTools({ homes, note, pictures, screen, onCall }: Options): McpServer {
  const server = new McpServer({ name: "dream-house", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  const byId = new Map(homes.map((h) => [h.id, h]));

  // ChatGPT caches the screen by its URI, so a changed screen needs a new one.
  const version = Bun.hash(screen).toString(16);
  const screenUri = `ui://dream-house/${version}.html`;

  function getHomes(ids: string[]): Home[] {
    const unknown = ids.filter((id) => !byId.has(id));
    if (unknown.length) throw new Error(`Unknown home IDs: ${unknown.join(", ")}. Use IDs from search_homes.`);
    return ids.map((id) => byId.get(id)!);
  }

  /** Runs one tool, reports the call, and gives the answer as both data and text. */
  function answer<Input, Output extends Record<string, unknown>>(
    tool: string, run: (input: Input) => Output | Promise<Output>, text: (output: Output) => string = JSON.stringify,
  ) {
    return async (input: Input) => {
      const start = performance.now();
      const ms = () => Math.round(performance.now() - start);
      try {
        const output = await run(input);
        onCall?.({ tool, ms: ms(), input });
        return { structuredContent: output, content: [{ type: "text" as const, text: text(output) }] };
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        onCall?.({ tool, ms: ms(), input, error: message });
        return { isError: true, content: [{ type: "text" as const, text: message }] };
      }
    };
  }

  registerAppTool(server, "start_picking", {
    title: "Start picking",
    description: "Opens a screen where the person taps between pictures to find out what home they want. "
      + "Use when they are unsure or can't describe it. Not for a search they already described. "
      + "If they change something while picking, such as the place, call it again to carry on with their taps.",
    inputSchema: z.object({
      criteria: PartialCriteria.describe("Only what they said, not what the taps taught. Can be empty"),
      picks: z.array(Pick).max(MAX_PICKS).default([]).describe("Their taps so far, copied from the screen's note"),
    }),
    annotations: READ_ONLY,
    _meta: { ui: { resourceUri: screenUri } },
  }, answer(
    "start_picking",
    ({ criteria, picks }: { criteria: PartialCriteria; picks: Pick[] }): ScreenData => {
      learnTaste(homes, picks); // Refuses homes that don't exist
      return { view: "picking", note, criteria, picks };
    },
    () => "The picking screen is open. Let the person tap. Their criteria will follow from the screen.",
  ));

  server.registerTool("search_homes", {
    title: "Search homes",
    description: "Finds homes to buy or rent, best match first, and totals per place. "
      + "Use for every new search, change or comparison of places. Shows nothing on screen.",
    inputSchema: z.object({
      criteria: Criteria,
      offset: z.number().int().min(0).default(0).describe("Skip this many homes to see more"),
    }),
    outputSchema: SearchResult.extend({ criteria: Criteria, note: z.string() }),
    annotations: READ_ONLY,
  }, answer("search_homes", ({ criteria, offset }: { criteria: Criteria; offset: number }) => ({
    note, criteria, ...searchHomes(homes, criteria, offset),
  })));

  registerAppTool(server, "show_homes", {
    title: "Show homes",
    description: "Shows homes as picture cards. Use once, after search_homes, with the IDs to show.",
    inputSchema: z.object({
      homeIds: z.array(z.string()).min(1).max(8).describe("IDs from search_homes, best first"),
      criteria: PartialCriteria.describe("The same criteria as the search"),
    }),
    annotations: READ_ONLY,
    _meta: { ui: { resourceUri: screenUri } },
  }, answer(
    "show_homes",
    ({ homeIds, criteria }: { homeIds: string[]; criteria: PartialCriteria }): ScreenData => ({
      view: "homes", note, criteria, homes: getHomes(homeIds).map((h) => summarize(h, criteria)),
    }),
    () => "The homes are on screen. Don't list them again.",
  ));

  server.registerTool("get_homes", {
    title: "Get home details",
    description: "Gets every fact about 1 to 4 homes, with source and date, including weak points and unknowns. "
      + "Use for questions about a home or to compare homes.",
    inputSchema: z.object({ homeIds: z.array(z.string()).min(1).max(4).describe("IDs from search_homes") }),
    annotations: READ_ONLY,
  }, answer("get_homes", ({ homeIds }: { homeIds: string[] }) => ({ note, homes: getHomes(homeIds) })));

  registerAppTool(server, "next_pair", {
    title: "Next pair",
    description: "For the screen only. Learns from all taps so far and returns the next pair.",
    inputSchema: z.object({ criteria: PartialCriteria, picks: z.array(Pick).max(MAX_PICKS) }),
    outputSchema: NextPair,
    annotations: READ_ONLY,
    _meta: { ui: { visibility: ["app"] } },
  }, answer("next_pair", ({ criteria, picks }: { criteria: PartialCriteria; picks: Pick[] }): NextPair => {
    const taste = learnTaste(homes, picks);
    const pair = choosePair(homes, criteria, picks, taste);
    const fits = findHomes(homes, criteria);
    return {
      pair,
      homes: pair?.kind === "homes" ? getHomes([pair.a, pair.b]).map((h) => summarize(h, criteria)) : [],
      wants: rankWants(taste, criteria),
      total: fits.relaxed.length ? 0 : fits.homes.length,
      choices: findChoices(homes, criteria),
    };
  }));

  registerAppTool(server, "get_pictures", {
    title: "Get pictures",
    description: "For the screen only. Finds a street and an aerial picture of 1 to 8 homes.",
    inputSchema: z.object({ homeIds: z.array(z.string()).min(1).max(8) }),
    outputSchema: PicturesResult,
    // Asks Google for pictures, and counts them against our daily cap.
    annotations: { ...READ_ONLY, idempotentHint: false, openWorldHint: true },
    _meta: { ui: { visibility: ["app"] } },
  }, answer("get_pictures", ({ homeIds }: { homeIds: string[] }) => pictures(getHomes(homeIds))));

  registerAppResource(server, "Dream House", screenUri, {}, () => ({
    contents: [{
      uri: screenUri,
      mimeType: RESOURCE_MIME_TYPE,
      text: screen,
      _meta: {
        // Pictures are all the screen loads from outside.
        ui: { csp: { connectDomains: [], resourceDomains: PICTURE_HOSTS } },
        "openai/ui": { availableDisplayModes: ["inline", "fullscreen"] },
      },
    }],
  }));

  return server;
}
