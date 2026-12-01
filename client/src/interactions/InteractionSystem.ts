import * as THREE from 'three';
import type {
  DoorDefinition,
  HidingSpotDef,
  InteractableItemDef,
  LevelDefinition,
  PlayerSnapshot,
  PuzzleDef,
} from '@backrooms/shared';

export type InteractionCandidate =
  | { kind: 'door'; id: string; def: DoorDefinition; dist: number; promptUz: string }
  | { kind: 'item'; id: string; def: InteractableItemDef; dist: number; promptUz: string }
  | { kind: 'puzzle'; id: string; def: PuzzleDef; isSecondary: boolean; dist: number; promptUz: string }
  | { kind: 'hiding'; id: string; def: HidingSpotDef; dist: number; promptUz: string }
  | { kind: 'revive'; id: string; player: PlayerSnapshot; dist: number; promptUz: string };

export function findBestInteraction(
  camera: THREE.Camera,
  playerPos: THREE.Vector3,
  isHiding: boolean,
  currentHidingSpotId: string | null,
  level: LevelDefinition,
  collectedItems: Set<string>,
  solvedPuzzles: Set<string>,
  doorLockedStates: Map<string, boolean>,
  remotePlayers: PlayerSnapshot[]
): InteractionCandidate | null {
  if (isHiding && currentHidingSpotId) {
    const hs = level.hidingSpots.find((h) => h.id === currentHidingSpotId);
    if (hs) {
      return {
        kind: 'hiding',
        id: hs.id,
        def: hs,
        dist: 0,
        promptUz: '[E] Shkafdan chiqish',
      };
    }
  }

  const camDir = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
  const candidates: Array<{ score: number; item: InteractionCandidate }> = [];
  const maxRange = 2.85;

  const scorePoint = (x: number, y: number, z: number): { dist: number; score: number } | null => {
    const dx = x - playerPos.x;
    const dy = y - (playerPos.y + 1.2);
    const dz = z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    if (dist > maxRange || Math.abs(dy) > 2.2) return null;
    const toObj = new THREE.Vector3(dx, dy, dz).normalize();
    const dot = camDir.dot(toObj);
    if (dot < 0.35 && dist > 1.25) return null;
    return { dist, score: dist - dot * 1.4 };
  };

  for (const item of level.items) {
    if (collectedItems.has(item.id)) continue;
    const res = scorePoint(item.x, item.y, item.z);
    if (res) {
      candidates.push({
        score: res.score,
        item: {
          kind: 'item',
          id: item.id,
          def: item,
          dist: res.dist,
          promptUz: `[E] Olish: ${item.nameUz}`,
        },
      });
    }
  }

  for (const door of level.doors) {
    const res = scorePoint(door.x, door.y + 1.2, door.z);
    if (res) {
      const locked = doorLockedStates.get(door.id) ?? door.locked;
      const label = locked ? `${door.labelUz} [QULFLANGAN]` : `[E] ${door.labelUz}`;
      candidates.push({
        score: res.score + 0.15,
        item: { kind: 'door', id: door.id, def: door, dist: res.dist, promptUz: label },
      });
    }
  }

  for (const puzzle of level.puzzles) {
    if (solvedPuzzles.has(puzzle.id)) continue;
    const res = scorePoint(puzzle.x, puzzle.y, puzzle.z);
    if (res) {
      candidates.push({
        score: res.score,
        item: {
          kind: 'puzzle',
          id: puzzle.id,
          def: puzzle,
          isSecondary: false,
          dist: res.dist,
          promptUz: `[E] ${puzzle.titleUz}`,
        },
      });
    }
    if (puzzle.secondaryX !== undefined && puzzle.secondaryZ !== undefined) {
      const res2 = scorePoint(puzzle.secondaryX, puzzle.secondaryY ?? puzzle.y, puzzle.secondaryZ);
      if (res2) {
        candidates.push({
          score: res2.score,
          item: {
            kind: 'puzzle',
            id: puzzle.id,
            def: puzzle,
            isSecondary: true,
            dist: res2.dist,
            promptUz: `[E] ${puzzle.titleUz} (2-tugma)`,
          },
        });
      }
    }
  }

  for (const hs of level.hidingSpots) {
    const res = scorePoint(hs.exitX, hs.y + 1.0, hs.exitZ);
    if (res) {
      candidates.push({
        score: res.score + 0.25,
        item: {
          kind: 'hiding',
          id: hs.id,
          def: hs,
          dist: res.dist,
          promptUz: `[E] Yashirinish: ${hs.labelUz}`,
        },
      });
    }
  }

  for (const rp of remotePlayers) {
    if (!rp.downed || rp.dead) continue;
    const res = scorePoint(rp.x, rp.y + 0.5, rp.z);
    if (res) {
      candidates.push({
        score: res.score - 0.5,
        item: {
          kind: 'revive',
          id: rp.id,
          player: rp,
          dist: res.dist,
          promptUz: `[E] Qutqarish: ${rp.name}`,
        },
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.score - b.score);
  return candidates[0].item;
}
