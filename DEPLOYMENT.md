# BACKROOMS: OXIRGI CHIQISH — Ishga Tushirish va Joylashtirish Qo'llanmasi

## 1. Arxitektura

- **shared/**: Umumiy TypeScript turlari, 4 ta qavat (Level 01–04) geometriyasi, A* yo'l topish (`pathfinding.ts`) va 7 bosqichli yirtqich AI (`MonsterBrain.ts`).
- **client/**: React + Vite + Tailwind CSS + Three.js (WebGL 2.0) + Rapier 3D fizika + Web Audio API 3D ovoz + `@colyseus/sdk`.
- **server/**: Node.js + Express + Colyseus (`@colyseus/core` + `@colyseus/ws-transport`) + PostgreSQL (`pg`) / mahalliy SQLite zaxirasi + JWT avtorizatsiya.

## 2. Mahalliy Ishga Tushirish (Development)

```bash
npm install
npm run dev
```

- Mijoz (Client): `http://localhost:5173`
- Server va WebSocket: `http://localhost:2567`

> Agar `DATABASE_URL` ko'rsatilmagan bo'lsa, server avtomatik ravishda `server/data/backrooms.sqlite` bazasidan foydalanadi. PostgreSQL ulash uchun `.env` faylida `DATABASE_URL` ni belgilang.

## 3. Ishlab Chiqarish (Production) — Docker Compose

```bash
docker compose up --build -d
```

Bu buyruq:
1. PostgreSQL 16 ma'lumotlar bazasini ishga tushiradi.
2. `shared`, `server` va `client` ni yig'adi.
3. Yagona `2567` portida ham statik React/Three.js ilovasini, ham `/api` REST endpointlarini, ham Colyseus WebSocket xonalarini ishga tushiradi.

## 4. Xavfsizlik va Reverse Proxy (Nginx / Caddy)

Ishlab chiqarish muhitida HTTPS va WSS (`wss://`) yoqish uchun Nginx orqali WebSocket sarlavhalarini uzating:

```nginx
location / {
    proxy_pass http://127.0.0.1:2567;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
}
```

## 5. Tekin Bulutga Deploy Qilish (Render / Vercel + Neon)

### Variant A: Bitta serverda hammasi (Render Free + Docker)
1. Loyihani GitHub'ga yuklang.
2. [Render.com](https://render.com) da **New + → Blueprint** (yoki **Web Service → Docker**) tanlang — [render.yaml](render.yaml) avtomatik sozlaydi.
3. Ixtiyoriy (tavsiya etiladi): [Neon.tech](https://neon.tech) dan tekin PostgreSQL olib, `DATABASE_URL` ga qo'ying.

### Variant B: Vercel (Frontend) + Render (Server)
1. Serverni Render'ga deploy qiling (`https://sizning-server.onrender.com`).
2. Frontendni Vercel'ga import qiling ([vercel.json](vercel.json) tayyor) va Vercel Environment Variables ga qo'shing:
   - `VITE_API_URL=https://sizning-server.onrender.com`
   - `VITE_WS_URL=wss://sizning-server.onrender.com`

## 6. Tekshirish va Testlar

```bash
npm run typecheck
npm run build
npm run test
```
