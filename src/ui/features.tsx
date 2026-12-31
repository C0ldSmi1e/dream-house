import {
  Building2, Coffee, Fan, Flame, Landmark, type LucideIcon, RectangleHorizontal, ShieldCheck, ShoppingBasket,
  Sofa, SquareStack, TrainFront, TreePine, Trees, VolumeX, Warehouse, WalletCards,
} from "lucide-react";
import type { Feature } from "../core/types.ts";

export const LABELS: Record<Feature, [name: string, icon: LucideIcon]> = {
  enclosed_porch: ["Enclosed porch", Sofa],
  garage: ["Garage", Warehouse],
  basement: ["Basement", SquareStack],
  fireplace: ["Fireplace", Flame],
  central_air: ["Central air", Fan],
  big_yard: ["Big yard", Trees],
  older_home: ["Older home", Landmark],
  newer_home: ["Newer home", Building2],
  single_story: ["One story", RectangleHorizontal],
  no_hoa: ["No HOA", WalletCards],
  near_park: ["Near park", TreePine],
  near_train: ["Near train", TrainFront],
  near_cafe: ["Near cafe", Coffee],
  near_grocery: ["Near grocery", ShoppingBasket],
  quiet_street: ["Quiet street", VolumeX],
  low_flood_risk: ["Low flood risk", ShieldCheck],
};

export function Chips({ features, numbered }: { features: Feature[]; numbered?: boolean }) {
  return (
    <ul className="chips">
      {features.map((f, i) => {
        const [name, Icon] = LABELS[f];
        return <li key={f}><Icon size={16} aria-hidden />{numbered && <b>{i + 1}</b>}{name}</li>;
      })}
    </ul>
  );
}
