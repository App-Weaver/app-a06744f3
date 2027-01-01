import { getCardDef, isEffectCard, isThrowCard } from "./deck";
import { getTerrainAt } from "./layouts";
import {
  getPutterOptions,
  isPutterCard,
  manhattanDistance,
  resolveNonPutterThrow,
} from "./physics";
import type {
  AiDifficulty,
  CardInstance,
  FairwayGrid,
  GridCoord,
  TailwindMode,
  ThrowResolution,
} from "./types";

export type BotDecision =
  | {
      kind: "throw";
      throwCardUid: string;
      effectCardUid?: string;
      tailwindMode?: TailwindMode;
      putterOptionId?: string;
      resolution: ThrowResolution;
      score: number;
    }
  | {
      kind: "clean_mulligan";
      cleanMulliganUid: string;
      discardUids: string[];
    }
  | {
      kind: "redraw";
      discardUids: string[];
    };

function scoreResolution(
  fairway: FairwayGrid,
  start: GridCoord,
  resolution: ThrowResolution,
  throwDefId: string,
  effectDefId: string | undefined,
  aiDifficulty: AiDifficulty,
): number {
  if (resolution.holedOut) {
    // Immediate hole-out is always highest priority, slight bonus for saving effects
    return 10000 - (effectDefId ? 5 : 0);
  }

  const startDist = manhattanDistance(start, fairway.basket);
  const endDist = manhattanDistance(resolution.finalCoord, fairway.basket);
  const progress = startDist - endDist;

  let score = progress * 22;

  // Prefer getting closer to center column (Col 3) when near basket or in general
  const centerOffset = Math.abs(resolution.finalCoord.col - 3);
  score -= centerOffset * 3.5;

  // Penalties are very costly (+1 stroke is roughly equivalent to ~4-5 squares of progress)
  if (resolution.penalty === 1) {
    score -= resolution.penaltyReason === "hazard" ? 72 : 95;
  }

  // Tree block wastes card potential
  if (resolution.blockedByTree) {
    score -= 18;
  }

  // Slight cost to spending an effect card unless it yields clear value
  if (effectDefId) {
    score -= 12;
  }

  // Discourage overshooting past the basket
  if (resolution.finalCoord.row > fairway.basket.row) {
    score -= 35;
  }

  if (aiDifficulty === "hard") {
    const def = getCardDef(throwDefId);
    // Preserve putters for endgame when still far from basket
    if (def.tier === "putter" && startDist > 5) {
      score -= 16;
    }
    // Bonus for landing on clean open fairway with clear forward lane
    const endTerrain = getTerrainAt(
      fairway,
      resolution.finalCoord.row,
      resolution.finalCoord.col,
    );
    if (endTerrain === "open") {
      score += 6;
    }
    const aheadTerrain = getTerrainAt(
      fairway,
      resolution.finalCoord.row + 1,
      resolution.finalCoord.col,
    );
    if (aheadTerrain === "tree") {
      score -= 10;
    }
  }

  return score;
}

function selectRedrawDiscards(
  fairway: FairwayGrid,
  position: GridCoord,
  hand: CardInstance[],
  excludeUid?: string,
): string[] {
  const startDist = manhattanDistance(position, fairway.basket);
  const treeDirectlyAhead =
    getTerrainAt(fairway, position.row + 1, position.col) === "tree";

  const eligible = hand.filter((c) => c.uid !== excludeUid);
  const keepUids = new Set<string>();

  for (const card of eligible) {
    const def = getCardDef(card.defId);
    // Keep putters when within striking range of the basket (unless we're right next to it and still had no good play)
    if (def.tier === "putter" && startDist > 2 && startDist <= 6) {
      keepUids.add(card.uid);
    }
    // Keep Sky Shot if there is a tree blocking the lane right ahead
    if (def.effectKind === "sky_shot" && treeDirectlyAhead) {
      keepUids.add(card.uid);
    }
  }

  let discardUids = eligible
    .filter((c) => !keepUids.has(c.uid))
    .map((c) => c.uid);

  // Ensure a meaningful redraw (at least 4 cards, or all eligible cards)
  const minDiscards = Math.min(eligible.length, 4);
  if (discardUids.length < minDiscards) {
    for (const card of eligible) {
      if (!discardUids.includes(card.uid)) {
        discardUids.push(card.uid);
        if (discardUids.length >= minDiscards) break;
      }
    }
  }

  if (discardUids.length === 0) {
    discardUids = eligible.map((c) => c.uid);
  }

  return discardUids;
}

