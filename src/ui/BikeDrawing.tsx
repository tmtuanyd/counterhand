import type { ReactNode } from "react";

interface Shape {
  frame: string;
  rear: readonly [x: number, y: number, r: number];
  front: readonly [x: number, y: number, r: number];
  /** Tubes in the colour of the bike. */
  tubes: string;
  /** Saddle, bars, forks and racks. */
  parts: string;
  tyre?: number;
  extra?: ReactNode;
}

/** The shop has no photos, so its bikes are drawn: side view, 240 by 150, wheels on the line at 132. */
const SHAPES: Record<string, Shape> = {
  HARBOUR: {
    frame: "#1f7a8c",
    rear: [58, 96, 34],
    front: [184, 96, 34],
    tubes: "M58 96 100 56M58 96h56M114 98 97 48M100 56l62-6M114 98l52-36M160 42l7 24",
    parts: "M167 66l17 30M84 42h24M97 48l-2-6M160 42l-3-9h-14M26 82a34 34 0 0 1 40-19M152 82a34 34 0 0 1 58-6M34 58h50M44 58l14 38",
    extra: <path d="M163 45h11l5 5-5 5h-9z" fill="#f2b84b" />,
  },
  "HARBOUR-LOW": {
    frame: "#c2553f",
    rear: [58, 96, 34],
    front: [184, 96, 34],
    tubes: "M58 96 102 66M58 96h56M114 98 97 48M112 90c22 0 40-10 54-32M159 38l8 28",
    parts: "M167 66l17 30M84 42h24M97 48l-2-6M159 38l-3-9-15 3M26 82a34 34 0 0 1 40-19M152 82a34 34 0 0 1 58-6M34 58h50M44 58l14 38",
    extra: <path d="M168 38h28l-4 19h-20zM170 47h24M163 48h8" stroke="currentColor" strokeWidth="3" />,
  },
  FERRY: {
    frame: "#d99a1c",
    rear: [66, 110, 22],
    front: [180, 110, 22],
    tubes: "M66 110h48M114 110l-8-30M66 110l42-26M108 84l54 2M114 110l50-22M162 80l5 14",
    parts: "M167 94l13 16M106 80 97 40M84 37h25M162 80l-7-48h-15",
    extra: <circle cx="136" cy="85" r="5" fill="var(--raised)" stroke="currentColor" strokeWidth="3" />,
  },
  BREEZE: {
    frame: "#5a6fc0",
    rear: [58, 96, 34],
    front: [184, 96, 34],
    tubes: "M58 96 99 50M58 96h55M113 98 96 42M99 50l64-4M113 98l53-40M161 40l6 22",
    parts: "M167 62l17 34M83 36h25M96 42l-2-6M161 40l-2-6 12-3",
    tyre: 4,
  },
  JETTY: {
    frame: "#2d6a4a",
    rear: [54, 106, 26],
    front: [196, 101, 31],
    tubes: "M54 106h72M126 106l-16-52M112 62l62-2M126 106l52-36M173 50l7 24M54 106l58-34",
    parts: "M180 74l16 27M97 46h25M110 54l-2-8M173 50l-3-13h-16M20 72h84M30 72V48h62v24M61 48v24M36 72l18 34",
    extra: <path d="M24 78h34v22H34a10 10 0 0 1-10-10z" fill="#e7b04a" />,
  },
  DUNE: {
    frame: "#a4552a",
    rear: [58, 95, 35],
    front: [190, 95, 35],
    tubes: "M58 95l50-9M58 95l44-31M108 98l-4-34M104 64l58-16M110 98l54-38M158 40l9 24",
    parts: "M167 64l23 31M173 62l23 31M86 48h24M104 64l-5-16M158 40l-2-6h-13",
    tyre: 9,
    extra: <path d="M104 66l28 6" stroke="#f2b84b" strokeWidth="6" strokeLinecap="round" />,
  },
};

export function BikeDrawing({ sku, className = "" }: { sku: string; className?: string }) {
  const shape = SHAPES[sku];
  if (!shape) return null;
  const { frame, rear, front, tubes, parts, tyre = 6, extra } = shape;
  const crank = tubes.includes("126 106") ? [126, 106] : sku === "FERRY" ? [114, 110] : [114, 98];
  return (
    <svg viewBox="0 0 240 150" aria-hidden className={`text-ink ${className}`} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 134h224" stroke="var(--line)" strokeWidth="2" />
      {[rear, front].map(([x, y, r]) => (
        <g key={x} stroke="currentColor">
          <circle cx={x} cy={y} r={r} strokeWidth={tyre} />
          <circle cx={x} cy={y} r={r - tyre} strokeWidth="1" opacity="0.45" />
          <path d={spokes(x, y, r - tyre)} strokeWidth="0.8" opacity="0.35" />
          <circle cx={x} cy={y} r="4" fill="currentColor" stroke="none" />
        </g>
      ))}
      <path d={parts} stroke="currentColor" strokeWidth="4" />
      <path d={tubes} stroke={frame} strokeWidth="7" />
      {extra}
      <circle cx={crank[0]} cy={crank[1]} r="9" fill="currentColor" />
      <circle cx={crank[0]} cy={crank[1]} r="3.5" fill={frame} />
      <path d={`M${crank[0]} ${crank[1]}l9 15m-5 0h10`} stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

function spokes(x: number, y: number, r: number): string {
  return Array.from({ length: 6 }, (_, index) => {
    const angle = (index * Math.PI) / 6;
    const [dx, dy] = [Math.cos(angle) * r, Math.sin(angle) * r].map((part) => Number(part.toFixed(1)));
    return `M${x - (dx ?? 0)} ${y - (dy ?? 0)}l${2 * (dx ?? 0)} ${2 * (dy ?? 0)}`;
  }).join("");
}
