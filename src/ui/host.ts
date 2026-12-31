import type { App } from "@modelcontextprotocol/ext-apps/react";
import { useEffect, useRef, useState } from "react";
import type { z } from "zod";
import type { HomeSummary, PartialCriteria, Pick } from "../core/types.ts";

/** Calls one of our tools and checks the answer. Failures throw, so the screen can show them. */
export async function call<T>(app: App, name: string, args: Record<string, unknown>, answer: z.ZodType<T>): Promise<T> {
  const result = await app.callServerTool({ name, arguments: args });
  if (result.isError || !result.structuredContent) {
    const first = result.content[0];
    throw new Error(first?.type === "text" ? first.text : `${name} gave no answer`);
  }
  const checked = answer.safeParse(result.structuredContent);
  if (!checked.success) throw new Error(`${name} gave an answer we can't read`);
  return checked.data;
}

/** Runs a request, with errors shown and a way to try again. A newer run replaces an older one, which should stop when `current()` is false. */
export function useRun() {
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<{ message: string; again: () => void }>();
  const latest = useRef(0);
  async function run(work: (current: () => boolean) => Promise<void>) {
    const id = ++latest.current;
    const current = () => id === latest.current;
    setBusy(true);
    setRetry(undefined);
    try {
      await work(current);
    } catch (e) {
      if (current()) setRetry({ message: e instanceof Error ? e.message : String(e), again: () => run(work) });
    } finally {
      if (current()) setBusy(false);
    }
  }
  return { run, busy, retry };
}

/** A new view starts at its top, not where the last one was scrolled to. */
export function useTop(view: string) {
  useEffect(() => { window.scrollTo(0, 0); }, [view]);
}

/** What the person said, without what the taps taught, and their taps. */
export type Picking = { said: PartialCriteria; picks: Pick[] };
type Note = { search: PartialCriteria; picking?: Picking; shown?: HomeSummary[] };

/** Replaces the one hidden note that keeps ChatGPT in step with the screen. */
export async function tellChatGPT(app: App, { search, picking, shown = [] }: Note) {
  if (!app.getHostCapabilities()?.updateModelContext) return;
  const homes = shown.map(({ id, address }, i) => `${i + 1}. ${address} (${id})`).join("; ");
  const lines = [
    "The person is using the Dream House screen.",
    `To search: criteria ${JSON.stringify(search)}`,
    picking && `To carry on picking after a change: start_picking with criteria ${JSON.stringify(picking.said)} plus the change, `
      + `and picks ${JSON.stringify(picking.picks)}`,
    `Homes on screen, in order: ${homes || "none"}`,
  ];
  await app.updateModelContext({ content: [{ type: "text", text: lines.filter(Boolean).join("\n") }] });
}

/** Picking and details need room. If ChatGPT says no, they still work in the chat. */
export async function goFullscreen(app: App): Promise<boolean> {
  if (!app.getHostContext()?.availableDisplayModes?.includes("fullscreen")) return false;
  const { mode } = await app.requestDisplayMode({ mode: "fullscreen" });
  return mode === "fullscreen";
}
