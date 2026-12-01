import type { Difficulty, MonsterSnapshot, PlayerSnapshot } from '../types.js';
import type { LevelDefinition, Vec3 } from '../levels/types.js';
import {
  buildNavGrid,
  findPathAStar,
  hasLineOfSight2D,
  type NavGrid,
} from './pathfinding.js';

export interface MonsterStepEvents {
  attackedPlayerId: string | null;
  attackDamage: number;
  stateChangedTo: MonsterSnapshot['state'] | null;
  stepped: boolean;
}

export class MonsterBrain {
  public snapshot: MonsterSnapshot;
  private level: LevelDefinition;
  private navGrid: NavGrid;
  private path: Vec3[] = [];
  private pathRecalcTimer = 0;
  private patrolIndex = 0;
  private stateTimer = 0;
  private attackCooldown = 0;
  private stepAccum = 0;
  private searchPoints: Vec3[] = [];
  private searchIndex = 0;
  private difficultyMult: number;
  private speedMult: number;
  private damageMult: number;
  private graceTimer: number;

  constructor(level: LevelDefinition, difficulty: Difficulty = 'normal', lockedDoorIds: Set<string> = new Set()) {
    this.level = level;
    this.navGrid = buildNavGrid(level, 0.45, lockedDoorIds);
    this.difficultyMult = difficulty === 'nightmare' ? 1.2 : difficulty === 'hard' ? 1.0 : 0.68;
    this.speedMult = difficulty === 'nightmare' ? 1.15 : difficulty === 'hard' ? 0.96 : 0.70;
    this.damageMult = difficulty === 'nightmare' ? 1.25 : difficulty === 'hard' ? 0.95 : 0.60;
    this.graceTimer = difficulty === 'nightmare' ? 0 : difficulty === 'hard' ? 8 : 22;

    this.snapshot = {
      id: `monster_${level.id}`,
      archetype: level.monster.archetype,
      nameUz: level.monster.nameUz,
      x: level.monster.spawn.x,
      y: level.monster.spawn.y,
      z: level.monster.spawn.z,
      yaw: 0,
      state: 'patrol',
      alertLevel: 0,
      targetPlayerId: null,
      lastHeardPos: null,
      speed: level.monster.patrolSpeed,
    };
  }

  rebuildNavGrid(lockedDoorIds: Set<string>): void {
    this.navGrid = buildNavGrid(this.level, 0.45, lockedDoorIds);
  }

  notifyNoise(x: number, y: number, z: number, loudness: number): void {
    const dist = Math.hypot(x - this.snapshot.x, z - this.snapshot.z);
    const maxHear = this.level.monster.hearingRadius * this.difficultyMult * Math.max(0.35, loudness);
    if (dist <= maxHear && this.snapshot.state !== 'chasing' && this.snapshot.state !== 'attacking') {
      this.snapshot.lastHeardPos = { x, y, z };
      if (this.snapshot.state === 'patrol' || this.snapshot.state === 'searching') {
        this.snapshot.state = 'hearing';
        this.stateTimer = 0.75;
        this.snapshot.alertLevel = Math.min(1, this.snapshot.alertLevel + 0.35);
      }
    }
  }

