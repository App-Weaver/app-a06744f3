"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Award,
  Bot,
  Check,
  ClipboardList,
  Copy,
  HelpCircle,
  LogIn,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Trash2,
  Users,
  Volume2,
  VolumeX,
  Wind,
  X,
} from "lucide-react";
import { SignOutButton } from "@/components/sign-out-button";
import { FairwayBoard } from "./FairwayBoard";
import {
  HoleCompleteModal,
  MatchCompleteModal,
  RulesModal,
  ScorecardDrawer,
  ScorecardTable,
} from "./GameModals";
import { CardHandFan } from "./CardHandFan";
import { chooseBotAction } from "@/lib/game/ai";
import { getCardDef, isEffectCard, isThrowCard } from "@/lib/game/deck";
import {
  advanceToNextHole,
  applyCleanMulliganAction,
  applyRedrawAction,
  applyThrowAction,
  createSoloMatch,
  getPlayerTotalStrokes,
  startMatchFromState,
} from "@/lib/game/engine";
import {
  getPutterOptions,
  isPutterCard,
  resolveNonPutterThrow,
} from "@/lib/game/physics";
import {
  DISC_COLORS,
  type AiDifficulty,
  type CareerMastery,
  type Difficulty,
  type FairwayLength,
  type GridCoord,
  type MatchSettings,
  type MatchState,
  type RoundLength,
  type TailwindMode,
  type ThrowResolution,
} from "@/lib/game/types";
import { createHubBridge } from "@/lib/hub-bridge";
import {
  clearSavedGameSession,
  DEFAULT_CAREER_MASTERY,
  getClosestMilestone,
  getOrCreateLocalPlayerId,
  loadCareerMastery,
  loadLocalPrefs,
  loadSavedGameSession,
  recordRoundInMastery,
  saveCareerMastery,
  saveGameSession,
  saveLocalPrefs,
  type SavedGameSession,
} from "@/lib/local-storage";
import {
  playCardSelect,
  playHazardThud,
  playHoleOutChains,
  playMulliganShuffle,
  playThrowWhoosh,
  playTreeHit,
  playWaterSplash,
  setAudioMuted,
} from "@/lib/sound";

