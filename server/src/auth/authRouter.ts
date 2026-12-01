import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import express from 'express';
import jwt from 'jsonwebtoken';
import { toPublicProfile, type DatabaseAdapter } from '../db/database.js';

const JWT_SECRET = process.env.JWT_SECRET || 'backrooms-oxirgi-chiqish-dev-secret-2026';

export function signToken(userId: string, username: string): string {
  return jwt.sign({ sub: userId, username }, JWT_SECRET, { expiresIn: '7d' });
}

export function verifyToken(token: string): { sub: string; username: string } | null {
  try {
    return jwt.verify(token, JWT_SECRET) as { sub: string; username: string };
  } catch {
    return null;
  }
}

export function createApiRouter(db: DatabaseAdapter): express.Router {
  const router = express.Router();

  router.get('/health', (_req, res) => {
    res.json({ ok: true, db: db.kind, service: 'BACKROOMS: OXIRGI CHIQISH' });
  });

  router.post('/auth/register', async (req, res) => {
    try {
      const { username, displayName, password } = req.body as {
        username?: string;
        displayName?: string;
        password?: string;
      };
      if (!username || !password || username.trim().length < 3 || password.length < 4) {
        res.status(400).json({ error: 'Foydalanuvchi nomi kamida 3 ta, parol 4 ta belgi bo\'lishi kerak.' });
        return;
      }
      const existing = await db.findUserByUsername(username.trim());
      if (existing) {
        res.status(409).json({ error: 'Bu foydalanuvchi nomi allaqachon band.' });
        return;
      }

      const id = crypto.randomUUID();
      const hash = await bcrypt.hash(password, 10);
      const cleanDisplay = (displayName || username).trim().slice(0, 20);
      const user = await db.createUser(id, username.trim(), cleanDisplay, hash);
      const token = signToken(user.id, user.username);
      res.status(201).json({ token, user: toPublicProfile(user) });
    } catch (err) {
      res.status(500).json({ error: 'Ro\'yxatdan o\'tishda xatolik yuz berdi.' });
    }
  });

  router.post('/auth/login', async (req, res) => {
    try {
      const { username, password } = req.body as { username?: string; password?: string };
      if (!username || !password) {
        res.status(400).json({ error: 'Foydalanuvchi nomi va parolni kiriting.' });
        return;
      }
      const user = await db.findUserByUsername(username.trim());
      if (!user) {
        res.status(401).json({ error: 'Foydalanuvchi nomi yoki parol noto\'g\'ri.' });
        return;
      }
      const ok = await bcrypt.compare(password, user.passwordHash);
      if (!ok) {
        res.status(401).json({ error: 'Foydalanuvchi nomi yoki parol noto\'g\'ri.' });
        return;
      }
      const token = signToken(user.id, user.username);
      res.json({ token, user: toPublicProfile(user) });
    } catch {
      res.status(500).json({ error: 'Kirishda server xatosi.' });
    }
  });

  router.get('/auth/me', async (req, res) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) {
      res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
      return;
    }
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Sessiya muddati tugagan.' });
      return;
    }
    const user = await db.findUserById(payload.sub);
    if (!user) {
      res.status(404).json({ error: 'Foydalanuvchi topilmadi.' });
      return;
    }
    res.json({ user: toPublicProfile(user) });
  });

  router.post('/matches/record', async (req, res) => {
    const auth = req.headers.authorization;
    const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
    if (!token) {
      res.status(401).json({ error: 'Avtorizatsiya talab qilinadi.' });
      return;
    }
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Yaroqsiz token.' });
      return;
    }
    const { levelId, escaped, durationSeconds, revives } = req.body as {
      levelId?: string;
      escaped?: boolean;
      durationSeconds?: number;
      revives?: number;
    };
    await db.recordMatch(
      payload.sub,
      levelId || 'level01_yellow_maze',
      Boolean(escaped),
      Number(durationSeconds || 60),
      Number(revives || 0)
    );
    const updated = await db.findUserById(payload.sub);
    res.json({ user: updated ? toPublicProfile(updated) : null });
  });

  return router;
}
