import { ChevronDown, ChevronUp } from "lucide-react";
import { useState } from "react";
import type { Choices, Feature, PartialCriteria } from "../core/types.ts";
import { FeaturePicture } from "./feature-picture.tsx";
import { LABELS } from "./features.tsx";
import { Chip, Filters, Group } from "./filters.tsx";

const MAX_MUSTS = 5;
const MAX_WANTS = 10;

type Props = {
  musts: Feature[];
  wants: Feature[];
  criteria: PartialCriteria;
  choices: Choices;
  change: (change: PartialCriteria) => void;
};

/** The ranking, for the person to correct. Musts come first, because they matter most. */
export function YourList({ musts, wants, criteria, choices, change }: Props) {
  const [more, setMore] = useState(!musts.length && !wants.length);
  const list = [...musts, ...wants];

  function move(from: number, to: number) {
    const next = [...wants];
    next.splice(to, 0, ...next.splice(from, 1));
    change({ wants: next });
  }
  const toggleMust = (f: Feature) => change(musts.includes(f)
    ? { musts: musts.filter((m) => m !== f), wants: [f, ...wants] }
    : { musts: [...musts, f], wants: wants.filter((w) => w !== f) });
  const toggle = (f: Feature) => change(list.includes(f)
    ? { musts: musts.filter((m) => m !== f), wants: wants.filter((w) => w !== f) }
    : { wants: [...wants, f].slice(0, MAX_WANTS) });

  return (
    <>
      <ol className="list">
        {list.map((f, i) => {
          const must = i < musts.length;
          const at = i - musts.length;
          return (
            <li key={f}>
              <span className="numbered"><FeaturePicture feature={f} /><b>{i + 1}</b></span>
              <span className="name">{LABELS[f]}</span>
              <button className="chip" aria-pressed={must} aria-label={`${LABELS[f]} is a must`}
                disabled={!must && musts.length >= MAX_MUSTS} onClick={() => toggleMust(f)}>Must</button>
              <button className="icon" aria-label={`Move ${LABELS[f]} up`} disabled={must || at === 0}
                onClick={() => move(at, at - 1)}><ChevronUp size={20} /></button>
              <button className="icon" aria-label={`Move ${LABELS[f]} down`} disabled={must || at === wants.length - 1}
                onClick={() => move(at, at + 1)}><ChevronDown size={20} /></button>
            </li>
          );
        })}
      </ol>
      <button aria-expanded={more} onClick={() => setMore(!more)}>{more ? "Done" : "Add or change"}</button>
      {more && (
        <div className="filters">
          <Group name="Features">
            {[...new Set([...list, ...choices.features])].map((f) => (
              <Chip key={f} on={list.includes(f)} tap={() => toggle(f)}>{LABELS[f]}</Chip>
            ))}
          </Group>
          <Filters criteria={criteria} choices={choices} change={change} rooms />
        </div>
      )}
    </>
  );
}
