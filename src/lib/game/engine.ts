import { createFullDeck, drawCards, getCardDef, isEffectCard, isThrowCard } from "./deck";
import { buildFairway } from "./layouts";
import { getPutterOptions, isPutterCard, resolveNonPutterThrow } from "./physics";
import {
  DISC_COLORS,
  type CardInstance,
  type MatchSettings,
  type MatchState,
  type PlayerState,
  type TailwindMode,
  type ThrowResolution,
} from "./types";

const HAND_SIZE = 7;

export function makeId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export function createPlayer(params: {
  id: string;
  name: string;
  colorId: string;
  isBot: boolean;
  isHost: boolean;
}): PlayerState {
  return {
    id: params.id,
    name: params.name,
    colorId: params.colorId,
    isBot: params.isBot,
    isHost: params.isHost,
    position: { row: 1, col: 3 },
    hand: [],
    handCount: 0,
    throwsPile: [],
    holedOut: false,
    holeStrokes: [],
    currentHoleStrokes: 0,
    connected: true,
  };
}

export function getNextAvailableColor(usedColorIds: string[]): string {
  const found = DISC_COLORS.find((c) => !usedColorIds.includes(c.id));
  return found ? found.id : DISC_COLORS[usedColorIds.length % DISC_COLORS.length].id;
}

export function createLobbyState(params: {
  roomCode: string;
  hostId: string;
  hostName: string;
  hostColorId: string;
  settings: MatchSettings;
}): MatchState {
  const fairway = buildFairway(params.settings.difficulty, params.settings.fairwayLength);
  const host = createPlayer({
    id: params.hostId,
    name: params.hostName,
    colorId: params.hostColorId,
    isBot: false,
    isHost: true,
  });

  return {
    roomCode: params.roomCode,
    mode: "multiplayer",
    phase: "lobby",
    settings: params.settings,
    holeNumber: 1,
    fairway,
    players: [host],
    activePlayerIndex: 0,
    deck: [],
    discardPile: [],
    log: [],
    lastThrowTrace: null,
    version: 1,
  };
}

export function startMatchFromState(state: MatchState): MatchState {
  let deck = createFullDeck();
  let discardPile: CardInstance[] = [];
  const fairway = buildFairway(state.settings.difficulty, state.settings.fairwayLength);

  const players: PlayerState[] = state.players.map((p) => {
    const res = drawCards(deck, discardPile, HAND_SIZE);
    deck = res.deck;
    discardPile = res.discardPile;
    return {
      ...p,
      position: { ...fairway.tee },
      hand: res.drawn,
      handCount: res.drawn.length,
      throwsPile: [],
      holedOut: false,
      holeStrokes: [],
      currentHoleStrokes: 0,
    };
  });

  return {
    ...state,
    phase: "playing",
    holeNumber: 1,
    fairway,
    players,
    activePlayerIndex: 0,
    deck,
    discardPile,
    log: [],
    lastThrowTrace: null,
    version: state.version + 1,
  };
}

export function createSoloMatch(params: {
  playerId: string;
  playerName: string;
  playerColorId: string;
  botCount: number;
  settings: MatchSettings;
}): MatchState {
  const human = createPlayer({
    id: params.playerId,
    name: params.playerName,
    colorId: params.playerColorId,
    isBot: false,
    isHost: true,
  });

  const players: PlayerState[] = [human];
  const usedColors = [params.playerColorId];
  const clampedBots = Math.max(1, Math.min(3, params.botCount));

  for (let i = 1; i <= clampedBots; i++) {
    const colorId = getNextAvailableColor(usedColors);
    usedColors.push(colorId);
    players.push(
      createPlayer({
        id: `bot_${i}`,
        name: `Bot ${i}`,
        colorId,
        isBot: true,
        isHost: false,
      }),
    );
  }

  const base: MatchState = {
    roomCode: null,
    mode: "solo",
    phase: "lobby",
    settings: params.settings,
    holeNumber: 1,
    fairway: buildFairway(params.settings.difficulty, params.settings.fairwayLength),
    players,
    activePlayerIndex: 0,
    deck: [],
    discardPile: [],
    log: [],
    lastThrowTrace: null,
    version: 0,
  };

  return startMatchFromState(base);
}

