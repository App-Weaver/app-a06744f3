import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import {
  createPlayer,
  getNextAvailableColor,
  sanitizeStateForPlayer,
} from "@/lib/game/engine";
import { DISC_COLORS, type MatchState } from "@/lib/game/types";
import {
  ensureSchema,
  normalizeRoomCode,
  sanitizeDisplayName,
} from "@/lib/server/schema";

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

    const playerId =
      typeof body.playerId === "string" && body.playerId.trim()
        ? body.playerId.trim().slice(0, 64)
        : `p_${Date.now().toString(36)}`;
    const playerName = sanitizeDisplayName(body.playerName, "Player");
    const requestedColor = typeof body.colorId === "string" ? body.colorId : "";
    const takeoverPlayerId =
      typeof body.takeoverPlayerId === "string" ? body.takeoverPlayerId.trim() : "";

    const rows = await sql`
      SELECT state FROM discards_rooms WHERE code = ${code} LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: "Room not found. Check the code and try again." }, { status: 404 });
    }

    const state = rows[0].state as MatchState;

    // 1. Reconnect if playerId already in room
    const existing = state.players.find((p) => p.id === playerId);
    if (existing) {
      const updated: MatchState = {
        ...state,
        players: state.players.map((p) =>
          p.id === playerId ? { ...p, name: playerName, connected: true } : p,
        ),
        version: state.version + 1,
      };
      await sql`
        UPDATE discards_rooms SET state = ${JSON.stringify(updated)}::jsonb, updated_at = NOW()
        WHERE code = ${code}
      `;
      return NextResponse.json({
        code,
        playerId,
        reconnected: true,
        state: sanitizeStateForPlayer(updated, playerId),
      });
    }

    // 2. Reconnect/takeover an existing human seat by name or explicit seat id if match already started
    if (state.phase !== "lobby") {
      const seat = state.players.find(
        (p) =>
          !p.isBot &&
          (p.id === takeoverPlayerId ||
            p.name.toLowerCase() === playerName.toLowerCase()),
      );
      if (seat) {
        return NextResponse.json({
          code,
          playerId: seat.id,
          reconnected: true,
          state: sanitizeStateForPlayer(state, seat.id),
        });
      }
      return NextResponse.json(
        {
          error:
            "Match already in progress. Enter your original display name to reconnect to your seat.",
        },
        { status: 409 },
      );
    }

    // 3. Join open lobby seat
    if (state.players.length >= 4) {
      return NextResponse.json({ error: "This room is full (4/4 players)." }, { status: 409 });
    }

    const usedColors = state.players.map((p) => p.colorId);
    const colorId =
      DISC_COLORS.some((c) => c.id === requestedColor) && !usedColors.includes(requestedColor)
        ? requestedColor
        : getNextAvailableColor(usedColors);

    const newPlayer = createPlayer({
      id: playerId,
      name: playerName,
      colorId,
      isBot: false,
      isHost: false,
    });

    const updated: MatchState = {
      ...state,
      players: [...state.players, newPlayer],
      version: state.version + 1,
    };

    await sql`
      UPDATE discards_rooms SET state = ${JSON.stringify(updated)}::jsonb, updated_at = NOW()
      WHERE code = ${code}
    `;

    return NextResponse.json({
      code,
      playerId,
      reconnected: false,
      state: sanitizeStateForPlayer(updated, playerId),
    });
  } catch (error) {
    console.error("Failed to join room:", error);
    return NextResponse.json(
      { error: "Unable to join room." },
      { status: 500 },
    );
  }
}
