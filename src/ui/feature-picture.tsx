import type { Feature } from "../core/types.ts";
import enclosedPorch from "./photos/enclosed-porch.webp";
import garage from "./photos/garage.webp";
import basement from "./photos/basement.webp";
import fireplace from "./photos/fireplace.webp";
import centralAir from "./photos/central-air.webp";
import bigYard from "./photos/big-yard.webp";
import olderHome from "./photos/older-home.webp";
import newerHome from "./photos/newer-home.webp";
import singleStory from "./photos/single-story.webp";
import nearPark from "./photos/near-park.webp";
import nearTrain from "./photos/near-train.webp";
import nearCafe from "./photos/near-cafe.webp";
import nearGrocery from "./photos/near-grocery.webp";
import quietStreet from "./photos/quiet-street.webp";
import lowFloodRisk from "./photos/low-flood-risk.webp";

/** Example photos from Unsplash. They show the idea, never a listed home. */
const PHOTOS: Record<Exclude<Feature, "no_hoa">, string> = {
  enclosed_porch: enclosedPorch,
  garage: garage,
  basement: basement,
  fireplace: fireplace,
  central_air: centralAir,
  big_yard: bigYard,
  older_home: olderHome,
  newer_home: newerHome,
  single_story: singleStory,
  near_park: nearPark,
  near_train: nearTrain,
  near_cafe: nearCafe,
  near_grocery: nearGrocery,
  quiet_street: quietStreet,
  low_flood_risk: lowFloodRisk,
};

/** Nobody can photograph a missing fee. */
const NoHoa = () => (
  <svg className="picture" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="240" height="160" fill="#e2ecec" /><rect x="66" y="14" width="108" height="132" rx="6" fill="#fffdf6" />
      <text x="120" y="56" fontSize="24" fontWeight="700" textAnchor="middle" fill="#3d4242">HOA</text>
      <path d="M82 74h76M82 88h60M82 102h76" stroke="#cfd8d8" strokeWidth="5" strokeLinecap="round" />
      <circle cx="120" cy="80" r="50" fill="none" stroke="#d5573b" strokeWidth="8" /><path d="M85 115L155 45" stroke="#d5573b" strokeWidth="8" />
  </svg>
);

export function FeaturePicture({ feature }: { feature: Feature }) {
  return feature === "no_hoa" ? <NoHoa /> : <img className="picture" src={PHOTOS[feature]} alt="" />;
}
