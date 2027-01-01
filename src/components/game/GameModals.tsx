"use client";

import {
  AlertTriangle,
  Award,
  Ban,
  CheckCircle2,
  Flag,
  RotateCcw,
  Trees,
  Trophy,
  Waves,
  X,
} from "lucide-react";
import { getPlayerTotalStrokes } from "@/lib/game/engine";
import {
  DISC_COLORS,
  type CareerMastery,
  type MatchState,
} from "@/lib/game/types";
import { getClosestMilestone } from "@/lib/local-storage";

function colorHex(colorId: string) {
  return DISC_COLORS.find((c) => c.id === colorId)?.hex ?? "#0F766E";
}

/* -------------------------------------------------------------------------- */
/* Quick Rules Modal                                                          */
/* -------------------------------------------------------------------------- */

export function RulesModal({ onClose }: { onClose: () => void }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="animate-notice-in max-h-[85vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-100 pb-3">
          <h2 className="text-lg font-extrabold text-slate-900">Quick Rules & Terrain Key</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600 hover:bg-slate-200"
            aria-label="Close rules"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-4 space-y-4 text-sm text-slate-700">
          <section>
            <h3 className="text-xs font-bold uppercase tracking-wider text-teal-800">
              On Your Turn (Choose One)
            </h3>
            <ul className="mt-1.5 space-y-1.5">
              <li>
                <strong>Throw:</strong> Play <strong>1 Throw card</strong> (+ up to{" "}
                <strong>1 Effect card</strong>). Trace the flight 1 square at a time. Adds{" "}
                <strong>+1 stroke</strong> (plus any terrain penalty).
              </li>
              <li>
                <strong>Redraw (Mulligan):</strong> Discard any number of cards and draw back
                to 7 for <strong>+1 stroke</strong> (or play <strong>Clean Mulligan</strong>{" "}
                for 0 penalty).
              </li>
              <li>
                <strong>Hole Out:</strong> Your disc must land <em>directly</em> on the{" "}
                <strong>Basket</strong> square (top row, Col 3). Lowest total strokes wins!
              </li>
            </ul>
          </section>

          <section>
            <h3 className="text-xs font-bold uppercase tracking-wider text-teal-800">
              Terrain & Obstacles
            </h3>
            <div className="mt-2 grid grid-cols-1 gap-2">
              <div className="flex items-start gap-2.5 rounded-xl bg-emerald-50 p-2.5">
                <Trees className="mt-0.5 h-5 w-5 shrink-0 text-emerald-800" />
                <div>
                  <p className="font-bold text-slate-900">Tree (T) — Blocker</p>
                  <p className="text-xs text-slate-600">
                    Stops disc on the last clear square before the tree. No penalty. Ignored by{" "}
                    <strong>Sky Shot</strong>.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl bg-sky-50 p-2.5">
                <Waves className="mt-0.5 h-5 w-5 shrink-0 text-sky-700" />
                <div>
                  <p className="font-bold text-slate-900">Water (W) & OB (O) — Drop +1</p>
                  <p className="text-xs text-slate-600">
                    Safe to fly over. Ending on Water or OB drops you at the last safe square
                    with a <strong>+1 stroke penalty</strong>.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl bg-amber-50 p-2.5">
                <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
                <div>
                  <p className="font-bold text-slate-900">Hazard (H) — Penalty +1</p>
                  <p className="text-xs text-slate-600">
                    Disc stays on the Hazard square and takes <strong>+1 stroke</strong>.
                    Negated by <strong>Tailwind</strong> (Ignore Hazard mode).
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-2.5 rounded-xl bg-rose-50 p-2.5">
                <Ban className="mt-0.5 h-5 w-5 shrink-0 text-rose-700" />
                <div>
                  <p className="font-bold text-slate-900">Outer Rails — Out of Bounds</p>
                  <p className="text-xs text-slate-600">
                    Columns beyond 1–5 and rows past the Basket are OB.
                  </p>
                </div>
              </div>
            </div>
          </section>

          <section>
            <h3 className="text-xs font-bold uppercase tracking-wider text-teal-800">
              Card Tiers
            </h3>
            <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-bold">
              <span className="rounded bg-red-100 px-2 py-1 text-red-800">Red: Distance</span>
              <span className="rounded bg-amber-100 px-2 py-1 text-amber-900">Yellow: Fairway</span>
              <span className="rounded bg-blue-100 px-2 py-1 text-blue-800">Blue: Mid-Range</span>
              <span className="rounded bg-emerald-100 px-2 py-1 text-emerald-800">Green: Putter</span>
              <span className="rounded bg-purple-100 px-2 py-1 text-purple-800">Purple: Effect</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Scorecard Table (Reusable in Drawer & Desktop Sidebar)                     */
/* -------------------------------------------------------------------------- */

export function ScorecardTable({ state }: { state: MatchState }) {
  const holes = Array.from({ length: state.settings.roundLength }, (_, i) => i + 1);
  const sorted = [...state.players].sort(
    (a, b) => getPlayerTotalStrokes(a, state.phase) - getPlayerTotalStrokes(b, state.phase),
  );

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full border-collapse text-left text-xs">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            <th className="px-2.5 py-2">Player</th>
            {holes.map((h) => (
              <th
                key={h}
                className={[
                  "px-1.5 py-2 text-center font-mono",
                  h === state.holeNumber && state.phase === "playing"
                    ? "bg-teal-50 text-teal-800"
                    : "",
                ].join(" ")}
              >
                H{h}
              </th>
            ))}
            <th className="px-2.5 py-2 text-right font-mono text-slate-800">Tot</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sorted.map((p) => {
            const total = getPlayerTotalStrokes(p, state.phase);
            return (
              <tr key={p.id} className="hover:bg-slate-50/70">
                <td className="whitespace-nowrap px-2.5 py-2 font-semibold text-slate-900">
                  <span
                    className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full align-middle"
                    style={{ backgroundColor: colorHex(p.colorId) }}
                  />
                  {p.name}
                  {p.holedOut && state.phase === "playing" && (
                    <CheckCircle2 className="ml-1 inline h-3.5 w-3.5 text-emerald-600" />
                  )}
                </td>
                {holes.map((h) => {
                  const completedScore = p.holeStrokes[h - 1];
                  const isCurrent = h === state.holeNumber && state.phase === "playing";
                  return (
                    <td
                      key={h}
                      className={[
                        "px-1.5 py-2 text-center font-mono",
                        isCurrent ? "bg-teal-50/60 font-bold text-teal-900" : "text-slate-600",
                      ].join(" ")}
                    >
                      {completedScore !== undefined
                        ? completedScore
                        : isCurrent
                          ? p.currentHoleStrokes || "–"
                          : "·"}
                    </td>
                  );
                })}
                <td className="px-2.5 py-2 text-right font-mono text-sm font-extrabold text-slate-900">
                  {total}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Mobile Scorecard Drawer                                                    */
/* -------------------------------------------------------------------------- */

export function ScorecardDrawer({
  state,
  onClose,
}: {
  state: MatchState;
  onClose: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/55 backdrop-blur-xs sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="animate-notice-in max-h-[82vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-5 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900">Match Scorecard</h2>
            <p className="text-xs text-slate-500">
              Hole {state.holeNumber} of {state.settings.roundLength} ·{" "}
              {state.settings.difficulty.toUpperCase()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-9 w-9 items-center justify-center rounded-full bg-slate-100 text-slate-600"
            aria-label="Close scorecard"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <ScorecardTable state={state} />

        {state.log.length > 0 && (
          <div className="mt-4">
            <h3 className="mb-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
              Recent Plays
            </h3>
            <ul className="max-h-44 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {state.log.slice(0, 12).map((entry) => (
                <li
                  key={entry.id}
                  className="flex items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-700"
                >
                  <span
                    className="mt-1 h-2 w-2 shrink-0 rounded-full"
                    style={{ backgroundColor: colorHex(entry.colorId) }}
                  />
                  <span>{entry.summary}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Hole Complete Modal                                                        */
/* -------------------------------------------------------------------------- */

export function HoleCompleteModal({
  state,
  onNextHole,
  busy,
}: {
  state: MatchState;
  onNextHole: () => void;
  busy?: boolean;
}) {
  const ranked = [...state.players].sort((a, b) => {
    const aHole = a.holeStrokes[state.holeNumber - 1] ?? 99;
    const bHole = b.holeStrokes[state.holeNumber - 1] ?? 99;
    if (aHole !== bHole) return aHole - bHole;
    return getPlayerTotalStrokes(a, "hole_complete") - getPlayerTotalStrokes(b, "hole_complete");
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs">
      <div className="animate-notice-in w-full max-w-md rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
            <Flag className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-slate-900">
              Hole {state.holeNumber} Complete
            </h2>
            <p className="text-xs text-slate-500">
              Next up: Hole {state.holeNumber + 1} of {state.settings.roundLength}
            </p>
          </div>
        </div>

        <div className="mt-4 space-y-2">
          {ranked.map((p, idx) => {
            const holeScore = p.holeStrokes[state.holeNumber - 1] ?? 0;
            const total = getPlayerTotalStrokes(p, "hole_complete");
            return (
              <div
                key={p.id}
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-bold text-slate-400">#{idx + 1}</span>
                  <span
                    className="h-3.5 w-3.5 rounded-full"
                    style={{ backgroundColor: colorHex(p.colorId) }}
                  />
                  <span className="font-bold text-slate-900">{p.name}</span>
                </div>
                <div className="flex items-center gap-3 font-mono text-xs">
                  <span className="rounded-md bg-white px-2 py-1 font-bold text-teal-800 shadow-2xs">
                    Hole: {holeScore}
                  </span>
                  <span className="font-extrabold text-slate-700">Tot: {total}</span>
                </div>
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onNextHole}
          disabled={busy}
          className="mt-5 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? "Loading Tee Box..." : `Tee Off Hole ${state.holeNumber + 1}`}
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Match Complete Modal                                                       */
/* -------------------------------------------------------------------------- */

export function MatchCompleteModal({
  state,
  mastery,
  onRematch,
  onBackToLobby,
  busy,
}: {
  state: MatchState;
  mastery: CareerMastery;
  onRematch: () => void;
  onBackToLobby: () => void;
  busy?: boolean;
}) {
  const ranked = [...state.players].sort(
    (a, b) =>
      getPlayerTotalStrokes(a, "match_complete") -
      getPlayerTotalStrokes(b, "match_complete"),
  );
  const winningScore = getPlayerTotalStrokes(ranked[0], "match_complete");
  const winners = ranked.filter(
    (p) => getPlayerTotalStrokes(p, "match_complete") === winningScore,
  );
  const milestone = getClosestMilestone(mastery);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
      <div className="animate-notice-in max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl">
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-100 text-amber-600 shadow-inner">
            <Trophy className="h-7 w-7" />
          </div>
          <h2 className="mt-3 text-xl font-extrabold text-slate-900">
            {winners.length > 1
              ? `Tie: ${winners.map((w) => w.name).join(" & ")}`
              : `${winners[0].name} Wins!`}
          </h2>
          <p className="mt-0.5 text-xs font-semibold uppercase tracking-wider text-teal-700">
            {state.settings.roundLength}-Hole Round · {state.settings.difficulty} · {winningScore}{" "}
            Strokes
          </p>
        </div>

        <div className="mt-4">
          <ScorecardTable state={state} />
        </div>

        {/* Unfinished Momentum: Personal Career Mastery Progress */}
        <div className="mt-4 rounded-xl border border-teal-100 bg-teal-50/70 p-3">
          <div className="flex items-center justify-between text-xs font-bold text-teal-900">
            <span className="inline-flex items-center gap-1.5">
              <Award className="h-4 w-4 text-teal-700" />
              Next Personal Milestone
            </span>
            <span>{milestone.percent}%</span>
          </div>
          <p className="mt-1 text-xs font-medium text-teal-800">{milestone.label}</p>
          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-teal-200/70">
            <div
              className="h-full rounded-full bg-teal-700 transition-all duration-500"
              style={{ width: `${Math.max(6, milestone.percent)}%` }}
            />
          </div>
        </div>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <button
            type="button"
            onClick={onRematch}
            disabled={busy}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60"
          >
            <RotateCcw className="h-4 w-4" />
            {busy ? "Resetting..." : "Play Again"}
          </button>
          <button
            type="button"
            onClick={onBackToLobby}
            className="flex min-h-[48px] items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm font-bold text-slate-700 transition hover:bg-slate-50 active:scale-[0.98]"
          >
            Lobby
          </button>
        </div>
      </div>
    </div>
  );
}
