import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { Pool } from 'pg';
import type { UserProfile } from '@backrooms/shared';

export interface StoredUser {
  id: string;
  username: string;
  displayName: string;
  passwordHash: string;
  createdAt: string;
  gamesPlayed: number;
  escapesCount: number;
  deathsCount: number;
  revivesCount: number;
  bestTimeSeconds: number | null;
}

export interface DatabaseAdapter {
  kind: 'postgres' | 'sqlite';
  init(): Promise<void>;
  createUser(id: string, username: string, displayName: string, passwordHash: string): Promise<StoredUser>;
  findUserByUsername(username: string): Promise<StoredUser | null>;
  findUserById(id: string): Promise<StoredUser | null>;
  recordMatch(
    userId: string,
    levelId: string,
    escaped: boolean,
    durationSeconds: number,
    revives: number
  ): Promise<void>;
  close(): Promise<void>;
}

class PostgresAdapter implements DatabaseAdapter {
  public readonly kind = 'postgres' as const;
  private pool: Pool;

  constructor(connectionString: string) {
    this.pool = new Pool({ connectionString });
  }

  async init(): Promise<void> {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        games_played INTEGER NOT NULL DEFAULT 0,
        escapes_count INTEGER NOT NULL DEFAULT 0,
        deaths_count INTEGER NOT NULL DEFAULT 0,
        revives_count INTEGER NOT NULL DEFAULT 0,
        best_time_seconds INTEGER
      );
      CREATE TABLE IF NOT EXISTS match_history (
        id SERIAL PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        level_id TEXT NOT NULL,
        escaped BOOLEAN NOT NULL,
        duration_seconds INTEGER NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
    `);
  }

  async createUser(
    id: string,
    username: string,
    displayName: string,
    passwordHash: string
  ): Promise<StoredUser> {
    const res = await this.pool.query(
      `INSERT INTO users (id, username, display_name, password_hash)
       VALUES ($1, $2, $3, $4)
       RETURNING id, username, display_name, password_hash, created_at, games_played, escapes_count, deaths_count, revives_count, best_time_seconds`,
      [id, username.toLowerCase(), displayName, passwordHash]
    );
    return this.mapRow(res.rows[0]);
  }

  async findUserByUsername(username: string): Promise<StoredUser | null> {
    const res = await this.pool.query(
      `SELECT id, username, display_name, password_hash, created_at, games_played, escapes_count, deaths_count, revives_count, best_time_seconds
       FROM users WHERE username = $1`,
      [username.toLowerCase()]
    );
    return res.rows[0] ? this.mapRow(res.rows[0]) : null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const res = await this.pool.query(
      `SELECT id, username, display_name, password_hash, created_at, games_played, escapes_count, deaths_count, revives_count, best_time_seconds
       FROM users WHERE id = $1`,
      [id]
    );
    return res.rows[0] ? this.mapRow(res.rows[0]) : null;
  }

  async recordMatch(
    userId: string,
    levelId: string,
    escaped: boolean,
    durationSeconds: number,
    revives: number
  ): Promise<void> {
    const dur = Math.max(1, Math.round(durationSeconds));
    await this.pool.query(
      `INSERT INTO match_history (user_id, level_id, escaped, duration_seconds) VALUES ($1, $2, $3, $4)`,
      [userId, levelId, escaped, dur]
    );
    await this.pool.query(
      `UPDATE users SET
         games_played = games_played + 1,
         escapes_count = escapes_count + $2,
         deaths_count = deaths_count + $3,
         revives_count = revives_count + $4,
         best_time_seconds = CASE
           WHEN $2 = 1 AND (best_time_seconds IS NULL OR $5 < best_time_seconds) THEN $5
           ELSE best_time_seconds
         END
       WHERE id = $1`,
      [userId, escaped ? 1 : 0, escaped ? 0 : 1, revives, dur]
    );
  }

  private mapRow(row: Record<string, unknown>): StoredUser {
    return {
      id: String(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      passwordHash: String(row.password_hash),
      createdAt: new Date(String(row.created_at)).toISOString(),
      gamesPlayed: Number(row.games_played ?? 0),
      escapesCount: Number(row.escapes_count ?? 0),
      deathsCount: Number(row.deaths_count ?? 0),
      revivesCount: Number(row.revives_count ?? 0),
      bestTimeSeconds: row.best_time_seconds != null ? Number(row.best_time_seconds) : null,
    };
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

class SqliteAdapter implements DatabaseAdapter {
  public readonly kind = 'sqlite' as const;
  private db: DatabaseSync;

  constructor(dbPath: string) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    this.db = new DatabaseSync(dbPath);
  }

  async init(): Promise<void> {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        created_at TEXT NOT NULL,
        games_played INTEGER NOT NULL DEFAULT 0,
        escapes_count INTEGER NOT NULL DEFAULT 0,
        deaths_count INTEGER NOT NULL DEFAULT 0,
        revives_count INTEGER NOT NULL DEFAULT 0,
        best_time_seconds INTEGER
      );
      CREATE TABLE IF NOT EXISTS match_history (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id TEXT NOT NULL,
        level_id TEXT NOT NULL,
        escaped INTEGER NOT NULL,
        duration_seconds INTEGER NOT NULL,
        created_at TEXT NOT NULL
      );
    `);
  }

  async createUser(
    id: string,
    username: string,
    displayName: string,
    passwordHash: string
  ): Promise<StoredUser> {
    const now = new Date().toISOString();
    const stmt = this.db.prepare(
      `INSERT INTO users (id, username, display_name, password_hash, created_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    stmt.run(id, username.toLowerCase(), displayName, passwordHash, now);
    return {
      id,
      username: username.toLowerCase(),
      displayName,
      passwordHash,
      createdAt: now,
      gamesPlayed: 0,
      escapesCount: 0,
      deathsCount: 0,
      revivesCount: 0,
      bestTimeSeconds: null,
    };
  }

  async findUserByUsername(username: string): Promise<StoredUser | null> {
    const row = this.db
      .prepare(`SELECT * FROM users WHERE username = ?`)
      .get(username.toLowerCase()) as Record<string, unknown> | undefined;
    return row ? this.mapRow(row) : null;
  }

  async findUserById(id: string): Promise<StoredUser | null> {
    const row = this.db
      .prepare(`SELECT * FROM users WHERE id = ?`)
      .get(id) as Record<string, unknown> | undefined;
    return row ? this.mapRow(row) : null;
  }

  async recordMatch(
    userId: string,
    levelId: string,
    escaped: boolean,
    durationSeconds: number,
    revives: number
  ): Promise<void> {
    const dur = Math.max(1, Math.round(durationSeconds));
    const now = new Date().toISOString();
    this.db
      .prepare(
        `INSERT INTO match_history (user_id, level_id, escaped, duration_seconds, created_at)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(userId, levelId, escaped ? 1 : 0, dur, now);

    const user = await this.findUserById(userId);
    if (!user) return;
    const nextBest =
      escaped && (user.bestTimeSeconds === null || dur < user.bestTimeSeconds)
        ? dur
        : user.bestTimeSeconds;

    this.db
      .prepare(
        `UPDATE users SET
           games_played = games_played + 1,
           escapes_count = escapes_count + ?,
           deaths_count = deaths_count + ?,
           revives_count = revives_count + ?,
           best_time_seconds = ?
         WHERE id = ?`
      )
      .run(escaped ? 1 : 0, escaped ? 0 : 1, revives, nextBest, userId);
  }

  private mapRow(row: Record<string, unknown>): StoredUser {
    return {
      id: String(row.id),
      username: String(row.username),
      displayName: String(row.display_name),
      passwordHash: String(row.password_hash),
      createdAt: String(row.created_at),
      gamesPlayed: Number(row.games_played ?? 0),
      escapesCount: Number(row.escapes_count ?? 0),
      deathsCount: Number(row.deaths_count ?? 0),
      revivesCount: Number(row.revives_count ?? 0),
      bestTimeSeconds: row.best_time_seconds != null ? Number(row.best_time_seconds) : null,
    };
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

export function toPublicProfile(user: StoredUser): UserProfile {
  return {
    id: user.id,
    username: user.username,
    displayName: user.displayName,
    createdAt: user.createdAt,
    gamesPlayed: user.gamesPlayed,
    escapesCount: user.escapesCount,
    deathsCount: user.deathsCount,
    revivesCount: user.revivesCount,
    bestTimeSeconds: user.bestTimeSeconds,
  };
}

export async function createDatabase(): Promise<DatabaseAdapter> {
  const pgUrl = process.env.DATABASE_URL;
  if (pgUrl) {
    try {
      const pg = new PostgresAdapter(pgUrl);
      await pg.init();
      console.log('[DB] PostgreSQL ulanishi muvaffaqiyatli.');
      return pg;
    } catch (err) {
      console.warn('[DB] PostgreSQL ulanmadi, mahalliy SQLite zahirasiga o\'tilmoqda:', (err as Error).message);
    }
  }
  const sqlitePath = process.env.SQLITE_PATH || path.resolve(process.cwd(), 'data/backrooms.sqlite');
  const sqlite = new SqliteAdapter(sqlitePath);
  await sqlite.init();
  console.log(`[DB] Mahalliy SQLite ishga tushdi (${sqlitePath}).`);
  return sqlite;
}
