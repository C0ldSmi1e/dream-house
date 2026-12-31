import type { App } from "@modelcontextprotocol/ext-apps/react";
import { MapPin } from "lucide-react";
import { useEffect, useState } from "react";
import { type HomeSummary, PicturesResult } from "../core/types.ts";
import { call } from "./host.ts";
import { HouseDrawing } from "./house-drawing.tsx";

/** Homes without a location are the made-up ones, so we draw them. */
export type Pictures = PicturesResult | "loading" | "failed" | "drawings";

/** One request for all homes on screen, because Google and USDA pictures can't be mixed. */
export function usePictures(app: App, homes: HomeSummary[]): Pictures {
  const ids = homes.filter((h) => h.location).map((h) => h.id).join();
  const [found, setFound] = useState<{ ids: string; pictures: Pictures }>();
  useEffect(() => {
    if (!ids) return;
    let current = true;
    call(app, "get_pictures", { homeIds: ids.split(",") }, PicturesResult)
      .catch((): Pictures => "failed")
      .then((pictures) => { if (current) setFound({ ids, pictures }); });
    return () => { current = false; };
  }, [ids]);
  if (!ids) return "drawings";
  return found?.ids === ids ? found.pictures : "loading";
}

/** The front and the lot. Only what we have, and never another home's picture. */
export function HomePictures({ home, pictures }: { home: HomeSummary; pictures: Pictures }) {
  if (pictures === "drawings") return <HouseDrawing home={home} />;
  if (pictures === "loading") return <span className="photo wide loading" />;
  const mine = pictures === "failed" ? undefined : pictures.homes.find((p) => p.id === home.id);
  if (!mine?.above) return <span className="photo wide none">No picture</span>;
  // USDA has no street pictures at all, so its lot picture gets the room. Google's own has a marker already.
  if (pictures !== "failed" && pictures.source === "USDA") {
    return (
      <div className="pinned">
        <Photo wide url={mine.above} alt={`${home.address} from above`} />
        <MapPin size={30} aria-hidden />
      </div>
    );
  }
  return (
    <div className="photos">
      {mine.front ? <Photo url={mine.front} alt={`Street view of ${home.address}`} /> : <span className="photo none">No street picture</span>}
      <Photo url={mine.above} alt={`${home.address} from above`} />
    </div>
  );
}

function Photo({ url, alt, wide }: { url: string; alt: string; wide?: boolean }) {
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const shape = `photo ${wide ? "wide" : ""}`;
  if (state === "failed") return <span className={`${shape} none`}>No picture</span>;
  return <img className={`${shape} ${state}`} src={url} alt={alt} onLoad={() => setState("ready")} onError={() => setState("failed")} />;
}

/** Says where the pictures come from, and what they are not. */
export function Credit({ pictures }: { pictures: Pictures }) {
  return (
    <p className="quiet">
      {pictures === "drawings" ? "Drawings. "
        : pictures === "failed" ? "Pictures didn't load. "
        : pictures !== "loading" && <>{pictures.source === "USDA" && "Photos from above: "}<span translate="no" className="source">{pictures.source}</span>. </>}
      Small pictures are examples.
    </p>
  );
}
