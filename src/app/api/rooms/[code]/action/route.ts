import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { chooseBotAction } from "@/lib/game/ai";
import {
  advanceToNextHole,
  applyCleanMulliganAction,
  applyRedrawAction,
  applyThrowAction,
  createPlayer,
  getNextAvailableColor,
  sanitizeStateForPlayer,
  startMatchFromState,
} from "@/lib/game/engine";
import {
  DISC_COLORS,
  type AiDifficulty,
  type Difficulty,
  type FairwayLength,
  type MatchState,
  type RoundLength,
  type TailwindMode,
} from "@/lib/game/types";
import { ensureSchema, normalizeRoomCode } from "@/lib/server/schema";

const VALID_DIFFICULTIES = new Set<Difficulty>(["amateur", "casual", "veteran", "pro"]);
const VALID_AI = new Set<AiDifficulty>(["easy", "medium", "hard"]);

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const sql = getSql();
  if (!sql) {
    return NextResponse.json(
      { error: "Multiplayer rooms require DATABASE_URL." },
      { status: 503 },
    );
  }

  try {
    await ensureSchema();
    const { code: rawCode } = await context.params;
    const code = normalizeRoomCode(rawCode);
    const body = (await req.json()) as Record<string, unknown>;
    const action = typeof body.action === "string" ? body.action : "";
    const playerId = typeof body.playerId === "string" ? body.playerId.trim() : "";

    const rows = await sql`
      SELECT state FROM discards_rooms WHERE code = ${code} LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: "Room not found." }, { status: 404 });
    }

    let state = rows[0].state as MatchState;
    const caller = state.players.find((p) => p.id === playerId);

    switch (action) {
      case "update_settings": {
        if (!caller?.isHost || state.phase !== "lobby") {
          return NextResponse.json({ error: "Only host can change settings in lobby." }, { status: 403 });
        }
        const s = (body.settings ?? {}) as Record<string, unknown>;
        state = {
          ...state,
          settings: {
            roundLength: (s.roundLength === 9 ? 9 : 3) as RoundLength,
            fairwayLength: (s.fairwayLength === 4 ? 4 : 3) as FairwayLength,
            difficulty: VALID_DIFFICULTIES.has(s.difficulty as Difficulty)
              ? (s.difficulty as Difficulty)
              : state.settings.difficulty,
            aiDifficulty: VALID_AI.has(s.aiDifficulty as AiDifficulty)
              ? (s.aiDifficulty as AiDifficulty)
              : state.settings.aiDifficulty,
          },
          version: state.version + 1,
        };
        break;
      }

      case "update_color": {
        if (!caller || state.phase !== "lobby") {
          return NextResponse.json({ error: "Cannot change color right now." }, { status: 400 });
        }
        const colorId = typeof body.colorId === "string" ? body.colorId : "";
        const taken = state.players.some((p) => p.id !== playerId && p.colorId === colorId);
        if (!DISC_COLORS.some((c) => c.id === colorId) || taken) {
          return NextResponse.json({ error: "Color unavailable." }, { status: 409 });
        }
        state = {
          ...state,
          players: state.players.map((p) => (p.id === playerId ? { ...p, colorId } : p)),
          version: state.version + 1,
        };
        break;
      }

      case "add_bot": {
        if (!caller?.isHost || state.phase !== "lobby") {
          return NextResponse.json({ error: "Only host can add bots in lobby." }, { status: 403 });
        }
        if (state.players.length >= 4) {
          return NextResponse.json({ error: "Room is already full." }, { status: 409 });
        }
        const botNum = state.players.filter((p) => p.isBot).length + 1;
        const usedColors = state.players.map((p) => p.colorId);
        const bot = createPlayer({
          id: `bot_${Date.now().toString(36)}_${botNum}`,
          name: `Bot ${botNum}`,
          colorId: getNextAvailableColor(usedColors),
          isBot: true,
          isHost: false,
        });
        state = {
          ...state,
          players: [...state.players, bot],
          version: state.version + 1,
        };
        break;
      }

      case "remove_bot": {
        if (!caller?.isHost || state.phase !== "lobby") {
          return NextResponse.json({ error: "Only host can remove bots in lobby." }, { status: 403 });
        }
        const botId = typeof body.botId === "string" ? body.botId : "";
        const filtered = botId
          ? state.players.filter((p) => !(p.isBot && p.id === botId))
          : (() => {
              const lastBotIdx = [...state.players].reverse().findIndex((p) => p.isBot);
              if (lastBotIdx === -1) return state.players;
              const removeIdx = state.players.length - 1 - lastBotIdx;
              return state.players.filter((_, idx) => idx !== removeIdx);
            })();
        state = {
          ...state,
          players: filtered,
          version: state.version + 1,
        };
        break;
      }

      case "start_match": {
        if (!caller?.isHost || state.phase !== "lobby") {
          return NextResponse.json({ error: "Only host can start the match." }, { status: 403 });
        }
        if (state.players.length < 2) {
          return NextResponse.json(
            { error: "Add at least 1 bot or wait for another player to start." },
            { status: 400 },
          );
        }
        state = startMatchFromState(state);
        break;
      }

      case "play_throw": {
        const throwCardUid = typeof body.throwCardUid === "string" ? body.throwCardUid : "";
        const effectCardUid =
          typeof body.effectCardUid === "string" && body.effectCardUid
            ? body.effectCardUid
            : undefined;
        const tailwindMode: TailwindMode =
          body.tailwindMode === "ignore_hazard" ? "ignore_hazard" : "distance";
        const putterOptionId =
          typeof body.putterOptionId === "string" ? body.putterOptionId : undefined;

        state = applyThrowAction(state, {
          playerId,
          throwCardUid,
          effectCardUid,
          tailwindMode,
          putterOptionId,
        });
        break;
      }

      case "redraw": {
        const discardUids = Array.isArray(body.discardUids)
          ? body.discardUids.filter((id): id is string => typeof id === "string")
          : [];
        state = applyRedrawAction(state, { playerId, discardUids });
        break;
      }

      case "clean_mulligan": {
        const cleanMulliganUid =
          typeof body.cleanMulliganUid === "string" ? body.cleanMulliganUid : "";
        const discardUids = Array.isArray(body.discardUids)
          ? body.discardUids.filter((id): id is string => typeof id === "string")
          : [];
        state = applyCleanMulliganAction(state, {
          playerId,
          cleanMulliganUid,
          discardUids,
        });
        break;
      }

      case "step_bot": {
        if (state.phase !== "playing") {
          return NextResponse.json({ state: sanitizeStateForPlayer(state, playerId) });
        }
        const active = state.players[state.activePlayerIndex];
        if (!active || !active.isBot) {
          return NextResponse.json({ state: sanitizeStateForPlayer(state, playerId) });
        }
        const decision = chooseBotAction(
          state.fairway,
          active.position,
          active.hand,
          state.settings.aiDifficulty,
        );
        if (decision.kind === "throw") {
          state = applyThrowAction(state, {
            playerId: active.id,
            throwCardUid: decision.throwCardUid,
            effectCardUid: decision.effectCardUid,
            tailwindMode: decision.tailwindMode,
            putterOptionId: decision.putterOptionId,
          });
        } else if (decision.kind === "clean_mulligan") {
          state = applyCleanMulliganAction(state, {
            playerId: active.id,
            cleanMulliganUid: decision.cleanMulliganUid,
            discardUids: decision.discardUids,
          });
        } else {
          state = applyRedrawAction(state, {
            playerId: active.id,
            discardUids: decision.discardUids,
          });
        }
        break;
      }

      case "next_hole": {
        if (state.phase === "hole_complete") {
          state = advanceToNextHole(state);
        }
        break;
      }

      case "rematch": {
        if (state.phase === "match_complete") {
          state = startMatchFromState(state);
        }
        break;
      }

      default:
        return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
    }

    await sql`
      UPDATE discards_rooms
      SET state = ${JSON.stringify(state)}::jsonb, updated_at = NOW()
      WHERE code = ${code}
    `;

    return NextResponse.json({
      state: sanitizeStateForPlayer(state, playerId),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Action failed.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