function advanceTurnOrFinishHole(state: MatchState): MatchState {
  const allHoledOut = state.players.every((p) => p.holedOut);
  if (allHoledOut) {
    const updatedPlayers = state.players.map((p) => ({
      ...p,
      holeStrokes: [...p.holeStrokes, p.currentHoleStrokes],
    }));

    const isLastHole = state.holeNumber >= state.settings.roundLength;
    return {
      ...state,
      players: updatedPlayers,
      phase: isLastHole ? "match_complete" : "hole_complete",
      version: state.version + 1,
    };
  }

  const count = state.players.length;
  let nextIdx = (state.activePlayerIndex + 1) % count;
  for (let i = 0; i < count; i++) {
    if (!state.players[nextIdx].holedOut) break;
    nextIdx = (nextIdx + 1) % count;
  }

  return {
    ...state,
    activePlayerIndex: nextIdx,
    version: state.version + 1,
  };
}

export function applyThrowAction(
  state: MatchState,
  params: {
    playerId: string;
    throwCardUid: string;
    effectCardUid?: string;
    tailwindMode?: TailwindMode;
    putterOptionId?: string;
  },
): MatchState {
  if (state.phase !== "playing") {
    throw new Error("Match is not active");
  }

  const activePlayer = state.players[state.activePlayerIndex];
  if (!activePlayer || activePlayer.id !== params.playerId) {
    throw new Error("Not your turn");
  }

  const throwCard = activePlayer.hand.find((c) => c.uid === params.throwCardUid);
  if (!throwCard) {
    throw new Error("Throw card not found in hand");
  }
  const throwDef = getCardDef(throwCard.defId);
  if (!isThrowCard(throwDef)) {
    throw new Error("Selected card is not a Throw card");
  }

  let effectCard: CardInstance | undefined;
  let effectDef = null;
  if (params.effectCardUid) {
    effectCard = activePlayer.hand.find((c) => c.uid === params.effectCardUid);
    if (!effectCard) {
      throw new Error("Effect card not found in hand");
    }
    effectDef = getCardDef(effectCard.defId);
    if (!isEffectCard(effectDef) || effectDef.effectKind === "clean_mulligan") {
      throw new Error("Invalid Effect card for Throw");
    }
  }

  const tailwindMode: TailwindMode = params.tailwindMode ?? "distance";
  let resolution: ThrowResolution;

  if (isPutterCard(throwDef)) {
    const options = getPutterOptions(
      state.fairway,
      activePlayer.position,
      throwDef,
      effectDef,
      tailwindMode,
    );
    const chosen =
      options.find((o) => o.id === params.putterOptionId) ?? options[0];
    if (!chosen) {
      throw new Error("No valid putter option found");
    }
    resolution = chosen.resolution;
  } else {
    resolution = resolveNonPutterThrow(
      state.fairway,
      activePlayer.position,
      throwCard.defId,
      effectCard?.defId,
      tailwindMode,
    );
  }

  const playedUids = new Set([throwCard.uid]);
  const playedCards: CardInstance[] = [throwCard];
  if (effectCard) {
    playedUids.add(effectCard.uid);
    playedCards.push(effectCard);
  }

  const remainingHand = activePlayer.hand.filter((c) => !playedUids.has(c.uid));
  const discardPile = [...state.discardPile, ...playedCards];
  const need = Math.max(0, HAND_SIZE - remainingHand.length);
  const drawResult = drawCards(state.deck, discardPile, need);
  const nextHand = [...remainingHand, ...drawResult.drawn];

  const updatedPlayer: PlayerState = {
    ...activePlayer,
    position: { ...resolution.finalCoord },
    hand: nextHand,
    handCount: nextHand.length,
    throwsPile: [...activePlayer.throwsPile, ...playedCards],
    holedOut: resolution.holedOut,
    currentHoleStrokes: activePlayer.currentHoleStrokes + resolution.totalStrokeCost,
  };

  const players = state.players.map((p, idx) =>
    idx === state.activePlayerIndex ? updatedPlayer : p,
  );

  const effectSuffix = effectDef
    ? effectDef.effectKind === "tailwind"
      ? ` + Tailwind (${tailwindMode === "ignore_hazard" ? "Ignore Hazard" : "+1"})`
      : ` + ${effectDef.name}`
    : "";

  let outcomeNote = "";
  if (resolution.holedOut) {
    outcomeNote = " — Holed Out!";
  } else if (resolution.penaltyReason === "water") {
    outcomeNote = " (Water +1)";
  } else if (resolution.penaltyReason === "ob") {
    outcomeNote = " (OB +1)";
  } else if (resolution.penaltyReason === "hazard") {
    outcomeNote = " (Hazard +1)";
  } else if (resolution.hazardNegated) {
    outcomeNote = " (Hazard ignored)";
  } else if (resolution.blockedByTree) {
    outcomeNote = " (Tree block)";
  }

  const summary = `${activePlayer.name} played ${throwDef.name}${effectSuffix}${outcomeNote}`;

  const logEntry = {
    id: makeId("log"),
    hole: state.holeNumber,
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    colorId: activePlayer.colorId,
    action: resolution.holedOut ? ("hole_out" as const) : ("throw" as const),
    summary,
    strokeDelta: resolution.totalStrokeCost,
    penaltyReason: resolution.penaltyReason,
    blockedByTree: resolution.blockedByTree,
    holedOut: resolution.holedOut,
    timestamp: Date.now(),
  };

  const nextState: MatchState = {
    ...state,
    players,
    deck: drawResult.deck,
    discardPile: drawResult.discardPile,
    log: [logEntry, ...state.log].slice(0, 40),
    lastThrowTrace: {
      playerId: activePlayer.id,
      playerName: activePlayer.name,
      colorId: activePlayer.colorId,
      cardName: throwDef.name,
      effectName: effectDef?.name,
      resolution,
      timestamp: Date.now(),
    },
  };

  return advanceTurnOrFinishHole(nextState);
}