  step(
    dt: number,
    players: PlayerSnapshot[],
    closedDoorIds: Set<string>
  ): MonsterStepEvents {
    const events: MonsterStepEvents = {
      attackedPlayerId: null,
      attackDamage: 0,
      stateChangedTo: null,
      stepped: false,
    };

    const prevState = this.snapshot.state;
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.pathRecalcTimer -= dt;
    this.stateTimer -= dt;
    if (this.graceTimer > 0) {
      this.graceTimer = Math.max(0, this.graceTimer - dt);
      // During initial grace period, monster patrols its starting wing calmly without detecting/chasing
      return events;
    }

    // 1. Evaluate vision & hearing against all active players
    let seenPlayer: PlayerSnapshot | null = null;
    let seenDist = Infinity;

    for (const p of players) {
      if (p.dead || p.downed || p.escaped) continue;
      // Hiding players are invisible unless monster saw them enter or searches closely
      if (p.hiding) continue;

      const dx = p.x - this.snapshot.x;
      const dz = p.z - this.snapshot.z;
      const dist = Math.hypot(dx, dz);

      const effectiveSight =
        this.level.monster.sightRange *
        this.difficultyMult *
        (p.flashlightOn ? 1.25 : p.crouching ? 0.65 : 1.0);

      if (dist <= effectiveSight) {
        const angleToPlayer = Math.atan2(dx, dz);
        let angleDiff = angleToPlayer - this.snapshot.yaw;
        while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
        while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

        const halfCone = ((this.level.monster.sightAngleDeg * 0.5) * Math.PI) / 180;
        const inCone = Math.abs(angleDiff) <= halfCone || dist < 3.2;

        if (
          inCone &&
          hasLineOfSight2D(this.level, this.snapshot.x, this.snapshot.z, p.x, p.z, closedDoorIds)
        ) {
          if (dist < seenDist) {
            seenDist = dist;
            seenPlayer = p;
          }
        }
      }

      // Continuous footstep hearing
      if (p.animState === 'run' || p.animState === 'walk') {
        const hearDist = (p.animState === 'run' ? 14.0 : 5.5) * this.difficultyMult;
        if (dist <= hearDist) {
          this.notifyNoise(p.x, p.y, p.z, p.animState === 'run' ? 1.0 : 0.45);
        }
      }
    }

    // 2. State transitions across all 7 states
    if (seenPlayer) {
      this.snapshot.targetPlayerId = seenPlayer.id;
      this.snapshot.lastHeardPos = { x: seenPlayer.x, y: seenPlayer.y, z: seenPlayer.z };

      if (seenDist <= 1.85) {
        this.snapshot.state = 'attacking';
        if (this.attackCooldown <= 0) {
          events.attackedPlayerId = seenPlayer.id;
          events.attackDamage = Math.round(this.level.monster.attackDamage * this.damageMult);
          this.attackCooldown = 1.75;
        }
      } else if (this.snapshot.state === 'chasing' || this.snapshot.state === 'attacking') {
        this.snapshot.state = 'chasing';
        this.snapshot.alertLevel = 1;
      } else {
        // Detecting phase before full chase
        this.snapshot.state = 'detecting';
        const detectRate = (seenPlayer.flashlightOn ? 1.6 : 0.95) * (1 + Math.max(0, 1 - seenDist / 12));
        this.snapshot.alertLevel = Math.min(1, this.snapshot.alertLevel + dt * detectRate);
        if (this.snapshot.alertLevel >= 0.92 || seenDist < 4.2) {
          this.snapshot.state = 'chasing';
          this.snapshot.alertLevel = 1;
        }
      }
    } else {
      // Lost direct sight
      if (this.snapshot.state === 'attacking' || this.snapshot.state === 'chasing') {
        this.snapshot.state = 'searching';
        this.stateTimer = 6.5;
        this.prepareSearchLocations();
      } else if (this.snapshot.state === 'detecting') {
        this.snapshot.alertLevel = Math.max(0, this.snapshot.alertLevel - dt * 0.45);
        if (this.snapshot.lastHeardPos) {
          this.snapshot.state = 'investigating';
          this.stateTimer = 5.0;
        } else if (this.snapshot.alertLevel <= 0.05) {
          this.snapshot.state = 'patrol';
        }
      } else if (this.snapshot.state === 'hearing') {
        if (this.stateTimer <= 0) {
          this.snapshot.state = 'investigating';
          this.stateTimer = 6.0;
          this.pathRecalcTimer = 0;
        }
      } else if (this.snapshot.state === 'investigating') {
        if (this.path.length === 0 || this.stateTimer <= 0) {
          this.snapshot.state = 'searching';
          this.stateTimer = 4.5;
          this.prepareSearchLocations();
        }
      } else if (this.snapshot.state === 'searching') {
        // Check if a hiding player is inside a hiding spot right next to monster
        for (const p of players) {
          if (p.hiding && !p.dead && !p.downed) {
            const d = Math.hypot(p.x - this.snapshot.x, p.z - this.snapshot.z);
            if (d < 1.9 && this.snapshot.alertLevel > 0.6) {
              this.snapshot.state = 'attacking';
              if (this.attackCooldown <= 0) {
                events.attackedPlayerId = p.id;
                events.attackDamage = Math.round(this.level.monster.attackDamage * this.damageMult);
                this.attackCooldown = 1.75;
              }
            }
          }
        }
        if (this.stateTimer <= 0) {
          this.snapshot.state = 'patrol';
          this.snapshot.targetPlayerId = null;
          this.snapshot.alertLevel = 0;
          this.pathRecalcTimer = 0;
        }
      }
    }

    if (this.snapshot.state !== prevState) {
      events.stateChangedTo = this.snapshot.state;
      this.pathRecalcTimer = 0;
    }

    // 3. Determine navigation target & speed
    let target: Vec3 | null = null;
    let speed = this.level.monster.patrolSpeed * this.speedMult;

    if (this.snapshot.state === 'patrol') {
      const wps = this.level.monster.patrolWaypoints;
      if (wps.length > 0) {
        const wp = wps[this.patrolIndex % wps.length];
        if (Math.hypot(wp.x - this.snapshot.x, wp.z - this.snapshot.z) < 1.2) {
          this.patrolIndex = (this.patrolIndex + 1) % wps.length;
        }
        target = wps[this.patrolIndex % wps.length];
      }
    } else if (this.snapshot.state === 'hearing') {
      speed = 0.2;
      if (this.snapshot.lastHeardPos) {
        this.faceTowards(this.snapshot.lastHeardPos.x, this.snapshot.lastHeardPos.z, dt * 6);
      }
    } else if (this.snapshot.state === 'investigating') {
      speed = this.level.monster.patrolSpeed * 1.18 * this.speedMult;
      target = this.snapshot.lastHeardPos;
    } else if (this.snapshot.state === 'detecting') {
      speed = this.level.monster.patrolSpeed * 0.75 * this.speedMult;
      target = seenPlayer ? { x: seenPlayer.x, y: seenPlayer.y, z: seenPlayer.z } : this.snapshot.lastHeardPos;
    } else if (this.snapshot.state === 'chasing' || this.snapshot.state === 'attacking') {
      speed = this.level.monster.chaseSpeed * this.speedMult;
      target = seenPlayer ? { x: seenPlayer.x, y: seenPlayer.y, z: seenPlayer.z } : this.snapshot.lastHeardPos;
    } else if (this.snapshot.state === 'searching') {
      speed = this.level.monster.patrolSpeed * 1.05 * this.speedMult;
      if (this.searchPoints.length > 0) {
        const sp = this.searchPoints[this.searchIndex % this.searchPoints.length];
        if (Math.hypot(sp.x - this.snapshot.x, sp.z - this.snapshot.z) < 1.1) {
          this.searchIndex = (this.searchIndex + 1) % this.searchPoints.length;
        }
        target = this.searchPoints[this.searchIndex % this.searchPoints.length];
      }
    }

    this.snapshot.speed = speed;

    // 4. Move along obstacle-free A* path
    if (target && speed > 0.25 && this.snapshot.state !== 'attacking') {
      if (this.pathRecalcTimer <= 0 || this.path.length === 0) {
        this.path = findPathAStar(this.navGrid, this.snapshot.x, this.snapshot.z, target.x, target.z);
        this.pathRecalcTimer = this.snapshot.state === 'chasing' ? 0.28 : 0.65;
      }

      if (this.path.length > 0) {
        const nextNode = this.path[0];
        const dx = nextNode.x - this.snapshot.x;
        const dz = nextNode.z - this.snapshot.z;
        const dist = Math.hypot(dx, dz);

        if (dist < 0.45) {
          this.path.shift();
        } else {
          const stepDist = Math.min(dist, speed * dt);
          this.snapshot.x += (dx / dist) * stepDist;
          this.snapshot.z += (dz / dist) * stepDist;
          this.faceTowards(nextNode.x, nextNode.z, dt * 8);

          this.stepAccum += stepDist;
          if (this.stepAccum >= 1.25) {
            this.stepAccum = 0;
            events.stepped = true;
          }
        }
      }
    } else if (seenPlayer && this.snapshot.state === 'attacking') {
      this.faceTowards(seenPlayer.x, seenPlayer.z, dt * 10);
    }

    return events;
  }

  private prepareSearchLocations(): void {
    const center = this.snapshot.lastHeardPos ?? {
      x: this.snapshot.x,
      y: this.snapshot.y,
      z: this.snapshot.z,
    };
    const points: Vec3[] = [center];

    // Check nearby hiding spots to simulate searching lockers!
    for (const hs of this.level.hidingSpots) {
      if (Math.hypot(hs.exitX - center.x, hs.exitZ - center.z) < 10) {
        points.push({ x: hs.exitX, y: hs.exitY, z: hs.exitZ });
      }
    }
    this.searchPoints = points;
    this.searchIndex = 0;
  }

  private faceTowards(tx: number, tz: number, lerpFactor: number): void {
    const desired = Math.atan2(tx - this.snapshot.x, tz - this.snapshot.z);
    let diff = desired - this.snapshot.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.snapshot.yaw += diff * Math.min(1, lerpFactor);
  }
}
