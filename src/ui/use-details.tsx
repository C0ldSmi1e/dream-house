import type { App } from "@modelcontextprotocol/ext-apps/react";
import { useState } from "react";
import { z } from "zod";
import { FEATURES, Home, type HomeSummary, type PartialCriteria, SearchResult } from "../core/types.ts";
import { Details, likeThis } from "./details.tsx";
import type { Pictures } from "./home-pictures.tsx";
import { call, goFullscreen, type useRun } from "./host.ts";
import type { Found } from "./homes.tsx";

const Homes = z.object({ homes: z.array(Home) });

type Props = {
  app: App;
  criteria: PartialCriteria;
  pictures: Pictures;
  running: ReturnType<typeof useRun>;
  /** Gets the homes from "More like this" */
  found: (found: Found) => void;
};

/** Details open over any screen with home cards. */
export function useDetails({ app, criteria, pictures, running: { run, busy }, found }: Props) {
  const [open, setOpen] = useState<{ home: Home; summary: HomeSummary }>();

  const show = (summary: HomeSummary) => run(async () => {
    const { homes: [home] } = await call(app, "get_homes", { homeIds: [summary.id] }, Homes);
    if (!home) throw new Error("Home not found");
    // Map facts can arrive after the card was made.
    const has = FEATURES.filter((f) => home.facts[f].value === "yes");
    setOpen({ home, summary: { ...summary, has } });
    await goFullscreen(app);
  });

  const alike = ({ home, summary }: { home: Home; summary: HomeSummary }) => run(async () => {
    const search = likeThis(home, summary, criteria);
    const result = await call(app, "search_homes", { criteria: search }, SearchResult);
    const others = result.homes.filter((h) => h.id !== home.id);
    found({ criteria: search, title: `Like ${home.address}`, result: { ...result, total: others.length, homes: others } });
    setOpen(undefined);
  });

  /** We have no link to the listing, so search the web for the address. Made-up homes have nothing to find. */
  const lookUp = ({ address, place, zip }: Home) => {
    const query = new URLSearchParams({ q: `${address}, ${place} ${zip}` });
    run(async () => { await app.openLink({ url: `https://www.google.com/search?${query}` }); });
  };

  return {
    show,
    view: open && (
      <Details {...open} pictures={pictures} criteria={criteria} busy={busy}
        close={() => setOpen(undefined)} alike={() => alike(open)}
        lookUp={app.getHostCapabilities()?.openLinks && open.home.location ? () => lookUp(open.home) : undefined} />
    ),
  };
}
