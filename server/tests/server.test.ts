import { describe, expect, it } from 'vitest';
import { createApiRouter } from '../src/auth/authRouter.js';
import express from 'express';
import { DatabaseSync } from 'node:sqlite';
import { toPublicProfile, type DatabaseAdapter, type StoredUser } from '../src/db/database.js';

function createInMemoryDb(): DatabaseAdapter {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (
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
    CREATE TABLE match_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id TEXT NOT NULL,
      level_id TEXT NOT NULL,
      escaped INTEGER NOT NULL,
      duration_seconds INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
  `);
  const mapRow = (row: Record<string, unknown>): StoredUser => ({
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
  });

  return {
    kind: 'sqlite',
    async init() {},
    async createUser(id, username, displayName, passwordHash) {
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO users (id, username, display_name, password_hash, created_at) VALUES (?, ?, ?, ?, ?)`
      ).run(id, username.toLowerCase(), displayName, passwordHash, now);
      return mapRow(db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as Record<string, unknown>);
    },
    async findUserByUsername(username) {
      const r = db.prepare(`SELECT * FROM users WHERE username = ?`).get(username.toLowerCase()) as
        | Record<string, unknown>
        | undefined;
      return r ? mapRow(r) : null;
    },
    async findUserById(id) {
      const r = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as
        | Record<string, unknown>
        | undefined;
      return r ? mapRow(r) : null;
    },
    async recordMatch(userId, levelId, escaped, dur, revives) {
      db.prepare(
        `INSERT INTO match_history (user_id, level_id, escaped, duration_seconds, created_at) VALUES (?, ?, ?, ?, ?)`
      ).run(userId, levelId, escaped ? 1 : 0, dur, new Date().toISOString());
      db.prepare(
        `UPDATE users SET games_played = games_played + 1, escapes_count = escapes_count + ?, revives_count = revives_count + ? WHERE id = ?`
      ).run(escaped ? 1 : 0, revives, userId);
    },
    async close() {
      db.close();
    },
  };
}

describe('Auth & Profile API', () => {
  it('registers, logs in, and records match stats', async () => {
    const db = createInMemoryDb();
    const app = express();
    app.use(express.json());
    app.use('/api', createApiRouter(db));

    const server = app.listen(0);
    const addr = server.address() as { port: number };
    const baseUrl = `http://127.0.0.1:${addr.port}/api`;

    try {
      const regRes = await fetch(`${baseUrl}/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'jasur_uz', displayName: 'Jasur', password: 'secret123' }),
      });
      expect(regRes.status).toBe(201);
      const regJson = (await regRes.json()) as { token: string; user: ReturnType<typeof toPublicProfile> };
      expect(regJson.user.username).toBe('jasur_uz');

      const loginRes = await fetch(`${baseUrl}/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'jasur_uz', password: 'secret123' }),
      });
      expect(loginRes.status).toBe(200);

      const recRes = await fetch(`${baseUrl}/matches/record`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${regJson.token}`,
        },
        body: JSON.stringify({
          levelId: 'level01_yellow_maze',
          escaped: true,
          durationSeconds: 142,
          revives: 1,
        }),
      });
      expect(recRes.status).toBe(200);
      const recJson = (await recRes.json()) as { user: ReturnType<typeof toPublicProfile> };
      expect(recJson.user.gamesPlayed).toBe(1);
      expect(recJson.user.escapesCount).toBe(1);
      expect(recJson.user.revivesCount).toBe(1);
    } finally {
      server.close();
      await db.close();
    }
  });
});
