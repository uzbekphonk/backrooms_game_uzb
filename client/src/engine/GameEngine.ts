import * as THREE from 'three';
import {
  MonsterBrain,
  type Difficulty,
  type GameSettings,
  type InventoryItem,
  type LevelDefinition,
  type MonsterSnapshot,
  type PlayerSnapshot,
  type PuzzleDef,
} from '@backrooms/shared';
import { TextureFactory } from '../rendering/TextureFactory.js';
import { ArchitectureBuilder, type BuiltLevelScene } from '../rendering/ArchitectureBuilder.js';
import { HorrorPostProcessor } from '../rendering/PostProcessing.js';
import { PhysicsWorld, ensureRapierInit } from '../physics/PhysicsWorld.js';
import { FirstPersonController } from '../player/FirstPersonController.js';
import { AudioEngine } from '../audio/AudioEngine.js';
import { InventoryManager } from '../inventory/InventoryManager.js';
import { createMonsterVisual, type MonsterVisual } from '../ai/MonsterMeshFactory.js';
import { findBestInteraction, type InteractionCandidate } from '../interactions/InteractionSystem.js';
import { RemotePlayerAvatar } from '../player/RemotePlayerAvatar.js';
import { UZ } from '../localization/uz.js';

export interface HudSnapshot {
  health: number;
  stamina: number;
  battery: number;
  flashlightOn: boolean;
  crouching: boolean;
  sprinting: boolean;
  underwater: boolean;
  hiding: boolean;
  downed: boolean;
  dead: boolean;
  escaped: boolean;
  pointerLocked: boolean;
  interactionPrompt: string | null;
  inventory: Array<InventoryItem | null>;
  selectedSlot: number;
  solvedPuzzles: string[];
  objectives: Array<{ text: string; done: boolean }>;
  dangerLevel: number;
  subtitle: string | null;
  toast: string | null;
  elapsedSeconds: number;
  escapeCountdown: number | null;
  fps: number;
}

export interface NetworkBridge {
  localSessionId: string;
  sendPlayerState: (snap: PlayerSnapshot) => void;
  sendNoise: (x: number, y: number, z: number, loudness: number) => void;
  sendInteractDoor: (doorId: string, usedKey?: string) => void;
  sendCollectItem: (itemId: string) => void;
  sendSolvePuzzle: (puzzleId: string, payload?: unknown) => void;
  sendReviveTick: (targetId: string, dt: number) => void;
  getRemotePlayers: () => PlayerSnapshot[];
  getAuthoritativeMonster: () => MonsterSnapshot | null;
  getDoorStates: () => Map<string, { isOpen: boolean; locked: boolean }>;
  getCollectedItems: () => Set<string>;
  getSolvedPuzzles: () => Set<string>;
  getLocalHealthOverride: () => { health: number; downed: boolean; dead: boolean } | null;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onOpenInventory: () => void;
  onPauseToggle: () => void;
  onOpenPuzzleModal: (puzzle: PuzzleDef) => void;
  onOpenDocumentModal: (title: string, content: string) => void;
  onGameEnded: (result: 'escaped' | 'dead', elapsedSeconds: number) => void;
}

export class GameEngine {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private textures = new TextureFactory();
  private archBuilder: ArchitectureBuilder;
  private builtLevel: BuiltLevelScene | null = null;
  private postProcessor: HorrorPostProcessor;
  private physics: PhysicsWorld | null = null;
  private controller: FirstPersonController | null = null;
  private audio: AudioEngine;
  public readonly inventory = new InventoryManager();

  private monsterBrain: MonsterBrain | null = null;
  private monsterVisual: MonsterVisual | null = null;
  private remoteAvatars = new Map<string, RemotePlayerAvatar>();

  private level: LevelDefinition;
  private settings: GameSettings;
  private difficulty: Difficulty;
  private callbacks: EngineCallbacks;
  private network: NetworkBridge | null;

  private collectedItems = new Set<string>();
  private solvedPuzzles = new Set<string>();
  private doorLockedStates = new Map<string, boolean>();
  private circuitConnectedItems = new Map<string, Set<string>>();
  private sequenceProgress = new Map<string, number[]>();

  private paused = false;
  private inventoryOpen = false;
  private modalOpen = false;
  private disposed = false;
  private rafId = 0;
  private lastTime = performance.now();
  private elapsedSeconds = 0;
  private escapeCountdown: number | null = null;
  private damageFlash = 0;
  private netSyncAccum = 0;
  private hudSyncAccum = 0;
  private toastTimer = 0;
  private currentToast: string | null = null;
  private subtitleTimer = 0;
  private currentSubtitle: string | null = null;
  private currentCandidate: InteractionCandidate | null = null;
  private fpsAvg = 60;
  private lowFpsDuration = 0;

