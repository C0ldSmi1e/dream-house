import { Bath, BedDouble } from "lucide-react";
import type { ReactNode } from "react";
import type { Feature, HomeSummary } from "../core/types.ts";
import { Chips } from "./features.tsx";
import { HouseDrawing } from "./house-drawing.tsx";

/** Good features only. Details has the weak points. */
export function HomeCard({ home, features, children }: { home: HomeSummary; features: Feature[]; children?: ReactNode }) {
  return (
    <>
      <HouseDrawing home={home} />
      <div className="body">
        <p className="facts">
          <strong>${home.price.toLocaleString("en-US")}</strong>
          <span><BedDouble size={18} aria-label="Beds" /> {home.beds ?? "?"}</span>
          <span><Bath size={18} aria-label="Baths" /> {home.baths ?? "?"}</span>
          {home.match !== null && <strong className="match">{home.match}%</strong>}
        </p>
        <p className="quiet">{home.place}</p>
        <Chips features={features.slice(0, 4)} />
        {children}
      </div>
    </>
  );
}
