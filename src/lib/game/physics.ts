import { getCardDef } from "./deck";
import { getTerrainAt } from "./layouts";
import type {
  CardDefinition,
  EffectKind,
  FairwayGrid,
  GridCoord,
  PathStepTrace,
  PutterOption,
  StepDirection,
  TailwindMode,
  ThrowResolution,
} from "./types";

const STEP_DELTAS: Record<StepDirection, { dr: number; dc: number }> = {
  F: { dr: 1, dc: 0 },
  B: { dr: -1, dc: 0 },
  L: { dr: 0, dc: -1 },
  R: { dr: 0, dc: 1 },
  FL: { dr: 1, dc: -1 },
  FR: { dr: 1, dc: 1 },
};

export function flipStep(step: StepDirection): StepDirection {
  switch (step) {
    case "L":
      return "R";
    case "R":
      return "L";
    case "FL":
      return "FR";
    case "FR":
      return "FL";
    default:
      return step;
  }
}

export function applyEffectToSteps(
  baseSteps: StepDirection[],
  effectKind?: EffectKind,
  tailwindMode: TailwindMode = "distance",
  omniDirection?: "F" | "B" | "L" | "R",
): StepDirection[] {
  let steps = [...baseSteps];

  if (effectKind === "flip_card") {
    steps = steps.map(flipStep);
  }

  if (effectKind === "run_up") {
    const leadStep: StepDirection = omniDirection ?? "F";
    steps = [leadStep, ...steps];
  }

  if (
    (effectKind === "skip_shot" ||
      (effectKind === "tailwind" && tailwindMode === "distance")) &&
    steps.length > 0
  ) {
    const lastStep = steps[steps.length - 1];
    steps = [...steps, lastStep];
  }

  return steps;
}

export function traceSteps(
  fairway: FairwayGrid,
  start: GridCoord,
  steps: StepDirection[],
  options?: {
    skyShot?: boolean;
    ignoreHazard?: boolean;
    chosenDirection?: "F" | "B" | "L" | "R";
    chosenDistance?: number;
    chosenCurveSteps?: StepDirection[];
  },
): ThrowResolution {
  const skyShot = Boolean(options?.skyShot);
  const ignoreHazard = Boolean(options?.ignoreHazard);

  let cur: GridCoord = { ...start };
  let lastSafe: GridCoord = { ...start };
  const traced: PathStepTrace[] = [];
  let blockedByTree = false;
  let treeCoord: GridCoord | undefined;

  for (const step of steps) {
    const delta = STEP_DELTAS[step];
    const next: GridCoord = {
      row: cur.row + delta.dr,
      col: cur.col + delta.dc,
    };
    const inBounds =
      next.col >= 1 &&
      next.col <= fairway.cols &&
      next.row >= 1 &&
      next.row <= fairway.totalRows;
    const terrain = getTerrainAt(fairway, next.row, next.col);

    if (terrain === "tree" && !skyShot) {
      blockedByTree = true;
      treeCoord = next;
      traced.push({
        coord: next,
        inBounds,
        terrain,
        blockedByTree: true,
      });
      break;
    }

    traced.push({
      coord: next,
      inBounds,
      terrain,
      ignoredTree: terrain === "tree" && skyShot,
    });

    cur = next;

    if (inBounds && terrain !== "water" && terrain !== "ob" && terrain !== "basket") {
      lastSafe = { ...next };
    }
  }

  const rawEndCoord = { ...cur };
  const endTerrain = getTerrainAt(fairway, rawEndCoord.row, rawEndCoord.col);

  let finalCoord = rawEndCoord;
  let penalty: 0 | 1 = 0;
  let penaltyReason: "water" | "ob" | "hazard" | undefined;
  let hazardNegated = false;

  if (endTerrain === "water" || endTerrain === "ob") {
    finalCoord = { ...lastSafe };
    penalty = 1;
    penaltyReason = endTerrain;
  } else if (endTerrain === "hazard") {
    finalCoord = { ...rawEndCoord };
    if (ignoreHazard) {
      penalty = 0;
      hazardNegated = true;
    } else {
      penalty = 1;
      penaltyReason = "hazard";
    }
  }

  const holedOut =
    penalty === 0 &&
    finalCoord.row === fairway.basket.row &&
    finalCoord.col === fairway.basket.col;

  return {
    start,
    steps: traced,
    finalCoord,
    rawEndCoord,
    blockedByTree,
    treeCoord,
    penalty,
    penaltyReason,
    hazardNegated,
    holedOut,
    totalStrokeCost: penalty === 1 ? 2 : 1,
    chosenDirection: options?.chosenDirection,
    chosenDistance: options?.chosenDistance,
    chosenCurveSteps: options?.chosenCurveSteps,
  };
}

