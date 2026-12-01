import type { LevelDefinition, Vec3, WallSegment } from '../levels/types.js';

export interface NavGrid {
  minX: number;
  minZ: number;
  cellSize: number;
  cols: number;
  rows: number;
  blocked: Uint8Array;
}

function distPointToSegment2D(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number
): number {
  const dx = x2 - x1;
  const dz = z2 - z1;
  const lenSq = dx * dx + dz * dz;
  if (lenSq < 1e-6) {
    return Math.hypot(px - x1, pz - z1);
  }
  let t = ((px - x1) * dx + (pz - z1) * dz) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * dx;
  const projZ = z1 + t * dz;
  return Math.hypot(px - projX, pz - projZ);
}

/**
 * Splits a WallSegment into solid sub-segments when it contains a doorway.
 */
export function getSolidWallParts(
  wall: WallSegment
): Array<{ x1: number; z1: number; x2: number; z2: number }> {
  if (!wall.hasDoorway) {
    return [{ x1: wall.x1, z1: wall.z1, x2: wall.x2, z2: wall.z2 }];
  }
  const dx = wall.x2 - wall.x1;
  const dz = wall.z2 - wall.z1;
  const totalLen = Math.hypot(dx, dz);
  if (totalLen < 0.01) return [];
  const centerT = wall.doorCenterT ?? 0.5;
  const doorW = wall.doorWidth ?? 1.8;
  const halfGapT = Math.min(0.45, doorW / 2 / totalLen);
  const tStart = Math.max(0, centerT - halfGapT);
  const tEnd = Math.min(1, centerT + halfGapT);

  const parts: Array<{ x1: number; z1: number; x2: number; z2: number }> = [];
  if (tStart > 0.01) {
    parts.push({
      x1: wall.x1,
      z1: wall.z1,
      x2: wall.x1 + dx * tStart,
      z2: wall.z1 + dz * tStart,
    });
  }
  if (tEnd < 0.99) {
    parts.push({
      x1: wall.x1 + dx * tEnd,
      z1: wall.z1 + dz * tEnd,
      x2: wall.x2,
      z2: wall.z2,
    });
  }
  return parts;
}

export function buildNavGrid(
  level: LevelDefinition,
  agentRadius = 0.48,
  lockedDoorIds: Set<string> = new Set()
): NavGrid {
  const { gridMinX: minX, gridMinZ: minZ, gridCellSize: cellSize, gridCols: cols, gridRows: rows } = level;
  const blocked = new Uint8Array(cols * rows);

  const wallParts: Array<{ x1: number; z1: number; x2: number; z2: number; halfThick: number }> = [];
  for (const wall of level.walls) {
    for (const part of getSolidWallParts(wall)) {
      wallParts.push({ ...part, halfThick: wall.thickness * 0.5 });
    }
  }

  for (const door of level.doors) {
    if (lockedDoorIds.has(door.id)) {
      const cos = Math.cos(door.rotationY);
      const sin = Math.sin(door.rotationY);
      const halfW = door.width * 0.5;
      wallParts.push({
        x1: door.x - cos * halfW,
        z1: door.z + sin * halfW,
        x2: door.x + cos * halfW,
        z2: door.z - sin * halfW,
        halfThick: 0.2,
      });
    }
  }

  for (let r = 0; r < rows; r++) {
    const cz = minZ + (r + 0.5) * cellSize;
    for (let c = 0; c < cols; c++) {
      const cx = minX + (c + 0.5) * cellSize;
      let isBlocked = false;
      for (const wp of wallParts) {
        if (distPointToSegment2D(cx, cz, wp.x1, wp.z1, wp.x2, wp.z2) < wp.halfThick + agentRadius) {
          isBlocked = true;
          break;
        }
      }
      if (!isBlocked) {
        for (const prop of level.furniture) {
          if (prop.kind === 'pillar' || prop.kind === 'generator' || prop.kind === 'cabinet') {
            const rad = prop.kind === 'generator' ? 1.1 : 0.55;
            if (Math.hypot(cx - prop.x, cz - prop.z) < rad + agentRadius * 0.5) {
              isBlocked = true;
              break;
            }
          }
        }
      }
      if (isBlocked) {
        blocked[r * cols + c] = 1;
      }
    }
  }

  return { minX, minZ, cellSize, cols, rows, blocked };
}

function worldToCell(grid: NavGrid, x: number, z: number): { c: number; r: number } {
  const c = Math.max(0, Math.min(grid.cols - 1, Math.floor((x - grid.minX) / grid.cellSize)));
  const r = Math.max(0, Math.min(grid.rows - 1, Math.floor((z - grid.minZ) / grid.cellSize)));
  return { c, r };
}

function cellToWorld(grid: NavGrid, c: number, r: number): Vec3 {
  return {
    x: grid.minX + (c + 0.5) * grid.cellSize,
    y: 0,
    z: grid.minZ + (r + 0.5) * grid.cellSize,
  };
}

