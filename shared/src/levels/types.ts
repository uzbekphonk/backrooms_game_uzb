import type { ItemType, LevelId, MonsterArchetype, PuzzleType } from '../types.js';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type WallMaterialKind =
  | 'yellow_wallpaper'
  | 'yellow_stained'
  | 'pool_tile_white'
  | 'pool_tile_teal'
  | 'industrial_concrete'
  | 'industrial_metal'
  | 'office_drywall'
  | 'office_wood_trim';

export type FloorMaterialKind =
  | 'wet_carpet'
  | 'pool_tile_wet'
  | 'pool_bottom'
  | 'industrial_grate'
  | 'industrial_concrete'
  | 'office_carpet';

export interface WallSegment {
  id: string;
  x1: number;
  z1: number;
  x2: number;
  z2: number;
  height: number;
  thickness: number;
  material: WallMaterialKind;
  hasDoorway?: boolean;
  doorCenterT?: number;
  doorWidth?: number;
  doorHeight?: number;
  isHiddenPassage?: boolean;
}

export interface RoomZone {
  id: string;
  nameUz: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  floorMaterial: FloorMaterialKind;
  ceilingHeight: number;
  hasFluorescentLights?: boolean;
}

export interface DoorDefinition {
  id: string;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  width: number;
  height: number;
  locked: boolean;
  requiredKey?: string;
  requiredPuzzleId?: string;
  isExitDoor?: boolean;
  isHiddenPassageDoor?: boolean;
  labelUz: string;
}

export type FurnitureKind =
  | 'pillar'
  | 'desk'
  | 'chair'
  | 'locker'
  | 'cabinet'
  | 'pipe_rack'
  | 'generator'
  | 'pool_ladder'
  | 'diving_board'
  | 'crate'
  | 'shelf'
  | 'crt_terminal'
  | 'bench'
  | 'fuse_box'
  | 'valve_wheel';

export interface FurnitureProp {
  id: string;
  kind: FurnitureKind;
  x: number;
  y: number;
  z: number;
  rotationY: number;
  scale?: number;
  hidingSpotId?: string;
  physicsDynamic?: boolean;
  labelUz?: string;
}

export interface WaterVolume {
  id: string;
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  bottomY: number;
  surfaceY: number;
  isDeep: boolean;
}

export interface HazardVolume {
  id: string;
  kind: 'steam' | 'electric_water';
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  minY: number;
  maxY: number;
  damagePerSecond: number;
  disabledByPuzzleId?: string;
  labelUz: string;
}

export interface LightSourceDef {
  id: string;
  x: number;
  y: number;
  z: number;
  color: number;
  intensity: number;
  distance: number;
  flickerRate: number;
  isBroken?: boolean;
  isEmergency?: boolean;
}

export interface InteractableItemDef {
  id: string;
  itemType: ItemType;
  itemKey: string;
  nameUz: string;
  descriptionUz: string;
  documentContentUz?: string;
  x: number;
  y: number;
  z: number;
}

export interface PuzzleDef {
  id: string;
  type: PuzzleType;
  titleUz: string;
  descriptionUz: string;
  x: number;
  y: number;
  z: number;
  secondaryX?: number;
  secondaryY?: number;
  secondaryZ?: number;
  targetDoorId?: string;
  code?: string;
  requiredItems?: string[];
  sequenceTarget?: number[];
  hintUz: string;
}

export interface HidingSpotDef {
  id: string;
  x: number;
  y: number;
  z: number;
  exitX: number;
  exitY: number;
  exitZ: number;
  yaw: number;
  labelUz: string;
}

export interface LevelDefinition {
  id: LevelId;
  order: number;
  titleUz: string;
  subtitleUz: string;
  descriptionUz: string;
  ambientColor: number;
  ambientIntensity: number;
  fogColor: number;
  fogDensity: number;
  ceilingColor: number;
  gridMinX: number;
  gridMinZ: number;
  gridCellSize: number;
  gridCols: number;
  gridRows: number;
  spawnPoints: Vec3[];
  exitZone: {
    minX: number;
    maxX: number;
    minZ: number;
    maxZ: number;
    minY: number;
    maxY: number;
    requiredPuzzleIds: string[];
  };
  monster: {
    archetype: MonsterArchetype;
    nameUz: string;
    spawn: Vec3;
    patrolSpeed: number;
    chaseSpeed: number;
    hearingRadius: number;
    sightRange: number;
    sightAngleDeg: number;
    attackDamage: number;
    patrolWaypoints: Vec3[];
  };
  rooms: RoomZone[];
  walls: WallSegment[];
  doors: DoorDefinition[];
  furniture: FurnitureProp[];
  waterVolumes: WaterVolume[];
  hazards: HazardVolume[];
  lights: LightSourceDef[];
  items: InteractableItemDef[];
  puzzles: PuzzleDef[];
  hidingSpots: HidingSpotDef[];
  objectivesUz: string[];
  escapeCountdownSeconds?: number;
}
