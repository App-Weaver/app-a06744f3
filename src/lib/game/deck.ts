import type { CardDefinition, CardInstance } from "./types";

export const CARD_DEFINITIONS: CardDefinition[] = [
  // Distance Drivers (Red) - 10 Cards
  {
    defId: "dd_straight_bomb",
    name: "Straight Bomb",
    tier: "distance",
    qty: 2,
    description: "6 forward",
    steps: ["F", "F", "F", "F", "F", "F"],
  },
  {
    defId: "dd_hyzer_left",
    name: "Sweeping Hyzer Left",
    tier: "distance",
    qty: 2,
    description: "5 forward, then 2 left",
    steps: ["F", "F", "F", "F", "F", "L", "L"],
  },
  {
    defId: "dd_anhyzer_right",
    name: "Sweeping Anhyzer Right",
    tier: "distance",
    qty: 2,
    description: "5 forward, then 2 right",
    steps: ["F", "F", "F", "F", "F", "R", "R"],
  },
  {
    defId: "dd_cutter_left",
    name: "Diagonal Cutter Left",
    tier: "distance",
    qty: 1,
    description: "2 forward, 2 diag left, 1 forward",
    steps: ["F", "F", "FL", "FL", "F"],
  },
  {
    defId: "dd_cutter_right",
    name: "Diagonal Cutter Right",
    tier: "distance",
    qty: 1,
    description: "2 forward, 2 diag right, 1 forward",
    steps: ["F", "F", "FR", "FR", "F"],
  },
  {
    defId: "dd_scurve_left",
    name: "Power S-Curve Left",
    tier: "distance",
    qty: 1,
    description: "2 fwd, 1 left, 2 fwd, 1 right",
    steps: ["F", "F", "L", "F", "F", "R"],
  },
  {
    defId: "dd_scurve_right",
    name: "Power S-Curve Right",
    tier: "distance",
    qty: 1,
    description: "2 fwd, 1 right, 2 fwd, 1 left",
    steps: ["F", "F", "R", "F", "F", "L"],
  },

  // Fairway Drivers (Yellow) - 12 Cards
  {
    defId: "fd_straight",
    name: "Straight Fairway",
    tier: "fairway",
    qty: 2,
    description: "4 forward",
    steps: ["F", "F", "F", "F"],
  },
  {
    defId: "fd_fade_left",
    name: "Fade Left Fairway",
    tier: "fairway",
    qty: 2,
    description: "4 forward, then 1 left",
    steps: ["F", "F", "F", "F", "L"],
  },
  {
    defId: "fd_fade_right",
    name: "Fade Right Fairway",
    tier: "fairway",
    qty: 2,
    description: "4 forward, then 1 right",
    steps: ["F", "F", "F", "F", "R"],
  },
  {
    defId: "fd_diag_left",
    name: "Diagonal Fairway Left",
    tier: "fairway",
    qty: 2,
    description: "2 forward, then 2 diag left",
    steps: ["F", "F", "FL", "FL"],
  },
  {
    defId: "fd_diag_right",
    name: "Diagonal Fairway Right",
    tier: "fairway",
    qty: 2,
    description: "2 forward, then 2 diag right",
    steps: ["F", "F", "FR", "FR"],
  },
  {
    defId: "fd_zigzag_left",
    name: "Zig-Zag Fairway Left",
    tier: "fairway",
    qty: 1,
    description: "2 fwd, 1 left, 1 fwd, 1 left",
    steps: ["F", "F", "L", "F", "L"],
  },
  {
    defId: "fd_zigzag_right",
    name: "Zig-Zag Fairway Right",
    tier: "fairway",
    qty: 1,
    description: "2 fwd, 1 right, 1 fwd, 1 right",
    steps: ["F", "F", "R", "F", "R"],
  },

  // Mid-Ranges (Blue) - 12 Cards
  {
    defId: "mr_straight",
    name: "Straight Mid",
    tier: "midrange",
    qty: 2,
    description: "3 forward",
    steps: ["F", "F", "F"],
  },
  {
    defId: "mr_dogleg_left",
    name: "Dogleg Mid Left",
    tier: "midrange",
    qty: 2,
    description: "2 forward, then 1 left",
    steps: ["F", "F", "L"],
  },
  {
    defId: "mr_dogleg_right",
    name: "Dogleg Mid Right",
    tier: "midrange",
    qty: 2,
    description: "2 forward, then 1 right",
    steps: ["F", "F", "R"],
  },
  {
    defId: "mr_diag_left",
    name: "Diagonal Mid Left",
    tier: "midrange",
    qty: 2,
    description: "1 forward, then 2 diag left",
    steps: ["F", "FL", "FL"],
  },
  {
    defId: "mr_diag_right",
    name: "Diagonal Mid Right",
    tier: "midrange",
    qty: 2,
    description: "1 forward, then 2 diag right",
    steps: ["F", "FR", "FR"],
  },
  {
    defId: "mr_hook_left",
    name: "Scramble Hook Left",
    tier: "midrange",
    qty: 1,
    description: "1 fwd, 2 left, 1 forward",
    steps: ["F", "L", "L", "F"],
  },
  {
    defId: "mr_hook_right",
    name: "Scramble Hook Right",
    tier: "midrange",
    qty: 1,
    description: "1 fwd, 2 right, 1 forward",
    steps: ["F", "R", "R", "F"],
  },

  // Putters (Green) - 11 Cards
  {
    defId: "pt_tap_in",
    name: "Tap-In Putter",
    tier: "putter",
    qty: 3,
    description: "1 square any orthogonal",
    putterStyle: "omni_1",
  },
  {
    defId: "pt_approach",
    name: "Approach Putter",
    tier: "putter",
    qty: 4,
    description: "1–2 squares any orthogonal",
    putterStyle: "omni_2",
  },
  {
    defId: "pt_glide",
    name: "Glide Putter",
    tier: "putter",
    qty: 2,
    description: "1–3 squares any orthogonal",
    putterStyle: "omni_3",
  },
  {
    defId: "pt_curve_left",
    name: "Curving Putter Left",
    tier: "putter",
    qty: 1,
    description: "1–2 forward, then 1 left",
    putterStyle: "curve_left",
  },
  {
    defId: "pt_curve_right",
    name: "Curving Putter Right",
    tier: "putter",
    qty: 1,
    description: "1–2 forward, then 1 right",
    putterStyle: "curve_right",
  },

  // Effect Cards (Purple) - 18 Cards
  {
    defId: "ef_sky_shot",
    name: "Sky Shot",
    tier: "effect",
    qty: 3,
    description: "Ignore all Trees along path",
    effectKind: "sky_shot",
  },
  {
    defId: "ef_run_up",
    name: "Run Up",
    tier: "effect",
    qty: 3,
    description: "+1 forward at start of throw",
    effectKind: "run_up",
  },
  {
    defId: "ef_skip_shot",
    name: "Skip Shot",
    tier: "effect",
    qty: 3,
    description: "+1 square at end in final dir",
    effectKind: "skip_shot",
  },
  {
    defId: "ef_tailwind",
    name: "Tailwind",
    tier: "effect",
    qty: 3,
    description: "+1 at end OR ignore Hazard",
    effectKind: "tailwind",
  },
  {
    defId: "ef_clean_mulligan",
    name: "Clean Mulligan",
    tier: "effect",
    qty: 3,
    description: "Redraw hand with 0 penalty",
    effectKind: "clean_mulligan",
  },
  {
    defId: "ef_flip_card",
    name: "Flip Card",
    tier: "effect",
    qty: 3,
    description: "Mirror Left ↔ Right on Throw",
    effectKind: "flip_card",
  },
];

