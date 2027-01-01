"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Compass, Flag, Sparkles, Trees, Waves, AlertTriangle, Ban } from "lucide-react";
import { coordKey, getTerrainAt } from "@/lib/game/layouts";
import {
  DISC_COLORS,
  type FairwayGrid,
  type GridCoord,
  type PlayerState,
  type PutterOption,
  type ThrowResolution,
} from "@/lib/game/types";

interface FairwayBoardProps {
  fairway: FairwayGrid;
  players: PlayerState[];
  activePlayerId: string;
  viewerPlayerId: string;
  previewResolution: ThrowResolution | null;
  putterOptions: PutterOption[];
  selectedPutterOptionId: string | null;
  onSelectPutterOption: (optionId: string) => void;
  lastThrowTrace?: {
    playerId: string;
    playerName: string;
    colorId: string;
    cardName: string;
    effectName?: string;
    resolution: ThrowResolution;
    timestamp: number;
  } | null;
  recentBotTrace?: {
    playerId: string;
    playerName: string;
    colorId: string;
    cardName: string;
    effectName?: string;
    resolution: ThrowResolution;
    timestamp: number;
  } | null;
  recentBotNotice?: {
    playerName: string;
    colorId: string;
    text: string;
    accent?: "purple" | "rose";
    timestamp: number;
  } | null;
  impactEffect?: {
    type: "tree" | "water" | "hazard" | "hole_out" | null;
    coord?: GridCoord;
    key: number;
  };
}

function getColorInfo(colorId: string) {
  return DISC_COLORS.find((c) => c.id === colorId) ?? DISC_COLORS[0];
}

