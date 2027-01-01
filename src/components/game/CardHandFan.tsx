"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { CardDefinition, CardInstance } from "@/lib/game/types";
import { getCardDef, sortHandByTier } from "@/lib/game/deck";
import { PlayingCard } from "./PlayingCard";

interface CardHandFanProps {
  hand: CardInstance[];
  selectedThrowUid: string | null;
  selectedEffectUid: string | null;
  cleanMulliganUid: string | null;
  discardUids: string[];
  newlyDrawnUids: string[];
  isMyTurn: boolean;
  networkBusy: boolean;
  isFlippedPreview: boolean;
  hasAnySelection: boolean;
  showFirstThrowHint: boolean;
  firstThrowInHandUid: string | null;
  onCardTap: (uid: string) => void;
}

const TIER_DOT: Record<CardDefinition["tier"], string> = {
  distance: "bg-red-500",
  fairway: "bg-amber-500",
  midrange: "bg-blue-500",
  putter: "bg-emerald-500",
  effect: "bg-purple-500",
};

const CARD_WIDTH = 130;

export function CardHandFan({
  hand,
  selectedThrowUid,
  selectedEffectUid,
  cleanMulliganUid,
  discardUids,
  newlyDrawnUids,
  isMyTurn,
  networkBusy,
  isFlippedPreview,
  hasAnySelection,
  showFirstThrowHint,
  firstThrowInHandUid,
  onCardTap,
}: CardHandFanProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState(360);
  const [focusedIndex, setFocusedIndex] = useState(3);
  const [dragOffsetPx, setDragOffsetPx] = useState(0);

  // Pointer swipe tracking
  const pointerActiveRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const lastStepXRef = useRef(0);
  const totalMoveXRef = useRef(0);
  const didSwipeRef = useRef(false);
  const wheelCooldownRef = useRef(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const update = () => setContainerWidth(el.clientWidth || 360);
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const sortedHand = useMemo(() => sortHandByTier(hand), [hand]);
  const count = sortedHand.length;
  const throwCount = useMemo(
    () => sortedHand.filter((c) => getCardDef(c.defId).tier !== "effect").length,
    [sortedHand],
  );
  const effectCount = count - throwCount;
  const hasBothGroups = throwCount > 0 && effectCount > 0;
  const clampedFocus = count > 0 ? Math.min(Math.max(focusedIndex, 0), count - 1) : 0;

  const stepFocus = (delta: number) => {
    if (count <= 1) return;
    setFocusedIndex((prev) => {
      const base = Math.min(Math.max(prev, 0), count - 1);
      return Math.min(Math.max(base + delta, 0), count - 1);
    });
  };

  // Horizontal layout math: keep ALL cards inside containerWidth with a clear gap separating Throws & Effects
  const edgePad = containerWidth >= 640 ? 28 : 8;
  const usableWidth = Math.max(CARD_WIDTH, containerWidth - edgePad * 2);
  const groupGap = hasBothGroups ? (containerWidth >= 640 ? 48 : 22) : 0;
  const maxStep =
    count > 1
      ? Math.min(116, (usableWidth - CARD_WIDTH - groupGap) / (count - 1))
      : 0;
  const step = Math.max(20, maxStep);
  const fanWidth = CARD_WIDTH + step * Math.max(0, count - 1) + groupGap;
  const baseLeft = Math.max(edgePad, (containerWidth - fanWidth) / 2);

  // Divider X coordinate sitting cleanly between the last Throw card and first Effect card
  const dividerX = hasBothGroups
    ? baseLeft + (throwCount - 1) * step + CARD_WIDTH + (step + groupGap - CARD_WIDTH) / 2
    : null;

  // Gentle spread around the focused card when cards overlap closely
  const overlapRatio = count > 1 ? Math.max(0, 1 - step / CARD_WIDTH) : 0;
  const neighborSpread = Math.round(overlapRatio * 18);
  const angleStep = count > 1 ? Math.min(4.2, 2.2 + overlapRatio * 2.4) : 0;

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    pointerActiveRef.current = true;
    pointerIdRef.current = e.pointerId;
    startXRef.current = e.clientX;
    lastStepXRef.current = e.clientX;
    totalMoveXRef.current = 0;
    didSwipeRef.current = false;
    setDragOffsetPx(0);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerActiveRef.current || pointerIdRef.current !== e.pointerId) return;
    const dxFromStart = e.clientX - startXRef.current;
    totalMoveXRef.current = Math.max(totalMoveXRef.current, Math.abs(dxFromStart));

    if (totalMoveXRef.current > 10) {
      didSwipeRef.current = true;
    }

    const stepThreshold = Math.max(30, Math.min(54, step * 0.95));
    const dxFromStep = e.clientX - lastStepXRef.current;

    if (Math.abs(dxFromStep) >= stepThreshold) {
      // Swiping left reveals cards to the right (+1); swiping right reveals cards to the left (-1)
      const dir = dxFromStep < 0 ? 1 : -1;
      stepFocus(dir);
      lastStepXRef.current = e.clientX;
      setDragOffsetPx(0);
    } else if (didSwipeRef.current) {
      // Subtle elastic follow while swiping between cards
      setDragOffsetPx(Math.max(-18, Math.min(18, dxFromStep * 0.35)));
    }
  };

  const finishPointer = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerActiveRef.current || pointerIdRef.current !== e.pointerId) return;
    pointerActiveRef.current = false;
    pointerIdRef.current = null;
    setDragOffsetPx(0);
    if (didSwipeRef.current) {
      window.setTimeout(() => {
        didSwipeRef.current = false;
      }, 60);
    }
  };

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (count <= 1) return;
    const dominant = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(dominant) < 12) return;
    const now = Date.now();
    if (now - wheelCooldownRef.current < 130) return;
    wheelCooldownRef.current = now;
    stepFocus(dominant > 0 ? 1 : -1);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      stepFocus(-1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      stepFocus(1);
    }
  };

  if (count === 0) {
    return (
      <div className="flex h-[150px] items-center justify-center text-xs font-medium text-slate-400">
        No cards in hand
      </div>
    );
  }

  return (
    <div className="select-none">
      {/* Fanned / Stacked Card Stage */}
      <div
        ref={containerRef}
        role="region"
        aria-label="Your card hand — swipe left or right to browse cards"
        tabIndex={0}
        onKeyDown={handleKeyDown}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onPointerLeave={finishPointer}
        onWheel={handleWheel}
        style={{ touchAction: "pan-y" }}
        className="relative h-[154px] w-full overflow-visible focus-visible:outline-none"
      >
        {/* Visual separator between Throw cards and Effect cards */}
        {hasBothGroups && dividerX !== null && (
          <div
            aria-hidden="true"
            style={{ left: `${Math.max(8, Math.min(containerWidth - 8, dividerX))}px` }}
            className="pointer-events-none absolute bottom-3 top-5 z-0 border-l-2 border-dashed border-purple-300/80"
          />
        )}

        {sortedHand.map((card, index) => {
          const def = getCardDef(card.defId);
          const isEffect = def.tier === "effect";
          const isSelected =
            card.uid === selectedThrowUid ||
            card.uid === selectedEffectUid ||
            card.uid === cleanMulliganUid;
          const isDiscardMarked = discardUids.includes(card.uid);
          const isFocused = index === clampedFocus;
          const rel = index - clampedFocus;
          const absRel = Math.abs(rel);

          const showHintPulse =
            showFirstThrowHint &&
            isMyTurn &&
            !hasAnySelection &&
            card.uid === firstThrowInHandUid;

          // Position inside container, separating Throw and Effect groups with groupGap
          let rawLeft = baseLeft + index * step + (isEffect && hasBothGroups ? groupGap : 0);
          if (rel < 0) rawLeft -= neighborSpread;
          if (rel > 0) rawLeft += neighborSpread;
          const clampedLeft = Math.max(
            4,
            Math.min(containerWidth - CARD_WIDTH - 4, rawLeft),
          );

          // Fan arc & lift
          const rotateDeg = isFocused
            ? 0
            : Math.max(-13, Math.min(13, rel * angleStep));
          const arcDropY = isFocused ? 0 : Math.min(16, absRel * 4);
          const liftY = isSelected ? -16 : isDiscardMarked ? -11 : isFocused ? -7 : 0;
          const translateY = 18 + arcDropY + liftY;
          const scale = isFocused ? 1.03 : isSelected ? 1.01 : 0.97;

          // Stacking order: focused card on top, selected/dropped cards clearly elevated, rest fan outward
          const zIndex = isFocused
            ? isSelected
              ? 40
              : 35
            : isSelected
              ? 30 - absRel
              : isDiscardMarked
                ? 26 - absRel
                : 20 - absRel;

          return (
            <div
              key={card.uid}
              style={{
                left: `${clampedLeft}px`,
                zIndex,
                transform: `translate3d(${isFocused ? dragOffsetPx : dragOffsetPx * 0.45}px, ${translateY}px, 0) rotate(${rotateDeg}deg) scale(${scale})`,
                transformOrigin: "center bottom",
              }}
              className="absolute top-0 transition-[transform,left] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] will-change-transform"
            >
              <PlayingCard
                card={def}
                selected={isSelected}
                discardMarked={isDiscardMarked}
                freshDraw={newlyDrawnUids.includes(card.uid)}
                focused={isFocused}
                inFan
                disabled={!isMyTurn || networkBusy}
                flippedPreview={isFlippedPreview && card.uid === selectedThrowUid}
                hintPulse={showHintPulse}
                onClick={() => {
                  if (didSwipeRef.current) return;
                  setFocusedIndex(index);
                  onCardTap(card.uid);
                }}
              />
            </div>
          );
        })}
      </div>

      {/* Compact Swipe Controls & Tier-Colored Position Dots */}
      <div className="mt-0.5 flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={() => stepFocus(-1)}
          disabled={clampedFocus === 0}
          aria-label="Previous card"
          className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 active:scale-95 disabled:opacity-30"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
        </button>

        <div className="flex items-center gap-1.5" role="tablist" aria-label="Cards in hand">
          {throwCount > 0 && (
            <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Throws
            </span>
          )}
          {sortedHand.map((card, index) => {
            const def = getCardDef(card.defId);
            const isFocused = index === clampedFocus;
            const isSelected =
              card.uid === selectedThrowUid ||
              card.uid === selectedEffectUid ||
              card.uid === cleanMulliganUid;
            const isDropped = discardUids.includes(card.uid);
            const showGroupDivider = hasBothGroups && index === throwCount;

            return (
              <div key={card.uid} className="flex items-center gap-1.5">
                {showGroupDivider && (
                  <>
                    <span
                      aria-hidden="true"
                      className="mx-1 h-3 w-px bg-purple-300"
                    />
                    <span className="mr-0.5 text-[10px] font-bold uppercase tracking-wider text-purple-600">
                      Effects
                    </span>
                  </>
                )}
                <button
                  type="button"
                  role="tab"
                  aria-selected={isFocused}
                  aria-label={`${def.name} (${index + 1} of ${count})`}
                  onClick={() => setFocusedIndex(index)}
                  className={[
                    "h-2 rounded-full transition-all duration-200",
                    isFocused ? "w-5" : "w-2 opacity-65 hover:opacity-100",
                    isDropped ? "bg-rose-500" : TIER_DOT[def.tier],
                    isSelected ? "ring-2 ring-slate-900 ring-offset-1" : "",
                  ].join(" ")}
                />
              </div>
            );
          })}
          {throwCount === 0 && effectCount > 0 && (
            <span className="ml-0.5 text-[10px] font-bold uppercase tracking-wider text-purple-600">
              Effects
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => stepFocus(1)}
          disabled={clampedFocus >= count - 1}
          aria-label="Next card"
          className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-600 transition hover:bg-slate-50 active:scale-95 disabled:opacity-30"
        >
          <ChevronRight className="h-3.5 w-3.5" />
        </button>

        <span className="hidden text-[10px] font-semibold text-slate-400 sm:inline">
          Swipe or tap cards
        </span>
      </div>
    </div>
  );
}