function evaluatePlayQuality(
  fairway: FairwayGrid,
  position: GridCoord,
  best: Extract<BotDecision, { kind: "throw" }> | undefined,
): { shouldCleanMulligan: boolean; shouldRedraw: boolean } {
  if (!best) {
    return { shouldCleanMulligan: true, shouldRedraw: true };
  }

  if (best.resolution.holedOut) {
    return { shouldCleanMulligan: false, shouldRedraw: false };
  }

  const { finalCoord, penalty } = best.resolution;
  const moved = finalCoord.row !== position.row || finalCoord.col !== position.col;
  const startDist = manhattanDistance(position, fairway.basket);
  const endDist = manhattanDistance(finalCoord, fairway.basket);
  const progress = startDist - endDist;

  // Check if this is a clean tactical sidestep out from directly behind a tree
  const treeAheadNow =
    getTerrainAt(fairway, position.row + 1, position.col) === "tree";
  const clearAheadAfter =
    getTerrainAt(fairway, finalCoord.row + 1, finalCoord.col) !== "tree";
  const isUsefulTreeSidestep =
    moved && penalty === 0 && treeAheadNow && clearAheadAfter && progress >= -1;

  // Clean Mulligan costs 0 strokes, so use it whenever the best play is weak or penalized
  const shouldCleanMulligan =
    !moved ||
    penalty === 1 ||
    (progress <= 1 && !isUsefulTreeSidestep) ||
    best.score < 18;

  // Regular Redraw (+1 stroke) when none of the cards offer a genuinely good play:
  // - Disc doesn't move at all (e.g. tree-blocked on step 1 or water/OB drop back to start)
  // - Penalty throw (+2 strokes total) with minimal progress
  // - Zero or negative progress toward the basket (unless cleanly sidestepping a tree)
  // - Very low overall move score (e.g. stubby tree-blocked 1-square bump)
  const shouldRedraw =
    !moved ||
    (penalty === 1 && (progress <= 2 || best.score < 5)) ||
    (progress <= 0 && !isUsefulTreeSidestep) ||
    best.score < 8;

  return { shouldCleanMulligan, shouldRedraw };
}

export function chooseBotAction(
  fairway: FairwayGrid,
  position: GridCoord,
  hand: CardInstance[],
  aiDifficulty: AiDifficulty = "medium",
): BotDecision {
  const throwCards = hand.filter((c) => isThrowCard(getCardDef(c.defId)));
  const effectCards = hand.filter((c) => isEffectCard(getCardDef(c.defId)));
  const usableEffects = effectCards.filter(
    (c) => getCardDef(c.defId).effectKind !== "clean_mulligan",
  );
  const cleanMulligan = effectCards.find(
    (c) => getCardDef(c.defId).effectKind === "clean_mulligan",
  );

  const candidates: Array<Extract<BotDecision, { kind: "throw" }>> = [];

  for (const tCard of throwCards) {
    const tDef = getCardDef(tCard.defId);
    const effectCombos: Array<{
      effectCard?: CardInstance;
      tailwindMode?: TailwindMode;
    }> = [{ effectCard: undefined }];

    for (const eCard of usableEffects) {
      const eDef = getCardDef(eCard.defId);
      if (eDef.effectKind === "tailwind") {
        effectCombos.push({ effectCard: eCard, tailwindMode: "distance" });
        effectCombos.push({ effectCard: eCard, tailwindMode: "ignore_hazard" });
      } else {
        effectCombos.push({ effectCard: eCard });
      }
    }

    for (const combo of effectCombos) {
      if (isPutterCard(tDef)) {
        const eDef = combo.effectCard ? getCardDef(combo.effectCard.defId) : null;
        const putterOpts = getPutterOptions(
          fairway,
          position,
          tDef,
          eDef,
          combo.tailwindMode ?? "distance",
        );
        for (const opt of putterOpts) {
          const score = scoreResolution(
            fairway,
            position,
            opt.resolution,
            tCard.defId,
            combo.effectCard?.defId,
            aiDifficulty,
          );
          candidates.push({
            kind: "throw",
            throwCardUid: tCard.uid,
            effectCardUid: combo.effectCard?.uid,
            tailwindMode: combo.tailwindMode,
            putterOptionId: opt.id,
            resolution: opt.resolution,
            score,
          });
        }
      } else {
        const resolution = resolveNonPutterThrow(
          fairway,
          position,
          tCard.defId,
          combo.effectCard?.defId,
          combo.tailwindMode ?? "distance",
        );
        const score = scoreResolution(
          fairway,
          position,
          resolution,
          tCard.defId,
          combo.effectCard?.defId,
          aiDifficulty,
        );
        candidates.push({
          kind: "throw",
          throwCardUid: tCard.uid,
          effectCardUid: combo.effectCard?.uid,
          tailwindMode: combo.tailwindMode,
          resolution,
          score,
        });
      }
    }
  }

  candidates.sort((a, b) => b.score - a.score);

  const best = candidates[0];
  const { shouldCleanMulligan, shouldRedraw } = evaluatePlayQuality(
    fairway,
    position,
    best,
  );

  if (cleanMulligan && shouldCleanMulligan) {
    return {
      kind: "clean_mulligan",
      cleanMulliganUid: cleanMulligan.uid,
      discardUids: selectRedrawDiscards(
        fairway,
        position,
        hand,
        cleanMulligan.uid,
      ),
    };
  }

  if (shouldRedraw) {
    return {
      kind: "redraw",
      discardUids: selectRedrawDiscards(fairway, position, hand),
    };
  }

  // Easy bots occasionally pick 2nd or 3rd best reasonable non-penalty option
  if (aiDifficulty === "easy" && !best.resolution.holedOut && candidates.length > 1) {
    const reasonable = candidates
      .slice(0, Math.min(3, candidates.length))
      .filter((c) => c.resolution.penalty === 0 && c.score >= 8);
    if (reasonable.length > 1) {
      return reasonable[Math.floor(Math.random() * reasonable.length)];
    }
  }

  return best;
}
