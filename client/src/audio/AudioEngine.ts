import * as THREE from 'three';
import type { GameSettings, LevelDefinition } from '@backrooms/shared';
import { hasLineOfSight2D } from '@backrooms/shared';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  private droneOsc1: OscillatorNode | null = null;
  private droneOsc2: OscillatorNode | null = null;
  private humGain: GainNode | null = null;
  private tensionGain: GainNode | null = null;
  private tensionOsc: OscillatorNode | null = null;

  private monsterPanner: PannerNode | null = null;
  private monsterFilter: BiquadFilterNode | null = null;
  private dripTimer = 0;
  private heartbeatTimer = 0;
  private settings: GameSettings;
  private unlocked = false;

  constructor(settings: GameSettings) {
    this.settings = settings;
  }

  init(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.masterGain = this.ctx.createGain();
    this.sfxGain = this.ctx.createGain();
    this.ambientGain = this.ctx.createGain();

    this.sfxGain.connect(this.masterGain);
    this.ambientGain.connect(this.masterGain);
    this.masterGain.connect(this.ctx.destination);
    this.applyVolumes();

    // Ambient dark horror drone
    this.droneOsc1 = this.ctx.createOscillator();
    this.droneOsc2 = this.ctx.createOscillator();
    const droneFilter = this.ctx.createBiquadFilter();
    droneFilter.type = 'lowpass';
    droneFilter.frequency.value = 180;
    const droneGain = this.ctx.createGain();
    droneGain.gain.value = 0.14;

    this.droneOsc1.type = 'sawtooth';
    this.droneOsc1.frequency.value = 41.2;
    this.droneOsc2.type = 'triangle';
    this.droneOsc2.frequency.value = 55.0;

    this.droneOsc1.connect(droneFilter);
    this.droneOsc2.connect(droneFilter);
    droneFilter.connect(droneGain);
    droneGain.connect(this.ambientGain);
    this.droneOsc1.start();
    this.droneOsc2.start();

    // 60Hz fluorescent hum
    const humOsc = this.ctx.createOscillator();
    humOsc.type = 'sawtooth';
    humOsc.frequency.value = 120;
    const humFilter = this.ctx.createBiquadFilter();
    humFilter.type = 'bandpass';
    humFilter.frequency.value = 120;
    humFilter.Q.value = 4;
    this.humGain = this.ctx.createGain();
    this.humGain.gain.value = 0.03;
    humOsc.connect(humFilter);
    humFilter.connect(this.humGain);
    this.humGain.connect(this.ambientGain);
    humOsc.start();

    // Dynamic tension synth layer
    this.tensionOsc = this.ctx.createOscillator();
    this.tensionOsc.type = 'sawtooth';
    this.tensionOsc.frequency.value = 73.4;
    const tFilter = this.ctx.createBiquadFilter();
    tFilter.type = 'lowpass';
    tFilter.frequency.value = 260;
    this.tensionGain = this.ctx.createGain();
    this.tensionGain.gain.value = 0;
    this.tensionOsc.connect(tFilter);
    tFilter.connect(this.tensionGain);
    this.tensionGain.connect(this.ambientGain);
    this.tensionOsc.start();

    // 3D Positional panner for monster sounds
    this.monsterFilter = this.ctx.createBiquadFilter();
    this.monsterFilter.type = 'lowpass';
    this.monsterFilter.frequency.value = 2200;

    this.monsterPanner = this.ctx.createPanner();
    this.monsterPanner.panningModel = 'HRTF';
    this.monsterPanner.distanceModel = 'inverse';
    this.monsterPanner.refDistance = 2.5;
    this.monsterPanner.maxDistance = 32;
    this.monsterPanner.rolloffFactor = 1.4;

    this.monsterFilter.connect(this.monsterPanner);
    this.monsterPanner.connect(this.sfxGain);

    this.unlocked = true;
  }

  updateSettings(settings: GameSettings): void {
    this.settings = settings;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.sfxGain || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.setTargetAtTime(this.settings.masterVolume, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.05);
    this.ambientGain.gain.setTargetAtTime(this.settings.ambientVolume, now, 0.05);
  }

  updateSpatial(
    dt: number,
    camera: THREE.Camera,
    monsterPos: THREE.Vector3 | null,
    dangerLevel: number,
    level: LevelDefinition,
    closedDoors: Set<string>,
    underwater: boolean
  ): void {
    if (!this.ctx || !this.unlocked) return;

    const listener = this.ctx.listener;
    const pos = camera.position;
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

    if (listener.positionX) {
      const now = this.ctx.currentTime;
      listener.positionX.setValueAtTime(pos.x, now);
      listener.positionY.setValueAtTime(pos.y, now);
      listener.positionZ.setValueAtTime(pos.z, now);
      listener.forwardX.setValueAtTime(fwd.x, now);
      listener.forwardY.setValueAtTime(fwd.y, now);
      listener.forwardZ.setValueAtTime(fwd.z, now);
      listener.upX.setValueAtTime(up.x, now);
      listener.upY.setValueAtTime(up.y, now);
      listener.upZ.setValueAtTime(up.z, now);
    }

    // Fluorescent light hum proximity
    if (this.humGain) {
      let nearestLightDist = 99;
      for (const l of level.lights) {
        const d = Math.hypot(pos.x - l.x, pos.z - l.z);
        if (d < nearestLightDist) nearestLightDist = d;
      }
      const humLevel = Math.max(0.01, 0.065 * (1 - Math.min(1, nearestLightDist / 12)));
      this.humGain.gain.setTargetAtTime(underwater ? 0.005 : humLevel, this.ctx.currentTime, 0.1);
    }

    // Tension layer + heartbeat
    if (this.tensionGain && this.tensionOsc) {
      this.tensionGain.gain.setTargetAtTime(dangerLevel * 0.14, this.ctx.currentTime, 0.15);
      this.tensionOsc.frequency.setTargetAtTime(70 + dangerLevel * 45, this.ctx.currentTime, 0.2);
    }

    if (dangerLevel > 0.35) {
      this.heartbeatTimer -= dt;
      if (this.heartbeatTimer <= 0) {
        this.playHeartbeat(dangerLevel);
        this.heartbeatTimer = Math.max(0.36, 0.95 - dangerLevel * 0.55);
      }
    }

    // Water dripping ambiance in wet levels
    this.dripTimer -= dt;
    if (this.dripTimer <= 0) {
      if (level.id === 'level01_yellow_maze' || level.id === 'level02_abandoned_pool') {
        this.playWaterDrip();
      }
      this.dripTimer = 3.5 + Math.random() * 5.0;
    }

    // Monster 3D position + wall occlusion lowpass filter
    if (monsterPos && this.monsterPanner && this.monsterFilter) {
      const now = this.ctx.currentTime;
      this.monsterPanner.positionX.setValueAtTime(monsterPos.x, now);
      this.monsterPanner.positionY.setValueAtTime(monsterPos.y + 1.2, now);
      this.monsterPanner.positionZ.setValueAtTime(monsterPos.z, now);

      const hasLOS = hasLineOfSight2D(level, pos.x, pos.z, monsterPos.x, monsterPos.z, closedDoors);
      const cutoff = underwater ? 350 : hasLOS ? 3600 : 620;
      this.monsterFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    }
  }

  playFootstep(kind: 'carpet' | 'wet_tile' | 'metal' | 'water'): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const bufferSize = this.ctx.sampleRate * 0.09;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.32));
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = kind === 'metal' ? 'bandpass' : 'lowpass';
    filter.frequency.value =
      kind === 'carpet' ? 420 : kind === 'wet_tile' ? 1100 : kind === 'water' ? 680 : 1550;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(kind === 'water' ? 0.32 : 0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    noise.start(now);
  }

  playMonsterStep(): void {
    if (!this.ctx || !this.monsterFilter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(88, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.16);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.45, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(g);
    g.connect(this.monsterFilter);
    osc.start(now);
    osc.stop(now + 0.19);
  }

  playMonsterGrowl(intense = false): void {
    if (!this.ctx || !this.monsterFilter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(intense ? 115 : 68, now);
    osc.frequency.linearRampToValueAtTime(intense ? 62 : 48, now + 0.55);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.01, now);
    g.gain.linearRampToValueAtTime(intense ? 0.38 : 0.24, now + 0.08);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

    osc.connect(g);
    g.connect(this.monsterFilter);
    osc.start(now);
    osc.stop(now + 0.62);
  }

  playDoorSound(locked = false): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = locked ? 'square' : 'triangle';
    osc.frequency.setValueAtTime(locked ? 160 : 120, now);
    osc.frequency.linearRampToValueAtTime(locked ? 95 : 210, now + 0.18);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.24);
  }

  playPickupSound(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);

    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);

    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playClick(): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(640, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private playWaterDrip(): void {
    if (!this.ctx || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    const base = 1100 + Math.random() * 500;
    osc.frequency.setValueAtTime(base, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.06);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.05, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
    osc.connect(g);
    g.connect(this.ambientGain);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  private playHeartbeat(intensity: number): void {
    if (!this.ctx || !this.sfxGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(58, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.14);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28 * intensity, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
