import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { LevelDefinition } from '@backrooms/shared';
import { getSolidWallParts } from '@backrooms/shared';

let rapierInitialized = false;

export async function ensureRapierInit(): Promise<void> {
  if (!rapierInitialized) {
    await RAPIER.init();
    rapierInitialized = true;
  }
}

export interface DynamicPropBody {
  id: string;
  body: RAPIER.RigidBody;
  mesh: THREE.Object3D;
}

export class PhysicsWorld {
  public readonly world: RAPIER.World;
  private doorColliders = new Map<string, RAPIER.Collider>();
  private lockerColliders = new Map<string, RAPIER.Collider>();
  private dynamicProps: DynamicPropBody[] = [];

  constructor() {
    this.world = new RAPIER.World({ x: 0, y: -18.0, z: 0 });
  }

  buildLevelColliders(level: LevelDefinition): void {
    // Floor slabs (split around deep water volumes so players can descend into pools)
    if (level.waterVolumes.length === 0) {
      this.createStaticBox(0, -0.25, 0, 70, 0.5, 70);
    } else {
      // Build floor grid cells of 2x2m around water volumes or exact room slabs
      for (const room of level.rooms) {
        const cx = (room.minX + room.maxX) / 2;
        const cz = (room.minZ + room.maxZ) / 2;
        const hx = (room.maxX - room.minX) / 2;
        const hz = (room.maxZ - room.minZ) / 2;

        // Check if room overlaps a deep water volume
        const overlappingWater = level.waterVolumes.find(
          (w) =>
            w.minX < room.maxX &&
            w.maxX > room.minX &&
            w.minZ < room.maxZ &&
            w.maxZ > room.minZ
        );

        if (!overlappingWater) {
          this.createStaticBox(cx, -0.25, cz, hx * 2, 0.5, hz * 2);
        } else {
          // Pool floor at bottomY, plus surrounding deck slabs
          const w = overlappingWater;
          const wcx = (w.minX + w.maxX) / 2;
          const wcz = (w.minZ + w.maxZ) / 2;
          const wsx = w.maxX - w.minX;
          const wsz = w.maxZ - w.minZ;
          this.createStaticBox(wcx, w.bottomY - 0.25, wcz, wsx, 0.5, wsz);

          // Pool basin walls
          const wallH = Math.abs(w.bottomY);
          const wallY = w.bottomY / 2;
          this.createStaticBox(w.minX - 0.15, wallY, wcz, 0.3, wallH, wsz);
          this.createStaticBox(w.maxX + 0.15, wallY, wcz, 0.3, wallH, wsz);
          this.createStaticBox(wcx, wallY, w.minZ - 0.15, wsx, wallH, 0.3);
          this.createStaticBox(wcx, wallY, w.maxZ + 0.15, wsx, wallH, 0.3);

          // Deck strips around pool inside room
          if (w.minX > room.minX) {
            const sw = w.minX - room.minX;
            this.createStaticBox(room.minX + sw / 2, -0.25, cz, sw, 0.5, hz * 2);
          }
          if (room.maxX > w.maxX) {
            const sw = room.maxX - w.maxX;
            this.createStaticBox(w.maxX + sw / 2, -0.25, cz, sw, 0.5, hz * 2);
          }
          if (w.minZ > room.minZ) {
            const sd = w.minZ - room.minZ;
            this.createStaticBox(wcx, -0.25, room.minZ + sd / 2, wsx, 0.5, sd);
          }
          if (room.maxZ > w.maxZ) {
            const sd = room.maxZ - w.maxZ;
            this.createStaticBox(wcx, -0.25, w.maxZ + sd / 2, wsx, 0.5, sd);
          }
        }
      }
    }

    // Ceiling slab
    this.createStaticBox(0, 4.2, 0, 75, 0.4, 75);

    // Walls (respecting doorways + lintels above doors)
    for (const wall of level.walls) {
      const parts = getSolidWallParts(wall);
      for (const part of parts) {
        const dx = part.x2 - part.x1;
        const dz = part.z2 - part.z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.05) continue;
        const cx = (part.x1 + part.x2) * 0.5;
        const cz = (part.z1 + part.z2) * 0.5;
        const angle = -Math.atan2(dz, dx);
        this.createStaticRotatedBox(
          cx,
          wall.height * 0.5,
          cz,
          len,
          wall.height,
          wall.thickness,
          angle
        );
      }

      if (wall.hasDoorway) {
        const dx = wall.x2 - wall.x1;
        const dz = wall.z2 - wall.z1;
        const totalLen = Math.hypot(dx, dz);
        const centerT = wall.doorCenterT ?? 0.5;
        const doorW = wall.doorWidth ?? 2.0;
        const doorH = wall.doorHeight ?? 2.55;
        const lintelH = wall.height - doorH;
        if (lintelH > 0.1) {
          const cx = wall.x1 + dx * centerT;
          const cz = wall.z1 + dz * centerT;
          const angle = -Math.atan2(dz, dx);
          this.createStaticRotatedBox(
            cx,
            doorH + lintelH * 0.5,
            cz,
            doorW,
            lintelH,
            wall.thickness,
            angle
          );
        }
      }
    }

