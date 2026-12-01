export type LevelId =
  | 'level01_yellow_maze'
  | 'level02_abandoned_pool'
  | 'level03_industrial_facility'
  | 'level04_forgotten_office';

export type Difficulty = 'normal' | 'hard' | 'nightmare';

export type ItemType =
  | 'key'
  | 'battery'
  | 'cable'
  | 'document'
  | 'access_card'
  | 'medkit';

export interface InventoryItem {
  id: string;
  itemType: ItemType;
  itemKey: string;
  nameUz: string;
  descriptionUz: string;
  documentContentUz?: string;
  quantity: number;
}

export const MAX_INVENTORY_SLOTS = 6;

export type AIState =
  | 'patrol'
  | 'hearing'
  | 'investigating'
  | 'detecting'
  | 'chasing'
  | 'searching'
  | 'attacking';

export type MonsterArchetype =
  | 'crawler_01'
  | 'drowned_02'
  | 'machinist_03'
  | 'hollow_04';

export type PuzzleType =
  | 'key_door'
  | 'password_lock'
  | 'electrical_circuit'
  | 'sequence_valves'
  | 'coop_dual_switch';

export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export interface GameSettings {
  fov: number;
  mouseSensitivity: number;
  masterVolume: number;
  sfxVolume: number;
  ambientVolume: number;
  graphicsPreset: GraphicsPreset;
  shadowsEnabled: boolean;
  postProcessingEnabled: boolean;
  particlesEnabled: boolean;
  invertY: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  fov: 75,
  mouseSensitivity: 1.0,
  masterVolume: 0.85,
  sfxVolume: 0.9,
  ambientVolume: 0.75,
  graphicsPreset: 'high',
  shadowsEnabled: true,
  postProcessingEnabled: true,
  particlesEnabled: true,
  invertY: false,
};

export interface PlayerSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  health: number;
  stamina: number;
  battery: number;
  flashlightOn: boolean;
  crouching: boolean;
  sprinting: boolean;
  swimming: boolean;
  hiding: boolean;
  hidingSpotId: string | null;
  downed: boolean;
  reviveProgress: number;
  dead: boolean;
  escaped: boolean;
  animState: 'idle' | 'walk' | 'run' | 'crouch' | 'swim' | 'downed';
}

export interface MonsterSnapshot {
  id: string;
  archetype: MonsterArchetype;
  nameUz: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: AIState;
  alertLevel: number;
  targetPlayerId: string | null;
  lastHeardPos: { x: number; y: number; z: number } | null;
  speed: number;
}

export interface DoorRuntimeState {
  id: string;
  isOpen: boolean;
  locked: boolean;
  openProgress: number;
}

export interface PuzzleRuntimeState {
  id: string;
  solved: boolean;
  progress: number;
  placedItems: string[];
  sequenceEntered: number[];
  coopPlayerA: string | null;
  coopPlayerB: string | null;
}

export interface WorldItemRuntimeState {
  id: string;
  collected: boolean;
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  createdAt: string;
  gamesPlayed: number;
  escapesCount: number;
  deathsCount: number;
  revivesCount: number;
  bestTimeSeconds: number | null;
}
