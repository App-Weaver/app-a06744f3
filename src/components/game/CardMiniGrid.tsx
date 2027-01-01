"use client";

import type { CardDefinition, StepDirection } from "@/lib/game/types";

interface CardMiniGridProps {
  card: CardDefinition;
  flipped?: boolean;
  compact?: boolean;
}

const STEP_VEC: Record<StepDirection, [number, number]> = {
  F: [0, -1], // SVG y goes down, so forward is -y
  B: [0, 1],
  L: [-1, 0],
  R: [1, 0],
  FL: [-1, -1],
  FR: [1, -1],
};

function mirrorStep(s: StepDirection): StepDirection {
  if (s === "L") return "R";
  if (s === "R") return "L";
  if (s === "FL") return "FR";
  if (s === "FR") return "FL";
  return s;
}

const TIER_STROKE: Record<CardDefinition["tier"], string> = {
  distance: "#DC2626",
  fairway: "#D97706",
  midrange: "#2563EB",
  putter: "#059669",
  effect: "#7C3AED",
};

export function CardMiniGrid({ card, flipped = false, compact = false }: CardMiniGridProps) {
  const strokeColor = TIER_STROKE[card.tier];
  const sizeClass = compact ? "h-12 w-12" : "h-14 w-14";

  // Effect Cards: clean symbolic icon on a subtle grid
  if (card.tier === "effect") {
    return (
      <svg
        viewBox="0 0 64 64"
        className={`${sizeClass} shrink-0 rounded-lg bg-purple-50/90 ring-1 ring-purple-200/80`}
        aria-hidden="true"
      >
        <defs>
          <pattern id={`ef-grid-${card.defId}`} width="16" height="16" patternUnits="userSpaceOnUse">
            <path d="M 16 0 L 0 0 0 16" fill="none" stroke="#DDD6FE" strokeWidth="0.75" />
          </pattern>
        </defs>
        <rect width="64" height="64" fill={`url(#ef-grid-${card.defId})`} rx="8" />
        {card.effectKind === "sky_shot" && (
          <g stroke={strokeColor} strokeWidth="2.8" fill="none" strokeLinecap="round">
            <path d="M12 46 Q32 8 52 46" />
            <path d="M26 48 L32 34 L38 48 Z" fill="#A7F3D0" stroke="#059669" strokeWidth="2" />
            <circle cx="52" cy="46" r="3.5" fill={strokeColor} />
          </g>
        )}
        {card.effectKind === "run_up" && (
          <g stroke={strokeColor} strokeWidth="3" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M32 52 L32 14" />
            <path d="M22 24 L32 14 L42 24" />
            <path d="M24 38 L32 30 L40 38" strokeOpacity="0.55" />
          </g>
        )}
        {card.effectKind === "skip_shot" && (
          <g stroke={strokeColor} strokeWidth="2.8" fill="none" strokeLinecap="round">
            <path d="M10 42 L30 42 Q40 22 52 38" />
            <circle cx="30" cy="42" r="3" fill="#FFFFFF" />
            <circle cx="52" cy="38" r="3.5" fill={strokeColor} />
          </g>
        )}
        {card.effectKind === "tailwind" && (
          <g stroke={strokeColor} strokeWidth="2.8" fill="none" strokeLinecap="round">
            <path d="M12 24 Q28 24 38 18 Q46 14 48 22" />
            <path d="M10 35 L46 35 Q54 35 52 28" />
            <path d="M16 46 L40 46 Q46 46 44 52" />
          </g>
        )}
        {card.effectKind === "clean_mulligan" && (
          <g stroke={strokeColor} strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M46 24 A16 16 0 1 0 48 36" />
            <path d="M46 14 L46 24 L36 24" />
          </g>
        )}
        {card.effectKind === "flip_card" && (
          <g stroke={strokeColor} strokeWidth="2.8" fill="none" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 24 L50 24" />
            <path d="M42 16 L50 24 L42 32" />
            <path d="M50 42 L14 42" />
            <path d="M22 34 L14 42 L22 50" />
          </g>
        )}
      </svg>
    );
  }

  // Omni Putters: 4-way arrow grid with stop dots
  if (
    card.putterStyle === "omni_1" ||
    card.putterStyle === "omni_2" ||
    card.putterStyle === "omni_3"
  ) {
    const range = card.putterStyle === "omni_1" ? 1 : card.putterStyle === "omni_2" ? 2 : 3;
    const stepPx = range === 3 ? 8.5 : 10.5;
    const cx = 32;
    const cy = 32;
    const dots: Array<[number, number]> = [];
    for (let d = 1; d <= range; d++) {
      dots.push([cx, cy - d * stepPx]);
      dots.push([cx, cy + d * stepPx]);
      dots.push([cx - d * stepPx, cy]);
      dots.push([cx + d * stepPx, cy]);
    }
    return (
      <svg
        viewBox="0 0 64 64"
        className={`${sizeClass} shrink-0 rounded-lg bg-emerald-50/90 ring-1 ring-emerald-200/80`}
        aria-hidden="true"
      >
        <line
          x1={cx}
          y1={cy - range * stepPx}
          x2={cx}
          y2={cy + range * stepPx}
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <line
          x1={cx - range * stepPx}
          y1={cy}
          x2={cx + range * stepPx}
          y2={cy}
          stroke={strokeColor}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        {dots.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r="2.7" fill="#FFFFFF" stroke={strokeColor} strokeWidth="2" />
        ))}
        <circle cx={cx} cy={cy} r="3.5" fill={strokeColor} />
      </svg>
    );
  }

  // Curving Putters or Standard Throw Cards: plot normalized path on mini-grid
  let steps: StepDirection[] = card.steps ?? [];
  if (card.putterStyle === "curve_left") steps = ["F", "F", "L"];
  if (card.putterStyle === "curve_right") steps = ["F", "F", "R"];
  if (flipped) steps = steps.map(mirrorStep);

  const pts: Array<[number, number]> = [[0, 0]];
  let x = 0;
  let y = 0;
  for (const s of steps) {
    const [dx, dy] = STEP_VEC[s];
    x += dx;
    y += dy;
    pts.push([x, y]);
  }

  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const minX = Math.min(...xs);
  const maxX = Math.max(...xs);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);

  const spanX = Math.max(2, maxX - minX);
  const spanY = Math.max(2, maxY - minY);
  const pad = 11;
  const avail = 64 - pad * 2;
  const scale = Math.min(avail / spanX, avail / spanY, 13);

  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;

  const toSvg = ([px, py]: [number, number]): [number, number] => [
    32 + (px - midX) * scale,
    32 + (py - midY) * scale,
  ];

  const svgPts = pts.map(toSvg);
  const polyline = svgPts.map(([sx, sy]) => `${sx.toFixed(1)},${sy.toFixed(1)}`).join(" ");
  const isCurvingPutter =
    card.putterStyle === "curve_left" || card.putterStyle === "curve_right";

  const bgClass =
    card.tier === "distance"
      ? "bg-red-50/90 ring-red-200/80"
      : card.tier === "fairway"
        ? "bg-amber-50/90 ring-amber-200/80"
        : card.tier === "midrange"
          ? "bg-blue-50/90 ring-blue-200/80"
          : "bg-emerald-50/90 ring-emerald-200/80";

  return (
    <svg
      viewBox="0 0 64 64"
      className={`${sizeClass} shrink-0 rounded-lg ring-1 ${bgClass}`}
      aria-hidden="true"
    >
      <defs>
        <pattern
          id={`grid-${card.defId}-${flipped ? "f" : "n"}`}
          width="10.66"
          height="10.66"
          patternUnits="userSpaceOnUse"
        >
          <path d="M 10.66 0 L 0 0 0 10.66" fill="none" stroke="#94A3B8" strokeOpacity="0.22" strokeWidth="0.7" />
        </pattern>
      </defs>
      <rect width="64" height="64" fill={`url(#grid-${card.defId}-${flipped ? "f" : "n"})`} rx="8" />
      <polyline
        points={polyline}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {svgPts.slice(1, -1).map(([sx, sy], idx) => (
        <circle
          key={idx}
          cx={sx}
          cy={sy}
          r={isCurvingPutter ? 2.8 : 1.7}
          fill={isCurvingPutter ? "#FFFFFF" : strokeColor}
          stroke={strokeColor}
          strokeWidth={isCurvingPutter ? 1.8 : 0}
        />
      ))}
      {/* Start dot */}
      <circle
        cx={svgPts[0][0]}
        cy={svgPts[0][1]}
        r="3.1"
        fill="#FFFFFF"
        stroke={strokeColor}
        strokeWidth="2.2"
      />
      {/* End landing target */}
      <circle
        cx={svgPts[svgPts.length - 1][0]}
        cy={svgPts[svgPts.length - 1][1]}
        r="3.8"
        fill={strokeColor}
      />
    </svg>
  );
}
