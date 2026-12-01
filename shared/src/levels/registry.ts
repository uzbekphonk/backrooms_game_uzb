import type { LevelId } from '../types.js';
import type { LevelDefinition } from './types.js';
import { LEVEL_01_YELLOW_MAZE } from './level01_yellow_maze.js';
import { LEVEL_02_ABANDONED_POOL } from './level02_abandoned_pool.js';
import { LEVEL_03_INDUSTRIAL_FACILITY } from './level03_industrial_facility.js';
import { LEVEL_04_FORGOTTEN_OFFICE } from './level04_forgotten_office.js';

export const ALL_LEVELS: LevelDefinition[] = [
  LEVEL_01_YELLOW_MAZE,
  LEVEL_02_ABANDONED_POOL,
  LEVEL_03_INDUSTRIAL_FACILITY,
  LEVEL_04_FORGOTTEN_OFFICE,
];

export const LEVELS_BY_ID: Record<LevelId, LevelDefinition> = {
  level01_yellow_maze: LEVEL_01_YELLOW_MAZE,
  level02_abandoned_pool: LEVEL_02_ABANDONED_POOL,
  level03_industrial_facility: LEVEL_03_INDUSTRIAL_FACILITY,
  level04_forgotten_office: LEVEL_04_FORGOTTEN_OFFICE,
};

export function getLevelById(id: LevelId): LevelDefinition {
  return LEVELS_BY_ID[id] ?? LEVEL_01_YELLOW_MAZE;
}
