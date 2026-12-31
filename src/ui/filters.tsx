import { useEffect, useState } from "react";
import type { Choices, PartialCriteria } from "../core/types.ts";
import { bedRange, money } from "./format.ts";

type Props = {
  criteria: PartialCriteria;
  choices: Choices | undefined;
  change: (change: PartialCriteria) => void;
  /** Beds and baths too */
  rooms?: boolean;
};

export function Filters({ criteria: c, choices, change, rooms }: Props) {
  const beds = c.bedsMax === undefined ? c.bedsMin || 0 : undefined;
  // A place they named in the chat shows too, even while its homes load.
  const places = [...new Set([...(c.places ?? []), ...(choices?.places ?? [])])];
  return (
    <>
      <Group name="Rent or buy">
        <Chip on={c.deal === "rent"} tap={() => change({ deal: "rent", priceMin: undefined, priceMax: undefined })}>Rent</Chip>
        <Chip on={c.deal === "buy"} tap={() => change({ deal: "buy", priceMin: undefined, priceMax: undefined })}>Buy</Chip>
      </Group>
      <Group name="Place">
        <Chip on={!c.places?.length} tap={() => change({ places: undefined })}>Anywhere</Chip>
        {places.map((p) => (
          <Chip key={p} on={!!c.places?.includes(p)} tap={() => change({ places: [p] })}>{p}</Chip>
        ))}
      </Group>
      {choices?.price && (
        <Budget key={c.deal} range={choices.price} value={c.priceMax} change={(priceMax) => change({ priceMax })} />
      )}
      {rooms && (
        <>
          <Group name="Beds">
            {beds === undefined && <Chip on tap={() => change({ bedsMin: undefined, bedsMax: undefined })}>{bedRange(c)}</Chip>}
            {[0, 1, 2, 3, 4].map((n) => (
              <Chip key={n} on={beds === n} tap={() => change({ bedsMin: n || undefined, bedsMax: undefined })}>{n ? `${n}+` : "Any"}</Chip>
            ))}
          </Group>
          <Group name="Baths">
            {[0, 1, 2, 3, 4].map((n) => (
              <Chip key={n} on={(c.bathsMin || 0) === n} tap={() => change({ bathsMin: n || undefined })}>{n ? `${n}+` : "Any"}</Chip>
            ))}
          </Group>
        </>
      )}
    </>
  );
}

export function Group({ name, children }: { name: string; children: React.ReactNode }) {
  return <div role="group" aria-label={name} className="group"><h3>{name}</h3><div className="row">{children}</div></div>;
}

export function Chip({ on, tap, children }: { on: boolean; tap: () => void; children: React.ReactNode }) {
  return <button className="chip" aria-pressed={on} onClick={tap}>{children}</button>;
}

const STEPS = 25;

/** The right end means any price. */
function Budget({ range, value, change }: { range: { min: number; max: number }; value?: number; change: (max?: number) => void }) {
  const size = [50, 100, 250, 500, 1000].map((n) => n * (range.max > 20_000 ? 100 : 1))
    .find((n) => (range.max - range.min) / n <= STEPS) ?? 250_000;
  const min = Math.max(size, Math.floor(range.min / size) * size);
  const any = Math.max(min, Math.ceil(range.max / size) * size) + size;
  const [at, setAt] = useState(value ?? any);
  useEffect(() => setAt(value ?? any), [value, any]);
  const text = at >= any ? "Any" : `Up to ${money(at)}`;
  // Search once they let go, not on every step.
  const done = () => { if (at !== (value ?? any)) change(at >= any ? undefined : at); };
  return (
    <label className="group budget">
      <span><b>Budget</b> <output>{text}</output></span>
      <input
        type="range" min={min} max={any} step={size} value={at} aria-valuetext={text}
        onChange={(e) => setAt(Number(e.target.value))} onPointerUp={done} onKeyUp={done} onBlur={done}
      />
    </label>
  );
}
