import { Client, type Room } from '@colyseus/sdk';
import type {
  Difficulty,
  InteractableItemDef,
  LevelId,
  MonsterSnapshot,
  PlayerSnapshot,
} from '@backrooms/shared';
import type { NetworkBridge } from '../engine/GameEngine.js';

export interface LobbyPlayerInfo {
  id: string;
  name: string;
  ready: boolean;
  isHost: boolean;
}

export interface LobbyChatMessage {
  sender: string;
  text: string;
  timestamp: number;
}

export interface LobbySnapshot {
  roomCode: string;
  isPrivate: boolean;
  levelId: LevelId;
  difficulty: Difficulty;
  phase: 'lobby' | 'playing' | 'ended';
  endResult: '' | 'escaped' | 'dead';
  elapsedSeconds: number;
  players: LobbyPlayerInfo[];
  chat: LobbyChatMessage[];
}

export interface PublicRoomListing {
  roomId: string;
  roomCode: string;
  levelId: LevelId;
  clients: number;
  maxClients: number;
}

function getWsUrl(): string {
  const custom = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_WS_URL;
  if (custom) return custom;
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const host = window.location.port === '5173' ? `${window.location.hostname}:2567` : window.location.host;
  return `${proto}//${host}`;
}

function getApiBase(): string {
  const custom = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_API_URL;
  if (custom) return `${custom.replace(/\/$/, '')}/api`;
  if (window.location.port === '5173') return '/api';
  return `${window.location.origin}/api`;
}

export class MultiplayerClient {
  private client: Client;
  public room: Room | null = null;
  private leavingIntentionally = false;
  private onLobbyUpdate?: (snap: LobbySnapshot) => void;
  private onToast?: (msg: string) => void;
  private onItemGranted?: (item: InteractableItemDef) => void;

  constructor(callbacks?: {
    onLobbyUpdate?: (snap: LobbySnapshot) => void;
    onToast?: (msg: string) => void;
    onItemGranted?: (item: InteractableItemDef) => void;
  }) {
    this.client = new Client(getWsUrl());
    this.onLobbyUpdate = callbacks?.onLobbyUpdate;
    this.onToast = callbacks?.onToast;
    this.onItemGranted = callbacks?.onItemGranted;
  }

  setCallbacks(callbacks: {
    onLobbyUpdate?: (snap: LobbySnapshot) => void;
    onToast?: (msg: string) => void;
    onItemGranted?: (item: InteractableItemDef) => void;
  }): void {
    this.onLobbyUpdate = callbacks.onLobbyUpdate;
    this.onToast = callbacks.onToast;
    this.onItemGranted = callbacks.onItemGranted;
  }

  async listPublicRooms(): Promise<PublicRoomListing[]> {
    const res = await fetch(`${getApiBase()}/rooms/public`);
    if (!res.ok) return [];
    const data = (await res.json()) as { rooms: PublicRoomListing[] };
    return data.rooms ?? [];
  }

  async createRoom(opts: {
    playerName: string;
    levelId: LevelId;
    difficulty: Difficulty;
    isPrivate: boolean;
  }): Promise<void> {
    await this.leave();
    this.room = await this.client.create('backrooms', opts);
    this.bindRoomEvents();
  }

  async joinByCode(code: string, playerName: string): Promise<void> {
    const clean = code.trim().toUpperCase();
    const res = await fetch(`${getApiBase()}/rooms/by-code/${encodeURIComponent(clean)}`);
    if (!res.ok) {
      throw new Error('Bunday xona kodi topilmadi.');
    }
    const info = (await res.json()) as { roomId: string };
    await this.leave();
    this.room = await this.client.joinById(info.roomId, { playerName });
    this.bindRoomEvents();
  }

  async joinPublicOrCreate(opts: {
    playerName: string;
    levelId: LevelId;
    difficulty: Difficulty;
  }): Promise<void> {
    const rooms = await this.listPublicRooms();
    await this.leave();
    if (rooms.length > 0) {
      this.room = await this.client.joinById(rooms[0].roomId, { playerName: opts.playerName });
    } else {
      this.room = await this.client.create('backrooms', { ...opts, isPrivate: false });
    }
    this.bindRoomEvents();
  }

  async joinRoomById(roomId: string, playerName: string): Promise<void> {
    await this.leave();
    this.room = await this.client.joinById(roomId, { playerName });
    this.bindRoomEvents();
  }