  private boundResize: () => void;
  private boundPointerLockChange: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    level: LevelDefinition,
    settings: GameSettings,
    difficulty: Difficulty,
    callbacks: EngineCallbacks,
    network: NetworkBridge | null = null,
    spawnIndex = 0
  ) {
    this.level = level;
    this.settings = settings;
    this.difficulty = difficulty;
    this.callbacks = callbacks;
    this.network = network;

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: settings.graphicsPreset === 'high' || settings.graphicsPreset === 'ultra',
      powerPreference: 'high-performance',
    });
    this.applyRendererSettings();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(level.fogColor);
    this.scene.fog = new THREE.FogExp2(level.fogColor, level.fogDensity);

    this.camera = new THREE.PerspectiveCamera(
      settings.fov,
      canvas.clientWidth / Math.max(1, canvas.clientHeight),
      0.08,
      75
    );

    this.archBuilder = new ArchitectureBuilder(this.textures);
    this.postProcessor = new HorrorPostProcessor(this.renderer, this.scene, this.camera);
    this.audio = new AudioEngine(settings);

    this.boundResize = this.handleResize.bind(this);
    this.boundPointerLockChange = this.handlePointerLockChange.bind(this);
    window.addEventListener('resize', this.boundResize);
    document.addEventListener('pointerlockchange', this.boundPointerLockChange);

    void this.initAsync(spawnIndex);
  }

  private applyRendererSettings(): void {
    const canvas = this.renderer.domElement;
    const w = canvas.clientWidth || window.innerWidth;
    const h = canvas.clientHeight || window.innerHeight;
    const maxDpr =
      this.settings.graphicsPreset === 'low'
        ? 0.85
        : this.settings.graphicsPreset === 'medium'
          ? 1.0
          : this.settings.graphicsPreset === 'high'
            ? 1.5
            : 2.0;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, maxDpr));
    this.renderer.setSize(w, h, false);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = this.settings.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }

  private async initAsync(spawnIndex: number): Promise<void> {
    await ensureRapierInit();
    if (this.disposed) return;

    this.physics = new PhysicsWorld();
    this.physics.buildLevelColliders(this.level);

    // Ambient lighting
    const ambient = new THREE.AmbientLight(this.level.ambientColor, this.level.ambientIntensity);
    const hemi = new THREE.HemisphereLight(0xfff4d0, 0x2b2518, 0.32);
    this.scene.add(ambient, hemi);

    // Build detailed 3D architecture
    this.builtLevel = this.archBuilder.build(this.level, {
      shadowsEnabled: this.settings.shadowsEnabled,
      particlesEnabled: this.settings.particlesEnabled,
    });
    this.scene.add(this.builtLevel.root);

    // Register dynamic physics props
    for (const dyn of this.builtLevel.dynamicMeshes) {
      this.physics.registerDynamicProp(dyn.id, dyn.mesh, dyn.x, dyn.y, dyn.z);
    }

    // Initialize door states
    const lockedSet = new Set<string>();
    for (const door of this.level.doors) {
      this.doorLockedStates.set(door.id, door.locked);
      if (door.locked) lockedSet.add(door.id);
    }

    const spawn = this.level.spawnPoints[spawnIndex % this.level.spawnPoints.length];
    this.controller = new FirstPersonController(
      this.physics,
      this.scene,
      this.camera,
      spawn,
      this.settings,
      {
        onToggleFlashlight: () => this.audio.playClick(),
        onInteractPressed: () => this.handleInteract(),
        onInventoryPressed: () => this.callbacks.onOpenInventory(),
        onPausePressed: () => this.callbacks.onPauseToggle(),
      }
    );

    // Monster setup (local brain in singleplayer, visual always)
    if (!this.network) {
      this.monsterBrain = new MonsterBrain(this.level, this.difficulty, lockedSet);
    }
    this.monsterVisual = createMonsterVisual(this.level.monster.archetype);
    this.monsterVisual.root.position.set(
      this.level.monster.spawn.x,
      this.level.monster.spawn.y,
      this.level.monster.spawn.z
    );
    this.scene.add(this.monsterVisual.root);

    if (this.level.escapeCountdownSeconds) {
      this.escapeCountdown = this.level.escapeCountdownSeconds;
    }

    this.handleResize();
    this.lastTime = performance.now();
    this.loop();
  }

  requestPointerLock(): void {
    this.audio.init();
    if (!this.paused && !this.inventoryOpen && !this.modalOpen) {
      this.renderer.domElement.requestPointerLock?.();
    }
  }

  setPausedState(paused: boolean, inventoryOpen = false, modalOpen = false): void {
    this.paused = paused;
    this.inventoryOpen = inventoryOpen;
    this.modalOpen = modalOpen;
    if (paused || inventoryOpen || modalOpen) {
      this.controller?.clearInputs();
      if (document.pointerLockElement) {
        document.exitPointerLock?.();
      }
    }
  }

  updateSettings(settings: GameSettings): void {
    this.settings = settings;
    this.applyRendererSettings();
    this.controller?.updateSettings(settings);
    this.audio.updateSettings(settings);
    this.handleResize();
  }

  showToast(msg: string, duration = 3.2): void {
    this.currentToast = msg;
    this.toastTimer = duration;
  }

  showSubtitle(msg: string, duration = 2.8): void {
    this.currentSubtitle = msg;
    this.subtitleTimer = duration;
  }

  useInventorySlot(slotIdx: number): void {
    const item = this.inventory.slots[slotIdx];
    if (!item || !this.controller) return;

    if (item.itemType === 'battery') {
      if (this.controller.battery >= 99) return;
      this.inventory.consumeAtSlot(slotIdx);
      this.controller.battery = Math.min(100, this.controller.battery + 45);
      this.audio.playPickupSound();
      this.showToast('Batareya almashtirildi (+45%)');
    } else if (item.itemType === 'medkit') {
      if (this.controller.health >= 99) return;
      this.inventory.consumeAtSlot(slotIdx);
      this.controller.health = Math.min(100, this.controller.health + 50);
      this.audio.playPickupSound();
      this.showToast('Tibbiy yordam qo\'llanildi (+50)');
    } else if (item.itemType === 'document') {
      this.callbacks.onOpenDocumentModal(
        item.nameUz,
        item.documentContentUz ?? item.descriptionUz
      );
    } else {
      this.inventory.selectedSlot = slotIdx;
      this.showToast(`${item.nameUz} tanlandi`);
    }
  }

  submitPasswordPuzzle(puzzleId: string, enteredCode: string): boolean {
    const puzzle = this.level.puzzles.find((p) => p.id === puzzleId);
    if (!puzzle) return false;

    // Level 01 requires electrical circuit first
    if (
      this.level.id === 'level01_yellow_maze' &&
      puzzleId === 'puzzle_l1_keypad' &&
      !this.solvedPuzzles.has('puzzle_l1_circuit')
    ) {
      this.showToast(UZ.puzzle.needPower);
      return false;
    }

    if (enteredCode.trim() === (puzzle.code ?? '')) {
      if (this.network) {
        this.network.sendSolvePuzzle(puzzleId, { code: enteredCode.trim() });
      } else {
        this.markPuzzleSolved(puzzleId);
      }
      this.audio.playPickupSound();
      this.showToast(UZ.puzzle.codeAccepted);
      return true;
    }

    this.audio.playDoorSound(true);
    this.showToast(UZ.puzzle.wrongCode);
    return false;
  }

  submitSequenceValue(puzzleId: string, val: number): { solved: boolean; reset: boolean; entered: number[] } {
    const puzzle = this.level.puzzles.find((p) => p.id === puzzleId);
    if (!puzzle || !puzzle.sequenceTarget) return { solved: false, reset: false, entered: [] };
    if (this.network) {
      this.network.sendSolvePuzzle(puzzleId, { valve: val });
      return { solved: false, reset: false, entered: [] };
    }

    const curr = this.sequenceProgress.get(puzzleId) ?? [];
    const nextIdx = curr.length;
    if (puzzle.sequenceTarget[nextIdx] === val) {
      const updated = [...curr, val];
      this.sequenceProgress.set(puzzleId, updated);
      this.audio.playClick();
      if (updated.length >= puzzle.sequenceTarget.length) {
        this.markPuzzleSolved(puzzleId);
        this.audio.playPickupSound();
        this.showToast(`${puzzle.titleUz} muvaffaqiyatli yechildi!`);
        return { solved: true, reset: false, entered: updated };
      }
      return { solved: false, reset: false, entered: updated };
    } else {
      this.sequenceProgress.set(puzzleId, []);
      this.audio.playDoorSound(true);
      this.showToast('Noto\'g\'ri tartib! Qaytadan urinib ko\'ring.');
      return { solved: false, reset: true, entered: [] };
    }
  }

  markPuzzleSolved(puzzleId: string): void {
    this.solvedPuzzles.add(puzzleId);
    const puzzle = this.level.puzzles.find((p) => p.id === puzzleId);
    if (puzzle?.targetDoorId) {
      this.unlockAndOpenDoor(puzzle.targetDoorId);
    }
    if (puzzle?.type === 'electrical_circuit') {
      this.showSubtitle(UZ.subtitles.powerOn);
    }
  }

  private unlockAndOpenDoor(doorId: string): void {
    this.doorLockedStates.set(doorId, false);
    const dv = this.builtLevel?.doors.get(doorId);
    if (dv) {
      dv.locked = false;
      dv.isOpen = true;
      dv.targetAngle = dv.def.rotationY + Math.PI * 0.48;
      this.physics?.setDoorOpenState(doorId, true);
      this.audio.playDoorSound(false);
    }
    if (this.monsterBrain) {
      const lockedSet = new Set<string>();
      for (const [id, isLocked] of this.doorLockedStates) {
        if (isLocked) lockedSet.add(id);
      }
      this.monsterBrain.rebuildNavGrid(lockedSet);
    }
  }

  private handleInteract(): void {
    if (!this.controller || !this.currentCandidate || this.paused || this.inventoryOpen || this.modalOpen) {
      return;
    }
    const cand = this.currentCandidate;

    if (cand.kind === 'hiding') {
      if (this.controller.hiding) {
        this.controller.exitHidingSpot(cand.def.exitX, cand.def.exitY, cand.def.exitZ);
        this.physics?.setLockerHiding(cand.id, false);
        this.audio.playDoorSound(false);
      } else {
        this.physics?.setLockerHiding(cand.id, true);
        this.controller.enterHidingSpot(
          cand.id,
          cand.def.x,
          cand.def.y,
          cand.def.z,
          cand.def.exitX,
          cand.def.exitZ
        );
        this.audio.playDoorSound(false);
      }
      return;
    }

    if (cand.kind === 'item') {
      if (this.network) {
        this.network.sendCollectItem(cand.id);
      } else {
        const added = this.inventory.addItem({
          id: cand.def.id,
          itemType: cand.def.itemType,
          itemKey: cand.def.itemKey,
          nameUz: cand.def.nameUz,
          descriptionUz: cand.def.descriptionUz,
          documentContentUz: cand.def.documentContentUz,
        });
        if (!added) {
          this.showToast(UZ.inventory.full);
          return;
        }
        this.collectedItems.add(cand.id);
        const mesh = this.builtLevel?.interactableMeshes.get(cand.id);
        if (mesh) mesh.visible = false;
        this.audio.playPickupSound();
        this.showToast(`${UZ.inventory.pickedUp} ${cand.def.nameUz}`);
        if (cand.def.itemType === 'document' && cand.def.documentContentUz) {
          this.callbacks.onOpenDocumentModal(cand.def.nameUz, cand.def.documentContentUz);
        }
      }
      return;
    }

    if (cand.kind === 'door') {
      const dv = this.builtLevel?.doors.get(cand.id);
      if (!dv) return;
      const isLocked = this.doorLockedStates.get(cand.id) ?? dv.locked;

      if (isLocked) {
        if (dv.def.requiredKey && this.inventory.hasItemKey(dv.def.requiredKey)) {
          if (this.network) {
            this.network.sendInteractDoor(cand.id, dv.def.requiredKey);
          } else {
            this.inventory.consumeItemKey(dv.def.requiredKey);
            this.unlockAndOpenDoor(cand.id);
            this.ifPuzzleForDoorMarkSolved(cand.id);
            this.showToast(`${dv.def.labelUz} ochildi!`);
          }
        } else {
          this.audio.playDoorSound(true);
          this.showToast(dv.def.labelUz);
        }
      } else {
        if (this.network) {
          this.network.sendInteractDoor(cand.id);
        } else {
          dv.isOpen = !dv.isOpen;
          dv.targetAngle = dv.def.rotationY + (dv.isOpen ? Math.PI * 0.48 : 0);
          this.physics?.setDoorOpenState(cand.id, dv.isOpen);
          this.audio.playDoorSound(false);
          this.showSubtitle(UZ.subtitles.doorCreak);
          const pos = this.controller.getPosition();
          this.monsterBrain?.notifyNoise(pos.x, pos.y, pos.z, 0.75);
        }
      }
      return;
    }

    if (cand.kind === 'puzzle') {
      const p = cand.def;
      if (p.type === 'password_lock' || p.type === 'sequence_valves') {
        if (
          this.level.id === 'level01_yellow_maze' &&
          p.id === 'puzzle_l1_keypad' &&
          !this.solvedPuzzles.has('puzzle_l1_circuit')
        ) {
          this.showToast(UZ.puzzle.needPower);
          return;
        }
        this.callbacks.onOpenPuzzleModal(p);
      } else if (p.type === 'electrical_circuit' || p.type === 'key_door') {
        const reqs = p.requiredItems ?? [];
        let placed = this.circuitConnectedItems.get(p.id);
        if (!placed) {
          placed = new Set<string>();
          this.circuitConnectedItems.set(p.id, placed);
        }
        let connectedAny = false;
        for (const req of reqs) {
          if (!placed.has(req) && this.inventory.hasItemKey(req)) {
            if (!this.network) {
              this.inventory.consumeItemKey(req);
            }
            placed.add(req);
            connectedAny = true;
          }
        }
        if (this.network && connectedAny) {
          this.network.sendSolvePuzzle(p.id, { items: Array.from(placed) });
        } else if (placed.size >= reqs.length) {
          this.markPuzzleSolved(p.id);
          this.audio.playPickupSound();
          this.showToast(UZ.puzzle.circuitSolved);
        } else if (connectedAny) {
          this.audio.playPickupSound();
          this.showToast(`Ulandi (${placed.size}/${reqs.length}). ${p.hintUz}`);
        } else {
          this.showToast(p.hintUz);
        }
      } else if (p.type === 'coop_dual_switch') {
        if (this.network) {
          this.network.sendSolvePuzzle(p.id, { side: cand.isSecondary ? 'B' : 'A' });
          this.showToast(UZ.puzzle.coopWaiting);
        } else {
          // Singleplayer allows activating A then B directly
          this.markPuzzleSolved(p.id);
          this.audio.playPickupSound();
          this.showToast('Xavfsizlik tizimi faollashtirildi!');
        }
      }
      return;
    }

    if (cand.kind === 'revive' && this.network) {
      this.network.sendReviveTick(cand.id, 0.35);
      this.showToast(`${cand.player.name} qutqarilmoqda...`, 1.0);
    }
  }

  private ifPuzzleForDoorMarkSolved(doorId: string): void {
    for (const p of this.level.puzzles) {
      if (p.targetDoorId === doorId) {
        this.solvedPuzzles.add(p.id);
      }
    }
  }

  private loop = (): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const now = performance.now();
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (dt > 0.001) {
      const instantFps = 1 / dt;
      this.fpsAvg = this.fpsAvg * 0.92 + instantFps * 0.08;
      if (this.fpsAvg < 28 && this.settings.graphicsPreset !== 'low') {
        this.lowFpsDuration += dt;
        if (this.lowFpsDuration > 4.0) {
          this.lowFpsDuration = 0;
          this.renderer.setPixelRatio(1.0);
        }
      } else {
        this.lowFpsDuration = 0;
      }
    }

    const isFrozen = this.paused || this.inventoryOpen || this.modalOpen;
    if (!isFrozen && this.controller && !this.controller.dead && !this.controller.escaped) {
      this.elapsedSeconds += dt;
      if (this.escapeCountdown !== null) {
        this.escapeCountdown = Math.max(0, this.escapeCountdown - dt);
        if (this.escapeCountdown <= 0) {
          this.controller.health = 0;
          this.controller.dead = true;
          this.callbacks.onGameEnded('dead', this.elapsedSeconds);
        }
      }
    }

    this.damageFlash = Math.max(0, this.damageFlash - dt * 1.8);
    this.toastTimer = Math.max(0, this.toastTimer - dt);
    if (this.toastTimer <= 0) this.currentToast = null;
    this.subtitleTimer = Math.max(0, this.subtitleTimer - dt);
    if (this.subtitleTimer <= 0) this.currentSubtitle = null;

    // Step physics & player
    const playerPos = this.controller?.getPosition() ?? new THREE.Vector3();
    let stepRes = {
      movedDist: 0,
      footstepTriggered: false,
      footstepKind: 'carpet' as 'carpet' | 'wet_tile' | 'metal' | 'water',
      noiseLevel: 0,
      inWater: false,
      underwater: false,
    };

    if (this.physics && this.controller) {
      const currentRoom = this.level.rooms.find(
        (r) =>
          playerPos.x >= r.minX &&
          playerPos.x <= r.maxX &&
          playerPos.z >= r.minZ &&
          playerPos.z <= r.maxZ
      );
      const floorKind =
        currentRoom?.floorMaterial === 'industrial_grate'
          ? 'metal'
          : currentRoom?.floorMaterial === 'pool_tile_wet'
            ? 'wet_tile'
            : 'carpet';

      stepRes = this.controller.step(dt, this.level.waterVolumes, isFrozen, floorKind);
      this.physics.step(dt);

      if (stepRes.footstepTriggered) {
        this.audio.playFootstep(stepRes.footstepKind);
      }
      if (stepRes.noiseLevel > 0.25 && !this.controller.hiding) {
        if (this.network) {
          if (stepRes.footstepTriggered) {
            this.network.sendNoise(playerPos.x, playerPos.y, playerPos.z, stepRes.noiseLevel);
          }
        } else {
          this.monsterBrain?.notifyNoise(playerPos.x, playerPos.y, playerPos.z, stepRes.noiseLevel);
        }
      }

      // Check environmental hazards (steam, electric water)
      if (!isFrozen && !this.controller.dead && !this.controller.downed) {
        for (const haz of this.level.hazards) {
          if (haz.disabledByPuzzleId && this.solvedPuzzles.has(haz.disabledByPuzzleId)) continue;
          if (
            playerPos.x >= haz.minX &&
            playerPos.x <= haz.maxX &&
            playerPos.z >= haz.minZ &&
            playerPos.z <= haz.maxZ &&
            playerPos.y >= haz.minY &&
            playerPos.y <= haz.maxY
          ) {
            this.controller.health = Math.max(0, this.controller.health - haz.damagePerSecond * dt);
            this.damageFlash = 0.7;
            if (this.controller.health <= 0) {
              this.controller.dead = true;
              this.callbacks.onGameEnded('dead', this.elapsedSeconds);
            }
          }
        }
      }

      // Check exit zone
      const ez = this.level.exitZone;
      if (
        !this.controller.escaped &&
        !this.controller.dead &&
        playerPos.x >= ez.minX &&
        playerPos.x <= ez.maxX &&
        playerPos.z >= ez.minZ &&
        playerPos.z <= ez.maxZ
      ) {
        const allDone = ez.requiredPuzzleIds.every((pid) => this.solvedPuzzles.has(pid));
        if (allDone) {
          this.controller.escaped = true;
          this.setPausedState(true, false, true);
          this.callbacks.onGameEnded('escaped', this.elapsedSeconds);
        }
      }
    }

    // Animate doors, lights, water, machinery, particles
    if (this.builtLevel) {
      for (const dv of this.builtLevel.doors.values()) {
        dv.currentAngle = THREE.MathUtils.lerp(dv.currentAngle, dv.targetAngle, dt * 7);
        dv.pivot.rotation.y = dv.currentAngle;
      }

      const tSec = now * 0.001;
      for (const fl of this.builtLevel.lights) {
        const wave =
          Math.sin(tSec * (6 + fl.flickerRate * 14) + fl.phase) *
          Math.sin(tSec * 23 + fl.phase * 2.1);
        const flicker = fl.isBroken
          ? wave > 0.65
            ? 0.55
            : 0.08
          : wave > 0.78 - fl.flickerRate * 0.15
            ? 0.45
            : 1.0;
        fl.light.intensity = fl.baseIntensity * flicker;
        const mat = fl.emissiveMesh.material as THREE.MeshStandardMaterial;
        mat.emissiveIntensity = fl.isBroken ? flicker * 0.6 : flicker * 1.8;
      }

      for (const u of this.builtLevel.waterUniforms) {
        u.uTime.value = tSec;
      }
      for (const rotor of this.builtLevel.animatedMachinery) {
        rotor.rotation.x += dt * 4.5;
      }
      if (this.builtLevel.particles) {
        this.builtLevel.particles.rotation.y += dt * 0.02;
      }
    }

    // Sync multiplayer or singleplayer AI
    let activeMonsterSnap: MonsterSnapshot | null = null;
    let remotePlayers: PlayerSnapshot[] = [];

    if (this.network && this.controller) {
      // Apply server door / item / puzzle / health state
      for (const [did, st] of this.network.getDoorStates()) {
        this.doorLockedStates.set(did, st.locked);
        const dv = this.builtLevel?.doors.get(did);
        if (dv && dv.isOpen !== st.isOpen) {
          dv.locked = st.locked;
          dv.isOpen = st.isOpen;
          dv.targetAngle = dv.def.rotationY + (st.isOpen ? Math.PI * 0.48 : 0);
          this.physics?.setDoorOpenState(did, st.isOpen);
        }
      }
      for (const itemId of this.network.getCollectedItems()) {
        if (!this.collectedItems.has(itemId)) {
          this.collectedItems.add(itemId);
          const mesh = this.builtLevel?.interactableMeshes.get(itemId);
          if (mesh) mesh.visible = false;
        }
      }
      for (const pid of this.network.getSolvedPuzzles()) {
        if (!this.solvedPuzzles.has(pid)) {
          this.markPuzzleSolved(pid);
        }
      }

      const hpOverride = this.network.getLocalHealthOverride();
      if (hpOverride) {
        if (hpOverride.health < this.controller.health) {
          this.damageFlash = 1.0;
          this.audio.playMonsterGrowl(true);
        }
        this.controller.health = hpOverride.health;
        this.controller.downed = hpOverride.downed;
        if (hpOverride.dead && !this.controller.dead) {
          this.controller.dead = true;
          this.callbacks.onGameEnded('dead', this.elapsedSeconds);
        }
      }

      remotePlayers = this.network.getRemotePlayers();
      this.syncRemoteAvatars(remotePlayers, dt);
      activeMonsterSnap = this.network.getAuthoritativeMonster();

      this.netSyncAccum += dt;
      if (this.netSyncAccum >= 0.05) {
        this.netSyncAccum = 0;
        this.network.sendPlayerState({
          id: this.network.localSessionId,
          name: '',
          x: playerPos.x,
          y: playerPos.y,
          z: playerPos.z,
          yaw: this.controller.yaw,
          pitch: this.controller.pitch,
          health: this.controller.health,
          stamina: this.controller.stamina,
          battery: this.controller.battery,
          flashlightOn: this.controller.flashlightOn,
          crouching: this.controller.crouching,
          sprinting: this.controller.sprinting,
          swimming: this.controller.swimming,
          hiding: this.controller.hiding,
          hidingSpotId: this.controller.hidingSpotId,
          downed: this.controller.downed,
          reviveProgress: 0,
          dead: this.controller.dead,
          escaped: this.controller.escaped,
          animState: this.controller.getAnimState(),
        });
      }
    } else if (this.monsterBrain && this.controller && !isFrozen) {
      const closedDoors = new Set<string>();
      this.builtLevel?.doors.forEach((dv, id) => {
        if (!dv.isOpen) closedDoors.add(id);
      });

      const localSnap: PlayerSnapshot = {
        id: 'local',
        name: 'O\'yinchi',
        x: playerPos.x,
        y: playerPos.y,
        z: playerPos.z,
        yaw: this.controller.yaw,
        pitch: this.controller.pitch,
        health: this.controller.health,
        stamina: this.controller.stamina,
        battery: this.controller.battery,
        flashlightOn: this.controller.flashlightOn,
        crouching: this.controller.crouching,
        sprinting: this.controller.sprinting,
        swimming: this.controller.swimming,
        hiding: this.controller.hiding,
        hidingSpotId: this.controller.hidingSpotId,
        downed: this.controller.downed,
        reviveProgress: 0,
        dead: this.controller.dead,
        escaped: this.controller.escaped,
        animState: this.controller.getAnimState(),
      };

      const ev = this.monsterBrain.step(dt, [localSnap], closedDoors);
      if (ev.stepped) this.audio.playMonsterStep();
      if (ev.stateChangedTo === 'chasing') {
        this.audio.playMonsterGrowl(true);
        this.showSubtitle(UZ.subtitles.monsterGrowl);
      } else if (ev.stateChangedTo === 'hearing') {
        this.showSubtitle(UZ.subtitles.distantFootsteps);
      }

      if (ev.attackedPlayerId === 'local') {
        this.controller.health = Math.max(0, this.controller.health - ev.attackDamage);
        this.damageFlash = 1.0;
        this.audio.playMonsterGrowl(true);
        if (this.controller.health <= 0) {
          this.controller.dead = true;
          this.setPausedState(true, false, true);
          this.callbacks.onGameEnded('dead', this.elapsedSeconds);
        }
      }
      activeMonsterSnap = this.monsterBrain.snapshot;
    }

    // Update Monster 3D visual & compute danger level
    let dangerLevel = 0;
    if (activeMonsterSnap && this.monsterVisual) {
      const targetPos = new THREE.Vector3(activeMonsterSnap.x, activeMonsterSnap.y, activeMonsterSnap.z);
      this.monsterVisual.root.position.lerp(targetPos, this.network ? Math.min(1, dt * 12) : 1);
      this.monsterVisual.root.rotation.y = activeMonsterSnap.yaw;
      this.monsterVisual.updateAnimation(dt, activeMonsterSnap.state, activeMonsterSnap.speed);

      const mDist = Math.hypot(
        activeMonsterSnap.x - playerPos.x,
        activeMonsterSnap.z - playerPos.z
      );
      dangerLevel = Math.max(0, Math.min(1, 1 - mDist / 16));
      if (activeMonsterSnap.state === 'chasing' || activeMonsterSnap.state === 'attacking') {
        dangerLevel = Math.max(dangerLevel, 0.72);
      }
    }

    // Update spatial audio
    const closedDoorIds = new Set<string>();
    this.builtLevel?.doors.forEach((dv, id) => {
      if (!dv.isOpen) closedDoorIds.add(id);
    });
    this.audio.updateSpatial(
      dt,
      this.camera,
      this.monsterVisual ? this.monsterVisual.root.position : null,
      dangerLevel,
      this.level,
      closedDoorIds,
      stepRes.underwater
    );

    // Find best interaction candidate
    if (this.controller) {
      this.currentCandidate = findBestInteraction(
        this.camera,
        playerPos,
        this.controller.hiding,
        this.controller.hidingSpotId,
        this.level,
        this.collectedItems,
        this.solvedPuzzles,
        this.doorLockedStates,
        remotePlayers
      );
    }

    // Post-processing & render (distinct color grading per level)
    const levelTint =
      this.level.id === 'level02_abandoned_pool'
        ? new THREE.Vector3(0.84, 1.06, 1.12)
        : this.level.id === 'level03_industrial_facility'
          ? new THREE.Vector3(1.12, 0.94, 0.82)
          : this.level.id === 'level04_forgotten_office'
            ? new THREE.Vector3(0.90, 0.98, 1.08)
            : new THREE.Vector3(1.06, 1.01, 0.86);

    this.postProcessor.update({
      time: now * 0.001,
      danger: dangerLevel,
      underwater: stepRes.underwater ? 1 : 0,
      damageFlash: this.damageFlash,
      enabled: this.settings.postProcessingEnabled,
      levelTint,
    });
    this.postProcessor.render();

    // Throttled React HUD updates (20Hz)
    this.hudSyncAccum += dt;
    if (this.hudSyncAccum >= 0.05 && this.controller) {
      this.hudSyncAccum = 0;
      this.callbacks.onHudUpdate({
        health: Math.round(this.controller.health),
        stamina: Math.round(this.controller.stamina),
        battery: Math.round(this.controller.battery),
        flashlightOn: this.controller.flashlightOn,
        crouching: this.controller.crouching,
        sprinting: this.controller.sprinting,
        underwater: stepRes.underwater,
        hiding: this.controller.hiding,
        downed: this.controller.downed,
        dead: this.controller.dead,
        escaped: this.controller.escaped,
        pointerLocked: Boolean(document.pointerLockElement),
        interactionPrompt: this.currentCandidate?.promptUz ?? null,
        inventory: this.inventory.getAllItems(),
        selectedSlot: this.inventory.selectedSlot,
        solvedPuzzles: Array.from(this.solvedPuzzles),
        objectives: this.level.objectivesUz.map((text, i) => ({
          text,
          done: i < this.solvedPuzzles.size,
        })),
        dangerLevel,
        subtitle: this.currentSubtitle,
        toast: this.currentToast,
        elapsedSeconds: this.elapsedSeconds,
        escapeCountdown: this.escapeCountdown,
        fps: Math.round(this.fpsAvg),
      });
    }
  };

  private syncRemoteAvatars(players: PlayerSnapshot[], dt: number): void {
    const activeIds = new Set<string>();
    for (const rp of players) {
      if (this.network && rp.id === this.network.localSessionId) continue;
      activeIds.add(rp.id);
      let avatar = this.remoteAvatars.get(rp.id);
      if (!avatar) {
        avatar = new RemotePlayerAvatar(rp.name, this.scene);
        this.remoteAvatars.set(rp.id, avatar);
      }
      avatar.applySnapshot(rp, dt);
    }
    for (const [id, avatar] of this.remoteAvatars) {
      if (!activeIds.has(id)) {
        avatar.dispose(this.scene);
        this.remoteAvatars.delete(id);
      }
    }
  }

  private handlePointerLockChange(): void {
    // Pointer lock changes automatically reflect in HUD
  }

  private handleResize(): void {
    const canvas = this.renderer.domElement;
    const w = canvas.parentElement?.clientWidth || window.innerWidth;
    const h = canvas.parentElement?.clientHeight || window.innerHeight;
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.postProcessor.setSize(w, h);
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    document.removeEventListener('pointerlockchange', this.boundPointerLockChange);
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.controller?.dispose();
    this.builtLevel?.dispose();
    this.monsterVisual?.dispose();
    for (const av of this.remoteAvatars.values()) {
      av.dispose(this.scene);
    }
    this.remoteAvatars.clear();
    this.physics?.dispose();
    this.postProcessor.dispose();
    this.textures.dispose();
    this.audio.dispose();
    this.renderer.dispose();
  }
}
