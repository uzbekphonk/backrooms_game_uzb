import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import type { GameSettings, WaterVolume } from '@backrooms/shared';
import type { PhysicsWorld } from '../physics/PhysicsWorld.js';

export interface PlayerStepResult {
  movedDist: number;
  footstepTriggered: boolean;
  footstepKind: 'carpet' | 'wet_tile' | 'metal' | 'water';
  noiseLevel: number;
  inWater: boolean;
  underwater: boolean;
}

export class FirstPersonController {
  public readonly camera: THREE.PerspectiveCamera;
  public readonly flashlight: THREE.SpotLight;
  private readonly flashlightTarget = new THREE.Object3D();

  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private controller: RAPIER.KinematicCharacterController;

  public yaw = 0;
  public pitch = 0;
  public health = 100;
  public stamina = 100;
  public battery = 100;
  public flashlightOn = true;
  public crouching = false;
  public sprinting = false;
  public swimming = false;
  public underwater = false;
  public hiding = false;
  public hidingSpotId: string | null = null;
  public downed = false;
  public dead = false;
  public escaped = false;

  private staminaExhausted = false;
  private velocityY = 0;
  private grounded = false;
  private bobTimer = 0;
  private lastStepPhase = 0;
  private currentEyeHeight = 1.62;
  private preHidePos = new THREE.Vector3();

  private keys = new Set<string>();
  private settings: GameSettings;
  private onToggleFlashlight?: (on: boolean) => void;
  private onInteractPressed?: () => void;
  private onInventoryPressed?: () => void;
  private onPausePressed?: () => void;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundMouseMove: (e: MouseEvent) => void;

