import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express from 'express';
import { Server, matchMaker } from '@colyseus/core';
import { WebSocketTransport } from '@colyseus/ws-transport';
import { createDatabase } from './db/database.js';
import { createApiRouter } from './auth/authRouter.js';
import { BackroomsRoom } from './rooms/BackroomsRoom.js';

const PORT = Number(process.env.PORT || 2567);

async function bootstrap() {
  const db = await createDatabase();

  const gameServer = new Server({
    transport: new WebSocketTransport(),
    express: (app) => {
      app.use(cors());
      app.use(express.json());
      app.use('/api', createApiRouter(db));

      app.get('/api/rooms/public', async (_req, res) => {
        try {
          const rooms = await matchMaker.query({ name: 'backrooms' });
          const publicRooms = rooms
            .filter((r) => !r.metadata?.isPrivate && r.metadata?.phase === 'lobby' && r.clients < r.maxClients)
            .map((r) => ({
              roomId: r.roomId,
              roomCode: r.metadata?.roomCode,
              levelId: r.metadata?.levelId,
              clients: r.clients,
              maxClients: r.maxClients,
            }));
          res.json({ rooms: publicRooms });
        } catch {
          res.json({ rooms: [] });
        }
      });

      app.get('/api/rooms/by-code/:code', async (req, res) => {
        try {
          const code = String(req.params.code || '').trim().toUpperCase();
          const rooms = await matchMaker.query({ name: 'backrooms' });
          const found = rooms.find((r) => String(r.metadata?.roomCode || '').toUpperCase() === code);
          if (!found) {
            res.status(404).json({ error: 'Bunday xona kodi topilmadi.' });
            return;
          }
          res.json({
            roomId: found.roomId,
            roomCode: found.metadata?.roomCode,
            levelId: found.metadata?.levelId,
            clients: found.clients,
            maxClients: found.maxClients,
          });
        } catch {
          res.status(500).json({ error: 'Xonani qidirishda xatolik.' });
        }
      });

      // Serve built client in production if present
      const clientDist = path.resolve(import.meta.dirname, '../../client/dist');
      if (fs.existsSync(clientDist)) {
        app.use(express.static(clientDist));
        app.get(/^(?!\/api|\/matchmake).*/, (_req, res) => {
          res.sendFile(path.join(clientDist, 'index.html'));
        });
      }
    },
  });

  gameServer.define('backrooms', BackroomsRoom);
  await gameServer.listen(PORT);
  console.log(`[SERVER] BACKROOMS: OXIRGI CHIQISH serveri http://localhost:${PORT} portida ishlamoqda.`);
}

bootstrap().catch((err) => {
  console.error('[SERVER] Ishga tushirish xatosi:', err);
  process.exit(1);
});
