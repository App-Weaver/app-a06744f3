"use client";

import type { CardDefinition } from "@/lib/game/types";
import { CardMiniGrid } from "./CardMiniGrid";

interface PlayingCardProps {
  card: CardDefinition;
  selected?: boolean;
  discardMarked?: boolean;
  freshDraw?: boolean;
  disabled?: boolean;
  flippedPreview?: boolean;
  hintPulse?: boolean;
  onClick: () => void;
}

const TIER_META: Record<
  CardDefinition["tier"],
  {
    label: string;
    bar: string;
    badge: string;
    ring: string;
    selectedBg: string;
  }
> = {
  distance: {
    label: "Driver",
    bar: "bg-red-600",
    badge: "bg-red-100 text-red-800",
    ring: "ring-red-500",
    selectedBg: "bg-red-50/70",
  },
  fairway: {
    label: "Fairway",
    bar: "bg-amber-500",
    badge: "bg-amber-100 text-amber-900",
    ring: "ring-amber-500",
    selectedBg: "bg-amber-50/70",
  },
  midrange: {
    label: "Mid",
    bar: "bg-blue-600",
    badge: "bg-blue-100 text-blue-800",
    ring: "ring-blue-500",
    selectedBg: "bg-blue-50/70",
  },
  putter: {
    label: "Putter",
    bar: "bg-emerald-600",
    badge: "bg-emerald-100 text-emerald-800",
    ring: "ring-emerald-500",
    selectedBg: "bg-emerald-50/70",
  },
  effect: {
    label: "Effect",
    bar: "bg-purple-600",
    badge: "bg-purple-100 text-purple-800",
    ring: "ring-purple-500",
    selectedBg: "bg-purple-50/70",
  },
};

export function PlayingCard({
  card,
  selected = false,
  discardMarked = false,
  freshDraw = false,
  disabled = false,
  flippedPreview = false,
  hintPulse = false,
  onClick,
}: PlayingCardProps) {
  const meta = TIER_META[card.tier];

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={[
        "group relative flex w-[132px] shrink-0 snap-start flex-col overflow-hidden rounded-xl border text-left transition-all duration-200 ease-out select-none",
        "min-h-[126px] active:scale-[0.97] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700",
        selected
          ? `-translate-y-2 border-transparent shadow-lg ring-2 ${meta.ring} ${meta.selectedBg}`
          : discardMarked
            ? "-translate-y-1 border-rose-400 bg-rose-50/80 shadow-md ring-2 ring-rose-400"
            : freshDraw
              ? "animate-notice-in border-teal-400 bg-teal-50/40 shadow-md ring-2 ring-teal-400/80"
              : "border-slate-200/90 bg-white shadow-sm hover:-translate-y-1 hover:border-slate-300 hover:shadow-md",
        disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer",
        hintPulse && !selected ? "ring-2 ring-teal-500/60" : "",
      ].join(" ")}
    >
      <div className={`h-1.5 w-full ${meta.bar}`} />

      <div className="flex flex-1 flex-col justify-between p-2">
        <div className="flex items-start justify-between gap-1.5">
          <div className="min-w-0 flex-1">
            <span
              className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide ${meta.badge}`}
            >
              {meta.label}
            </span>
            <p className="mt-1 line-clamp-2 text-[12px] font-bold leading-tight text-slate-900">
              {card.name}
            </p>
          </div>
          <CardMiniGrid card={card} flipped={flippedPreview} compact />
        </div>

        <p className="mt-1.5 text-[11px] font-medium leading-snug text-slate-600">
          {card.description}
        </p>
      </div>

      {selected && (
        <span className="absolute right-1.5 top-2.5 rounded-full bg-slate-900 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shadow">
          Active
        </span>
      )}
      {discardMarked && (
        <span className="absolute right-1.5 top-2.5 rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white shadow">
          Drop
        </span>
      )}
    </button>
  );
}