  constructor(
    physics: PhysicsWorld,
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    spawnPos: { x: number; y: number; z: number },
    settings: GameSettings,
    callbacks: {
      onToggleFlashlight?: (on: boolean) => void;
      onInteractPressed?: () => void;
      onInventoryPressed?: () => void;
      onPausePressed?: () => void;
    } = {}
  ) {
    this.camera = camera;
    this.settings = settings;
    this.onToggleFlashlight = callbacks.onToggleFlashlight;
    this.onInteractPressed = callbacks.onInteractPressed;
    this.onInventoryPressed = callbacks.onInventoryPressed;
    this.onPausePressed = callbacks.onPausePressed;

    // Rapier kinematic body + capsule collider (radius 0.34, half-height 0.56 => total height ~1.8m)
    const bodyDesc = RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(
      spawnPos.x,
      spawnPos.y + 0.92,
      spawnPos.z
    );
    this.body = physics.world.createRigidBody(bodyDesc);
    const colDesc = RAPIER.ColliderDesc.capsule(0.56, 0.34);
    this.collider = physics.world.createCollider(colDesc, this.body);

    this.controller = physics.world.createCharacterController(0.025);
    this.controller.enableAutostep(0.36, 0.25, true);
    this.controller.enableSnapToGround(0.25);
    this.controller.setMaxSlopeClimbAngle((48 * Math.PI) / 180);
    this.controller.setApplyImpulsesToDynamicBodies(true);

    // Realistic handheld flashlight attached to camera
    this.flashlight = new THREE.SpotLight(0xfff4d8, 28, 26, Math.PI / 5.4, 0.48, 1.45);
    this.flashlight.castShadow = settings.shadowsEnabled;
    this.flashlight.shadow.mapSize.set(1024, 1024);
    this.flashlight.shadow.camera.near = 0.25;
    this.flashlight.shadow.camera.far = 26;
    this.flashlight.shadow.bias = -0.0008;

    scene.add(this.flashlight);
    scene.add(this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    this.camera.fov = settings.fov;
    this.camera.updateProjectionMatrix();

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    document.addEventListener('mousemove', this.boundMouseMove);
  }

  updateSettings(settings: GameSettings): void {
    this.settings = settings;
    this.camera.fov = settings.fov;
    this.camera.updateProjectionMatrix();
    this.flashlight.castShadow = settings.shadowsEnabled;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    const code = e.code;

    if (code === 'Escape') {
      this.onPausePressed?.();
      return;
    }
    if (code === 'Tab') {
      e.preventDefault();
      this.onInventoryPressed?.();
      return;
    }
    if (code === 'KeyF' && !e.repeat) {
      if (this.battery > 0 && !this.downed && !this.dead) {
        this.flashlightOn = !this.flashlightOn;
        this.onToggleFlashlight?.(this.flashlightOn);
      }
      return;
    }
    if (code === 'KeyE' && !e.repeat) {
      this.onInteractPressed?.();
      return;
    }

    this.keys.add(code);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleMouseMove(e: MouseEvent): void {
    if (!document.pointerLockElement || this.dead) return;
    const sens = 0.0021 * this.settings.mouseSensitivity;
    this.yaw -= e.movementX * sens;
    const ySign = this.settings.invertY ? 1 : -1;
    this.pitch += e.movementY * sens * ySign;
    const maxPitch = this.hiding ? 0.45 : Math.PI * 0.46;
    this.pitch = Math.max(-maxPitch, Math.min(maxPitch, this.pitch));
  }

  clearInputs(): void {
    this.keys.clear();
  }

  getPosition(): THREE.Vector3 {
    const t = this.body.translation();
    return new THREE.Vector3(t.x, t.y - 0.9, t.z);
  }

  getEyePosition(): THREE.Vector3 {
    return this.camera.position.clone();
  }

  setPosition(x: number, y: number, z: number): void {
    this.body.setTranslation({ x, y: y + 0.92, z }, true);
    this.body.setNextKinematicTranslation({ x, y: y + 0.92, z });
    this.velocityY = 0;
  }

  enterHidingSpot(spotId: string, x: number, y: number, z: number, exitX: number, exitZ: number): void {
    if (this.hiding) return;
    this.preHidePos.copy(this.getPosition());
    this.hiding = true;
    this.hidingSpotId = spotId;
    this.flashlightOn = false;
    // Face directly outward toward the corridor exit point
    this.yaw = Math.atan2(-(exitX - x), -(exitZ - z));
    this.pitch = 0;
    this.setPosition(x, y, z);
  }

  exitHidingSpot(exitX: number, exitY: number, exitZ: number): void {
    if (!this.hiding) return;
    this.hiding = false;
    this.hidingSpotId = null;
    this.setPosition(exitX, exitY, exitZ);
  }

  getAnimState(): 'idle' | 'walk' | 'run' | 'crouch' | 'swim' | 'downed' {
    if (this.downed || this.dead) return 'downed';
    if (this.swimming) return 'swim';
    if (this.crouching) return 'crouch';
    const moving =
      this.keys.has('KeyW') ||
      this.keys.has('KeyS') ||
      this.keys.has('KeyA') ||
      this.keys.has('KeyD');
    if (!moving) return 'idle';
    return this.sprinting ? 'run' : 'walk';
  }

  step(
    dt: number,
    waterVolumes: WaterVolume[],
    paused: boolean,
    floorKind: 'carpet' | 'wet_tile' | 'metal' | 'water'
  ): PlayerStepResult {
    const clampedDt = Math.min(dt, 0.05);
    const pos = this.getPosition();

    // Battery drain & low-battery flicker
    if (this.flashlightOn && !paused && !this.dead) {
      this.battery = Math.max(0, this.battery - clampedDt * 1.15);
      if (this.battery <= 0) {
        this.flashlightOn = false;
        this.onToggleFlashlight?.(false);
      }
    }

    if (this.flashlightOn) {
      const lowFlicker =
        this.battery < 16 && Math.sin(performance.now() * 0.032) > 0.55 ? 0.25 : 1.0;
      this.flashlight.intensity = 28 * lowFlicker;
    } else {
      this.flashlight.intensity = 0;
    }

    // Check water volume overlap
    let activeWater: WaterVolume | null = null;
    for (const w of waterVolumes) {
      if (pos.x >= w.minX && pos.x <= w.maxX && pos.z >= w.minZ && pos.z <= w.maxZ) {
        activeWater = w;
        break;
      }
    }
    this.swimming = activeWater !== null && pos.y < activeWater.surfaceY - 0.55;
    this.underwater = activeWater !== null && this.camera.position.y < activeWater.surfaceY;

    let movedDist = 0;
    let footstepTriggered = false;
    let noiseLevel = 0;

    if (!paused && !this.dead && !this.downed && !this.hiding && !this.escaped) {
      // Crouch toggle/hold (CTRL or C)
      this.crouching =
        this.keys.has('ControlLeft') ||
        this.keys.has('ControlRight') ||
        this.keys.has('KeyC');

      const forwardInput =
        (this.keys.has('KeyW') ? 1 : 0) - (this.keys.has('KeyS') ? 1 : 0);
      const strafeInput =
        (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0);
      const wantsMove = forwardInput !== 0 || strafeInput !== 0;

      const wantsSprint =
        (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')) &&
        wantsMove &&
        !this.crouching &&
        !this.staminaExhausted;

      if (wantsSprint && this.stamina > 0) {
        this.sprinting = true;
        this.stamina = Math.max(0, this.stamina - clampedDt * 7.5);
        if (this.stamina <= 0.5) {
          this.staminaExhausted = true;
          this.sprinting = false;
        }
      } else {
        this.sprinting = false;
        this.stamina = Math.min(100, this.stamina + clampedDt * (wantsMove ? 15 : 25));
        if (this.staminaExhausted && this.stamina >= 12) {
          this.staminaExhausted = false;
        }
      }

      const speed = this.swimming
        ? 3.1
        : this.crouching
          ? 2.05
          : this.sprinting
            ? 5.65
            : 3.35;

      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      let moveX = (-sinY * forwardInput + cosY * strafeInput);
      let moveZ = (-cosY * forwardInput - sinY * strafeInput);
      const horizLen = Math.hypot(moveX, moveZ);
      if (horizLen > 0.001) {
        moveX = (moveX / horizLen) * speed;
        moveZ = (moveZ / horizLen) * speed;
      }

      // Gravity / Jump / Swim
      if (this.swimming && activeWater) {
        const targetFloat = this.keys.has('Space')
          ? 2.8
          : this.crouching
            ? -2.5
            : Math.max(-0.4, (activeWater.surfaceY - 1.05 - pos.y) * 1.4);
        this.velocityY = THREE.MathUtils.lerp(this.velocityY, targetFloat, clampedDt * 5);
      } else {
        if (this.grounded) {
          this.velocityY = -0.5;
          if (this.keys.has('Space') && !this.crouching) {
            this.velocityY = 6.2;
            this.grounded = false;
            noiseLevel = Math.max(noiseLevel, 0.7);
          }
        } else {
          this.velocityY = Math.max(-22, this.velocityY - 18.0 * clampedDt);
        }
      }

      const desiredTranslation = {
        x: moveX * clampedDt,
        y: this.velocityY * clampedDt,
        z: moveZ * clampedDt,
      };

      this.controller.computeColliderMovement(
        this.collider,
        desiredTranslation,
        RAPIER.QueryFilterFlags.EXCLUDE_SENSORS
      );
      const corrected = this.controller.computedMovement();
      this.grounded = this.controller.computedGrounded();

      const curr = this.body.translation();
      this.body.setNextKinematicTranslation({
        x: curr.x + corrected.x,
        y: curr.y + corrected.y,
        z: curr.z + corrected.z,
      });

      movedDist = Math.hypot(corrected.x, corrected.z);

      // Head bobbing & footstep events
      if (movedDist > 0.003 && (this.grounded || this.swimming)) {
        const bobFreq = this.sprinting ? 11.5 : this.crouching ? 5.5 : 8.2;
        this.bobTimer += clampedDt * bobFreq;
        const stepPhase = Math.floor(this.bobTimer / Math.PI);
        if (stepPhase !== this.lastStepPhase) {
          this.lastStepPhase = stepPhase;
          footstepTriggered = true;
        }
        noiseLevel = this.crouching ? 0.12 : this.sprinting ? 1.0 : 0.48;
      } else {
        this.bobTimer = THREE.MathUtils.lerp(this.bobTimer, Math.round(this.bobTimer / Math.PI) * Math.PI, clampedDt * 8);
      }
    }

    // Update camera eye height and orientation
    const targetEyeH = this.downed
      ? 0.45
      : this.hiding
        ? 1.42
        : this.crouching
          ? 0.96
          : 1.62;
    this.currentEyeHeight = THREE.MathUtils.lerp(this.currentEyeHeight, targetEyeH, clampedDt * 10);

    const updated = this.body.translation();
    const footY = updated.y - 0.9;
    const bobAmp = this.sprinting ? 0.055 : this.crouching ? 0.018 : 0.032;
    const bobOffsetY = movedDist > 0.003 ? Math.sin(this.bobTimer * 2) * bobAmp : 0;
    const bobOffsetX = movedDist > 0.003 ? Math.cos(this.bobTimer) * bobAmp * 0.5 : 0;

    const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
    this.camera.quaternion.setFromEuler(euler);

    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    this.camera.position
      .set(updated.x, footY + this.currentEyeHeight + bobOffsetY, updated.z)
      .addScaledVector(right, bobOffsetX);

    // Position flashlight slightly down-right of eye for realistic handheld shadow parallax
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    this.flashlight.position
      .copy(this.camera.position)
      .addScaledVector(right, 0.18)
      .addScaledVector(up, -0.14)
      .addScaledVector(forward, 0.15);
    this.flashlightTarget.position.copy(this.camera.position).addScaledVector(forward, 8.0);
    this.flashlightTarget.updateMatrixWorld();

    return {
      movedDist,
      footstepTriggered,
      footstepKind: this.swimming || activeWater ? 'water' : floorKind,
      noiseLevel: Math.max(noiseLevel, this.flashlightOn ? 0.25 : 0),
      inWater: activeWater !== null,
      underwater: this.underwater,
    };
  }

  dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    document.removeEventListener('mousemove', this.boundMouseMove);
  }
}
