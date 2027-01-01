import { getSql } from "@/lib/db";

let schemaInitialized = false;

export async function ensureSchema(): Promise<boolean> {
  const sql = getSql();
  if (!sql) return false;
  if (schemaInitialized) return true;

  await sql`
    CREATE TABLE IF NOT EXISTS discards_rooms (
      code TEXT PRIMARY KEY,
      state JSONB NOT NULL,
      host_id TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS discards_profiles (
      user_id TEXT PRIMARY KEY,
      display_name TEXT NOT NULL,
      mastery JSONB NOT NULL DEFAULT '{}'::jsonb,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS discards_round_history (
      id BIGSERIAL PRIMARY KEY,
      user_id TEXT NOT NULL,
      local_date TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      round_length INTEGER NOT NULL,
      total_strokes INTEGER NOT NULL,
      won BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_discards_round_history_user_date
    ON discards_round_history (user_id, created_at DESC)
  `;

  schemaInitialized = true;
  return true;
}

export function sanitizeDisplayName(raw: unknown, fallback = "Player"): string {
  if (typeof raw !== "string") return fallback;
  // Strip control characters and collapse whitespace
  const cleaned = raw
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 24);
  return cleaned.length > 0 ? cleaned : fallback;
}

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < 6; i++) {
    code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return code;
}

export function normalizeRoomCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 8);
}
