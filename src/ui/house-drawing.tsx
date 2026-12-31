import type { HomeSummary } from "../core/types.ts";

const WALLS = ["#e8b04a", "#6fa3a8", "#c8745a", "#8fa86b", "#d9c7a3", "#7f8fb5"];

/** Draws what we know about a home. For made-up homes, which have no photos. */
export function HouseDrawing({ home }: { home: HomeSummary }) {
  const has = (f: HomeSummary["has"][number]) => home.has.includes(f);
  const wall = WALLS[Number(home.id.replace(/\D/g, "")) % WALLS.length];
  const top = has("single_story") ? 105 : 70;
  const flat = has("newer_home");
  const window = (x: number, y: number) => (
    <rect key={`${x} ${y}`} x={x} y={y} width="18" height="18" fill="#dff1f6" stroke="#fff" strokeWidth="3" />
  );
  return (
    <svg className="photo wide" viewBox="0 0 280 180" preserveAspectRatio="xMidYMax slice" role="img" aria-label={`Drawing of ${home.address}`}>
      <rect width="280" height="180" fill="#cfe6ee" />
      <rect y="150" width="280" height="30" fill={has("big_yard") ? "#79a65a" : "#a9b8a0"} />
      {has("near_park") && <circle cx="262" cy="118" r="26" fill="#5f8f52" />}
      {has("big_yard") && [22, 48].map((x) => (
        <g key={x}><rect x={x - 3} y="125" width="6" height="28" fill="#80603f" /><circle cx={x} cy="116" r="19" fill="#4f8248" /></g>
      ))}
      {has("fireplace") && <rect x="168" y={top - 42} width="14" height="42" fill="#8d5442" />}
      <rect x="90" y={top} width="110" height={152 - top} fill={wall} />
      {flat
        ? <rect x="82" y={top - 9} width="126" height="10" fill="#3f4a50" />
        : <path d={`M80 ${top}L145 ${top - 42}L210 ${top}Z`} fill="#5b4a46" />}
      {(top === 70 ? [82, 114] : [114]).flatMap((y) => [100, 172].map((x) => window(x, y)))}
      <rect x="135" y="118" width="20" height="34" fill="#5b3a2e" />
      {has("enclosed_porch") && <path d="M88 110H202V116H88ZM92 116V152M126 116V152M164 116V152M198 116V152" fill="#fff" stroke="#fff" strokeWidth="4" />}
      {has("garage") && <><rect x="200" y="112" width="50" height="40" fill={wall} /><path d="M206 122h38v30h-38zM206 132h38M206 142h38" fill="#f4f4f1" stroke="#b9bcb8" /></>}
      {has("basement") && <rect x="100" y="146" width="22" height="7" fill="#33464e" />}
    </svg>
  );
}
