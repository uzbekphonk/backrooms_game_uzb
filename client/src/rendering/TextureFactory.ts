import * as THREE from 'three';

export interface PBRTextureSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.DataTexture;
}

function seededRandom(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function valueNoise2D(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;

  const hash = (ix: number, iy: number) => {
    const n = Math.sin(ix * 127.1 + iy * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  };

  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, seed: number, octaves = 4): number {
  let val = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    val += amp * valueNoise2D(x * freq, y * freq, seed + i * 19);
    freq *= 2.02;
    amp *= 0.5;
  }
  return val;
}

function buildNormalAndRoughness(
  height: Float32Array,
  roughness: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number
): { normalMap: THREE.DataTexture; roughnessMap: THREE.DataTexture } {
  const normalData = new Uint8Array(size * size * 4);
  const roughData = new Uint8Array(size * size * 4);

  const idx = (x: number, y: number) => ((y + size) % size) * size + ((x + size) % size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = height[idx(x - 1, y)];
      const hR = height[idx(x + 1, y)];
      const hU = height[idx(x, y - 1)];
      const hD = height[idx(x, y + 1)];

      const dx = (hL - hR) * strength;
      const dy = (hU - hD) * strength;
      const dz = 1.0;
      const len = Math.hypot(dx, dy, dz);

      const i4 = (y * size + x) * 4;
      normalData[i4] = Math.round(((dx / len) * 0.5 + 0.5) * 255);
      normalData[i4 + 1] = Math.round(((dy / len) * 0.5 + 0.5) * 255);
      normalData[i4 + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      normalData[i4 + 3] = 255;

      const rVal = Math.max(0, Math.min(255, Math.round(roughness[y * size + x] * 255)));
      roughData[i4] = rVal;
      roughData[i4 + 1] = rVal;
      roughData[i4 + 2] = rVal;
      roughData[i4 + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeatX, repeatY);
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, size, size, THREE.RGBAFormat);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.needsUpdate = true;

  return { normalMap, roughnessMap };
}

export class TextureFactory {
  private cache = new Map<string, PBRTextureSet>();

  getSet(kind: string, repeatX = 1, repeatY = 1): PBRTextureSet {
    const key = `${kind}:${repeatX}:${repeatY}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const height = new Float32Array(size * size);
    const rough = new Float32Array(size * size);
    const rng = seededRandom(kind.length * 913 + Math.round(repeatX * 17));

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = x / size;
        const v = y / size;
        const i = y * size + x;
        const i4 = i * 4;
        const n = fbm(u * 8, v * 8, 11, 4);
        const fine = fbm(u * 32, v * 32, 37, 2);

        let r = 180;
        let g = 180;
        let b = 180;
        let h = n * 0.5;
        let rg = 0.8;

        if (kind === 'yellow_wallpaper' || kind === 'yellow_stained') {
          const stripe = Math.sin(u * Math.PI * 16) * 0.5 + 0.5;
          const diamond = Math.abs(((u * 12) % 1) - 0.5) + Math.abs(((v * 12) % 1) - 0.5);
          const motif = diamond < 0.35 ? 0.92 : 1.0;
          const dampPatch = kind === 'yellow_stained' ? Math.max(0, fbm(u * 4, v * 4, 93) - 0.42) * 1.4 : 0;
          const bottomGrime = v > 0.72 ? (v - 0.72) * 1.15 : 0;

          r = (196 - stripe * 14 - dampPatch * 65 - bottomGrime * 45) * motif + (fine - 0.5) * 16;
          g = (176 - stripe * 14 - dampPatch * 58 - bottomGrime * 48) * motif + (fine - 0.5) * 14;
          b = (104 - stripe * 10 - dampPatch * 42 - bottomGrime * 32) * motif + (fine - 0.5) * 10;
          h = stripe * 0.25 + fine * 0.35 + (diamond < 0.35 ? 0.2 : 0);
          rg = Math.max(0.32, 0.85 - dampPatch * 0.48);
        } else if (kind === 'wet_carpet') {
          const weave = ((x % 4 < 2 ? 1 : 0) ^ (y % 4 < 2 ? 1 : 0)) ? 0.08 : -0.08;
          const puddle = Math.max(0, fbm(u * 3.5, v * 3.5, 205, 4) - 0.52) * 2.2;
          const wetFactor = Math.min(1, puddle);

          r = 148 * (1 - wetFactor * 0.42) + weave * 50 + (fine - 0.5) * 24;
          g = 128 * (1 - wetFactor * 0.42) + weave * 45 + (fine - 0.5) * 22;
          b = 76 * (1 - wetFactor * 0.38) + weave * 30 + (fine - 0.5) * 16;
          h = fine * 0.65 + weave * 0.35 - wetFactor * 0.25;
          rg = 0.94 - wetFactor * 0.78;
        } else if (kind === 'ceiling_tile') {
          const border = x < 4 || x > size - 4 || y < 4 || y > size - 4 ? 0.72 : 1.0;
          const speck = rng() > 0.92 ? 0.82 : 1.0;
          const stain = Math.max(0, fbm(u * 3, v * 3, 71) - 0.55) * 0.8;
          r = (182 - stain * 70) * border * speck;
          g = (176 - stain * 68) * border * speck;
          b = (146 - stain * 55) * border * speck;
          h = border < 1 ? 0.1 : 0.4 + fine * 0.3;
          rg = 0.88;
        } else if (kind === 'pool_tile_white' || kind === 'pool_tile_teal' || kind === 'pool_tile_wet' || kind === 'pool_bottom') {
          const tx = (x * 8) % size;
          const ty = (y * 8) % size;
          const isGrout = tx < 14 || ty < 14;
          const baseTeal = kind === 'pool_tile_teal' || kind === 'pool_bottom';
          const tileJitter = (valueNoise2D(Math.floor(u * 8), Math.floor(v * 8), 55) - 0.5) * 18;
          if (isGrout) {
            r = 78;
            g = 90;
            b = 92;
            h = 0.1;
            rg = 0.85;
          } else if (baseTeal) {
            r = 56 + tileJitter;
            g = 138 + tileJitter;
            b = 148 + tileJitter;
            h = 0.65 + fine * 0.08;
            rg = kind === 'pool_bottom' ? 0.2 : 0.28;
          } else {
            r = 205 + tileJitter;
            g = 216 + tileJitter;
            b = 218 + tileJitter;
            h = 0.65 + fine * 0.08;
            rg = kind === 'pool_tile_wet' ? 0.16 : 0.26;
          }
        } else if (kind === 'industrial_concrete') {
          const crack = Math.abs(fbm(u * 5, v * 5, 412, 3) - 0.5) < 0.018 ? -0.3 : 0;
          const base = 76 + n * 42 + fine * 18 + crack * 50;
          r = base;
          g = base * 0.99;
          b = base * 0.95;
          h = n * 0.6 + fine * 0.3 + crack;
          rg = 0.88;
        } else if (kind === 'industrial_metal' || kind === 'industrial_grate') {
          const ridge = kind === 'industrial_grate'
            ? (Math.sin((u + v) * Math.PI * 32) > 0.35 || Math.sin((u - v) * Math.PI * 32) > 0.35 ? 0.35 : 0)
            : (y % 64 < 3 ? -0.25 : 0);
          const rust = Math.max(0, fbm(u * 5, v * 5, 811) - 0.56) * 1.4;
          r = 82 + rust * 88 + ridge * 35 + fine * 14;
          g = 86 + rust * 34 + ridge * 35 + fine * 14;
          b = 92 + rust * 12 + ridge * 35 + fine * 14;
          h = 0.45 + ridge + fine * 0.2;
          rg = 0.42 + rust * 0.45;
        } else if (kind === 'office_drywall') {
          r = 166 + (n - 0.5) * 28 + (fine - 0.5) * 10;
          g = 164 + (n - 0.5) * 26 + (fine - 0.5) * 10;
          b = 156 + (n - 0.5) * 24 + (fine - 0.5) * 10;
          h = fine * 0.35 + n * 0.2;
          rg = 0.86;
        } else if (kind === 'office_carpet') {
          const rib = x % 6 < 3 ? 0.06 : -0.06;
          r = 58 + rib * 40 + (fine - 0.5) * 18;
          g = 62 + rib * 40 + (fine - 0.5) * 18;
          b = 72 + rib * 45 + (fine - 0.5) * 18;
          h = fine * 0.5 + rib;
          rg = 0.95;
        } else if (kind === 'office_wood_trim' || kind === 'wood') {
          const grain = Math.sin((v * 24 + fbm(u * 4, v * 12, 33) * 3) * Math.PI) * 0.5 + 0.5;
          r = 84 + grain * 36;
          g = 52 + grain * 24;
          b = 32 + grain * 14;
          h = grain * 0.4 + fine * 0.2;
          rg = 0.52;
        }

        img.data[i4] = Math.max(0, Math.min(255, Math.round(r)));
        img.data[i4 + 1] = Math.max(0, Math.min(255, Math.round(g)));
        img.data[i4 + 2] = Math.max(0, Math.min(255, Math.round(b)));
        img.data[i4 + 3] = 255;
        height[i] = h;
        rough[i] = rg;
      }
    }

    ctx.putImageData(img, 0, 0);
    const map = new THREE.CanvasTexture(canvas);
    map.wrapS = THREE.RepeatWrapping;
    map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(repeatX, repeatY);
    map.colorSpace = THREE.SRGBColorSpace;
    map.needsUpdate = true;

    const { normalMap, roughnessMap } = buildNormalAndRoughness(
      height,
      rough,
      size,
      kind === 'wet_carpet' ? 2.8 : 2.2,
      repeatX,
      repeatY
    );

    const set = { map, normalMap, roughnessMap };
    this.cache.set(key, set);
    return set;
  }

  dispose(): void {
    for (const set of this.cache.values()) {
      set.map.dispose();
      set.normalMap.dispose();
      set.roughnessMap.dispose();
    }
    this.cache.clear();
  }
}
