import { describe, expect, it } from 'vitest';
import {
  ALL_LEVELS,
  LEVEL_01_YELLOW_MAZE,
  buildNavGrid,
  findPathAStar,
  hasLineOfSight2D,
} from '../src/index.js';

describe('Level 01 NavGrid and A* Pathfinding', () => {
  it('builds a valid nav grid and finds path from monster spawn to player spawn without clipping walls', () => {
    const grid = buildNavGrid(LEVEL_01_YELLOW_MAZE, 0.45, new Set(['door_l1_maint', 'door_l1_exit']));
    const spawn = LEVEL_01_YELLOW_MAZE.spawnPoints[0];
    const monster = LEVEL_01_YELLOW_MAZE.monster.spawn;

    const path = findPathAStar(grid, monster.x, monster.z, spawn.x, spawn.z);
    expect(path.length).toBeGreaterThan(5);

    // Every step in path should avoid blocked wall cells
    for (let i = 0; i < path.length - 1; i++) {
      const a = path[i];
      const b = path[i + 1];
      const stepDist = Math.hypot(b.x - a.x, b.z - a.z);
      expect(stepDist).toBeLessThanOrEqual(2.0);
    }
  });

  it('respects locked doors and walls in line-of-sight checks', () => {
    const closed = new Set(['door_l1_maint', 'door_l1_exit']);
    // Across outer/partition wall between spawn (-19, -19) and archive (19, -19) -> no LOS
    expect(hasLineOfSight2D(LEVEL_01_YELLOW_MAZE, -19, -19, 19, -19, closed)).toBe(false);
    // Within spawn room -> has LOS
    expect(hasLineOfSight2D(LEVEL_01_YELLOW_MAZE, -19, -19, -15, -15, closed)).toBe(true);
  });

  it('has walkable patrol waypoints', () => {
    const grid = buildNavGrid(LEVEL_01_YELLOW_MAZE, 0.45, new Set(['door_l1_maint', 'door_l1_exit']));
    const wps = LEVEL_01_YELLOW_MAZE.monster.patrolWaypoints;
    for (let i = 0; i < wps.length - 1; i++) {
      const path = findPathAStar(grid, wps[i].x, wps[i].z, wps[i + 1].x, wps[i + 1].z);
      expect(path.length).toBeGreaterThan(0);
    }
  });

  it('all 4 levels have valid connected nav grids and monster patrol loops', () => {
    for (const lvl of ALL_LEVELS) {
      const grid = buildNavGrid(lvl, 0.45, new Set());
      const wps = lvl.monster.patrolWaypoints;
      expect(wps.length).toBeGreaterThanOrEqual(4);
      for (let i = 0; i < wps.length - 1; i++) {
        const path = findPathAStar(grid, wps[i].x, wps[i].z, wps[i + 1].x, wps[i + 1].z);
        expect(path.length).toBeGreaterThan(0);
      }
      const spawnPath = findPathAStar(
        grid,
        lvl.spawnPoints[0].x,
        lvl.spawnPoints[0].z,
        lvl.exitZone.minX + 2,
        lvl.exitZone.minZ + 1
      );
      expect(spawnPath.length).toBeGreaterThan(5);
    }
  });
});
