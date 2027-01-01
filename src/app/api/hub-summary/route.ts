import { NextRequest, NextResponse } from "next/server";
import { getServerSession, getSessionUserIds } from "@/lib/auth/server";
import { getSql } from "@/lib/db";
import type { GameProgressReport } from "@/lib/hub-bridge";
import { ensureSchema } from "@/lib/server/schema";

export async function GET(req: NextRequest) {
  const session = await getServerSession();
  if (!session) {
    return NextResponse.json(
      { synced: false, reason: "unauthorized", reports: [] as GameProgressReport[] },
      { status: 401 },
    );
  }

  const rawDays = Number(req.nextUrl.searchParams.get("days") ?? 14);
  const days = Number.isFinite(rawDays) ? Math.min(60, Math.max(1, Math.floor(rawDays))) : 14;

  const sql = getSql();
  if (!sql) {
    return NextResponse.json({
      synced: true,
      days,
      reports: [] as GameProgressReport[],
    });
  }

  try {
    await ensureSchema();
    const userIds = getSessionUserIds(session);
    const rows = await sql`
      SELECT local_date, difficulty, round_length, total_strokes, won, created_at
      FROM discards_round_history
      WHERE user_id = ANY(${userIds})
        AND created_at >= NOW() - (${days} * INTERVAL '1 day')
      ORDER BY created_at DESC
      LIMIT 60
    `;

    const reports: GameProgressReport[] = rows.map((row) => ({
      date: String(row.local_date),
      status: "solved",
      summaryNote: `${String(row.round_length)}-hole ${String(row.difficulty)} round (${Number(row.total_strokes)} strokes)`,
      metrics: {
        score: Number(row.total_strokes),
        moves: Number(row.total_strokes),
        medal: Boolean(row.won) ? "win" : undefined,
      },
      updatedAt:
        row.created_at instanceof Date
          ? row.created_at.toISOString()
          : String(row.created_at ?? new Date().toISOString()),
    }));

    return NextResponse.json({
      synced: true,
      days,
      reports,
    });
  } catch (error) {
    console.error("Failed to fetch hub summary:", error);
    return NextResponse.json({
      synced: true,
      days,
      reports: [] as GameProgressReport[],
    });
  }
}
