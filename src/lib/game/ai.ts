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

  // If no throws exist or all plays are terrible (negative progress / penalty), consider Mulligan
  if (!best || best.score < -15) {
    if (cleanMulligan) {
      // Discard non-putter weak cards or whole hand except clean mulligan
      const discardUids = hand
        .filter((c) => c.uid !== cleanMulligan.uid)
        .filter((c) => getCardDef(c.defId).tier !== "putter")
        .map((c) => c.uid);
      return {
        kind: "clean_mulligan",
        cleanMulliganUid: cleanMulligan.uid,
        discardUids:
          discardUids.length > 0
            ? discardUids
            : hand.filter((c) => c.uid !== cleanMulligan.uid).map((c) => c.uid),
      };
    }

    if (!best || best.score < -55) {
      const discardUids = hand
        .filter((c) => getCardDef(c.defId).tier !== "putter")
        .map((c) => c.uid);
      return {
        kind: "redraw",
        discardUids: discardUids.length > 0 ? discardUids : hand.map((c) => c.uid),
      };
    }
  }

  // Easy bots occasionally pick 2nd or 3rd best non-hole-out option
  if (aiDifficulty === "easy" && !best.resolution.holedOut && candidates.length > 1) {
    const pool = candidates.slice(0, Math.min(3, candidates.length));
    const pick = pool[Math.floor(Math.random() * pool.length)];
    return pick;
  }

  return best;
}