    // Doors (colliders toggled as doors open)
    for (const door of level.doors) {
      const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(
        door.x,
        door.height * 0.5,
        door.z
      );
      const body = this.world.createRigidBody(bodyDesc);
      const halfAngle = door.rotationY * 0.5;
      body.setRotation({ x: 0, y: Math.sin(halfAngle), z: 0, w: Math.cos(halfAngle) }, true);
      const colDesc = RAPIER.ColliderDesc.cuboid(door.width * 0.5, door.height * 0.5, 0.09);
      const collider = this.world.createCollider(colDesc, body);
      this.doorColliders.set(door.id, collider);
    }

    // Static furniture colliders
    for (const prop of level.furniture) {
      if (prop.physicsDynamic) continue;
      if (prop.kind === 'pillar') {
        this.createStaticBox(prop.x, 1.7, prop.z, 0.9, 3.4, 0.9);
      } else if (prop.kind === 'desk') {
        this.createStaticRotatedBox(prop.x, 0.42, prop.z, 1.6, 0.84, 0.8, prop.rotationY);
      } else if (prop.kind === 'locker' || prop.kind === 'cabinet') {
        const col = this.createStaticRotatedBox(prop.x, 1.05, prop.z, 0.85, 2.1, 0.75, prop.rotationY);
        if (prop.hidingSpotId) {
          this.lockerColliders.set(prop.hidingSpotId, col);
        }
      } else if (prop.kind === 'generator') {
        this.createStaticRotatedBox(prop.x, 0.9, prop.z, 2.0, 1.8, 1.3, prop.rotationY);
      } else if (prop.kind === 'shelf') {
        this.createStaticRotatedBox(prop.x, 1.05, prop.z, 1.8, 2.1, 0.6, prop.rotationY);
      } else if (prop.kind === 'crate') {
        this.createStaticRotatedBox(prop.x, 0.45, prop.z, 0.9, 0.9, 0.9, prop.rotationY);
      } else if (prop.kind === 'bench') {
        this.createStaticRotatedBox(prop.x, 0.25, prop.z, 1.8, 0.5, 0.5, prop.rotationY);
      }
    }
  }

  registerDynamicProp(
    id: string,
    mesh: THREE.Object3D,
    x: number,
    y: number,
    z: number,
    hx = 0.42,
    hy = 0.42,
    hz = 0.42
  ): void {
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(x, y + hy, z)
      .setLinearDamping(2.5)
      .setAngularDamping(3.0);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(hx, hy, hz).setMass(12).setFriction(0.75);
    this.world.createCollider(colDesc, body);
    this.dynamicProps.push({ id, body, mesh });
  }

  setDoorOpenState(doorId: string, isOpen: boolean): void {
    const collider = this.doorColliders.get(doorId);
    if (!collider) return;
    collider.setSensor(isOpen);
    collider.setEnabled(!isOpen);
  }

  setLockerHiding(spotId: string, isInside: boolean): void {
    const collider = this.lockerColliders.get(spotId);
    if (!collider) return;
    collider.setSensor(isInside);
    collider.setEnabled(!isInside);
  }

  createStaticBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): void {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz);
    const body = this.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.cuboid(sx * 0.5, sy * 0.5, sz * 0.5);
    this.world.createCollider(colDesc, body);
  }

  createStaticRotatedBox(
    cx: number,
    cy: number,
    cz: number,
    sx: number,
    sy: number,
    sz: number,
    rotY: number
  ): RAPIER.Collider {
    const bodyDesc = RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy, cz);
    const body = this.world.createRigidBody(bodyDesc);
    const half = rotY * 0.5;
    body.setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }, true);
    const colDesc = RAPIER.ColliderDesc.cuboid(sx * 0.5, sy * 0.5, sz * 0.5);
    return this.world.createCollider(colDesc, body);
  }

  step(dt: number): void {
    this.world.timestep = Math.min(dt, 0.05);
    this.world.step();

    for (const prop of this.dynamicProps) {
      const t = prop.body.translation();
      const r = prop.body.rotation();
      prop.mesh.position.set(t.x, t.y - 0.42, t.z);
      prop.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  dispose(): void {
    this.doorColliders.clear();
    this.lockerColliders.clear();
    this.dynamicProps = [];
    this.world.free();
  }
}
