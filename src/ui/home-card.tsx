import { Bath, BedDouble } from "lucide-react";
import type { ReactNode } from "react";
import type { Feature, HomeSummary } from "../core/types.ts";
import { Tiles } from "./features.tsx";
import { goodFirst, money } from "./format.ts";
import { HomePictures, type Pictures } from "./home-pictures.tsx";

type Props = {
  home: HomeSummary;
  pictures: Pictures;
  /** Shown first, and in bold */
  asked: Feature[];
  /** Only these, instead of every good feature */
  only?: Feature[];
  /** Makes the whole card a choice */
  pick?: () => void;
  busy?: boolean;
  children: ReactNode;
};

/** Good features only. Details has the weak points. */
export function HomeCard({ home, pictures, asked, only, pick, busy, children }: Props) {
  const features = goodFirst(home, asked).filter((f) => !only || only.includes(f)).slice(0, 4);
  return (
    <article className="card">
      <HomePictures home={home} pictures={pictures} />
      <Tiles features={features} asked={asked} />
      <div className="facts">
        <strong>{money(home.price)}</strong>
        <span><BedDouble size={18} aria-label="Beds" /> {home.beds === 0 ? "Studio" : home.beds ?? "?"}</span>
        <span><Bath size={18} aria-label="Baths" /> {home.baths ?? "?"}</span>
        {!pick && home.match !== null && <strong className="match">{home.match}%</strong>}
        {pick && children}
      </div>
      {!pick && <div className="facts where"><span className="quiet">{home.place}</span>{children}</div>}
      {pick && <button className="pick" disabled={busy} onClick={pick} aria-label={`Pick ${home.address}, ${money(home.price)}`} />}
    </article>
  );
}
