"use client";

import type { CareerMastery, Difficulty, MatchState, RoundLength } from "./game/types";

const PLAYER_ID_KEY = "discards_player_id_v1";
const PREFS_KEY = "discards_prefs_v1";
const MASTERY_KEY = "discards_mastery_v1";
const SAVED_SESSION_KEY = "discards_active_session_v1";

export type SavedGameSession =
  | {
      mode: "solo";
      autoResume: boolean;
      savedAt: number;
      match: MatchState;
    }
  | {
      mode: "multiplayer";
      autoResume: boolean;
      savedAt: number;
      roomCode: string;
      playerId: string;
      holeNumber: number;
      roundLength: RoundLength;
      difficulty: Difficulty;
    };

export function loadSavedGameSession(): SavedGameSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(SAVED_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SavedGameSession;
    if (!parsed || typeof parsed !== "object") return null;
    if (parsed.mode === "solo") {
      if (
        !parsed.match ||
        !Array.isArray(parsed.match.players) ||
        !parsed.match.fairway ||
        (parsed.match.phase !== "playing" && parsed.match.phase !== "hole_complete")
      ) {
        return null;
      }
      return parsed;
    }
    if (parsed.mode === "multiplayer" && typeof parsed.roomCode === "string" && parsed.roomCode) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGameSession(session: SavedGameSession) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(SAVED_SESSION_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function clearSavedGameSession() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(SAVED_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export interface LocalPrefs {
  displayName: string;
  colorId: string;
  muted: boolean;
}

const DEFAULT_PREFS: LocalPrefs = {
  displayName: "Player 1",
  colorId: "coral",
  muted: false,
};

export const DEFAULT_CAREER_MASTERY: CareerMastery = {
  displayName: "Player 1",
  roundsCompleted: 0,
  holesCompleted: 0,
  totalThrows: 0,
  holeOuts: 0,
  bestRound3: {},
  bestRound9: {},
  clearedDifficulties: [],
  unlockedStamps: [],
};

export function getOrCreateLocalPlayerId(): string {
  if (typeof window === "undefined") return "p_server";
  const existing = window.localStorage.getItem(PLAYER_ID_KEY);
  if (existing && existing.length >= 6) return existing;
  const created = `p_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
  window.localStorage.setItem(PLAYER_ID_KEY, created);
  return created;
}

export function loadLocalPrefs(): LocalPrefs {
  if (typeof window === "undefined") return DEFAULT_PREFS;
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<LocalPrefs>;
    return {
      displayName: parsed.displayName?.trim() || DEFAULT_PREFS.displayName,
      colorId: parsed.colorId || DEFAULT_PREFS.colorId,
      muted: Boolean(parsed.muted),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function saveLocalPrefs(prefs: LocalPrefs) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadCareerMastery(): CareerMastery {
  if (typeof window === "undefined") return DEFAULT_CAREER_MASTERY;
  try {
    const raw = window.localStorage.getItem(MASTERY_KEY);
    if (!raw) return DEFAULT_CAREER_MASTERY;
    const parsed = JSON.parse(raw) as Partial<CareerMastery>;
    return {
      ...DEFAULT_CAREER_MASTERY,
      ...parsed,
      bestRound3: parsed.bestRound3 ?? {},
      bestRound9: parsed.bestRound9 ?? {},
      clearedDifficulties: Array.isArray(parsed.clearedDifficulties)
        ? parsed.clearedDifficulties
        : [],
      unlockedStamps: Array.isArray(parsed.unlockedStamps)
        ? parsed.unlockedStamps
        : [],
    };
  } catch {
    return DEFAULT_CAREER_MASTERY;
  }
}

export function saveCareerMastery(mastery: CareerMastery) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(MASTERY_KEY, JSON.stringify(mastery));
  } catch {
    // Ignore storage quota errors
  }
}

export function recordRoundInMastery(
  current: CareerMastery,
  params: {
    difficulty: Difficulty;
    roundLength: RoundLength;
    totalStrokes: number;
    won: boolean;
  },
): CareerMastery {
  const next: CareerMastery = {
    ...current,
    roundsCompleted: current.roundsCompleted + 1,
    holesCompleted: current.holesCompleted + params.roundLength,
    totalThrows: current.totalThrows + params.totalStrokes,
    holeOuts: current.holeOuts + params.roundLength,
    bestRound3: { ...current.bestRound3 },
    bestRound9: { ...current.bestRound9 },
    clearedDifficulties: [...current.clearedDifficulties],
    unlockedStamps: [...current.unlockedStamps],
  };

  if (params.roundLength === 3) {
    const prev = next.bestRound3[params.difficulty];
    if (prev === undefined || params.totalStrokes < prev) {
      next.bestRound3[params.difficulty] = params.totalStrokes;
    }
  } else {
    const prev = next.bestRound9[params.difficulty];
    if (prev === undefined || params.totalStrokes < prev) {
      next.bestRound9[params.difficulty] = params.totalStrokes;
    }
  }

  if (params.won && !next.clearedDifficulties.includes(params.difficulty)) {
    next.clearedDifficulties.push(params.difficulty);
  }

  if (next.roundsCompleted >= 1 && !next.unlockedStamps.includes("first_round")) {
    next.unlockedStamps.push("first_round");
  }
  if (next.roundsCompleted >= 3 && !next.unlockedStamps.includes("club_regular")) {
    next.unlockedStamps.push("club_regular");
  }
  if (next.clearedDifficulties.length >= 2 && !next.unlockedStamps.includes("tour_card")) {
    next.unlockedStamps.push("tour_card");
  }
  if (next.clearedDifficulties.includes("pro") && !next.unlockedStamps.includes("pro_champ")) {
    next.unlockedStamps.push("pro_champ");
  }

  return next;
}

export interface NextMilestone {
  label: string;
  current: number;
  target: number;
  percent: number;
}

export function getClosestMilestone(mastery: CareerMastery): NextMilestone {
  if (mastery.roundsCompleted < 3) {
    return {
      label: "Club Regular Stamp (3 Rounds)",
      current: mastery.roundsCompleted,
      target: 3,
      percent: Math.round((mastery.roundsCompleted / 3) * 100),
    };
  }
  const order: Difficulty[] = ["amateur", "casual", "veteran", "pro"];
  const nextDiff = order.find((d) => !mastery.clearedDifficulties.includes(d));
  if (nextDiff) {
    const labelName = nextDiff.charAt(0).toUpperCase() + nextDiff.slice(1);
    return {
      label: `Course Mastery (${mastery.clearedDifficulties.length}/4 · Win on ${labelName})`,
      current: mastery.clearedDifficulties.length,
      target: 4,
      percent: Math.round((mastery.clearedDifficulties.length / 4) * 100),
    };
  }
  const nextHoleGoal = Math.ceil((mastery.holesCompleted + 1) / 27) * 27;
  return {
    label: `Fairway Veteran (${mastery.holesCompleted}/${nextHoleGoal} Holes)`,
    current: mastery.holesCompleted,
    target: nextHoleGoal,
    percent: Math.min(99, Math.round((mastery.holesCompleted / nextHoleGoal) * 100)),
  };
}