  private bindRoomEvents(): void {
    if (!this.room) return;
    if (this.room.reconnectionToken) {
      sessionStorage.setItem('backrooms_reconn_token', this.room.reconnectionToken);
    }

    this.room.onStateChange(() => {
      this.emitLobbySnapshot();
    });

    this.room.onMessage('toast', (data: { message: string }) => {
      this.onToast?.(data.message);
    });

    this.room.onMessage('item_granted', (item: InteractableItemDef) => {
      this.onItemGranted?.(item);
    });

    this.room.onLeave((code) => {
      if (this.leavingIntentionally) {
        this.leavingIntentionally = false;
        return;
      }
      if (code !== 1000 && code !== 4000) {
        const token = sessionStorage.getItem('backrooms_reconn_token');
        if (token) {
          void this.client.reconnect(token).then((r) => {
            this.room = r;
            this.bindRoomEvents();
          }).catch(() => {
            sessionStorage.removeItem('backrooms_reconn_token');
          });
        }
      }
    });

    this.emitLobbySnapshot();
  }

  private emitLobbySnapshot(): void {
    if (!this.room || !this.room.state) return;
    const st = this.room.state as unknown as {
      roomCode: string;
      isPrivate: boolean;
      levelId: LevelId;
      difficulty: Difficulty;
      phase: 'lobby' | 'playing' | 'ended';
      endResult: '' | 'escaped' | 'dead';
      elapsedSeconds: number;
      players: Map<string, LobbyPlayerInfo>;
      chat: LobbyChatMessage[];
    };

    const players: LobbyPlayerInfo[] = [];
    st.players?.forEach((p, id) => {
      players.push({ id, name: p.name, ready: p.ready, isHost: p.isHost });
    });

    const chat: LobbyChatMessage[] = [];
    st.chat?.forEach((c) => {
      chat.push({ sender: c.sender, text: c.text, timestamp: c.timestamp });
    });

    this.onLobbyUpdate?.({
      roomCode: st.roomCode,
      isPrivate: st.isPrivate,
      levelId: st.levelId,
      difficulty: st.difficulty,
      phase: st.phase,
      endResult: st.endResult,
      elapsedSeconds: st.elapsedSeconds,
      players,
      chat,
    });
  }

  toggleReady(): void {
    this.room?.send('toggle_ready');
  }

  updateLobbyConfig(levelId: LevelId, difficulty: Difficulty): void {
    this.room?.send('update_lobby_config', { levelId, difficulty });
  }

  sendChat(text: string): void {
    this.room?.send('chat', { text });
  }

  startGame(): void {
    this.room?.send('start_game');
  }

  createNetworkBridge(): NetworkBridge {
    const room = this.room;
    if (!room) {
      throw new Error('Colyseus xonasi ulanmagan.');
    }

    return {
      localSessionId: room.sessionId,
      sendPlayerState: (snap) => room.send('player_state', snap),
      sendNoise: (x, y, z, loudness) => room.send('noise', { x, y, z, loudness }),
      sendInteractDoor: (doorId, usedKey) => room.send('interact_door', { doorId, usedKey }),
      sendCollectItem: (itemId) => room.send('collect_item', { itemId }),
      sendSolvePuzzle: (puzzleId, payload) => room.send('solve_puzzle', { puzzleId, payload }),
      sendReviveTick: (targetId, dt) => room.send('revive_tick', { targetId, dt }),
      getRemotePlayers: () => {
        const out: PlayerSnapshot[] = [];
        const st = room.state as unknown as { players?: Map<string, PlayerSnapshot> };
        st.players?.forEach((p, id) => {
          if (id !== room.sessionId) out.push({ ...p, id });
        });
        return out;
      },
      getAuthoritativeMonster: () => {
        const st = room.state as unknown as { monster?: MonsterSnapshot };
        if (!st.monster) return null;
        return { ...st.monster, lastHeardPos: null };
      },
      getDoorStates: () => {
        const map = new Map<string, { isOpen: boolean; locked: boolean }>();
        const st = room.state as unknown as { doors?: Map<string, { isOpen: boolean; locked: boolean }> };
        st.doors?.forEach((d, id) => {
          map.set(id, { isOpen: d.isOpen, locked: d.locked });
        });
        return map;
      },
      getCollectedItems: () => {
        const set = new Set<string>();
        const st = room.state as unknown as { collectedItems?: Iterable<string> };
        if (st.collectedItems) {
          for (const item of st.collectedItems) set.add(item);
        }
        return set;
      },
      getSolvedPuzzles: () => {
        const set = new Set<string>();
        const st = room.state as unknown as { solvedPuzzles?: Iterable<string> };
        if (st.solvedPuzzles) {
          for (const pz of st.solvedPuzzles) set.add(pz);
        }
        return set;
      },
      getLocalHealthOverride: () => {
        const st = room.state as unknown as { players?: Map<string, PlayerSnapshot> };
        const me = st.players?.get(room.sessionId);
        if (!me) return null;
        return { health: me.health, downed: me.downed, dead: me.dead };
      },
    };
  }

  async leave(): Promise<void> {
    if (this.room) {
      this.leavingIntentionally = true;
      sessionStorage.removeItem('backrooms_reconn_token');
      try {
        await this.room.leave(true);
      } catch {
        // Ignore close errors
      }
      this.room = null;
    }
  }
}
