import { NextRequest, NextResponse } from "next/server";
import { getSql } from "@/lib/db";
import { sanitizeStateForPlayer } from "@/lib/game/engine";
import type { MatchState } from "@/lib/game/types";
import { ensureSchema, normalizeRoomCode } from "@/lib/server/schema";

export async function GET(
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
    const playerId = req.nextUrl.searchParams.get("playerId");

    const rows = await sql`
      SELECT state FROM discards_rooms WHERE code = ${code} LIMIT 1
    `;
    if (rows.length === 0) {
      return NextResponse.json({ error: "Room not found." }, { status: 404 });
    }

    const state = rows[0].state as MatchState;
    return NextResponse.json({
      state: sanitizeStateForPlayer(state, playerId),
    });
  } catch (error) {
    console.error("Failed to fetch room:", error);
    return NextResponse.json(
      { error: "Unable to load room state." },
      { status: 500 },
    );
  }
}
