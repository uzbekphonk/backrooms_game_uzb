import { Room, type Client } from '@colyseus/core';
import {
  MonsterBrain,
  getLevelById,
  type Difficulty,
  type LevelDefinition,
  type LevelId,
  type PlayerSnapshot,
} from '@backrooms/shared';
import {
  BackroomsRoomState,
  ChatMessageSchema,
  DoorSchema,
  PlayerSchema,
} from './BackroomsState.js';

interface JoinOptions {
  playerName?: string;
  levelId?: LevelId;
  difficulty?: Difficulty;
  isPrivate?: boolean;
  roomCode?: string;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 6; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return code;
}

export class BackroomsRoom extends Room<{ state: BackroomsRoomState }> {
  maxClients = 4;

  private level!: LevelDefinition;
  private brain: MonsterBrain | null = null;
  private puzzleItems = new Map<string, Set<string>>();
  private sequenceProgress = new Map<string, number[]>();
  private coopSides = new Map<string, { a: string | null; b: string | null }>();
  private bleedoutTimers = new Map<string, number>();

  onCreate(options: JoinOptions): void {
    const state = new BackroomsRoomState();
    state.roomCode = options.roomCode || generateRoomCode();
    state.isPrivate = Boolean(options.isPrivate);
    state.levelId = options.levelId || 'level01_yellow_maze';
    state.difficulty = options.difficulty || 'normal';
    state.phase = 'lobby';
    this.setState(state);

    this.setMetadata({
      roomCode: state.roomCode,
      isPrivate: state.isPrivate,
      levelId: state.levelId,
      phase: state.phase,
    });

    this.loadLevelState(state.levelId as LevelId);

    this.onMessage('toggle_ready', (client) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || this.state.phase !== 'lobby') return;
      p.ready = !p.ready;
    });

    this.onMessage('update_lobby_config', (client, data: { levelId?: LevelId; difficulty?: Difficulty }) => {
      const p = this.state.players.get(client.sessionId);
      if (!p?.isHost || this.state.phase !== 'lobby') return;
      if (data.levelId) {
        this.state.levelId = data.levelId;
        this.loadLevelState(data.levelId);
      }
      if (data.difficulty) {
        this.state.difficulty = data.difficulty;
      }
      this.setMetadata({
        roomCode: this.state.roomCode,
        isPrivate: this.state.isPrivate,
        levelId: this.state.levelId,
        phase: this.state.phase,
      });
    });

    this.onMessage('chat', (client, data: { text?: string }) => {
      const p = this.state.players.get(client.sessionId);
      const text = (data.text || '').trim().slice(0, 180);
      if (!p || !text) return;
      const msg = new ChatMessageSchema();
      msg.sender = p.name;
      msg.text = text;
      msg.timestamp = Date.now();
      this.state.chat.push(msg);
      if (this.state.chat.length > 40) {
        this.state.chat.shift();
      }
    });

    this.onMessage('start_game', (client) => {
      const p = this.state.players.get(client.sessionId);
      if (!p?.isHost || this.state.phase !== 'lobby') return;
      const allReady = Array.from(this.state.players.values()).every((pl) => pl.ready || pl.isHost);
      if (!allReady) {
        client.send('toast', { message: 'Barcha o\'yinchilar tayyor bo\'lishi kerak.' });
        return;
      }
      this.startMatch();
    });

    this.onMessage('player_state', (client, snap: Partial<PlayerSnapshot>) => {
      const p = this.state.players.get(client.sessionId);
      if (!p || this.state.phase !== 'playing' || p.dead) return;
      if (typeof snap.x === 'number' && typeof snap.z === 'number') {
        // Basic anti-teleport sanity check (max ~12m/s between 50ms packets)
        const dist = Math.hypot(snap.x - p.x, snap.z - p.z);
        if (dist < 4.0) {
          p.x = snap.x;
          p.y = typeof snap.y === 'number' ? snap.y : p.y;
          p.z = snap.z;
        }
      }
      if (typeof snap.yaw === 'number') p.yaw = snap.yaw;
      if (typeof snap.pitch === 'number') p.pitch = snap.pitch;
      if (typeof snap.flashlightOn === 'boolean') p.flashlightOn = snap.flashlightOn;
      if (typeof snap.crouching === 'boolean') p.crouching = snap.crouching;
      if (typeof snap.sprinting === 'boolean') p.sprinting = snap.sprinting;
      if (typeof snap.swimming === 'boolean') p.swimming = snap.swimming;
      if (typeof snap.hiding === 'boolean') p.hiding = snap.hiding;
      if (typeof snap.hidingSpotId === 'string') p.hidingSpotId = snap.hidingSpotId;
      if (typeof snap.animState === 'string') p.animState = snap.animState;
      if (typeof snap.escaped === 'boolean' && snap.escaped) p.escaped = true;
    });

    this.onMessage('noise', (_client, data: { x: number; y: number; z: number; loudness: number }) => {
      if (this.state.phase !== 'playing' || !this.brain) return;
      this.brain.notifyNoise(data.x, data.y, data.z, data.loudness);
    });

    this.onMessage('collect_item', (client, data: { itemId: string }) => {
      if (this.state.phase !== 'playing') return;
      if (this.state.collectedItems.includes(data.itemId)) return;
      const itemDef = this.level.items.find((i) => i.id === data.itemId);
      if (!itemDef) return;
      const p = this.state.players.get(client.sessionId);
      if (!p || p.dead || p.downed) return;
      if (Math.hypot(p.x - itemDef.x, p.z - itemDef.z) > 4.2) return;

      this.state.collectedItems.push(data.itemId);
      if (itemDef.itemType === 'key' || itemDef.itemType === 'access_card' || itemDef.itemType === 'cable') {
        this.state.sharedKeys.push(itemDef.itemKey);
      }
      client.send('item_granted', itemDef);
      this.broadcast('toast', { message: `${p.name} oldi: ${itemDef.nameUz}` });
    });

    this.onMessage('interact_door', (client, data: { doorId: string; usedKey?: string }) => {
      if (this.state.phase !== 'playing') return;
      const doorDef = this.level.doors.find((d) => d.id === data.doorId);
      const doorState = this.state.doors.get(data.doorId);
      const p = this.state.players.get(client.sessionId);
      if (!doorDef || !doorState || !p || p.dead || p.downed) return;
      if (Math.hypot(p.x - doorDef.x, p.z - doorDef.z) > 4.5) return;

      if (doorState.locked) {
        if (doorDef.requiredKey && this.state.sharedKeys.includes(doorDef.requiredKey)) {
          doorState.locked = false;
          doorState.isOpen = true;
          this.solveDoorPuzzle(doorDef.id);
          this.rebuildBrainGrid();
          this.broadcast('toast', { message: `${doorDef.labelUz} ochildi!` });
        } else {
          client.send('toast', { message: doorDef.labelUz });
        }
      } else {
        doorState.isOpen = !doorState.isOpen;
      }
    });

    this.onMessage('solve_puzzle', (client, data: { puzzleId: string; payload?: Record<string, unknown> }) => {
      if (this.state.phase !== 'playing') return;
      if (this.state.solvedPuzzles.includes(data.puzzleId)) return;
      const puzzle = this.level.puzzles.find((pz) => pz.id === data.puzzleId);
      const p = this.state.players.get(client.sessionId);
      if (!puzzle || !p || p.dead || p.downed) return;

      if (puzzle.type === 'password_lock') {
        if (
          this.level.id === 'level01_yellow_maze' &&
          puzzle.id === 'puzzle_l1_keypad' &&
          !this.state.solvedPuzzles.includes('puzzle_l1_circuit')
        ) {
          client.send('toast', { message: 'Avval elektr tizimini ulang!' });
          return;
        }
        const code = String(data.payload?.code || '').trim();
        if (code === (puzzle.code ?? '')) {
          this.markPuzzleSolved(puzzle.id);
        } else {
          client.send('toast', { message: 'Noto\'g\'ri kod!' });
        }
      } else if (puzzle.type === 'electrical_circuit' || puzzle.type === 'key_door') {
        let placed = this.puzzleItems.get(puzzle.id);
        if (!placed) {
          placed = new Set();
          this.puzzleItems.set(puzzle.id, placed);
        }
        for (const req of puzzle.requiredItems ?? []) {
          if (this.state.sharedKeys.includes(req)) {
            placed.add(req);
          }
        }
        if (placed.size >= (puzzle.requiredItems?.length ?? 0)) {
          this.markPuzzleSolved(puzzle.id);
        } else {
          client.send('toast', {
            message: `Ulandi (${placed.size}/${puzzle.requiredItems?.length ?? 0}). ${puzzle.hintUz}`,
          });
        }
      } else if (puzzle.type === 'sequence_valves' && puzzle.sequenceTarget) {
        const val = Number(data.payload?.valve);
        const curr = this.sequenceProgress.get(puzzle.id) ?? [];
        if (puzzle.sequenceTarget[curr.length] === val) {
          const next = [...curr, val];
          this.sequenceProgress.set(puzzle.id, next);
          if (next.length >= puzzle.sequenceTarget.length) {
            this.markPuzzleSolved(puzzle.id);
          } else {
            client.send('toast', { message: `Klapan #${val} ochildi (${next.length}/${puzzle.sequenceTarget.length})` });
          }
        } else {
          this.sequenceProgress.set(puzzle.id, []);
          client.send('toast', { message: 'Noto\'g\'ri tartib! Qayta urinib ko\'ring.' });
        }
      } else if (puzzle.type === 'coop_dual_switch') {
        const side = data.payload?.side === 'B' ? 'B' : 'A';
        const entry = this.coopSides.get(puzzle.id) ?? { a: null, b: null };
        if (side === 'A') entry.a = client.sessionId;
        else entry.b = client.sessionId;
        this.coopSides.set(puzzle.id, entry);

        const aliveCount = Array.from(this.state.players.values()).filter((pl) => !pl.dead).length;
        if (aliveCount <= 1 || (entry.a && entry.b && entry.a !== entry.b)) {
          this.markPuzzleSolved(puzzle.id);
        } else {
          this.broadcast('toast', { message: `${p.name} terminalni bosdi — ikkinchi sherik kutilmoqda!` });
        }
      }
    });

    this.onMessage('revive_tick', (client, data: { targetId: string; dt: number }) => {
      if (this.state.phase !== 'playing') return;
      const healer = this.state.players.get(client.sessionId);
      const target = this.state.players.get(data.targetId);
      if (!healer || !target || healer.dead || healer.downed || !target.downed || target.dead) return;
      if (Math.hypot(healer.x - target.x, healer.z - target.z) > 3.5) return;

      target.reviveProgress = Math.min(1, target.reviveProgress + Math.min(0.4, data.dt));
      if (target.reviveProgress >= 1) {
        target.downed = false;
        target.reviveProgress = 0;
        target.health = 45;
        this.bleedoutTimers.delete(target.id);
        this.broadcast('toast', { message: `${healer.name} ${target.name} ni qutqardi!` });
      }
    });

    this.setSimulationInterval((deltaMs) => this.stepServer(deltaMs / 1000), 50);
  }

  private loadLevelState(levelId: LevelId): void {
    this.level = getLevelById(levelId);
    this.state.doors.clear();
    this.state.collectedItems.clear();
    this.state.solvedPuzzles.clear();
    this.state.sharedKeys.clear();
    this.puzzleItems.clear();
    this.sequenceProgress.clear();
    this.coopSides.clear();

    for (const d of this.level.doors) {
      const ds = new DoorSchema();
      ds.id = d.id;
      ds.locked = d.locked;
      ds.isOpen = false;
      this.state.doors.set(d.id, ds);
    }

    this.state.monster.id = `monster_${this.level.id}`;
    this.state.monster.archetype = this.level.monster.archetype;
    this.state.monster.nameUz = this.level.monster.nameUz;
    this.state.monster.x = this.level.monster.spawn.x;
    this.state.monster.y = this.level.monster.spawn.y;
    this.state.monster.z = this.level.monster.spawn.z;
    this.state.monster.state = 'patrol';
  }

  private startMatch(): void {
    this.state.phase = 'playing';
    this.state.elapsedSeconds = 0;
    this.setMetadata({
      roomCode: this.state.roomCode,
      isPrivate: this.state.isPrivate,
      levelId: this.state.levelId,
      phase: 'playing',
    });

    let idx = 0;
    for (const p of this.state.players.values()) {
      const sp = this.level.spawnPoints[idx % this.level.spawnPoints.length];
      p.x = sp.x;
      p.y = sp.y;
      p.z = sp.z;
      p.health = 100;
      p.downed = false;
      p.dead = false;
      p.escaped = false;
      p.reviveProgress = 0;
      idx++;
    }

    const lockedSet = new Set<string>();
    this.state.doors.forEach((d) => {
      if (d.locked) lockedSet.add(d.id);
    });
    this.brain = new MonsterBrain(
      this.level,
      this.state.difficulty as Difficulty,
      lockedSet
    );
  }

  private rebuildBrainGrid(): void {
    if (!this.brain) return;
    const lockedSet = new Set<string>();
    this.state.doors.forEach((d) => {
      if (d.locked) lockedSet.add(d.id);
    });
    this.brain.rebuildNavGrid(lockedSet);
  }

  private solveDoorPuzzle(doorId: string): void {
    for (const pz of this.level.puzzles) {
      if (pz.targetDoorId === doorId && !this.state.solvedPuzzles.includes(pz.id)) {
        this.state.solvedPuzzles.push(pz.id);
      }
    }
  }

  private markPuzzleSolved(puzzleId: string): void {
    if (!this.state.solvedPuzzles.includes(puzzleId)) {
      this.state.solvedPuzzles.push(puzzleId);
    }
    const puzzle = this.level.puzzles.find((p) => p.id === puzzleId);
    if (puzzle?.targetDoorId) {
      const ds = this.state.doors.get(puzzle.targetDoorId);
      if (ds) {
        ds.locked = false;
        ds.isOpen = true;
        this.rebuildBrainGrid();
      }
    }
    this.broadcast('toast', { message: `${puzzle?.titleUz ?? 'Jumboq'} yechildi!` });
  }

  private stepServer(dt: number): void {
    if (this.state.phase !== 'playing' || !this.brain) return;
    this.state.elapsedSeconds += dt;

    const snapshots: PlayerSnapshot[] = [];
    const aliveCount = Array.from(this.state.players.values()).filter((pl) => !pl.dead).length;

    for (const p of this.state.players.values()) {
      if (p.downed && !p.dead) {
        const prev = this.bleedoutTimers.get(p.id) ?? 45;
        const next = prev - dt;
        this.bleedoutTimers.set(p.id, next);
        if (next <= 0) {
          p.dead = true;
          p.downed = false;
        }
      }

      snapshots.push({
        id: p.id,
        name: p.name,
        x: p.x,
        y: p.y,
        z: p.z,
        yaw: p.yaw,
        pitch: p.pitch,
        health: p.health,
        stamina: p.stamina,
        battery: p.battery,
        flashlightOn: p.flashlightOn,
        crouching: p.crouching,
        sprinting: p.sprinting,
        swimming: p.swimming,
        hiding: p.hiding,
        hidingSpotId: p.hidingSpotId || null,
        downed: p.downed,
        reviveProgress: p.reviveProgress,
        dead: p.dead,
        escaped: p.escaped,
        animState: p.animState as PlayerSnapshot['animState'],
      });
    }

    const closedDoors = new Set<string>();
    this.state.doors.forEach((d) => {
      if (!d.isOpen) closedDoors.add(d.id);
    });

    const ev = this.brain.step(dt, snapshots, closedDoors);
    this.state.monster.x = this.brain.snapshot.x;
    this.state.monster.y = this.brain.snapshot.y;
    this.state.monster.z = this.brain.snapshot.z;
    this.state.monster.yaw = this.brain.snapshot.yaw;
    this.state.monster.state = this.brain.snapshot.state;
    this.state.monster.alertLevel = this.brain.snapshot.alertLevel;
    this.state.monster.targetPlayerId = this.brain.snapshot.targetPlayerId ?? '';
    this.state.monster.speed = this.brain.snapshot.speed;

    if (ev.attackedPlayerId) {
      const victim = this.state.players.get(ev.attackedPlayerId);
      if (victim && !victim.dead && !victim.downed) {
        victim.health = Math.max(0, victim.health - ev.attackDamage);
        if (victim.health <= 0) {
          if (aliveCount > 1) {
            victim.downed = true;
            victim.reviveProgress = 0;
            this.bleedoutTimers.set(victim.id, 45);
            this.broadcast('toast', { message: `${victim.name} yaralandi! Uni qutqaring!` });
          } else {
            victim.dead = true;
          }
        }
      }
    }

    // Check win/loss conditions
    const playersArr = Array.from(this.state.players.values());
    if (playersArr.length > 0) {
      const anyEscaped = playersArr.some((pl) => pl.escaped);
      const allDead = playersArr.every((pl) => pl.dead);
      if (anyEscaped) {
        this.state.phase = 'ended';
        this.state.endResult = 'escaped';
      } else if (allDead) {
        this.state.phase = 'ended';
        this.state.endResult = 'dead';
      }
    }
  }

  onJoin(client: Client, options: JoinOptions): void {
    const p = new PlayerSchema();
    p.id = client.sessionId;
    p.name = (options.playerName || `O'yinchi_${client.sessionId.slice(0, 4)}`).slice(0, 18);
    p.isHost = this.state.players.size === 0;
    p.ready = p.isHost;
    const sp = this.level.spawnPoints[this.state.players.size % this.level.spawnPoints.length];
    p.x = sp.x;
    p.y = sp.y;
    p.z = sp.z;
    this.state.players.set(client.sessionId, p);
  }

  async onLeave(client: Client, code?: number): Promise<void> {
    const p = this.state.players.get(client.sessionId);
    if (this.state.phase === 'playing' && code !== 1000) {
      try {
        await this.allowReconnection(client, 30);
        return;
      } catch {
        // Reconnection timed out
      }
    }

    this.state.players.delete(client.sessionId);
    if (p?.isHost && this.state.players.size > 0) {
      const nextHost = this.state.players.values().next().value;
      if (nextHost) nextHost.isHost = true;
    }
  }
}
