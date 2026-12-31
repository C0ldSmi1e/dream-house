import type { ReactNode } from "react";
import type { Feature } from "../core/types.ts";

const DARK = "#4a4f57";
const DOOR = "#a63d2f";

const Sky = ({ fill = "#cfe6f1" }) => <rect width="240" height="160" fill={fill} />;
const Grass = ({ y = 118, fill = "#8fb573" }) => <path d={`M0 ${y}Q120 ${y - 8} 240 ${y}V160H0Z`} fill={fill} />;
const Tree = ({ x, y = 125, r = 24, fill = "#5f8f58" }: { x: number; y?: number; r?: number; fill?: string }) => (
  <g>
    <rect x={x - 3} y={y - r} width="6" height={r} fill="#6d5442" />
    <circle cx={x} cy={y - r * 1.7} r={r} fill={fill} />
    <circle cx={x + r * 0.6} cy={y - r * 1.2} r={r * 0.7} fill={fill} />
  </g>
);
const Pane = ({ x, y, w = 24, h = 24 }: { x: number; y: number; w?: number; h?: number }) => (
  <g>
    <rect x={x} y={y} width={w} height={h} fill="#9cc3d2" stroke="#fffdf6" strokeWidth="3" />
    <path d={`M${x + w / 2} ${y}v${h}`} stroke="#fffdf6" strokeWidth="2" />
  </g>
);
const Shop = ({ name, fill }: { name: string; fill: string }) => (
  <>
    <Sky /><rect y="126" width="240" height="34" fill="#d8d0c2" /><Tree x={24} y={130} r={18} /><Tree x={218} y={130} r={16} />
    <rect x="54" y="46" width="132" height="82" fill="#efe4cf" /><rect x="50" y="42" width="140" height="7" fill="#aea28d" />
    <rect x="80" y="53" width="80" height="17" rx="2" fill={fill} />
    <text x="120" y="65.5" fontSize="11" fontWeight="700" textAnchor="middle" fill="#fff">{name}</text>
    {Array.from({ length: 12 }, (_, i) => (
      <path key={i} d={`M${60 + i * 10} 74h10v9a5 4 0 0 1-10 0Z`} fill={i % 2 ? fill : "#fffdf6"} />
    ))}
    <Pane x={64} y={92} w={40} h={26} /><Pane x={136} y={92} w={40} h={26} />
    <rect x="111" y="90" width="18" height="38" fill={fill} />
  </>
);