export function applyRedrawAction(
  state: MatchState,
  params: {
    playerId: string;
    discardUids: string[];
  },
): MatchState {
  if (state.phase !== "playing") {
    throw new Error("Match is not active");
  }
  const activePlayer = state.players[state.activePlayerIndex];
  if (!activePlayer || activePlayer.id !== params.playerId) {
    throw new Error("Not your turn");
  }

  const discardSet = new Set(params.discardUids);
  const discarded = activePlayer.hand.filter((c) => discardSet.has(c.uid));
  if (discarded.length === 0) {
    throw new Error("Select at least 1 card to discard.");
  }
  const kept = activePlayer.hand.filter((c) => !discardSet.has(c.uid));

  // Draw from existing deck + prior discard pile first so newly discarded cards aren't immediately redrawn
  const need = Math.max(0, HAND_SIZE - kept.length);
  const firstDraw = drawCards(state.deck, state.discardPile, need);
  let nextDeck = firstDraw.deck;
  let nextDiscard = [...firstDraw.discardPile, ...discarded];
  let drawn = firstDraw.drawn;

  if (drawn.length < need) {
    const secondDraw = drawCards(nextDeck, nextDiscard, need - drawn.length);
    drawn = [...drawn, ...secondDraw.drawn];
    nextDeck = secondDraw.deck;
    nextDiscard = secondDraw.discardPile;
  }

  const nextHand = [...kept, ...drawn];

  const updatedPlayer: PlayerState = {
    ...activePlayer,
    hand: nextHand,
    handCount: nextHand.length,
    currentHoleStrokes: activePlayer.currentHoleStrokes + 1,
  };

  const players = state.players.map((p, idx) =>
    idx === state.activePlayerIndex ? updatedPlayer : p,
  );

  const logEntry = {
    id: makeId("log"),
    hole: state.holeNumber,
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    colorId: activePlayer.colorId,
    action: "redraw" as const,
    summary: `${activePlayer.name} took a Redraw (${discarded.length} cards, +1 stroke)`,
    strokeDelta: 1,
    timestamp: Date.now(),
  };

  return advanceTurnOrFinishHole({
    ...state,
    players,
    deck: nextDeck,
    discardPile: nextDiscard,
    log: [logEntry, ...state.log].slice(0, 40),
    lastThrowTrace: null,
  });
}

