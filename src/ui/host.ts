import type { App } from "@modelcontextprotocol/ext-apps/react";
import type { HomeSummary, PartialCriteria, Pick } from "../core/types.ts";

/** Calls one of our tools. Failures throw, so the screen can show them. */
export async function call<T>(app: App, name: string, args: Record<string, unknown>): Promise<T> {
  const result = await app.callServerTool({ name, arguments: args });
  if (result.isError || !result.structuredContent) {
    const first = result.content[0];
    throw new Error(first?.type === "text" ? first.text : `${name} gave no answer`);
  }
  return result.structuredContent as T;
}

type Note = {
  /** What the person said, plus what the taps taught */
  search: PartialCriteria;
  /** Only what the person said */
  said: PartialCriteria;
  picks: Pick[];
  shown?: HomeSummary[];
};

/** Replaces the one hidden note that keeps ChatGPT in step with the screen. */
export async function tellChatGPT(app: App, { search, said, picks, shown = [] }: Note) {
  if (!app.getHostCapabilities()?.updateModelContext) return;
  const homes = shown.map(({ id, address }, i) => `${i + 1}. ${address} (${id})`).join("; ");
  await app.updateModelContext({
    content: [{
      type: "text",
      text: [
        "The person is picking in Dream House.",
        `To search: criteria ${JSON.stringify(search)}`,
        `To carry on picking after a change: start_picking with criteria ${JSON.stringify(said)} plus the change, `
          + `and picks ${JSON.stringify(picks)}`,
        `Homes on screen, in order: ${homes || "none"}`,
      ].join("\n"),
    }],
  });
}

/** Picking and details need room. If ChatGPT says no, they still work in the chat. */
export async function goFullscreen(app: App): Promise<boolean> {
  if (!app.getHostContext()?.availableDisplayModes?.includes("fullscreen")) return false;
  const { mode } = await app.requestDisplayMode({ mode: "fullscreen" });
  return mode === "fullscreen";
}

export const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));
