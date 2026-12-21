import type { Database } from './db.js';
import { hashPassword } from './auth.js';
import { config } from './config.js';
import { MATCHES } from './cricket/data.js';
import crypto from 'node:crypto';

export async function initSchema(db: Database): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'fan',
      created_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      short_title TEXT NOT NULL,
      series TEXT NOT NULL,
      venue TEXT NOT NULL,
      format TEXT NOT NULL,
      overs_limit INTEGER NOT NULL,
      status TEXT NOT NULL,
      team_a_json TEXT NOT NULL,
      team_b_json TEXT NOT NULL,
      current_cycle INTEGER NOT NULL DEFAULT 1,
      last_seq INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS balls (
      match_id TEXT NOT NULL,
      seq INTEGER NOT NULL,
      cycle INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over_number INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      display_over TEXT NOT NULL,
      is_legal INTEGER NOT NULL,
      runs_total INTEGER NOT NULL,
      runs_bat INTEGER NOT NULL,
      runs_extra INTEGER NOT NULL,
      extra_type TEXT,
      is_wicket INTEGER NOT NULL,
      wicket_kind TEXT,
      dismissed_batter TEXT,
      batter TEXT NOT NULL,
      non_striker TEXT NOT NULL,
      bowler TEXT NOT NULL,
      label TEXT NOT NULL,
      score_runs INTEGER NOT NULL,
      score_wickets INTEGER NOT NULL,
      score_legal_balls INTEGER NOT NULL,
      score_overs TEXT NOT NULL,
      score_run_rate REAL NOT NULL,
      target INTEGER,
      commentary TEXT,
      commentary_source TEXT,
      event_json TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (match_id, seq)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_balls_match_cycle ON balls (match_id, cycle, seq)`,
    `CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls (match_id, seq)`,
    `CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      innings INTEGER NOT NULL,
      over_number INTEGER NOT NULL,
      bucket TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      actual_runs INTEGER,
      actual_bucket TEXT,
      points_awarded INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      scored_at TEXT,
      UNIQUE (match_id, cycle, user_id, innings, over_number)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_predictions_match_lookup ON predictions (match_id, cycle, innings, over_number, status)`,
    `CREATE INDEX IF NOT EXISTS idx_predictions_match_user ON predictions (match_id, user_id)`,
    `CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL,
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages (match_id, created_at)`,
    `CREATE TABLE IF NOT EXISTS innings_summaries (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      batting_team TEXT NOT NULL,
      runs INTEGER NOT NULL,
      wickets INTEGER NOT NULL,
      overs TEXT NOT NULL,
      headline TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      provider TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (match_id, cycle, innings)
    )`,
    `CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      user_id TEXT,
      match_id TEXT,
      created_at TEXT NOT NULL
    )`,
  ];

  for (const stmt of statements) {
    await db.exec(stmt);
  }
}

export async function seedInitialData(db: Database): Promise<void> {
  const now = new Date().toISOString();

  // Seed admin user idempotently
  const existingAdmin = await db.get<{ id: string }>(
    'SELECT id FROM users WHERE email = ?',
    [config.adminEmail]
  );
  if (!existingAdmin) {
    await db.run(
      `INSERT INTO users (id, email, name, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (email) DO NOTHING`,
      [
        `usr_${crypto.randomUUID().slice(0, 12)}`,
        config.adminEmail,
        config.adminName,
        hashPassword(config.adminPassword),
        'admin',
        now,
      ]
    );
  }

  // Seed a friendly demo fan account so HR can try instantly if desired
  const demoFanEmail = 'fan@krikbuzz.live';
  const existingFan = await db.get<{ id: string }>(
    'SELECT id FROM users WHERE email = ?',
    [demoFanEmail]
  );
  if (!existingFan) {
    await db.run(
      `INSERT INTO users (id, email, name, password_hash, role, created_at)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (email) DO NOTHING`,
      [
        `usr_demofan001`,
        demoFanEmail,
        'Rohit Fan',
        hashPassword('Fan@123'),
        'fan',
        now,
      ]
    );
  }

  // Seed matches idempotently
  for (const match of MATCHES) {
    await db.run(
      `INSERT INTO matches (
        id, title, short_title, series, venue, format, overs_limit, status,
        team_a_json, team_b_json, current_cycle, last_seq, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
      ON CONFLICT (id) DO NOTHING`,
      [
        match.id,
        match.title,
        match.shortTitle,
        match.series,
        match.venue,
        match.format,
        match.oversLimit,
        match.status,
        JSON.stringify(match.teamA),
        JSON.stringify(match.teamB),
        now,
      ]
    );
  }
}