export function applyCleanMulliganAction(
  state: MatchState,
  params: {
    playerId: string;
    cleanMulliganUid: string;
    discardUids: string[];
  },
): MatchState {
  if (state.phase !== "playing") {
    throw new Error("Match is not active");
  }
  const activePlayer = state.players[state.activePlayerIndex];
  if (!activePlayer || activePlayer.id !== params.playerId) {
    throw new Error("Not your turn");
  }

  const mulliganCard = activePlayer.hand.find((c) => c.uid === params.cleanMulliganUid);
  if (!mulliganCard || getCardDef(mulliganCard.defId).effectKind !== "clean_mulligan") {
    throw new Error("Clean Mulligan card not found in hand");
  }

  const extraDiscardSet = new Set(
    params.discardUids.filter((uid) => uid !== mulliganCard.uid),
  );
  const extraDiscards = activePlayer.hand.filter((c) => extraDiscardSet.has(c.uid));
  if (activePlayer.hand.length > 1 && extraDiscards.length === 0) {
    throw new Error("Select at least 1 card to discard.");
  }

  const discardSet = new Set([mulliganCard.uid, ...extraDiscardSet]);
  const discarded = activePlayer.hand.filter((c) => discardSet.has(c.uid));
  const kept = activePlayer.hand.filter((c) => !discardSet.has(c.uid));

  const need = Math.max(0, HAND_SIZE - kept.length);
  const firstDraw = drawCards(state.deck, state.discardPile, need);
  let nextDeck = firstDraw.deck;
  let nextDiscard = [...firstDraw.discardPile, ...discarded];
  let drawn = firstDraw.drawn;

  if (drawn.length < need) {
    const secondDraw = drawCards(nextDeck, nextDiscard, need - drawn.length);
    drawn = [...drawn, ...secondDraw.drawn];
    nextDeck = secondDraw.deck;
    nextDiscard = secondDraw.discardPile;
  }

  const nextHand = [...kept, ...drawn];

  const updatedPlayer: PlayerState = {
    ...activePlayer,
    hand: nextHand,
    handCount: nextHand.length,
    throwsPile: [...activePlayer.throwsPile, mulliganCard],
  };

  const players = state.players.map((p, idx) =>
    idx === state.activePlayerIndex ? updatedPlayer : p,
  );

  const logEntry = {
    id: makeId("log"),
    hole: state.holeNumber,
    playerId: activePlayer.id,
    playerName: activePlayer.name,
    colorId: activePlayer.colorId,
    action: "clean_mulligan" as const,
    summary: `${activePlayer.name} played Clean Mulligan (${discarded.length - 1} redrawn, 0 penalty)`,
    strokeDelta: 0,
    timestamp: Date.now(),
  };

  return advanceTurnOrFinishHole({
    ...state,
    players,
    deck: nextDeck,
    discardPile: nextDiscard,
    log: [logEntry, ...state.log].slice(0, 40),
    lastThrowTrace: null,
  });
}

export function advanceToNextHole(state: MatchState): MatchState {
  if (state.phase !== "hole_complete") return state;

  const nextHole = state.holeNumber + 1;
  const fairway = buildFairway(state.settings.difficulty, state.settings.fairwayLength);

  // Honor order: player with lowest strokes on previous hole tees off first
  let bestIdx = 0;
  let bestStrokes = Infinity;
  state.players.forEach((p, idx) => {
    const prev = p.holeStrokes[p.holeStrokes.length - 1] ?? 99;
    if (prev < bestStrokes) {
      bestStrokes = prev;
      bestIdx = idx;
    }
  });

  const players = state.players.map((p) => ({
    ...p,
    position: { ...fairway.tee },
    holedOut: false,
    currentHoleStrokes: 0,
  }));

  return {
    ...state,
    phase: "playing",
    holeNumber: nextHole,
    fairway,
    players,
    activePlayerIndex: bestIdx,
    lastThrowTrace: null,
    version: state.version + 1,
  };
}

export function getPlayerTotalStrokes(
  player: PlayerState,
  phase: MatchState["phase"] = "playing",
): number {
  const completed = player.holeStrokes.reduce((acc, s) => acc + s, 0);
  return phase === "playing" ? completed + player.currentHoleStrokes : completed;
}

export function sanitizeStateForPlayer(
  state: MatchState,
  viewerPlayerId: string | null,
): MatchState {
  return {
    ...state,
    deck: [], // never leak deck order to clients
    players: state.players.map((p) => {
      if (viewerPlayerId && p.id === viewerPlayerId) {
        return p;
      }
      return {
        ...p,
        hand: [],
        handCount: p.hand.length || p.handCount,
      };
    }),
  };
}