export function FairwayBoard({
  fairway,
  players,
  activePlayerId,
  viewerPlayerId,
  previewResolution,
  putterOptions,
  selectedPutterOptionId,
  onSelectPutterOption,
  lastThrowTrace,
  recentBotTrace,
  recentBotNotice,
  impactEffect,
}: FairwayBoardProps) {
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const gridContainerRef = useRef<HTMLDivElement | null>(null);
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const cellRefs = useRef<Record<string, HTMLElement | null>>({});
  const lastAnimatedTsRef = useRef<number>(0);
  const isFlyingRef = useRef<boolean>(false);

  const [flyingDisc, setFlyingDisc] = useState<{
    playerId: string;
    playerName: string;
    colorId: string;
    x: number;
    y: number;
    scale: number;
    shadowOffset: number;
    rotation: number;
    trail: Array<{ x: number; y: number }>;
  } | null>(null);

  const viewerPlayer = players.find((p) => p.id === viewerPlayerId) ?? players[0];
  const activePlayer = players.find((p) => p.id === activePlayerId) ?? players[0];

  // Animate the thrown disc smoothly along every step of its flight path
  useEffect(() => {
    if (!lastThrowTrace) return;
    if (lastThrowTrace.timestamp <= lastAnimatedTsRef.current) return;
    // Don't replay stale throws from a resumed session
    if (Date.now() - lastThrowTrace.timestamp > 5000) {
      lastAnimatedTsRef.current = lastThrowTrace.timestamp;
      return;
    }
    lastAnimatedTsRef.current = lastThrowTrace.timestamp;

    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      const landRowEl = rowRefs.current[lastThrowTrace.resolution.finalCoord.row];
      if (landRowEl) {
        landRowEl.scrollIntoView({ behavior: "auto", block: "center" });
      }
      return;
    }

    const gridEl = gridContainerRef.current;
    const scrollEl = scrollContainerRef.current;
    if (!gridEl) return;

    const gridRect = gridEl.getBoundingClientRect();
    const gridOffsetTopInScroll = scrollEl
      ? gridRect.top - scrollEl.getBoundingClientRect().top + scrollEl.scrollTop
      : 0;
    const getCellCenter = (coord: GridCoord): { x: number; y: number } | null => {
      const exactEl = cellRefs.current[coordKey(coord.row, coord.col)];
      if (exactEl) {
        const r = exactEl.getBoundingClientRect();
        return {
          x: r.left - gridRect.left + r.width / 2,
          y: r.top - gridRect.top + r.height / 2,
        };
      }
      // Extrapolate smoothly for out-of-bounds steps so OB flights still animate visibly
      const clampedRow = Math.max(1, Math.min(fairway.totalRows, coord.row));
      const clampedCol = Math.max(1, Math.min(5, coord.col));
      const refEl = cellRefs.current[coordKey(clampedRow, clampedCol)];
      if (!refEl) return null;
      const r = refEl.getBoundingClientRect();
      return {
        x: r.left - gridRect.left + r.width / 2 + (coord.col - clampedCol) * r.width,
        y: r.top - gridRect.top + r.height / 2 - (coord.row - clampedRow) * r.height,
      };
    };

    const { resolution } = lastThrowTrace;
    const rawCoords: GridCoord[] = [resolution.start];
    for (const step of resolution.steps) {
      rawCoords.push(step.coord);
    }
    const lastCoord = rawCoords[rawCoords.length - 1];
    if (
      !lastCoord ||
      lastCoord.row !== resolution.finalCoord.row ||
      lastCoord.col !== resolution.finalCoord.col
    ) {
      rawCoords.push(resolution.finalCoord);
    }

    const points: Array<{ x: number; y: number }> = [];
    for (const c of rawCoords) {
      const pt = getCellCenter(c);
      if (!pt) continue;
      const prev = points[points.length - 1];
      if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 1) {
        points.push(pt);
      }
    }

    if (points.length < 2) return;

    // Precompute cumulative segment lengths along the polyline
    const segLengths: number[] = [];
    let totalLen = 0;
    for (let i = 1; i < points.length; i++) {
      const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
      segLengths.push(len);
      totalLen += len;
    }
    if (totalLen <= 0) return;

    const durationMs = Math.min(820, Math.max(380, points.length * 115));
    const startTime = performance.now();
    let rafId = 0;
    let cancelled = false;
    isFlyingRef.current = true;

    const centerScrollOnY = (yInGrid: number, instant = false) => {
      if (!scrollEl) return;
      const maxScroll = Math.max(0, scrollEl.scrollHeight - scrollEl.clientHeight);
      const discYInScroll = gridOffsetTopInScroll + yInGrid;
      const desired = Math.max(0, Math.min(maxScroll, discYInScroll - scrollEl.clientHeight / 2));
      if (instant) {
        scrollEl.scrollTop = desired;
      } else {
        scrollEl.scrollTop += (desired - scrollEl.scrollTop) * 0.28;
      }
    };

    // Frame the disc at its starting position right as flight begins if it's currently out of view
    if (scrollEl) {
      const startYInScroll = gridOffsetTopInScroll + points[0].y;
      const viewTop = scrollEl.scrollTop + 48;
      const viewBottom = scrollEl.scrollTop + scrollEl.clientHeight - 48;
      if (startYInScroll < viewTop || startYInScroll > viewBottom) {
        centerScrollOnY(points[0].y, true);
      }
    }

    const tick = (now: number) => {
      if (cancelled) return;
      const rawT = Math.min(1, (now - startTime) / durationMs);
      // Smooth cubic ease-out-in feel for flying disc glide
      const easedT =
        rawT < 0.5
          ? 2 * rawT * rawT
          : 1 - Math.pow(-2 * rawT + 2, 2) / 2;

      const targetDist = easedT * totalLen;
      let acc = 0;
      let curX = points[points.length - 1].x;
      let curY = points[points.length - 1].y;
      const trail: Array<{ x: number; y: number }> = [points[0]];

      for (let i = 0; i < segLengths.length; i++) {
        const segLen = segLengths[i];
        if (acc + segLen >= targetDist || i === segLengths.length - 1) {
          const localT = segLen > 0 ? Math.max(0, Math.min(1, (targetDist - acc) / segLen)) : 1;
          curX = points[i].x + (points[i + 1].x - points[i].x) * localT;
          curY = points[i].y + (points[i + 1].y - points[i].y) * localT;
          trail.push({ x: curX, y: curY });
          break;
        }
        acc += segLen;
        trail.push(points[i + 1]);
      }

      // Keep the moving disc smoothly centered in the viewport every frame
      centerScrollOnY(curY, false);

      const arcLift = Math.sin(Math.PI * rawT);
      setFlyingDisc({
        playerId: lastThrowTrace.playerId,
        playerName: lastThrowTrace.playerName,
        colorId: lastThrowTrace.colorId,
        x: curX,
        y: curY,
        scale: 1 + 0.3 * arcLift,
        shadowOffset: 3 + 9 * arcLift,
        rotation: rawT * 540,
        trail,
      });

      if (rawT < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        centerScrollOnY(points[points.length - 1].y, false);
        isFlyingRef.current = false;
        setFlyingDisc(null);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      cancelled = true;
      isFlyingRef.current = false;
      window.cancelAnimationFrame(rafId);
      setFlyingDisc(null);
    };
  }, [lastThrowTrace, fairway.totalRows]);

  // Auto-scroll to active player's disc when turn changes or hole resets (never interrupt a flying disc)
  useEffect(() => {
    if (isFlyingRef.current) return;
    const targetRow = activePlayer?.position.row ?? 1;
    const el = rowRefs.current[targetRow];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }, [activePlayerId, activePlayer?.position.row, fairway.totalRows]);

  const jumpToRow = (row: number) => {
    const el = rowRefs.current[row];
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  // Map traced squares for preview or recent bot animation
  const activeTrace = previewResolution ?? recentBotTrace?.resolution ?? null;
  const isBotTrace = !previewResolution && Boolean(recentBotTrace);

  const traceStepMap = useMemo(() => {
    const map = new Map<
      string,
      { index: number; blockedByTree?: boolean; ignoredTree?: boolean }
    >();
    if (!activeTrace) return map;
    activeTrace.steps.forEach((step, idx) => {
      if (step.inBounds) {
        map.set(coordKey(step.coord.row, step.coord.col), {
          index: idx + 1,
          blockedByTree: step.blockedByTree,
          ignoredTree: step.ignoredTree,
        });
      }
    });
    return map;
  }, [activeTrace]);

  // Map putter target squares (deduped by landing/raw end coord so tapping a square selects that option)
  const putterTargetMap = useMemo(() => {
    const map = new Map<string, PutterOption>();
    for (const opt of putterOptions) {
      const target = opt.resolution.finalCoord;
      const key = coordKey(target.row, target.col);
      // Prefer selected option or shortest steps if multiple land on same square
      if (!map.has(key) || opt.id === selectedPutterOptionId) {
        map.set(key, opt);
      }
    }
    return map;
  }, [putterOptions, selectedPutterOptionId]);

  // Group players by coordinate
  const playersByCell = useMemo(() => {
    const map = new Map<string, PlayerState[]>();
    for (const p of players) {
      const k = coordKey(p.position.row, p.position.col);
      const list = map.get(k) ?? [];
      list.push(p);
      map.set(k, list);
    }
    return map;
  }, [players]);

  // Rows rendered top-down: Basket (totalRows) down to Tee (1)
  const rows = useMemo(() => {
    const arr: number[] = [];
    for (let r = fairway.totalRows; r >= 1; r--) arr.push(r);
    return arr;
  }, [fairway.totalRows]);

  const shakeClass =
    impactEffect?.type === "tree" || impactEffect?.type === "water"
      ? "animate-board-shake"
      : "";

  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-emerald-900/15 bg-gradient-to-b from-emerald-950/95 via-emerald-900/95 to-teal-950/95 shadow-inner">
      {/* Floating quick-jump pills */}
      <div className="pointer-events-none absolute right-2.5 top-2.5 z-20 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => jumpToRow(fairway.basket.row)}
          className="pointer-events-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-amber-400/95 px-3 py-1.5 text-xs font-bold text-slate-950 shadow-md backdrop-blur transition hover:bg-amber-300 active:scale-95"
        >
          <Flag className="h-3.5 w-3.5" />
          Basket
        </button>
        {viewerPlayer && (
          <button
            type="button"
            onClick={() => jumpToRow(viewerPlayer.position.row)}
            className="pointer-events-auto inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-900 shadow-md backdrop-blur transition hover:bg-slate-100 active:scale-95"
          >
            <Compass className="h-3.5 w-3.5 text-teal-700" />
            My Disc
          </button>
        )}
      </div>

      {/* Bot play badge */}
      {isBotTrace && recentBotTrace ? (
        <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 max-w-[70%] animate-notice-in rounded-xl border border-white/20 bg-slate-950/85 px-3 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur">
          <span
            className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle"
            style={{ backgroundColor: getColorInfo(recentBotTrace.colorId).hex }}
          />
          {recentBotTrace.playerName} played{" "}
          <span className="text-amber-300">{recentBotTrace.cardName}</span>
          {recentBotTrace.effectName ? (
            <span className="text-purple-300"> + {recentBotTrace.effectName}</span>
          ) : null}
        </div>
      ) : recentBotNotice ? (
        <div className="pointer-events-none absolute left-2.5 top-2.5 z-20 max-w-[72%] animate-notice-in rounded-xl border border-white/20 bg-slate-950/85 px-3 py-2 text-xs font-semibold text-white shadow-lg backdrop-blur">
          <span
            className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle"
            style={{ backgroundColor: getColorInfo(recentBotNotice.colorId).hex }}
          />
          <span>{recentBotNotice.playerName} </span>
          <span
            className={
              recentBotNotice.accent === "purple" ? "text-purple-300" : "text-rose-300"
            }
          >
            {recentBotNotice.text}
          </span>
        </div>
      ) : null}

      {/* Scrollable Fairway */}
      <div
        ref={scrollContainerRef}
        className={`flex-1 overflow-y-auto px-2 py-3 sm:px-4 ${shakeClass}`}
      >
        <div className="mx-auto w-full max-w-[380px]">
          {/* OB top cap */}
          <div className="mb-1.5 flex items-center justify-center gap-1.5 rounded-md bg-rose-950/60 py-1 text-[10px] font-bold uppercase tracking-widest text-rose-200/85">
            <Ban className="h-3 w-3" /> Out of Bounds Beyond Basket
          </div>

          <div className="flex items-stretch">
            {/* Left OB rail */}
            <div className="flex w-5 shrink-0 flex-col items-center justify-center rounded-l-lg border-r border-rose-400/40 bg-[repeating-linear-gradient(135deg,rgba(190,18,60,0.35),rgba(190,18,60,0.35)_6px,rgba(15,23,42,0.35)_6px,rgba(15,23,42,0.35)_12px)] text-[9px] font-black tracking-widest text-rose-200/80 [writing-mode:vertical-rl]">
              OB
            </div>

            {/* 5-column Grid */}
            <div
              ref={gridContainerRef}
              className="relative flex-1 overflow-visible border-y border-emerald-400/30 bg-emerald-100 shadow-lg"
            >
              {/* Animated Flying Disc + Flight Trail Overlay */}
              {flyingDisc && (
                <div className="pointer-events-none absolute inset-0 z-30 overflow-visible">
                  <svg className="h-full w-full overflow-visible">
                    <polyline
                      points={flyingDisc.trail.map((p) => `${p.x},${p.y}`).join(" ")}
                      fill="none"
                      stroke={getColorInfo(flyingDisc.colorId).hex}
                      strokeWidth="4"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeOpacity="0.55"
                      strokeDasharray="5 5"
                    />
                  </svg>
                  <div
                    style={{
                      left: `${flyingDisc.x}px`,
                      top: `${flyingDisc.y}px`,
                      transform: `translate(-50%, -50%) scale(${flyingDisc.scale})`,
                    }}
                    className="absolute"
                  >
                    {/* Ground shadow under elevated disc */}
                    <div
                      style={{
                        transform: `translateY(${flyingDisc.shadowOffset}px) scale(0.92)`,
                      }}
                      className="absolute inset-0 rounded-full bg-slate-950/35 blur-[2px]"
                    />
                    <div
                      style={{
                        backgroundColor: getColorInfo(flyingDisc.colorId).hex,
                        color: getColorInfo(flyingDisc.colorId).text,
                        transform: `rotate(${flyingDisc.rotation}deg)`,
                      }}
                      className="relative flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-[11px] font-black shadow-lg ring-2 ring-amber-300/90"
                    >
                      {flyingDisc.playerName.slice(0, 1).toUpperCase()}
                    </div>
                  </div>
                </div>
              )}
              {rows.map((row) => {
                return (
                  <div
                    key={row}
                    ref={(el) => {
                      rowRefs.current[row] = el;
                    }}
                  >
                    <div className="grid grid-cols-5">
                      {[1, 2, 3, 4, 5].map((col) => {
                        const key = coordKey(row, col);
                        const terrain = getTerrainAt(fairway, row, col);
                        const isEven = (row + col) % 2 === 0;
                        const traceInfo = traceStepMap.get(key);
                        const isFinalPreview =
                          activeTrace &&
                          activeTrace.finalCoord.row === row &&
                          activeTrace.finalCoord.col === col;
                        const isRawEndPreview =
                          activeTrace &&
                          activeTrace.rawEndCoord.row === row &&
                          activeTrace.rawEndCoord.col === col;
                        const putterOpt = putterTargetMap.get(key);
                        const isSelectedPutterTarget =
                          putterOpt && putterOpt.id === selectedPutterOptionId;
                        const occupants = playersByCell.get(key) ?? [];
                        const isImpactCell =
                          impactEffect?.type &&
                          impactEffect.coord?.row === row &&
                          impactEffect.coord?.col === col;

                        // Base tile visual
                        let tileBg = isEven ? "bg-[#E2F3E4]" : "bg-[#D3EBD7]";
                        if (terrain === "tree") tileBg = "bg-[#B7DEC0]";
                        if (terrain === "water") tileBg = "bg-sky-400/85";
                        if (terrain === "hazard") tileBg = "bg-amber-200/95";
                        if (terrain === "ob")
                          tileBg =
                            "bg-[repeating-linear-gradient(135deg,#FECDD3,#FECDD3_5px,#FDA4AF_5px,#FDA4AF_10px)]";
                        if (terrain === "tee") tileBg = "bg-teal-700/20";
                        if (terrain === "basket") tileBg = "bg-amber-100";

                        const CellTag = putterOpt ? "button" : "div";

                        return (
                          <CellTag
                            key={col}
                            ref={(el: HTMLElement | null) => {
                              cellRefs.current[key] = el;
                            }}
                            {...(putterOpt
                              ? {
                                  type: "button" as const,
                                  onClick: () => onSelectPutterOption(putterOpt.id),
                                  "aria-label": `Putt to row ${row} col ${col} (${putterOpt.label})`,
                                }
                              : {})}
                            className={[
                              "relative flex aspect-square min-h-[48px] items-center justify-center border border-emerald-900/10 transition-all duration-150",
                              tileBg,
                              putterOpt
                                ? "cursor-pointer hover:brightness-95 active:scale-95"
                                : "",
                              isSelectedPutterTarget
                                ? "z-10 ring-3 ring-inset ring-emerald-600"
                                : putterOpt
                                  ? "ring-2 ring-inset ring-emerald-500/70"
                                  : "",
                              isFinalPreview && !isBotTrace
                                ? activeTrace.holedOut
                                  ? "z-10 ring-3 ring-inset ring-amber-500"
                                  : activeTrace.penalty === 1
                                    ? "z-10 ring-3 ring-inset ring-rose-500"
                                    : "z-10 ring-3 ring-inset ring-teal-600"
                                : "",
                            ].join(" ")}
                          >
                            {/* Subtle row/col coordinate hint on col 1 */}
                            {col === 1 && (
                              <span className="pointer-events-none absolute left-0.5 top-0.5 font-mono text-[8px] font-semibold text-emerald-950/35">
                                {row}
                              </span>
                            )}

                            {/* Terrain silhouettes */}
                            {terrain === "tree" && (
                              <div className="pointer-events-none flex flex-col items-center">
                                <Trees
                                  className={[
                                    "h-6 w-6 drop-shadow-sm",
                                    traceInfo?.ignoredTree
                                      ? "text-purple-700/60"
                                      : "text-emerald-900",
                                  ].join(" ")}
                                />
                              </div>
                            )}
                            {terrain === "water" && (
                              <Waves className="pointer-events-none h-5 w-5 text-sky-900/75" />
                            )}
                            {terrain === "hazard" && (
                              <div className="pointer-events-none flex flex-col items-center">
                                <AlertTriangle className="h-4 w-4 text-amber-800/80" />
                                <span className="text-[8px] font-black uppercase text-amber-900/75">
                                  HAZ
                                </span>
                              </div>
                            )}
                            {terrain === "ob" && (
                              <span className="pointer-events-none rounded bg-rose-700/85 px-1 py-0.5 text-[9px] font-black tracking-wider text-white">
                                OB
                              </span>
                            )}
                            {terrain === "tee" && (
                              <div className="pointer-events-none flex flex-col items-center">
                                <span className="rounded bg-teal-800/85 px-1.5 py-0.5 text-[9px] font-black uppercase tracking-wider text-white">
                                  TEE
                                </span>
                              </div>
                            )}
                            {terrain === "basket" && (
                              <div className="pointer-events-none flex flex-col items-center">
                                <div className="flex h-8 w-8 items-center justify-center rounded-full border-2 border-amber-500 bg-amber-300/80 shadow-sm">
                                  <Flag className="h-4 w-4 text-amber-950" />
                                </div>
                              </div>
                            )}

                            {/* Putter tap-target dot */}
                            {putterOpt && !isFinalPreview && (
                              <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
                                <span className="h-3.5 w-3.5 rounded-full border-2 border-white bg-emerald-500/85 shadow" />
                              </span>
                            )}

                            {/* Traced flight path step highlight */}
                            {traceInfo && (
                              <div
                                className={[
                                  "pointer-events-none absolute inset-0.5 flex items-center justify-center rounded-md",
                                  traceInfo.blockedByTree
                                    ? "bg-rose-500/35 ring-2 ring-rose-600"
                                    : traceInfo.ignoredTree
                                      ? "bg-purple-500/25 ring-2 ring-purple-500"
                                      : isBotTrace
                                        ? "bg-amber-400/30"
                                        : "bg-teal-500/25",
                                ].join(" ")}
                              >
                                <span
                                  className={[
                                    "rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black shadow-sm",
                                    traceInfo.blockedByTree
                                      ? "bg-rose-600 text-white"
                                      : traceInfo.ignoredTree
                                        ? "bg-purple-600 text-white"
                                        : isBotTrace
                                          ? "bg-amber-500 text-slate-950"
                                          : "bg-teal-700 text-white",
                                  ].join(" ")}
                                >
                                  {traceInfo.blockedByTree ? "X" : traceInfo.index}
                                </span>
                              </div>
                            )}

                            {/* Landing badge on final preview square */}
                            {isFinalPreview && activeTrace && (
                              <div className="pointer-events-none absolute -top-1.5 left-1/2 z-20 -translate-x-1/2 whitespace-nowrap">
                                {activeTrace.holedOut ? (
                                  <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-500 px-1.5 py-0.5 text-[9px] font-black uppercase text-slate-950 shadow">
                                    <Sparkles className="h-2.5 w-2.5" /> Hole Out
                                  </span>
                                ) : activeTrace.penalty === 1 ? (
                                  <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[9px] font-black uppercase text-white shadow">
                                    {activeTrace.penaltyReason === "hazard"
                                      ? "+1 Haz"
                                      : "+1 Drop"}
                                  </span>
                                ) : activeTrace.hazardNegated ? (
                                  <span className="rounded-full bg-purple-600 px-1.5 py-0.5 text-[9px] font-black uppercase text-white shadow">
                                    Safe
                                  </span>
                                ) : !isBotTrace ? (
                                  <span className="rounded-full bg-teal-700 px-1.5 py-0.5 text-[9px] font-black uppercase text-white shadow">
                                    Land
                                  </span>
                                ) : null}
                              </div>
                            )}

                            {/* Raw water/OB splash marker when drop happens elsewhere */}
                            {isRawEndPreview &&
                              activeTrace &&
                              activeTrace.penalty === 1 &&
                              (activeTrace.penaltyReason === "water" ||
                                activeTrace.penaltyReason === "ob") && (
                                <span className="pointer-events-none absolute bottom-0.5 rounded bg-rose-700/90 px-1 text-[8px] font-black uppercase text-white">
                                  {activeTrace.penaltyReason}
                                </span>
                              )}

                            {/* Impact particle burst */}
                            {isImpactCell && (
                              <span
                                key={impactEffect.key}
                                className={[
                                  "pointer-events-none absolute inset-0 z-30 animate-impact-burst rounded-full border-4",
                                  impactEffect.type === "hole_out"
                                    ? "border-amber-400"
                                    : impactEffect.type === "water"
                                      ? "border-sky-300"
                                      : "border-rose-400",
                                ].join(" ")}
                              />
                            )}

                            {/* Player Disc Tokens */}
                            {occupants.length > 0 && (
                              <div className="pointer-events-none absolute inset-0 z-10 flex flex-wrap items-center justify-center gap-0.5 p-0.5">
                                {occupants
                                  .filter((p) => p.id !== flyingDisc?.playerId)
                                  .map((p) => {
                                    const color = getColorInfo(p.colorId);
                                    const isTurn = p.id === activePlayerId && !p.holedOut;
                                    const size =
                                      occupants.length === 1 ? "h-7 w-7 text-[11px]" : "h-5 w-5 text-[9px]";
                                    return (
                                      <div
                                        key={p.id}
                                        title={`${p.name} (${p.currentHoleStrokes} strokes)`}
                                        className={[
                                          "flex items-center justify-center rounded-full border-2 border-white font-black shadow-md transition-transform duration-300 ease-out",
                                          size,
                                          isTurn ? "scale-110 ring-2 ring-amber-300" : "",
                                          p.holedOut ? "opacity-65" : "",
                                        ].join(" ")}
                                        style={{
                                          backgroundColor: color.hex,
                                          color: color.text,
                                        }}
                                      >
                                        {p.name.slice(0, 1).toUpperCase()}
                                      </div>
                                    );
                                  })}
                              </div>
                            )}
                          </CellTag>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Right OB rail */}
            <div className="flex w-5 shrink-0 flex-col items-center justify-center rounded-r-lg border-l border-rose-400/40 bg-[repeating-linear-gradient(135deg,rgba(190,18,60,0.35),rgba(190,18,60,0.35)_6px,rgba(15,23,42,0.35)_6px,rgba(15,23,42,0.35)_12px)] text-[9px] font-black tracking-widest text-rose-200/80 [writing-mode:vertical-rl]">
              OB
            </div>
          </div>

          {/* Tee footer */}
          <div className="mt-1.5 flex items-center justify-center rounded-md bg-teal-950/70 py-1 text-[10px] font-bold uppercase tracking-widest text-teal-200/85">
            Tee Box · Row 1 Col 3
          </div>
        </div>
      </div>
    </div>
  );
}