export const CARD_DEF_MAP: Record<string, CardDefinition> = Object.fromEntries(
  CARD_DEFINITIONS.map((def) => [def.defId, def]),
);

export function getCardDef(defId: string): CardDefinition {
  const def = CARD_DEF_MAP[defId];
  if (!def) {
    throw new Error(`Unknown card definition: ${defId}`);
  }
  return def;
}

export function isThrowCard(def: CardDefinition): boolean {
  return def.tier !== "effect";
}

export function isEffectCard(def: CardDefinition): boolean {
  return def.tier === "effect";
}

export function shuffleArray<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createFullDeck(): CardInstance[] {
  const cards: CardInstance[] = [];
  let seq = 1;
  for (const def of CARD_DEFINITIONS) {
    for (let i = 0; i < def.qty; i++) {
      cards.push({
        uid: `c_${seq}_${def.defId}_${i + 1}`,
        defId: def.defId,
      });
      seq++;
    }
  }
  return shuffleArray(cards);
}

export function drawCards(
  deck: CardInstance[],
  discardPile: CardInstance[],
  count: number,
): { drawn: CardInstance[]; deck: CardInstance[]; discardPile: CardInstance[] } {
  let currentDeck = [...deck];
  let currentDiscard = [...discardPile];
  const drawn: CardInstance[] = [];

  for (let i = 0; i < count; i++) {
    if (currentDeck.length === 0) {
      if (currentDiscard.length === 0) break;
      currentDeck = shuffleArray(currentDiscard);
      currentDiscard = [];
    }
    const next = currentDeck.pop();
    if (next) drawn.push(next);
  }

  return { drawn, deck: currentDeck, discardPile: currentDiscard };
}

const HAND_TIER_ORDER: Record<CardDefinition["tier"], number> = {
  distance: 0,
  fairway: 1,
  midrange: 2,
  putter: 3,
  effect: 4,
};

export function sortHandByTier(hand: CardInstance[]): CardInstance[] {
  return [...hand].sort((a, b) => {
    const defA = getCardDef(a.defId);
    const defB = getCardDef(b.defId);
    const tierDiff = HAND_TIER_ORDER[defA.tier] - HAND_TIER_ORDER[defB.tier];
    if (tierDiff !== 0) return tierDiff;
    const nameDiff = defA.name.localeCompare(defB.name);
    if (nameDiff !== 0) return nameDiff;
    return a.uid.localeCompare(b.uid);
  });
}