/** One simple drawing per feature. They show the idea, never a listed home. */
const DRAWINGS: Record<Feature, ReactNode> = {
  enclosed_porch: <>
    <Sky fill="#fbe6cb" /><Grass y={132} /><rect x="24" y="34" width="192" height="100" fill="#6f93a8" />
    <path d="M10 38L34 10H206L230 38Z" fill={DARK} />
    <rect x="34" y="56" width="172" height="78" fill="#fffdf6" />
    {[42, 72, 144, 174].map((x) => <rect key={x} x={x} y="64" width="25" height="44" fill="#a9cbd8" />)}
    <rect x="103" y="64" width="34" height="70" fill={DOOR} /><rect x="109" y="70" width="22" height="30" fill="#a9cbd8" />
    <path d="M94 134h52l6 12H88Z" fill="#b9ab98" />
  </>,
  garage: <>
    <Sky /><Grass /><Tree x={218} /><rect x="35" y="60" width="150" height="66" fill="#dfe3e4" />
    <path d="M25 63L110 22L195 63Z" fill={DARK} /><rect x="52" y="75" width="116" height="51" fill="#f8f6ef" />
    <path d="M52 88H168M52 101H168M52 114H168" stroke="#c0bfb9" />
    {[56, 85, 113, 142].map((x) => <rect key={x} x={x} y="78" width="23" height="8" fill="#5d7f92" />)}
    <path d="M48 126H172L200 160H20Z" fill="#cfcac0" />
    <path d="M76 154q0-12 14-13l8-10h32l9 10q14 1 14 13Z" fill="#2f6f7a" /><path d="M100 140l6-6h19l6 6Z" fill="#cfe3ea" />
    <circle cx="93" cy="154" r="6" fill="#2a2f33" /><circle cx="136" cy="154" r="6" fill="#2a2f33" />
  </>,
  basement: <>
    <Sky /><rect y="60" width="240" height="100" fill="#8a6a4e" /><rect y="56" width="240" height="7" fill="#8fb573" />
    <rect x="55" y="16" width="130" height="43" fill="#e4dccb" /><path d="M45 18L75 0H165L195 18Z" fill="#59483d" />
    <Pane x={72} y={26} w={22} h={17} /><Pane x={146} y={26} w={22} h={17} /><rect x="112" y="26" width="16" height="33" fill={DOOR} />
    <rect x="55" y="63" width="130" height="76" fill="#d9d4c8" /><rect x="60" y="63" width="120" height="70" fill="#f1ece0" />
    <rect x="60" y="128" width="120" height="5" fill="#a87b54" />
    <path d="M64 63h10l35 65H97Z" fill="#b98255" /><rect x="122" y="102" width="48" height="10" rx="3" fill="#6fa3a3" />
    <rect x="125" y="110" width="42" height="18" fill="#5d8f8f" /><rect x="134" y="74" width="28" height="17" fill="#2a2f33" />
  </>,
  fireplace: <>
    <rect width="240" height="160" fill="#e9dfcf" /><rect y="130" width="240" height="30" fill="#a87b54" />
    <rect x="75" width="90" height="131" fill="#a9543f" />
    <path d={Array.from({ length: 13 }, (_, i) => `M75 ${i * 10 + 5}h90`).join("")} stroke="#be7e6f" opacity=".5" />
    <rect x="65" y="56" width="110" height="8" fill="#6d4a33" /><rect x="93" y="82" width="54" height="49" fill="#2a2320" />
    <path d="M103 129C98 113 111 111 112 95C122 103 119 110 125 107C131 113 139 118 134 129Z" fill="#e8852e" />
    <path d="M111 129C109 119 117 117 118 107C125 114 128 120 125 129Z" fill="#f7cf5a" />
    <rect x="106" y="30" width="28" height="26" fill="#8fb573" stroke="#fffdf6" strokeWidth="3" />
    <rect x="10" y="98" width="48" height="24" rx="4" fill="#5d8f8f" /><rect x="4" y="107" width="60" height="23" rx="4" fill="#6fa3a3" />
    <ellipse cx="120" cy="148" rx="70" ry="7" fill="#c96a7e" /><rect x="196" y="60" width="30" height="71" fill="#8a5f3d" />
    <path d="M200 66h22v14h-22ZM200 88h22v14h-22ZM200 110h22v14h-22Z" fill="#d9c3a3" />
  </>,
  central_air: <>
    <rect width="240" height="160" fill="#dfe3e4" />
    <path d={Array.from({ length: 11 }, (_, i) => `M0 ${i * 11 + 6}h240`).join("")} stroke="#c4c7c8" /><Grass y={122} />
    <rect x="65" y="54" width="110" height="76" rx="6" fill="#f7f9f9" stroke="#b9c0c2" strokeWidth="2" />
    <circle cx="120" cy="92" r="29" fill="#3a4348" />
    {[0, 72, 144, 216, 288].map((a) => <ellipse key={a} cx="120" cy="80" rx="6" ry="12" fill="#cfd8db" transform={`rotate(${a} 120 92)`} />)}
    <rect x="58" y="129" width="124" height="8" fill="#b9b2a4" />
    <path d="M35 20v26M24 26.500l22 13M24 39.500l22-13M205 20v26M194 26.500l22 13M194 39.500l22-13" stroke="#3fa3c4" strokeWidth="4" strokeLinecap="round" />
  </>,
  big_yard: <>
    <Sky /><Grass y={82} /><path d="M0 74H240M0 84H240" stroke="#efeadd" strokeWidth="3" />
    <path d={Array.from({ length: 24 }, (_, i) => `M${i * 10 + 5} 68v22`).join("")} stroke="#fffdf6" strokeWidth="4" />
    <path d="M0 108Q90 98 240 104V160H0Z" fill="#9dc07e" /><Tree x={38} y={112} r={32} /><Tree x={212} y={92} r={18} fill="#6f9a56" />
    <path d="M152 133V98H204V133" fill="none" stroke="#8a5a3a" strokeWidth="4" />
    <path d="M168 98v24M188 98v24" stroke="#59483d" /><rect x="164" y="121" width="28" height="4" fill="#d08a2e" />
    <circle cx="104" cy="138" r="6" fill="#d5573b" />
  </>,
  older_home: <>
    <Sky fill="#fbe6cb" /><Grass /><Tree x={24} y={130} r={28} /><Tree x={218} y={130} r={26} />
    <rect x="148" y="18" width="12" height="30" fill="#a65a48" /><rect x="65" y="66" width="110" height="62" fill="#d8c48f" />
    <path d="M56 68L120 28L184 68Z" fill="#6d4a40" /><Pane x={110} y={44} w={20} h={18} /><Pane x={78} y={84} /><Pane x={138} y={84} />
    <rect x="110" y="88" width="20" height="40" fill="#7a3b32" /><rect x="56" y="70" width="128" height="6" fill="#fffdf6" />
    <path d="M61 76V128M105 76V128M135 76V128M179 76V128" stroke="#fffdf6" strokeWidth="4" /><rect x="56" y="126" width="128" height="5" fill="#b9ab98" />
  </>,
  newer_home: <>
    <Sky /><Grass /><rect x="44" y="62" width="100" height="64" fill="#f1efe9" /><rect x="114" y="36" width="88" height="90" fill="#4d545c" />
    <path d="M39 57h106v5H39ZM109 31h98v6h-98Z" fill="#2f353b" />
    <rect x="54" y="72" width="50" height="34" fill="#a9cbd8" /><rect x="125" y="46" width="66" height="28" fill="#a9cbd8" />
    <path d="M79 72v34M158 46v28" stroke="#2f353b" strokeWidth="2" />
    <rect x="152" y="86" width="18" height="40" fill="#c98a3b" /><rect x="122" y="88" width="22" height="38" fill="#a9cbd8" />
  </>,
  single_story: <>
    <Sky /><Grass /><rect x="30" y="80" width="180" height="46" fill="#8fb0bd" /><path d="M17 82L52 50H188L223 82Z" fill={DARK} />
    <Pane x={45} y={91} w={31} h={20} /><Pane x={90} y={91} w={31} h={20} /><Pane x={166} y={91} w={31} h={20} />
    <rect x="134" y="89" width="18" height="37" fill={DOOR} />
  </>,
  no_hoa: <>
    <rect width="240" height="160" fill="#e2ecec" /><rect x="66" y="14" width="108" height="132" rx="6" fill="#fffdf6" />
    <text x="120" y="56" fontSize="24" fontWeight="700" textAnchor="middle" fill="#3d4242">HOA</text>
    <path d="M82 74h76M82 88h60M82 102h76" stroke="#cfd8d8" strokeWidth="5" strokeLinecap="round" />
    <circle cx="120" cy="80" r="50" fill="none" stroke="#d5573b" strokeWidth="8" /><path d="M85 115L155 45" stroke="#d5573b" strokeWidth="8" />
  </>,
  near_park: <>
    <Sky /><Grass y={98} /><path d="M100 160C95 138 150 130 135 112C128 103 150 102 165 100H173C156 106 148 107 154 116C168 135 135 145 148 160Z" fill="#e4dccb" />
    <Tree x={36} y={118} r={32} /><Tree x={206} y={114} r={26} fill="#6f9a56" /><Tree x={162} y={98} r={14} />
    <path d="M50 118h48M50 127h48M54 116v22M94 116v22" stroke="#8a5a3a" strokeWidth="4" />
    <path d="M200 118L182 148M200 118L218 148" stroke="#a63d2f" strokeWidth="3" /><path d="M200 120q14 6 26 28" fill="none" stroke="#e6bf62" strokeWidth="6" />
  </>,
  near_train: <>
    <Sky /><Grass y={104} /><Tree x={28} y={106} r={18} /><Tree x={214} y={106} r={20} />
    <path d="M100 128L70 160H170L140 128Z" fill="#b9ab98" /><path d="M108 128L92 160M132 128L148 160" stroke="#59636a" strokeWidth="3" />
    <rect x="84" y="28" width="72" height="104" rx="12" fill="#2f6f7a" /><rect x="93" y="46" width="54" height="36" rx="4" fill="#cfe3ea" />
    <path d="M120 46v36" stroke="#2f6f7a" strokeWidth="3" /><rect x="104" y="34" width="32" height="7" rx="2" fill="#f7d98a" />
    <circle cx="99" cy="102" r="6" fill="#fff4c9" /><circle cx="141" cy="102" r="6" fill="#fff4c9" /><rect x="84" y="118" width="72" height="8" fill="#e6bf62" />
  </>,
  near_cafe: <Shop name="COFFEE" fill="#6b4c3a" />,
  near_grocery: <Shop name="GROCERY" fill="#4f7f52" />,
  quiet_street: <>
    <Sky fill="#4b5c80" /><circle cx="186" cy="34" r="13" fill="#f6edcf" />
    {[[30, 20], [66, 40], [100, 16], [140, 30], [222, 20]].map(([x, y]) => <circle key={x} cx={x} cy={y} r="1.5" fill="#fff" />)}
    <Grass y={112} fill="#3c5a4a" /><rect x="85" y="90" width="66" height="38" fill="#8893a3" /><path d="M77 92L118 66L159 92Z" fill="#2f3645" />
    <rect x="96" y="99" width="15" height="15" fill="#f7d98a" /><rect x="124" y="99" width="15" height="29" fill="#4a3b3b" />
    <Tree x={38} y={134} r={27} fill="#2f4d42" /><Tree x={204} y={134} r={29} fill="#35564a" />
  </>,
  low_flood_risk: <>
    <Sky /><path d="M0 160V115C60 110 85 60 145 60S220 105 240 113V160Z" fill="#8fb573" />
    <rect x="119" y="34" width="52" height="34" fill="#e6d3a3" /><path d="M112 37L145 15L178 37Z" fill="#6d4a40" />
    <Pane x={126} y={43} w={15} h={14} /><rect x="151" y="44" width="12" height="24" fill={DOOR} /><Tree x={198} y={90} r={15} />
    <path d="M0 131Q60 122 120 131T240 134V160H0Z" fill="#3fa3c4" />
    <path d="M20 144q7-4 14 0t14 0M85 147q7-4 14 0t14 0M155 143q7-4 14 0t14 0" fill="none" stroke="#bfe6f1" strokeWidth="2" />
  </>,
};

export function FeaturePicture({ feature }: { feature: Feature }) {
  return <svg className="picture" viewBox="0 0 240 160" preserveAspectRatio="xMidYMid slice" aria-hidden>{DRAWINGS[feature]}</svg>;
}
