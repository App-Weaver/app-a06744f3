import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { createLobbyState, sanitizeStateForPlayer } from "@/lib/game/engine";
import {
  DISC_COLORS,
  type AiDifficulty,
  type Difficulty,
  type FairwayLength,
  type MatchSettings,
  type RoundLength,
} from "@/lib/game/types";
import {
  ensureSchema,
  generateRoomCode,
  sanitizeDisplayName,
} from "@/lib/server/schema";

const VALID_DIFFICULTIES = new Set<Difficulty>(["amateur", "casual", "veteran", "pro"]);
const VALID_AI = new Set<AiDifficulty>(["easy", "medium", "hard"]);

export async function POST(req: NextRequest) {
  const sql = getSql();
  if (!sql) {
    return NextResponse.json(
      { error: "Multiplayer rooms require DATABASE_URL to be configured." },
      { status: 503 },
    );
  }

  try {
    await ensureSchema();
    const body = (await req.json()) as Record<string, unknown>;

    const hostId =
      typeof body.playerId === "string" && body.playerId.trim()
        ? body.playerId.trim().slice(0, 64)
        : `p_${Date.now().toString(36)}`;
    const hostName = sanitizeDisplayName(body.playerName, "Host");
    const rawColor = typeof body.colorId === "string" ? body.colorId : "coral";
    const hostColorId = DISC_COLORS.some((c) => c.id === rawColor) ? rawColor : "coral";

    const rawSettings = (body.settings ?? {}) as Record<string, unknown>;
    const roundLength: RoundLength = rawSettings.roundLength === 9 ? 9 : 3;
    const fairwayLength: FairwayLength = rawSettings.fairwayLength === 4 ? 4 : 3;
    const difficulty: Difficulty = VALID_DIFFICULTIES.has(rawSettings.difficulty as Difficulty)
      ? (rawSettings.difficulty as Difficulty)
      : "amateur";
    const aiDifficulty: AiDifficulty = VALID_AI.has(rawSettings.aiDifficulty as AiDifficulty)
      ? (rawSettings.aiDifficulty as AiDifficulty)
      : "medium";

    const settings: MatchSettings = {
      roundLength,
      fairwayLength,
      difficulty,
      aiDifficulty,
    };

    let code = generateRoomCode();
    for (let attempt = 0; attempt < 5; attempt++) {
      const existing = await sql`SELECT code FROM discards_rooms WHERE code = ${code} LIMIT 1`;
      if (existing.length === 0) break;
      code = generateRoomCode();
    }

    const state = createLobbyState({
      roomCode: code,
      hostId,
      hostName,
      hostColorId,
      settings,
    });

    await sql`
      INSERT INTO discards_rooms (code, state, host_id)
      VALUES (${code}, ${JSON.stringify(state)}::jsonb, ${hostId})
    `;

    return NextResponse.json({
      code,
      state: sanitizeStateForPlayer(state, hostId),
    });
  } catch (error) {
    console.error("Failed to create room:", error);
    return NextResponse.json(
      { error: "Unable to create room. Please try again." },
      { status: 500 },
    );
  }
}