function findNearestWalkableCell(grid: NavGrid, startC: number, startR: number): { c: number; r: number } {
  if (grid.blocked[startR * grid.cols + startC] === 0) return { c: startC, r: startR };
  for (let radius = 1; radius <= 6; radius++) {
    for (let dr = -radius; dr <= radius; dr++) {
      for (let dc = -radius; dc <= radius; dc++) {
        const nc = startC + dc;
        const nr = startR + dr;
        if (nc >= 0 && nc < grid.cols && nr >= 0 && nr < grid.rows) {
          if (grid.blocked[nr * grid.cols + nc] === 0) return { c: nc, r: nr };
        }
      }
    }
  }
  return { c: startC, r: startR };
}

export function findPathAStar(
  grid: NavGrid,
  startX: number,
  startZ: number,
  goalX: number,
  goalZ: number
): Vec3[] {
  const rawStart = worldToCell(grid, startX, startZ);
  const rawGoal = worldToCell(grid, goalX, goalZ);
  const start = findNearestWalkableCell(grid, rawStart.c, rawStart.r);
  const goal = findNearestWalkableCell(grid, rawGoal.c, rawGoal.r);

  if (start.c === goal.c && start.r === goal.r) {
    return [{ x: goalX, y: 0, z: goalZ }];
  }

  const total = grid.cols * grid.rows;
  const gScore = new Float32Array(total).fill(Infinity);
  const fScore = new Float32Array(total).fill(Infinity);
  const cameFrom = new Int32Array(total).fill(-1);
  const closed = new Uint8Array(total);
  const inOpen = new Uint8Array(total);

  const startIdx = start.r * grid.cols + start.c;
  const goalIdx = goal.r * grid.cols + goal.c;

  gScore[startIdx] = 0;
  fScore[startIdx] = Math.hypot(goal.c - start.c, goal.r - start.r);

  const openList: number[] = [startIdx];
  inOpen[startIdx] = 1;

  const dirs = [
    [1, 0, 1],
    [-1, 0, 1],
    [0, 1, 1],
    [0, -1, 1],
    [1, 1, 1.4142],
    [1, -1, 1.4142],
    [-1, 1, 1.4142],
    [-1, -1, 1.4142],
  ];

  let iterations = 0;
  const maxIterations = total * 2;

  while (openList.length > 0 && iterations < maxIterations) {
    iterations++;
    let bestPos = 0;
    let current = openList[0];
    let bestF = fScore[current];
    for (let i = 1; i < openList.length; i++) {
      const idx = openList[i];
      if (fScore[idx] < bestF) {
        bestF = fScore[idx];
        current = idx;
        bestPos = i;
      }
    }

    if (current === goalIdx) {
      const path: Vec3[] = [];
      let curr = current;
      while (curr !== -1 && curr !== startIdx) {
        const cr = Math.floor(curr / grid.cols);
        const cc = curr % grid.cols;
        path.push(cellToWorld(grid, cc, cr));
        curr = cameFrom[curr];
      }
      path.reverse();
      if (path.length > 0) {
        path[path.length - 1] = { x: goalX, y: 0, z: goalZ };
      }
      return path;
    }

    openList.splice(bestPos, 1);
    inOpen[current] = 0;
    closed[current] = 1;

    const cr = Math.floor(current / grid.cols);
    const cc = current % grid.cols;

    for (const [dc, dr, cost] of dirs) {
      const nc = cc + dc;
      const nr = cr + dr;
      if (nc < 0 || nc >= grid.cols || nr < 0 || nr >= grid.rows) continue;
      const nIdx = nr * grid.cols + nc;
      if (closed[nIdx] || grid.blocked[nIdx]) continue;
      // Prevent diagonal corner cutting across blocked orthogonals
      if (dc !== 0 && dr !== 0) {
        if (grid.blocked[cr * grid.cols + nc] || grid.blocked[nr * grid.cols + cc]) {
          continue;
        }
      }

      const tentativeG = gScore[current] + cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + Math.hypot(goal.c - nc, goal.r - nr);
        if (!inOpen[nIdx]) {
          openList.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  return [];
}

function segmentsIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): boolean {
  const ccw = (p1x: number, p1z: number, p2x: number, p2z: number, p3x: number, p3z: number) =>
    (p3z - p1z) * (p2x - p1x) > (p2z - p1z) * (p3x - p1x);
  return (
    ccw(ax, az, cx, cz, dx, dz) !== ccw(bx, bz, cx, cz, dx, dz) &&
    ccw(ax, az, bx, bz, cx, cz) !== ccw(ax, az, bx, bz, dx, dz)
  );
}

export function hasLineOfSight2D(
  level: LevelDefinition,
  ax: number,
  az: number,
  bx: number,
  bz: number,
  closedDoorIds: Set<string> = new Set()
): boolean {
  for (const wall of level.walls) {
    for (const part of getSolidWallParts(wall)) {
      if (segmentsIntersect2D(ax, az, bx, bz, part.x1, part.z1, part.x2, part.z2)) {
        return false;
      }
    }
  }
  for (const door of level.doors) {
    if (closedDoorIds.has(door.id)) {
      const cos = Math.cos(door.rotationY);
      const sin = Math.sin(door.rotationY);
      const halfW = door.width * 0.5;
      if (
        segmentsIntersect2D(
          ax,
          az,
          bx,
          bz,
          door.x - cos * halfW,
          door.z + sin * halfW,
          door.x + cos * halfW,
          door.z - sin * halfW
        )
      ) {
        return false;
      }
    }
  }
  return true;
}
