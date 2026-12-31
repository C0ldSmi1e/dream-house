import type { Feature } from "../core/types.ts";
import { FeaturePicture } from "./feature-picture.tsx";

export const LABELS: Record<Feature, string> = {
  enclosed_porch: "Enclosed porch",
  garage: "Garage",
  basement: "Basement",
  fireplace: "Fireplace",
  central_air: "Central air",
  big_yard: "Big yard",
  older_home: "Older home",
  newer_home: "Newer home",
  single_story: "One story",
  no_hoa: "No HOA",
  near_park: "Near park",
  near_train: "Near train",
  near_cafe: "Near cafe",
  near_grocery: "Near grocery",
  quiet_street: "Quiet street",
  low_flood_risk: "Low flood risk",
};

/** Small pictures with one or two words. The ones the person asked for stand out. */
export function Tiles({ features, asked = [] }: { features: Feature[]; asked?: Feature[] }) {
  return (
    <ul className="tiles">
      {features.map((f) => (
        <li key={f} className={asked.includes(f) ? "asked-for" : undefined}><FeaturePicture feature={f} />{LABELS[f]}</li>
      ))}
    </ul>
  );
}

/** The ranking as numbered pictures. */
export function Ranking({ features }: { features: Feature[] }) {
  if (!features.length) return null;
  return (
    <ol className="ranking" aria-label="Your ranking">
      {features.map((f, i) => (
        <li key={f} title={LABELS[f]}>
          <FeaturePicture feature={f} /><b>{i + 1}</b><span className="hidden">{LABELS[f]}</span>
        </li>
      ))}
    </ol>
  );
}