export function isPutterCard(def: CardDefinition): boolean {
  return def.tier === "putter" && Boolean(def.putterStyle && def.putterStyle !== "none");
}

export function getPutterOptions(
  fairway: FairwayGrid,
  start: GridCoord,
  throwDef: CardDefinition,
  effectDef?: CardDefinition | null,
  tailwindMode: TailwindMode = "distance",
): PutterOption[] {
  const style = throwDef.putterStyle;
  if (!style || style === "none") return [];

  const effectKind = effectDef?.effectKind;
  const skyShot = effectKind === "sky_shot";
  const ignoreHazard = effectKind === "tailwind" && tailwindMode === "ignore_hazard";
  const options: PutterOption[] = [];

  if (style === "omni_1" || style === "omni_2" || style === "omni_3") {
    const maxDist = style === "omni_1" ? 1 : style === "omni_2" ? 2 : 3;
    const dirs: Array<{ dir: "F" | "B" | "L" | "R"; label: string }> = [
      { dir: "F", label: "Fwd" },
      { dir: "L", label: "Left" },
      { dir: "R", label: "Right" },
      { dir: "B", label: "Back" },
    ];

    for (const { dir, label } of dirs) {
      for (let dist = 1; dist <= maxDist; dist++) {
        const baseSteps: StepDirection[] = Array.from({ length: dist }, () => dir);
        const finalSteps = applyEffectToSteps(baseSteps, effectKind, tailwindMode, dir);
        const resolution = traceSteps(fairway, start, finalSteps, {
          skyShot,
          ignoreHazard,
          chosenDirection: dir,
          chosenDistance: dist,
        });
        options.push({
          id: `${dir}_${dist}`,
          label: `${label} ${dist}`,
          steps: finalSteps,
          direction: dir,
          distance: dist,
          resolution,
        });
      }
    }
    return options;
  }

  if (style === "curve_left" || style === "curve_right") {
    const turn: StepDirection = style === "curve_left" ? "L" : "R";
    const turnLabel = style === "curve_left" ? "Left" : "Right";
    const variants: Array<{ id: string; label: string; base: StepDirection[] }> = [
      { id: "f1", label: "1 Fwd", base: ["F"] },
      { id: "f1_t", label: `1 Fwd, 1 ${turnLabel}`, base: ["F", turn] },
      { id: "f2", label: "2 Fwd", base: ["F", "F"] },
      { id: "f2_t", label: `2 Fwd, 1 ${turnLabel}`, base: ["F", "F", turn] },
    ];

    for (const v of variants) {
      const finalSteps = applyEffectToSteps(v.base, effectKind, tailwindMode);
      const resolution = traceSteps(fairway, start, finalSteps, {
        skyShot,
        ignoreHazard,
        chosenCurveSteps: v.base,
      });
      options.push({
        id: v.id,
        label: v.label,
        steps: finalSteps,
        resolution,
      });
    }
  }

  return options;
}

export function resolveNonPutterThrow(
  fairway: FairwayGrid,
  start: GridCoord,
  throwDefId: string,
  effectDefId?: string | null,
  tailwindMode: TailwindMode = "distance",
): ThrowResolution {
  const throwDef = getCardDef(throwDefId);
  const effectDef = effectDefId ? getCardDef(effectDefId) : null;
  const effectKind = effectDef?.effectKind;
  const baseSteps = throwDef.steps ?? [];
  const finalSteps = applyEffectToSteps(baseSteps, effectKind, tailwindMode);
  return traceSteps(fairway, start, finalSteps, {
    skyShot: effectKind === "sky_shot",
    ignoreHazard: effectKind === "tailwind" && tailwindMode === "ignore_hazard",
  });
}

export function manhattanDistance(a: GridCoord, b: GridCoord): number {
  return Math.abs(a.row - b.row) + Math.abs(a.col - b.col);
}
