import { NextRequest, NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import type { CareerMastery, Difficulty } from "@/lib/game/types";
import { ensureSchema, sanitizeDisplayName } from "@/lib/server/schema";

const DEFAULT_MASTERY: CareerMastery = {
  displayName: "Player",
  roundsCompleted: 0,
  holesCompleted: 0,
  totalThrows: 0,
  holeOuts: 0,
  bestRound3: {},
  bestRound9: {},
  clearedDifficulties: [],
  unlockedStamps: [],
};

export async function GET() {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ authenticated: false, profile: null });
  }

  const sql = getSql();
  const fallbackName = sanitizeDisplayName(session.user.name || session.user.email?.split("@")[0], "Player");

  if (!sql) {
    return NextResponse.json({
      authenticated: true,
      user: {
        id: session.user.id,
        email: session.user.email,
        name: fallbackName,
      },
      profile: { ...DEFAULT_MASTERY, displayName: fallbackName },
    });
  }

  try {
    await ensureSchema();
    const userIds = getSessionUserIds(session);
    const rows = await sql`
      SELECT user_id, display_name, mastery
      FROM discards_profiles
      WHERE user_id = ANY(${userIds})
      ORDER BY updated_at DESC
      LIMIT 1
    `;

    if (rows.length === 0) {
      return NextResponse.json({
        authenticated: true,
        user: {
          id: session.user.id,
          email: session.user.email,
          name: fallbackName,
        },
        profile: { ...DEFAULT_MASTERY, displayName: fallbackName },
      });
    }

    const row = rows[0];
    const mastery = {
      ...DEFAULT_MASTERY,
      ...(typeof row.mastery === "object" && row.mastery ? (row.mastery as Partial<CareerMastery>) : {}),
      displayName: sanitizeDisplayName(row.display_name, fallbackName),
    };

    return NextResponse.json({
      authenticated: true,
      user: {
        id: session.user.id,
        email: session.user.email,
        name: mastery.displayName,
      },
      profile: mastery,
    });
  } catch (error) {
    console.error("Failed to fetch profile:", error);
    return NextResponse.json({
      authenticated: true,
      user: {
        id: session.user.id,
        email: session.user.email,
        name: fallbackName,
      },
      profile: { ...DEFAULT_MASTERY, displayName: fallbackName },
    });
  }
}

export async function PATCH(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  }

  const sql = getSql();
  if (!sql) {
    return NextResponse.json(
      { error: "Database is not configured." },
      { status: 503 },
    );
  }

  try {
    await ensureSchema();
    const body = (await req.json()) as Record<string, unknown>;
    const displayName = sanitizeDisplayName(body.displayName, "");
    if (!displayName) {
      return NextResponse.json(
        { error: "Display name must be 1 to 24 characters." },
        { status: 400 },
      );
    }

    const userIds = getSessionUserIds(session);
    const existing = await sql`
      SELECT mastery FROM discards_profiles
      WHERE user_id = ANY(${userIds})
      ORDER BY updated_at DESC
      LIMIT 1
    `;
    const prevMastery =
      existing[0] && typeof existing[0].mastery === "object" && existing[0].mastery
        ? (existing[0].mastery as Partial<CareerMastery>)
        : {};

    const incomingMastery =
      typeof body.mastery === "object" && body.mastery
        ? (body.mastery as Partial<CareerMastery>)
        : {};

    const merged: CareerMastery = {
      ...DEFAULT_MASTERY,
      ...prevMastery,
      ...incomingMastery,
      displayName,
    };

    await sql`
      INSERT INTO discards_profiles (user_id, display_name, mastery, updated_at)
      VALUES (${session.user.id}, ${displayName}, ${JSON.stringify(merged)}::jsonb, NOW())
      ON CONFLICT (user_id)
      DO UPDATE SET
        display_name = EXCLUDED.display_name,
        mastery = EXCLUDED.mastery,
        updated_at = NOW()
    `;

    return NextResponse.json({ profile: merged });
  } catch (error) {
    console.error("Failed to update profile:", error);
    return NextResponse.json({ error: "Could not save profile." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json({ saved: false }, { status: 200 });
  }

  const sql = getSql();
  if (!sql) {
    return NextResponse.json({ saved: false }, { status: 200 });
  }

  try {
    await ensureSchema();
    const body = (await req.json()) as Record<string, unknown>;
    const difficulty = (
      ["amateur", "casual", "veteran", "pro"].includes(String(body.difficulty))
        ? String(body.difficulty)
        : "amateur"
    ) as Difficulty;
    const roundLength = body.roundLength === 9 ? 9 : 3;
    const totalStrokes = Math.max(1, Math.min(200, Math.floor(Number(body.totalStrokes) || 1)));
    const won = Boolean(body.won);
    const localDate =
      typeof body.localDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.localDate)
        ? body.localDate
        : new Date().toISOString().slice(0, 10);

    await sql`
      INSERT INTO discards_round_history (user_id, local_date, difficulty, round_length, total_strokes, won)
      VALUES (${session.user.id}, ${localDate}, ${difficulty}, ${roundLength}, ${totalStrokes}, ${won})
    `;

    if (typeof body.mastery === "object" && body.mastery) {
      const mastery = body.mastery as Partial<CareerMastery>;
      const displayName = sanitizeDisplayName(
        mastery.displayName ?? session.user.name,
        "Player",
      );
      await sql`
        INSERT INTO discards_profiles (user_id, display_name, mastery, updated_at)
        VALUES (${session.user.id}, ${displayName}, ${JSON.stringify(mastery)}::jsonb, NOW())
        ON CONFLICT (user_id)
        DO UPDATE SET
          display_name = EXCLUDED.display_name,
          mastery = EXCLUDED.mastery,
          updated_at = NOW()
      `;
    }

    return NextResponse.json({ saved: true });
  } catch (error) {
    console.error("Failed to save round history:", error);
    return NextResponse.json({ saved: false }, { status: 500 });
  }
}