function getLocalDateKey(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function DiscardsApp() {
  // Identity & Preferences
  const [playerId, setPlayerId] = useState<string>("p_local");
  const [displayName, setDisplayName] = useState<string>("Player 1");
  const [colorId, setColorId] = useState<string>("coral");
  const [muted, setMuted] = useState<boolean>(false);
  const [mastery, setMastery] = useState<CareerMastery>(DEFAULT_CAREER_MASTERY);
  const [authUser, setAuthUser] = useState<{ id: string; email: string; name: string } | null>(
    null,
  );
  const [savingName, setSavingName] = useState<boolean>(false);
  const [nameSavedFlash, setNameSavedFlash] = useState<boolean>(false);

  // Lobby Setup State
  const [lobbyTab, setLobbyTab] = useState<"solo" | "create" | "join">("solo");
  const [settings, setSettings] = useState<MatchSettings>({
    roundLength: 3,
    fairwayLength: 3,
    difficulty: "amateur",
    aiDifficulty: "medium",
  });
  const [soloBotCount, setSoloBotCount] = useState<number>(1);
  const [joinCode, setJoinCode] = useState<string>("");
  const [lobbyError, setLobbyError] = useState<string | null>(null);
  const [networkBusy, setNetworkBusy] = useState<boolean>(false);
  const [copiedInvite, setCopiedInvite] = useState<boolean>(false);

  // Active Match State
  const [match, setMatch] = useState<MatchState | null>(null);
  const [selectedThrowUid, setSelectedThrowUid] = useState<string | null>(null);
  const [selectedEffectUid, setSelectedEffectUid] = useState<string | null>(null);
  const [tailwindMode, setTailwindMode] = useState<TailwindMode>("distance");
  const [selectedPutterOptionId, setSelectedPutterOptionId] = useState<string | null>(null);
  const [redrawMode, setRedrawMode] = useState<boolean>(false);
  const [cleanMulliganUid, setCleanMulliganUid] = useState<string | null>(null);
  const [discardUids, setDiscardUids] = useState<string[]>([]);

  // Overlays & Juice
  const [showRules, setShowRules] = useState<boolean>(false);
  const [showScorecard, setShowScorecard] = useState<boolean>(false);
  const [impactEffect, setImpactEffect] = useState<{
    type: "tree" | "water" | "hazard" | "hole_out" | null;
    coord?: GridCoord;
    key: number;
  }>({ type: null, key: 0 });
  const [recentBotTrace, setRecentBotTrace] = useState<MatchState["lastThrowTrace"]>(null);
  const [recentBotNotice, setRecentBotNotice] = useState<{
    playerName: string;
    colorId: string;
    text: string;
    accent?: "purple" | "rose";
    timestamp: number;
  } | null>(null);
  const [newlyDrawnUids, setNewlyDrawnUids] = useState<string[]>([]);
  const [savedSession, setSavedSession] = useState<SavedGameSession | null>(null);

  const hubBridgeRef = useRef<ReturnType<typeof createHubBridge> | null>(null);
  const recordedMatchKeyRef = useRef<string | null>(null);
  const botTimerRef = useRef<number | null>(null);

  // Initialize local prefs, URL room code, profile, and hub bridge
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      const id = getOrCreateLocalPlayerId();
      const prefs = loadLocalPrefs();
      const localMastery = loadCareerMastery();
      setPlayerId(id);
      setDisplayName(prefs.displayName);
      setColorId(prefs.colorId);
      setMuted(prefs.muted);
      setAudioMuted(prefs.muted);
      setMastery(localMastery);

      let hasRoomInviteParam = false;
      if (typeof window !== "undefined") {
        const params = new URLSearchParams(window.location.search);
        const roomParam = params.get("room");
        if (roomParam) {
          hasRoomInviteParam = true;
          setJoinCode(roomParam.toUpperCase().slice(0, 8));
          setLobbyTab("join");
        }
      }

      // Restore interrupted game when returning to the app
      const saved = loadSavedGameSession();
      if (saved) {
        setSavedSession(saved);
        if (saved.autoResume && !hasRoomInviteParam) {
          if (saved.mode === "solo") {
            setMatch(saved.match);
          } else {
            void fetch(
              `/api/rooms/${encodeURIComponent(saved.roomCode)}?playerId=${encodeURIComponent(saved.playerId || id)}`,
              { cache: "no-store" },
            )
              .then((res) => (res.ok ? res.json() : null))
              .then((data: { state?: MatchState } | null) => {
                if (cancelled) return;
                if (data?.state && data.state.phase !== "match_complete") {
                  setMatch(data.state);
                } else {
                  clearSavedGameSession();
                  setSavedSession(null);
                }
              })
              .catch(() => {
                // Keep saved session so player can retry from lobby
              });
          }
        }
      }
    });

    const bridge = createHubBridge();
    hubBridgeRef.current = bridge;

    // Fetch signed-in profile if available
    void fetch("/api/profile")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled) return;
        const prefs = loadLocalPrefs();
        if (data?.authenticated && data.user) {
          setAuthUser(data.user);
          if (data.profile?.displayName) {
            setDisplayName(data.profile.displayName);
            saveLocalPrefs({
              displayName: data.profile.displayName,
              colorId: prefs.colorId,
              muted: prefs.muted,
            });
          }
          if (data.profile) {
            setMastery((prev) => ({
              ...prev,
              ...data.profile,
              roundsCompleted: Math.max(prev.roundsCompleted, data.profile.roundsCompleted ?? 0),
              holesCompleted: Math.max(prev.holesCompleted, data.profile.holesCompleted ?? 0),
            }));
          }
        }
      })
      .catch(() => {
        // Offline / static hub mode — gracefully ignore
      });

    return () => {
      cancelled = true;
      bridge.destroy();
      hubBridgeRef.current = null;
    };
  }, []);

  const persistPrefs = useCallback(
    (next: Partial<{ displayName: string; colorId: string; muted: boolean }>) => {
      const merged = {
        displayName: next.displayName ?? displayName,
        colorId: next.colorId ?? colorId,
        muted: next.muted ?? muted,
      };
      saveLocalPrefs(merged);
    },
    [displayName, colorId, muted],
  );

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    setAudioMuted(next);
    persistPrefs({ muted: next });
  };

  const handleSaveDisplayName = async () => {
    const trimmed = displayName.trim().slice(0, 24) || "Player 1";
    setDisplayName(trimmed);
    persistPrefs({ displayName: trimmed });
    const updatedMastery = { ...mastery, displayName: trimmed };
    setMastery(updatedMastery);
    saveCareerMastery(updatedMastery);

    if (authUser) {
      setSavingName(true);
      try {
        const res = await fetch("/api/profile", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ displayName: trimmed, mastery: updatedMastery }),
        });
        if (res.ok) {
          setAuthUser((prev) => (prev ? { ...prev, name: trimmed } : prev));
        }
      } finally {
        setSavingName(false);
      }
    }
    setNameSavedFlash(true);
    window.setTimeout(() => setNameSavedFlash(false), 1600);
  };

  const resetTurnSelection = useCallback(() => {
    setSelectedThrowUid(null);
    setSelectedEffectUid(null);
    setSelectedPutterOptionId(null);
    setTailwindMode("distance");
    setRedrawMode(false);
    setCleanMulliganUid(null);
    setDiscardUids([]);
  }, []);

  const triggerOutcomeFeedback = useCallback(
    (resolution: ThrowResolution, tier: ReturnType<typeof getCardDef>["tier"]) => {
      playThrowWhoosh(tier);
      if (resolution.holedOut) {
        window.setTimeout(() => playHoleOutChains(1), 160);
        setImpactEffect({ type: "hole_out", coord: resolution.finalCoord, key: Date.now() });
      } else if (resolution.penaltyReason === "water" || resolution.penaltyReason === "ob") {
        window.setTimeout(() => playWaterSplash(), 180);
        setImpactEffect({ type: "water", coord: resolution.rawEndCoord, key: Date.now() });
      } else if (resolution.penaltyReason === "hazard") {
        window.setTimeout(() => playHazardThud(), 180);
        setImpactEffect({ type: "hazard", coord: resolution.finalCoord, key: Date.now() });
      } else if (resolution.blockedByTree) {
        window.setTimeout(() => playTreeHit(), 150);
        setImpactEffect({
          type: "tree",
          coord: resolution.treeCoord ?? resolution.finalCoord,
          key: Date.now(),
        });
      }
    },
    [],
  );

  // Record personal mastery when a match completes
  useEffect(() => {
    if (!match || match.phase !== "match_complete") return;
    const key = `${match.roomCode ?? "solo"}_${match.version}_${match.settings.roundLength}`;
    if (recordedMatchKeyRef.current === key) return;
    recordedMatchKeyRef.current = key;

    const me = match.players.find((p) => p.id === playerId) ?? match.players[0];
    if (!me) return;
    const myScore = getPlayerTotalStrokes(me, "match_complete");
    const bestScore = Math.min(
      ...match.players.map((p) => getPlayerTotalStrokes(p, "match_complete")),
    );
    const won = myScore === bestScore;

    const nextMastery = recordRoundInMastery(mastery, {
      difficulty: match.settings.difficulty,
      roundLength: match.settings.roundLength,
      totalStrokes: myScore,
      won,
    });
    saveCareerMastery(nextMastery);
    void Promise.resolve().then(() => {
      setMastery(nextMastery);
    });

    hubBridgeRef.current?.reportProgress({
      date: getLocalDateKey(),
      status: "solved",
      summaryNote: `${match.settings.roundLength}-hole ${match.settings.difficulty} round (${myScore} strokes)`,
      metrics: {
        score: myScore,
        moves: myScore,
        medal: won ? "win" : undefined,
      },
      updatedAt: new Date().toISOString(),
    });

    if (authUser) {
      void fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          difficulty: match.settings.difficulty,
          roundLength: match.settings.roundLength,
          totalStrokes: myScore,
          won,
          localDate: getLocalDateKey(),
          mastery: nextMastery,
        }),
      }).catch(() => {
        // Non-blocking
      });
    }
  }, [match, playerId, mastery, authUser]);

  // Continuously persist active match so leaving and returning resumes seamlessly
  useEffect(() => {
    if (!match) return;
    if (match.phase === "match_complete") {
      clearSavedGameSession();
      void Promise.resolve().then(() => setSavedSession(null));
      return;
    }
    if (match.mode === "solo") {
      const nextSaved: SavedGameSession = {
        mode: "solo",
        autoResume: true,
        savedAt: Date.now(),
        match,
      };
      saveGameSession(nextSaved);
      void Promise.resolve().then(() => setSavedSession(nextSaved));
    } else if (match.roomCode) {
      const nextSaved: SavedGameSession = {
        mode: "multiplayer",
        autoResume: true,
        savedAt: Date.now(),
        roomCode: match.roomCode,
        playerId,
        holeNumber: match.holeNumber,
        roundLength: match.settings.roundLength,
        difficulty: match.settings.difficulty,
      };
      saveGameSession(nextSaved);
      void Promise.resolve().then(() => setSavedSession(nextSaved));
    }
  }, [match, playerId]);

  const handleExitToLobby = () => {
    if (match && match.phase !== "match_complete") {
      if (match.mode === "solo") {
        const paused: SavedGameSession = {
          mode: "solo",
          autoResume: false,
          savedAt: Date.now(),
          match,
        };
        saveGameSession(paused);
        setSavedSession(paused);
      } else if (match.roomCode) {
        const paused: SavedGameSession = {
          mode: "multiplayer",
          autoResume: false,
          savedAt: Date.now(),
          roomCode: match.roomCode,
          playerId,
          holeNumber: match.holeNumber,
          roundLength: match.settings.roundLength,
          difficulty: match.settings.difficulty,
        };
        saveGameSession(paused);
        setSavedSession(paused);
      }
    }
    resetTurnSelection();
    setMatch(null);
  };

  const handleResumeSavedSession = async () => {
    if (!savedSession) return;
    setLobbyError(null);
    if (savedSession.mode === "solo") {
      setMatch(savedSession.match);
      return;
    }
    setNetworkBusy(true);
    try {
      const res = await fetch(
        `/api/rooms/${encodeURIComponent(savedSession.roomCode)}?playerId=${encodeURIComponent(savedSession.playerId || playerId)}`,
        { cache: "no-store" },
      );
      const data = (await res.json()) as { state?: MatchState; error?: string };
      if (!res.ok || !data.state || data.state.phase === "match_complete") {
        clearSavedGameSession();
        setSavedSession(null);
        setLobbyError("That room is no longer active.");
        return;
      }
      setMatch(data.state);
    } catch {
      setLobbyError("Network error resuming room.");
    } finally {
      setNetworkBusy(false);
    }
  };

  const matchMode = match?.mode ?? null;
  const matchRoomCode = match?.roomCode ?? null;

  // Multiplayer room polling (lobby & active match)
  useEffect(() => {
    if (matchMode !== "multiplayer" || !matchRoomCode) return;
    const code = matchRoomCode;
    let active = true;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/rooms/${encodeURIComponent(code)}?playerId=${encodeURIComponent(playerId)}`,
          { cache: "no-store" },
        );
        if (!res.ok || !active) return;
        const data = (await res.json()) as { state?: MatchState };
        if (data.state && active) {
          setMatch((prev) => {
            if (!prev || data.state!.version >= prev.version) {
              return data.state!;
            }
            return prev;
          });
        }
      } catch {
        // Ignore transient poll errors
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 2000);

    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [matchMode, matchRoomCode, playerId]);

  // Bot turn runner (Solo + Multiplayer host/active room)
  useEffect(() => {
    if (!match || match.phase !== "playing") return;
    const activePlayer = match.players[match.activePlayerIndex];
    if (!activePlayer || !activePlayer.isBot) return;

    // In multiplayer, only the host triggers bot steps to avoid duplicate requests
    const isHost = match.players.some((p) => p.id === playerId && p.isHost);
    if (match.mode === "multiplayer" && !isHost) return;

    botTimerRef.current = window.setTimeout(() => {
      if (match.mode === "solo") {
        const decision = chooseBotAction(
          match.fairway,
          activePlayer.position,
          activePlayer.hand,
          match.settings.aiDifficulty,
        );
        let next: MatchState;
        if (decision.kind === "throw") {
          next = applyThrowAction(match, {
            playerId: activePlayer.id,
            throwCardUid: decision.throwCardUid,
            effectCardUid: decision.effectCardUid,
            tailwindMode: decision.tailwindMode,
            putterOptionId: decision.putterOptionId,
          });
          const card = activePlayer.hand.find((c) => c.uid === decision.throwCardUid);
          if (card) {
            triggerOutcomeFeedback(decision.resolution, getCardDef(card.defId).tier);
          }
          setRecentBotTrace(next.lastThrowTrace ?? null);
          setRecentBotNotice(null);
        } else if (decision.kind === "clean_mulligan") {
          next = applyCleanMulliganAction(match, {
            playerId: activePlayer.id,
            cleanMulliganUid: decision.cleanMulliganUid,
            discardUids: decision.discardUids,
          });
          playMulliganShuffle();
          setRecentBotTrace(null);
          setRecentBotNotice({
            playerName: activePlayer.name,
            colorId: activePlayer.colorId,
            text: `used Clean Mulligan (${decision.discardUids.length} redrawn · 0 penalty)`,
            accent: "purple",
            timestamp: Date.now(),
          });
        } else {
          next = applyRedrawAction(match, {
            playerId: activePlayer.id,
            discardUids: decision.discardUids,
          });
          playMulliganShuffle();
          setRecentBotTrace(null);
          setRecentBotNotice({
            playerName: activePlayer.name,
            colorId: activePlayer.colorId,
            text: `redrew ${decision.discardUids.length} cards (+1 stroke)`,
            accent: "rose",
            timestamp: Date.now(),
          });
        }
        setMatch(next);
      } else if (match.roomCode) {
        void fetch(`/api/rooms/${encodeURIComponent(match.roomCode)}/action`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "step_bot", playerId }),
        })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (data?.state) {
              const nextState = data.state as MatchState;
              setMatch(nextState);
              if (nextState.lastThrowTrace) {
                setRecentBotTrace(nextState.lastThrowTrace);
                setRecentBotNotice(null);
              } else if (
                nextState.log[0] &&
                (nextState.log[0].action === "redraw" ||
                  nextState.log[0].action === "clean_mulligan")
              ) {
                const entry = nextState.log[0];
                playMulliganShuffle();
                setRecentBotTrace(null);
                setRecentBotNotice({
                  playerName: entry.playerName,
                  colorId: entry.colorId,
                  text:
                    entry.action === "clean_mulligan"
                      ? "used Clean Mulligan (0 penalty)"
                      : "redrew hand (+1 stroke)",
                  accent: entry.action === "clean_mulligan" ? "purple" : "rose",
                  timestamp: Date.now(),
                });
              }
            }
          });
      }
    }, 950);

    return () => {
      if (botTimerRef.current) {
        window.clearTimeout(botTimerRef.current);
      }
    };
  }, [match, playerId, triggerOutcomeFeedback]);

  // Clear bot trace & redraw notice after 1.8s
  useEffect(() => {
    if (!recentBotTrace) return;
    const t = window.setTimeout(() => setRecentBotTrace(null), 1600);
    return () => window.clearTimeout(t);
  }, [recentBotTrace]);

  useEffect(() => {
    if (!recentBotNotice) return;
    const t = window.setTimeout(() => setRecentBotNotice(null), 2000);
    return () => window.clearTimeout(t);
  }, [recentBotNotice]);

  useEffect(() => {
    if (newlyDrawnUids.length === 0) return;
    const t = window.setTimeout(() => setNewlyDrawnUids([]), 2200);
    return () => window.clearTimeout(t);
  }, [newlyDrawnUids]);

  /* ------------------------------------------------------------------------ */
  /* Lobby Actions                                                            */
  /* ------------------------------------------------------------------------ */

  const startSolo = (overrideSettings?: Partial<MatchSettings>, bots?: number) => {
    setLobbyError(null);
    recordedMatchKeyRef.current = null;
    resetTurnSelection();
    const finalSettings: MatchSettings = { ...settings, ...overrideSettings };
    const finalName = displayName.trim() || "Player 1";
    persistPrefs({ displayName: finalName });
    const created = createSoloMatch({
      playerId,
      playerName: finalName,
      playerColorId: colorId,
      botCount: bots ?? soloBotCount,
      settings: finalSettings,
    });
    playCardSelect(true);
    setMatch(created);
  };

  const handleCreateRoom = async () => {
    setLobbyError(null);
    setNetworkBusy(true);
    recordedMatchKeyRef.current = null;
    try {
      const finalName = displayName.trim() || "Host";
      persistPrefs({ displayName: finalName });
      const res = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          playerName: finalName,
          colorId,
          settings,
        }),
      });
      const data = (await res.json()) as { code?: string; state?: MatchState; error?: string };
      if (!res.ok || !data.state) {
        setLobbyError(data.error || "Could not create room.");
        return;
      }
      resetTurnSelection();
      setMatch(data.state);
    } catch {
      setLobbyError("Network error while creating room.");
    } finally {
      setNetworkBusy(false);
    }
  };

  const handleJoinRoom = async () => {
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length < 4) {
      setLobbyError("Enter a valid room code.");
      return;
    }
    setLobbyError(null);
    setNetworkBusy(true);
    recordedMatchKeyRef.current = null;
    try {
      const finalName = displayName.trim() || "Player";
      persistPrefs({ displayName: finalName });
      const res = await fetch(`/api/rooms/${encodeURIComponent(cleaned)}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId,
          playerName: finalName,
          colorId,
        }),
      });
      const data = (await res.json()) as {
        playerId?: string;
        state?: MatchState;
        error?: string;
      };
      if (!res.ok || !data.state) {
        setLobbyError(data.error || "Could not join room.");
        return;
      }
      if (data.playerId && data.playerId !== playerId) {
        setPlayerId(data.playerId);
      }
      resetTurnSelection();
      setMatch(data.state);
    } catch {
      setLobbyError("Network error while joining room.");
    } finally {
      setNetworkBusy(false);
    }
  };

  const sendRoomAction = async (
    payload: Record<string, unknown>,
  ): Promise<MatchState | null> => {
    if (!match?.roomCode) return null;
    setNetworkBusy(true);
    setLobbyError(null);
    try {
      const res = await fetch(`/api/rooms/${encodeURIComponent(match.roomCode)}/action`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ playerId, ...payload }),
      });
      const data = (await res.json()) as { state?: MatchState; error?: string };
      if (!res.ok || !data.state) {
        setLobbyError(data.error || "Action failed.");
        return null;
      }
      setMatch(data.state);
      return data.state;
    } catch {
      setLobbyError("Network error.");
      return null;
    } finally {
      setNetworkBusy(false);
    }
  };

  const copyInviteLink = async (code: string) => {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/?room=${code}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedInvite(true);
      window.setTimeout(() => setCopiedInvite(false), 1800);
    } catch {
      // Fallback ignored
    }
  };

  /* ------------------------------------------------------------------------ */
  /* Derived Gameplay Computations                                            */
  /* ------------------------------------------------------------------------ */

  const me = useMemo(
    () => match?.players.find((p) => p.id === playerId) ?? null,
    [match, playerId],
  );
  const activePlayer = match ? match.players[match.activePlayerIndex] : null;
  const isMyTurn = Boolean(
    match && match.phase === "playing" && activePlayer && activePlayer.id === playerId,
  );

  const selectedThrowCard = useMemo(
    () => me?.hand.find((c) => c.uid === selectedThrowUid) ?? null,
    [me, selectedThrowUid],
  );
  const selectedEffectCard = useMemo(
    () => me?.hand.find((c) => c.uid === selectedEffectUid) ?? null,
    [me, selectedEffectUid],
  );

  const selectedThrowDef = selectedThrowCard ? getCardDef(selectedThrowCard.defId) : null;
  const selectedEffectDef = selectedEffectCard ? getCardDef(selectedEffectCard.defId) : null;

  const putterOptions = useMemo(() => {
    if (!match || !me || !selectedThrowDef || !isPutterCard(selectedThrowDef)) return [];
    return getPutterOptions(
      match.fairway,
      me.position,
      selectedThrowDef,
      selectedEffectDef,
      tailwindMode,
    );
  }, [match, me, selectedThrowDef, selectedEffectDef, tailwindMode]);

  const effectivePutterOptionId = useMemo(() => {
    if (putterOptions.length === 0) return null;
    if (selectedPutterOptionId && putterOptions.some((o) => o.id === selectedPutterOptionId)) {
      return selectedPutterOptionId;
    }
    const holeOutOpt = putterOptions.find((o) => o.resolution.holedOut);
    return (holeOutOpt ?? putterOptions[0]).id;
  }, [putterOptions, selectedPutterOptionId]);

  const previewResolution: ThrowResolution | null = useMemo(() => {
    if (!match || !me || !isMyTurn || !selectedThrowCard || !selectedThrowDef) return null;
    if (isPutterCard(selectedThrowDef)) {
      const chosen =
        putterOptions.find((o) => o.id === effectivePutterOptionId) ?? putterOptions[0];
      return chosen ? chosen.resolution : null;
    }
    return resolveNonPutterThrow(
      match.fairway,
      me.position,
      selectedThrowCard.defId,
      selectedEffectCard?.defId,
      tailwindMode,
    );
  }, [
    match,
    me,
    isMyTurn,
    selectedThrowCard,
    selectedThrowDef,
    selectedEffectCard,
    tailwindMode,
    putterOptions,
    effectivePutterOptionId,
  ]);

  /* ------------------------------------------------------------------------ */
  /* Card Click & Turn Confirm Handlers                                       */
  /* ------------------------------------------------------------------------ */

  const handleCardTap = (uid: string) => {
    if (!isMyTurn || !me) return;
    const card = me.hand.find((c) => c.uid === uid);
    if (!card) return;
    const def = getCardDef(card.defId);

    // If in Redraw or Clean Mulligan selection mode, toggle card for discard
    if (redrawMode || cleanMulliganUid) {
      if (uid === cleanMulliganUid) {
        // Deselect Clean Mulligan
        setCleanMulliganUid(null);
        setDiscardUids([]);
        playCardSelect(false);
        return;
      }
      setDiscardUids((prev) => {
        const exists = prev.includes(uid);
        playCardSelect(!exists);
        return exists ? prev.filter((id) => id !== uid) : [...prev, uid];
      });
      return;
    }

    if (isThrowCard(def)) {
      if (selectedThrowUid === uid) {
        setSelectedThrowUid(null);
        setSelectedPutterOptionId(null);
        playCardSelect(false);
      } else {
        setSelectedThrowUid(uid);
        setSelectedPutterOptionId(null);
        playCardSelect(true);
      }
      return;
    }

    if (isEffectCard(def)) {
      if (def.effectKind === "clean_mulligan") {
        setSelectedThrowUid(null);
        setSelectedEffectUid(null);
        setCleanMulliganUid(uid);
        setDiscardUids([]);
        playCardSelect(true);
        return;
      }
      if (selectedEffectUid === uid) {
        setSelectedEffectUid(null);
        playCardSelect(false);
      } else {
        setSelectedEffectUid(uid);
        if (def.effectKind === "tailwind") {
          setTailwindMode("distance");
        }
        playCardSelect(true);
      }
    }
  };

  const handleConfirmThrow = async () => {
    if (!match || !isMyTurn || !selectedThrowCard || !selectedThrowDef || !previewResolution) {
      return;
    }
    triggerOutcomeFeedback(previewResolution, selectedThrowDef.tier);

    if (match.mode === "solo") {
      const next = applyThrowAction(match, {
        playerId,
        throwCardUid: selectedThrowCard.uid,
        effectCardUid: selectedEffectCard?.uid,
        tailwindMode,
        putterOptionId: effectivePutterOptionId ?? undefined,
      });
      resetTurnSelection();
      setMatch(next);
    } else {
      await sendRoomAction({
        action: "play_throw",
        throwCardUid: selectedThrowCard.uid,
        effectCardUid: selectedEffectCard?.uid,
        tailwindMode,
        putterOptionId: effectivePutterOptionId ?? undefined,
      });
      resetTurnSelection();
    }
  };

  const handleConfirmRedraw = async () => {
    if (!match || !isMyTurn || !me) return;
    if (discardUids.length === 0) return;

    const prevHandUids = new Set(me.hand.map((c) => c.uid));
    playMulliganShuffle();

    const highlightFreshCards = (nextState: MatchState | null, label: string, accent: "purple" | "rose") => {
      if (!nextState) return;
      const updatedMe = nextState.players.find((p) => p.id === playerId);
      if (updatedMe) {
        const fresh = updatedMe.hand
          .filter((c) => !prevHandUids.has(c.uid))
          .map((c) => c.uid);
        setNewlyDrawnUids(fresh);
      }
      setRecentBotTrace(null);
      setRecentBotNotice({
        playerName: me.name,
        colorId: me.colorId,
        text: label,
        accent,
        timestamp: Date.now(),
      });
    };

    if (cleanMulliganUid) {
      if (match.mode === "solo") {
        const next = applyCleanMulliganAction(match, {
          playerId,
          cleanMulliganUid,
          discardUids,
        });
        resetTurnSelection();
        setMatch(next);
        highlightFreshCards(
          next,
          `used Clean Mulligan (${discardUids.length} redrawn · 0 penalty)`,
          "purple",
        );
      } else {
        const nextState = await sendRoomAction({
          action: "clean_mulligan",
          cleanMulliganUid,
          discardUids,
        });
        if (nextState) {
          resetTurnSelection();
          highlightFreshCards(
            nextState,
            `used Clean Mulligan (${discardUids.length} redrawn · 0 penalty)`,
            "purple",
          );
        }
      }
      return;
    }

    if (match.mode === "solo") {
      const next = applyRedrawAction(match, { playerId, discardUids });
      resetTurnSelection();
      setMatch(next);
      highlightFreshCards(
        next,
        `redrew ${discardUids.length} ${discardUids.length === 1 ? "card" : "cards"} (+1 stroke)`,
        "rose",
      );
    } else {
      const nextState = await sendRoomAction({ action: "redraw", discardUids });
      if (nextState) {
        resetTurnSelection();
        highlightFreshCards(
          nextState,
          `redrew ${discardUids.length} ${discardUids.length === 1 ? "card" : "cards"} (+1 stroke)`,
          "rose",
        );
      }
    }
  };

  const handleNextHole = async () => {
    if (!match) return;
    resetTurnSelection();
    if (match.mode === "solo") {
      setMatch(advanceToNextHole(match));
    } else {
      await sendRoomAction({ action: "next_hole" });
    }
  };

  const handleRematch = async () => {
    if (!match) return;
    recordedMatchKeyRef.current = null;
    resetTurnSelection();
    if (match.mode === "solo") {
      setMatch(startMatchFromState(match));
    } else {
      await sendRoomAction({ action: "rematch" });
    }
  };

  /* ------------------------------------------------------------------------ */
  /* RENDER 1: Start / Home Screen                                            */
  /* ------------------------------------------------------------------------ */

  if (!match) {
    const milestone = getClosestMilestone(mastery);
    return (
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-between px-4 py-5 sm:py-8">
        <div>
          {/* Top Bar */}
          <header className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-700 text-white shadow-md">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-lg font-black tracking-tight text-slate-900 sm:text-xl">
                  Discards Board Game
                </h1>
                <p className="text-xs font-medium text-slate-500">
                  Tactical Disc Golf Card Game
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={toggleMute}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-50"
                aria-label={muted ? "Unmute sound" : "Mute sound"}
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={() => setShowRules(true)}
                className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-2xs transition hover:bg-slate-50"
                aria-label="Quick rules"
              >
                <HelpCircle className="h-4 w-4" />
              </button>
              {authUser ? (
                <SignOutButton className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 shadow-2xs hover:bg-slate-50" />
              ) : (
                <Link
                  href="/auth"
                  className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 text-xs font-bold text-teal-800 transition hover:bg-teal-100"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  Sign in
                </Link>
              )}
            </div>
          </header>

          {/* Resume In-Progress Game Banner */}
          {savedSession && (
            <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50/90 px-4 py-3 shadow-xs animate-notice-in">
              <div className="min-w-0">
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700">
                  Game in Progress
                </p>
                <p className="text-sm font-black text-slate-900">
                  {savedSession.mode === "solo"
                    ? `Solo · Hole ${savedSession.match.holeNumber}/${savedSession.match.settings.roundLength} (${savedSession.match.settings.difficulty})`
                    : `Room ${savedSession.roomCode} · Hole ${savedSession.holeNumber}/${savedSession.roundLength} (${savedSession.difficulty})`}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    clearSavedGameSession();
                    setSavedSession(null);
                  }}
                  className="inline-flex min-h-[40px] items-center rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 transition hover:bg-slate-50"
                >
                  Discard
                </button>
                <button
                  type="button"
                  disabled={networkBusy}
                  onClick={() => void handleResumeSavedSession()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-teal-700 px-4 text-xs font-extrabold text-white shadow-sm transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-50"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  Resume Game
                </button>
              </div>
            </section>
          )}

          {/* 1-Tap Instant Play Hero Banner */}
          <section className="mt-5 overflow-hidden rounded-2xl bg-gradient-to-br from-teal-800 via-emerald-800 to-teal-950 p-5 text-white shadow-xl">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <span className="inline-block rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  63 Cards · 16 Fairway Boards
                </span>
                <h2 className="mt-2 text-2xl font-black tracking-tight">
                  Tee Off in One Tap
                </h2>
                <p className="mt-1 text-xs leading-relaxed text-emerald-100/90 sm:text-sm">
                  Shape hyzers, dodge timber, and sink putts across modular 5×5 fairways solo
                  against AI or live with friends.
                </p>
              </div>
              <button
                type="button"
                onClick={() => startSolo()}
                className="flex min-h-[52px] shrink-0 items-center justify-center gap-2 rounded-xl bg-amber-400 px-6 py-3 text-sm font-black text-slate-950 shadow-lg transition hover:bg-amber-300 active:scale-[0.97]"
              >
                <Play className="h-4 w-4 fill-current" />
                Quick Solo Play
              </button>
            </div>

            {/* Personal Mastery Progress Strip */}
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-black/20 px-3.5 py-2.5 text-xs">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-amber-300" />
                <span className="font-semibold text-emerald-50">
                  {mastery.roundsCompleted} {mastery.roundsCompleted === 1 ? "Round" : "Rounds"} ·{" "}
                  {mastery.clearedDifficulties.length}/4 Courses Cleared
                </span>
              </div>
              <span className="text-[11px] font-medium text-emerald-200/90">
                Next: {milestone.label}
              </span>
            </div>
          </section>

          {/* Player Identity & Disc Color Card */}
          <section className="mt-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="flex-1">
                <label
                  htmlFor="display-name-input"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                >
                  Display Name {authUser ? "(Synced to Account)" : "(Guest)"}
                </label>
                <div className="mt-1 flex gap-2">
                  <input
                    id="display-name-input"
                    type="text"
                    maxLength={24}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onBlur={() => void handleSaveDisplayName()}
                    className="min-h-[44px] flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-sm font-semibold text-slate-900 outline-none focus:border-teal-600 focus:bg-white"
                    placeholder="Your name"
                  />
                  <button
                    type="button"
                    onClick={() => void handleSaveDisplayName()}
                    disabled={savingName}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
                  >
                    {nameSavedFlash ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-600" /> Saved
                      </>
                    ) : (
                      "Save"
                    )}
                  </button>
                </div>
              </div>

              <div>
                <span className="block text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  Disc Color
                </span>
                <div className="mt-1.5 flex items-center gap-2">
                  {DISC_COLORS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => {
                        setColorId(c.id);
                        persistPrefs({ colorId: c.id });
                        playCardSelect(true);
                      }}
                      title={c.name}
                      aria-label={`Select ${c.name} disc color`}
                      className={[
                        "h-8 w-8 rounded-full border-2 border-white shadow-sm transition active:scale-90",
                        colorId === c.id ? "scale-110 ring-2 ring-slate-900" : "opacity-80 hover:opacity-100",
                      ].join(" ")}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
            </div>
          </section>

          {/* Mode Tabs: Solo Setup / Create Room / Join Room */}
          <section className="mt-4 rounded-2xl border border-slate-200/90 bg-white p-4 shadow-xs">
            <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1">
              {(
                [
                  { id: "solo", label: "Solo vs AI", icon: Bot },
                  { id: "create", label: "Create Room", icon: Users },
                  { id: "join", label: "Join Code", icon: LogIn },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = lobbyTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => {
                      setLobbyTab(tab.id);
                      setLobbyError(null);
                    }}
                    className={[
                      "flex min-h-[44px] items-center justify-center gap-1.5 rounded-lg text-xs font-extrabold transition",
                      active
                        ? "bg-white text-teal-800 shadow-xs"
                        : "text-slate-600 hover:text-slate-900",
                    ].join(" ")}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {lobbyError && (
              <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
                {lobbyError}
              </div>
            )}

            {lobbyTab !== "join" ? (
              <div className="mt-4 space-y-4">
                {/* Round Length & Fairway Length */}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Round Length
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {([3, 9] as RoundLength[]).map((len) => (
                        <button
                          key={len}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, roundLength: len }))}
                          className={[
                            "min-h-[42px] rounded-xl border text-xs font-bold transition",
                            settings.roundLength === len
                              ? "border-teal-700 bg-teal-700 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                          ].join(" ")}
                        >
                          {len} Holes
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      Fairway Length
                    </span>
                    <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                      {([3, 4] as FairwayLength[]).map((len) => (
                        <button
                          key={len}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, fairwayLength: len }))}
                          className={[
                            "min-h-[42px] rounded-xl border text-xs font-bold transition",
                            settings.fairwayLength === len
                              ? "border-teal-700 bg-teal-700 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                          ].join(" ")}
                        >
                          {len} Boards
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Course Difficulty */}
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    Course Difficulty
                  </span>
                  <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                    {(["amateur", "casual", "veteran", "pro"] as Difficulty[]).map((diff) => {
                      const cleared = mastery.clearedDifficulties.includes(diff);
                      return (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, difficulty: diff }))}
                          className={[
                            "relative min-h-[42px] rounded-xl border px-1 text-xs font-bold capitalize transition",
                            settings.difficulty === diff
                              ? "border-teal-700 bg-teal-700 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                          ].join(" ")}
                        >
                          {diff}
                          {cleared && (
                            <span
                              className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-amber-400"
                              title="Cleared"
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Bots & AI Difficulty */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {lobbyTab === "solo" && (
                    <div>
                      <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        AI Opponents
                      </span>
                      <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                        {[1, 2, 3].map((count) => (
                          <button
                            key={count}
                            type="button"
                            onClick={() => setSoloBotCount(count)}
                            className={[
                              "min-h-[42px] rounded-xl border text-xs font-bold transition",
                              soloBotCount === count
                                ? "border-teal-700 bg-teal-700 text-white"
                                : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                            ].join(" ")}
                          >
                            {count} {count === 1 ? "Bot" : "Bots"}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className={lobbyTab === "create" ? "sm:col-span-2" : ""}>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      AI Skill Level
                    </span>
                    <div className="mt-1.5 grid grid-cols-3 gap-1.5">
                      {(["easy", "medium", "hard"] as AiDifficulty[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setSettings((s) => ({ ...s, aiDifficulty: lvl }))}
                          className={[
                            "min-h-[42px] rounded-xl border text-xs font-bold capitalize transition",
                            settings.aiDifficulty === lvl
                              ? "border-teal-700 bg-teal-700 text-white"
                              : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100",
                          ].join(" ")}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {lobbyTab === "solo" ? (
                  <button
                    type="button"
                    onClick={() => startSolo()}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-teal-800 active:scale-[0.98]"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Start Solo Match ({settings.roundLength} Holes · {settings.difficulty})
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleCreateRoom()}
                    disabled={networkBusy}
                    className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60"
                  >
                    <Users className="h-4 w-4" />
                    {networkBusy ? "Creating Room..." : "Create Shareable Room"}
                  </button>
                )}
              </div>
            ) : (
              <div className="mt-4 space-y-3">
                <label
                  htmlFor="join-room-code"
                  className="block text-[11px] font-bold uppercase tracking-wider text-slate-500"
                >
                  Room Code
                </label>
                <input
                  id="join-room-code"
                  type="text"
                  maxLength={8}
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                  placeholder="e.g. DG4K9P"
                  className="min-h-[48px] w-full rounded-xl border border-slate-200 bg-slate-50 px-4 text-center font-mono text-lg font-black tracking-[0.25em] text-slate-900 uppercase outline-none focus:border-teal-600 focus:bg-white"
                />
                <p className="text-xs text-slate-500">
                  Reconnecting mid-match? Enter the room code with your original display name to
                  resume your hand.
                </p>
                <button
                  type="button"
                  onClick={() => void handleJoinRoom()}
                  disabled={networkBusy}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-60"
                >
                  {networkBusy ? "Joining..." : "Join Room"}
                </button>
              </div>
            )}
          </section>
        </div>

        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </main>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* RENDER 2: Multiplayer Room Lobby                                         */
  /* ------------------------------------------------------------------------ */

  if (match.phase === "lobby") {
    const isHost = Boolean(me?.isHost);
    const usedColors = match.players.map((p) => p.colorId);

    return (
      <main className="mx-auto flex w-full max-w-xl flex-1 flex-col px-4 py-6">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => setMatch(null)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <LogOut className="h-3.5 w-3.5" /> Leave Room
          </button>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-700 hover:bg-slate-50"
          >
            <HelpCircle className="h-3.5 w-3.5" /> Rules
          </button>
        </div>

        <section className="mt-4 rounded-2xl bg-gradient-to-br from-teal-800 to-emerald-900 p-5 text-center text-white shadow-lg">
          <p className="text-[11px] font-bold uppercase tracking-widest text-emerald-200">
            Room Code
          </p>
          <p className="mt-1 font-mono text-3xl font-black tracking-[0.28em]">
            {match.roomCode}
          </p>
          <button
            type="button"
            onClick={() => match.roomCode && void copyInviteLink(match.roomCode)}
            className="mt-3 inline-flex min-h-[40px] items-center gap-1.5 rounded-full bg-white/15 px-4 py-1.5 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
          >
            {copiedInvite ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copiedInvite ? "Invite Link Copied!" : "Copy Invite Link"}
          </button>
        </section>

        {lobbyError && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
            {lobbyError}
          </div>
        )}

        {/* Roster */}
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-extrabold text-slate-900">
              Players ({match.players.length}/4)
            </h2>
            {isHost && match.players.length < 4 && (
              <button
                type="button"
                onClick={() => void sendRoomAction({ action: "add_bot" })}
                disabled={networkBusy}
                className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-teal-50 px-3 text-xs font-bold text-teal-800 hover:bg-teal-100"
              >
                <Plus className="h-3.5 w-3.5" /> Add Bot
              </button>
            )}
          </div>

          <div className="mt-3 space-y-2">
            {match.players.map((p) => {
              const color = DISC_COLORS.find((c) => c.id === p.colorId) ?? DISC_COLORS[0];
              return (
                <div
                  key={p.id}
                  className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3 py-2.5"
                >
                  <div className="flex items-center gap-2.5">
                    <span
                      className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-white text-xs font-black text-white shadow-xs"
                      style={{ backgroundColor: color.hex }}
                    >
                      {p.name.slice(0, 1).toUpperCase()}
                    </span>
                    <div>
                      <p className="text-sm font-bold text-slate-900">
                        {p.name}{" "}
                        {p.id === playerId && (
                          <span className="text-xs font-semibold text-teal-700">(You)</span>
                        )}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {p.isHost ? "Room Host" : p.isBot ? "AI Bot" : "Player"}
                      </p>
                    </div>
                  </div>
                  {isHost && p.isBot && (
                    <button
                      type="button"
                      onClick={() => void sendRoomAction({ action: "remove_bot", botId: p.id })}
                      className="flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                      aria-label={`Remove ${p.name}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {/* Color picker for own disc */}
          <div className="mt-3 border-t border-slate-100 pt-3">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Your Disc Color
            </span>
            <div className="mt-1.5 flex items-center gap-2">
              {DISC_COLORS.map((c) => {
                const takenByOther = usedColors.includes(c.id) && me?.colorId !== c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={takenByOther || networkBusy}
                    onClick={() => void sendRoomAction({ action: "update_color", colorId: c.id })}
                    className={[
                      "h-7 w-7 rounded-full border-2 border-white shadow-xs transition",
                      me?.colorId === c.id ? "scale-110 ring-2 ring-slate-900" : "",
                      takenByOther ? "cursor-not-allowed opacity-25" : "cursor-pointer",
                    ].join(" ")}
                    style={{ backgroundColor: c.hex }}
                    aria-label={c.name}
                  />
                );
              })}
            </div>
          </div>
        </section>

        {/* Match Settings Summary / Host Controls */}
        <section className="mt-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-700">
            <span>{match.settings.roundLength} Holes</span>
            <span>·</span>
            <span>{match.settings.fairwayLength} Boards ({match.settings.fairwayLength * 5} Rows)</span>
            <span>·</span>
            <span className="capitalize">{match.settings.difficulty}</span>
            <span>·</span>
            <span className="capitalize">AI: {match.settings.aiDifficulty}</span>
          </div>

          {isHost ? (
            <button
              type="button"
              onClick={() => void sendRoomAction({ action: "start_match" })}
              disabled={networkBusy || match.players.length < 2}
              className="mt-4 flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-extrabold text-white shadow-md transition hover:bg-teal-800 active:scale-[0.98] disabled:opacity-50"
            >
              <Play className="h-4 w-4 fill-current" />
              {match.players.length < 2
                ? "Add a Bot or Wait for Friend (2+ Players)"
                : "Start Match"}
            </button>
          ) : (
            <p className="mt-3 text-center text-xs font-semibold text-slate-500">
              Waiting for host to start the round...
            </p>
          )}
        </section>

        {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      </main>
    );
  }

  /* ------------------------------------------------------------------------ */
  /* RENDER 3: Active Gameplay (Mobile-First + Desktop Cockpit)               */
  /* ------------------------------------------------------------------------ */

  const activeColor =
    DISC_COLORS.find((c) => c.id === activePlayer?.colorId) ?? DISC_COLORS[0];
  const isFlippedPreview = selectedEffectDef?.effectKind === "flip_card";
  const isTailwindSelected = selectedEffectDef?.effectKind === "tailwind";
  const hasAnySelection = Boolean(
    selectedThrowUid || selectedEffectUid || redrawMode || cleanMulliganUid,
  );
  const firstThrowInHandUid =
    me?.hand.find((c) => isThrowCard(getCardDef(c.defId)))?.uid ?? null;

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-[#f4f7f5]">
      {/* Compact Top Bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200/90 bg-white px-3 py-2 shadow-2xs">
        <div className="flex min-w-0 items-center gap-2">
          <button
            type="button"
            onClick={handleExitToLobby}
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            aria-label="Back to lobby"
            title="Back to lobby"
          >
            <LogOut className="h-4 w-4" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-black text-slate-900 sm:text-sm">
                Hole {match.holeNumber}/{match.settings.roundLength}
              </span>
              {match.roomCode && (
                <span className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-bold text-teal-800">
                  {match.roomCode}
                </span>
              )}
              <span className="hidden rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-slate-600 sm:inline">
                {match.settings.difficulty}
              </span>
            </div>

            <div className="flex items-center gap-2 text-[11px] font-semibold text-slate-500">
              <span className="inline-flex items-center gap-1 truncate">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{ backgroundColor: activeColor.hex }}
                />
                {isMyTurn ? (
                  <strong className="text-teal-800">Your Turn</strong>
                ) : (
                  <span>{activePlayer?.name}&apos;s Turn</span>
                )}
              </span>
              {me && (
                <span className="font-mono text-slate-700">
                  · Strokes: <strong>{me.currentHoleStrokes}</strong> (Tot{" "}
                  {getPlayerTotalStrokes(me, match.phase)})
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={toggleMute}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            aria-label={muted ? "Unmute" : "Mute"}
          >
            {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            type="button"
            onClick={() => setShowScorecard(true)}
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-bold text-slate-700 hover:bg-slate-50 lg:hidden"
            aria-label="Open scorecard"
          >
            <ClipboardList className="h-4 w-4 text-teal-700" />
            <span className="hidden xs:inline">Score</span>
          </button>
          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
            aria-label="Quick rules"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Action error banner in active gameplay */}
      {lobbyError && (
        <div className="mx-3 mt-2 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-700">
          <span>{lobbyError}</span>
          <button
            type="button"
            onClick={() => setLobbyError(null)}
            className="rounded p-0.5 text-rose-600 hover:bg-rose-100"
            aria-label="Dismiss error"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Middle Area: Fairway + Desktop Sidebar */}
      <div className="flex min-h-0 flex-1 gap-3 overflow-hidden p-2 sm:p-3">
        {/* Fairway Board */}
        <div className="min-h-0 flex-1">
          <FairwayBoard
            fairway={match.fairway}
            players={match.players}
            activePlayerId={activePlayer?.id ?? ""}
            viewerPlayerId={playerId}
            previewResolution={previewResolution}
            putterOptions={isMyTurn ? putterOptions : []}
            selectedPutterOptionId={effectivePutterOptionId}
            onSelectPutterOption={(optId) => {
              setSelectedPutterOptionId(optId);
              playCardSelect(true);
            }}
            lastThrowTrace={match.lastThrowTrace ?? null}
            recentBotTrace={recentBotTrace}
            recentBotNotice={recentBotNotice}
            impactEffect={impactEffect}
          />
        </div>

        {/* Desktop Cockpit Right Sidebar */}
        <aside className="hidden w-[340px] shrink-0 flex-col gap-3 overflow-hidden lg:flex">
          <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-slate-500">
                Scorecard
              </h2>
              <span className="font-mono text-[11px] font-semibold text-slate-500">
                Discard: {match.discardPile.length}
              </span>
            </div>
            <ScorecardTable state={match} />
          </div>

          <div className="flex min-h-0 flex-1 flex-col rounded-2xl border border-slate-200 bg-white p-3.5 shadow-2xs">
            <h2 className="mb-2 text-xs font-extrabold uppercase tracking-wider text-slate-500">
              Play Log
            </h2>
            {match.log.length === 0 ? (
              <p className="text-xs text-slate-400">
                Tap a Throw card in your hand to preview its flight path on the fairway.
              </p>
            ) : (
              <ul className="flex-1 space-y-1.5 overflow-y-auto pr-1 text-xs">
                {match.log.map((entry) => {
                  const hex =
                    DISC_COLORS.find((c) => c.id === entry.colorId)?.hex ?? "#0F766E";
                  return (
                    <li
                      key={entry.id}
                      className="flex items-start gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-slate-700"
                    >
                      <span
                        className="mt-1 h-2 w-2 shrink-0 rounded-full"
                        style={{ backgroundColor: hex }}
                      />
                      <span>{entry.summary}</span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Thumb-Zone Hand Tray & Sticky Action Bar */}
      <footer className="shrink-0 border-t border-slate-200 bg-white/95 px-2.5 pb-3 pt-2 shadow-[0_-4px_16px_rgba(15,23,42,0.06)] backdrop-blur">
        <div className="mx-auto max-w-5xl">
          {/* Inline Putter Quick-Pick Pills */}
          {isMyTurn && putterOptions.length > 0 && !redrawMode && !cleanMulliganUid && (
            <div className="mb-2 flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="shrink-0 text-[10px] font-extrabold uppercase tracking-wider text-emerald-800">
                Target:
              </span>
              {putterOptions.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setSelectedPutterOptionId(opt.id);
                    playCardSelect(true);
                  }}
                  className={[
                    "shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold transition",
                    effectivePutterOptionId === opt.id
                      ? "bg-emerald-600 text-white shadow-xs"
                      : opt.resolution.holedOut
                        ? "bg-amber-100 text-amber-900 ring-1 ring-amber-400"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200",
                  ].join(" ")}
                >
                  {opt.label}
                  {opt.resolution.holedOut ? " ★" : ""}
                </button>
              ))}
            </div>
          )}

          {/* Inline Tailwind Mode Choice */}
          {isMyTurn && isTailwindSelected && !redrawMode && !cleanMulliganUid && (
            <div className="mb-2 flex items-center gap-2 rounded-xl bg-purple-50 px-3 py-1.5">
              <Wind className="h-4 w-4 shrink-0 text-purple-700" />
              <span className="text-xs font-bold text-purple-900">Tailwind:</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setTailwindMode("distance")}
                  className={[
                    "rounded-lg px-2.5 py-1 text-xs font-bold transition",
                    tailwindMode === "distance"
                      ? "bg-purple-700 text-white"
                      : "bg-white text-purple-800 ring-1 ring-purple-200",
                  ].join(" ")}
                >
                  +1 Distance
                </button>
                <button
                  type="button"
                  onClick={() => setTailwindMode("ignore_hazard")}
                  className={[
                    "rounded-lg px-2.5 py-1 text-xs font-bold transition",
                    tailwindMode === "ignore_hazard"
                      ? "bg-purple-700 text-white"
                      : "bg-white text-purple-800 ring-1 ring-purple-200",
                  ].join(" ")}
                >
                  Ignore Hazard
                </button>
              </div>
            </div>
          )}

          {/* Sticky Action Bar */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0 flex-1 text-xs font-semibold text-slate-600">
              {!isMyTurn ? (
                <span className="inline-flex items-center gap-1.5 text-slate-500">
                  <Bot className="h-3.5 w-3.5" />
                  Waiting for {activePlayer?.name}...
                </span>
              ) : cleanMulliganUid ? (
                <span className="text-purple-800">
                  {discardUids.length === 0
                    ? "Clean Mulligan (0 penalty): select at least 1 card to discard"
                    : `Clean Mulligan (0 penalty): ${discardUids.length} ${discardUids.length === 1 ? "card" : "cards"} selected`}
                </span>
              ) : redrawMode ? (
                <span className="text-rose-700">
                  {discardUids.length === 0
                    ? "Redraw (+1 stroke): select at least 1 card to discard"
                    : `Redraw (+1 stroke): ${discardUids.length} ${discardUids.length === 1 ? "card" : "cards"} selected`}
                </span>
              ) : previewResolution && selectedThrowDef ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-extrabold text-slate-900">
                    {selectedThrowDef.name}
                    {selectedEffectDef ? ` + ${selectedEffectDef.name}` : ""}
                  </span>
                  {previewResolution.holedOut ? (
                    <span className="rounded-full bg-amber-400 px-2 py-0.5 text-[10px] font-black uppercase text-slate-950">
                      Hole Out! (+1)
                    </span>
                  ) : previewResolution.penalty === 1 ? (
                    <span className="rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-extrabold text-rose-800">
                      {previewResolution.penaltyReason?.toUpperCase()} · +2 Strokes
                    </span>
                  ) : previewResolution.blockedByTree ? (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-900">
                      Tree Block · +1 Stroke
                    </span>
                  ) : (
                    <span className="rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-extrabold text-teal-900">
                      Clean Lie · +1 Stroke
                    </span>
                  )}
                </div>
              ) : (
                <span>Tap a Throw card to preview its flight path</span>
              )}
            </div>

            {/* Action Buttons (>= 44px touch targets) */}
            <div className="flex shrink-0 items-center gap-1.5">
              {hasAnySelection && isMyTurn && (
                <button
                  type="button"
                  onClick={() => {
                    resetTurnSelection();
                    playCardSelect(false);
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  <X className="h-3.5 w-3.5" /> Clear
                </button>
              )}

              {!redrawMode && !cleanMulliganUid ? (
                <>
                  <button
                    type="button"
                    disabled={!isMyTurn || networkBusy}
                    onClick={() => {
                      resetTurnSelection();
                      setRedrawMode(true);
                      playCardSelect(true);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-45"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    Redraw (+1)
                  </button>
                  <button
                    type="button"
                    disabled={!isMyTurn || !previewResolution || networkBusy}
                    onClick={() => void handleConfirmThrow()}
                    className={[
                      "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold shadow-sm transition active:scale-[0.97] disabled:opacity-40",
                      previewResolution?.holedOut
                        ? "bg-amber-400 text-slate-950 hover:bg-amber-300"
                        : "bg-teal-700 text-white hover:bg-teal-800",
                    ].join(" ")}
                  >
                    <Send className="h-3.5 w-3.5" />
                    {previewResolution?.holedOut ? "Sink Putt!" : "Throw"}
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={!isMyTurn || networkBusy || !me}
                    onClick={() => {
                      if (!me) return;
                      const selectable = me.hand
                        .filter((c) => c.uid !== cleanMulliganUid)
                        .map((c) => c.uid);
                      const allSelected =
                        selectable.length > 0 &&
                        selectable.every((uid) => discardUids.includes(uid));
                      setDiscardUids(allSelected ? [] : selectable);
                      playCardSelect(!allSelected);
                    }}
                    className="inline-flex min-h-[44px] items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-slate-700 transition hover:bg-slate-100 disabled:opacity-45"
                  >
                    {(() => {
                      const selectableCount = (me?.hand ?? []).filter(
                        (c) => c.uid !== cleanMulliganUid,
                      ).length;
                      return selectableCount > 0 && discardUids.length === selectableCount
                        ? "None"
                        : `All (${selectableCount})`;
                    })()}
                  </button>
                  <button
                    type="button"
                    disabled={!isMyTurn || networkBusy || discardUids.length === 0}
                    onClick={() => void handleConfirmRedraw()}
                    className={[
                      "inline-flex min-h-[44px] items-center gap-1.5 rounded-xl px-4 text-xs font-extrabold text-white shadow-sm transition active:scale-[0.97] disabled:opacity-40",
                      cleanMulliganUid
                        ? "bg-purple-700 hover:bg-purple-800"
                        : "bg-rose-600 hover:bg-rose-700",
                    ].join(" ")}
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {cleanMulliganUid
                      ? `Clean Redraw (${discardUids.length})`
                      : `Confirm Redraw (${discardUids.length})`}
                  </button>
                </>
              )}
            </div>
          </div>

          {/* 7-Card Fanned / Stacked Hand Tray */}
          <CardHandFan
            hand={me?.hand ?? []}
            selectedThrowUid={selectedThrowUid}
            selectedEffectUid={selectedEffectUid}
            cleanMulliganUid={cleanMulliganUid}
            discardUids={discardUids}
            newlyDrawnUids={newlyDrawnUids}
            isMyTurn={isMyTurn}
            networkBusy={networkBusy}
            isFlippedPreview={isFlippedPreview}
            hasAnySelection={hasAnySelection}
            showFirstThrowHint={match.holeNumber === 1 && (me?.currentHoleStrokes ?? 0) === 0}
            firstThrowInHandUid={firstThrowInHandUid}
            onCardTap={handleCardTap}
          />
        </div>
      </footer>

      {/* Modals & Drawers */}
      {showRules && <RulesModal onClose={() => setShowRules(false)} />}
      {showScorecard && (
        <ScorecardDrawer state={match} onClose={() => setShowScorecard(false)} />
      )}
      {match.phase === "hole_complete" && (
        <HoleCompleteModal
          state={match}
          onNextHole={() => void handleNextHole()}
          busy={networkBusy}
        />
      )}
      {match.phase === "match_complete" && (
        <MatchCompleteModal
          state={match}
          mastery={mastery}
          onRematch={() => void handleRematch()}
          onBackToLobby={() => {
            resetTurnSelection();
            setMatch(null);
          }}
          busy={networkBusy}
        />
      )}
    </div>
  );
}
