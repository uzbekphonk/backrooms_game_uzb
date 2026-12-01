import * as THREE from 'three';
import type {
  DoorDefinition,
  FurnitureProp,
  LevelDefinition,
  WaterVolume,
} from '@backrooms/shared';
import { getSolidWallParts } from '@backrooms/shared';
import type { TextureFactory } from './TextureFactory.js';

export interface DoorVisual {
  def: DoorDefinition;
  pivot: THREE.Group;
  currentAngle: number;
  targetAngle: number;
  locked: boolean;
  isOpen: boolean;
}

export interface FlickerLight {
  light: THREE.PointLight;
  emissiveMesh: THREE.Mesh;
  baseIntensity: number;
  flickerRate: number;
  isBroken: boolean;
  isEmergency: boolean;
  phase: number;
}

export interface BuiltLevelScene {
  root: THREE.Group;
  doors: Map<string, DoorVisual>;
  lights: FlickerLight[];
  waterMeshes: THREE.Mesh[];
  waterUniforms: Array<{ uTime: { value: number } }>;
  particles: THREE.Points | null;
  animatedMachinery: THREE.Object3D[];
  dynamicMeshes: Array<{ id: string; mesh: THREE.Object3D; x: number; y: number; z: number }>;
  interactableMeshes: Map<string, THREE.Object3D>;
  dispose: () => void;
}

function createBevelledBoxGeometry(
  w: number,
  h: number,
  d: number,
  bevel = 0.025,
  segments = 2
): THREE.BufferGeometry {
  const hw = Math.max(0.01, w * 0.5 - bevel);
  const hh = Math.max(0.01, h * 0.5 - bevel);
  const shape = new THREE.Shape();
  shape.moveTo(-hw, -hh);
  shape.lineTo(hw, -hh);
  shape.lineTo(hw, hh);
  shape.lineTo(-hw, hh);
  shape.closePath();

  const extrudeDepth = Math.max(0.01, d - bevel * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth: extrudeDepth,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: segments,
  });
  geom.center();
  return geom;
}

export class ArchitectureBuilder {
  private geometriesToDispose: THREE.BufferGeometry[] = [];
  private materialsToDispose: THREE.Material[] = [];

  constructor(private textures: TextureFactory) {}

  private trackGeo<T extends THREE.BufferGeometry>(g: T): T {
    this.geometriesToDispose.push(g);
    return g;
  }

  private trackMat<T extends THREE.Material>(m: T): T {
    this.materialsToDispose.push(m);
    return m;
  }

  private makePBRMaterial(
    kind: string,
    repeatX: number,
    repeatY: number,
    extra: Partial<THREE.MeshStandardMaterialParameters> = {}
  ): THREE.MeshStandardMaterial {
    const tex = this.textures.getSet(kind, repeatX, repeatY);
    return this.trackMat(
      new THREE.MeshStandardMaterial({
        map: tex.map,
        normalMap: tex.normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughnessMap: tex.roughnessMap,
        roughness: 1.0,
        metalness: kind.includes('metal') || kind.includes('grate') ? 0.55 : 0.05,
        ...extra,
      })
    );
  }

  build(
    level: LevelDefinition,
    options: { shadowsEnabled: boolean; particlesEnabled: boolean }
  ): BuiltLevelScene {
    const root = new THREE.Group();
    const doors = new Map<string, DoorVisual>();
    const flickerLights: FlickerLight[] = [];
    const waterMeshes: THREE.Mesh[] = [];
    const waterUniforms: Array<{ uTime: { value: number } }> = [];
    const animatedMachinery: THREE.Object3D[] = [];
    const dynamicMeshes: Array<{ id: string; mesh: THREE.Object3D; x: number; y: number; z: number }> = [];
    const interactableMeshes = new Map<string, THREE.Object3D>();

    // Level-specific architectural trim materials (no brown wood inside pools/factories!)
    const trimKind =
      level.id === 'level02_abandoned_pool'
        ? 'pool_tile_teal'
        : level.id === 'level03_industrial_facility'
          ? 'industrial_metal'
          : 'wood';
    const baseboardMat = this.makePBRMaterial(trimKind, 2, 1, {
      color:
        level.id === 'level02_abandoned_pool'
          ? 0x4b9aa6
          : level.id === 'level03_industrial_facility'
            ? 0x3f4347
            : 0x3b3324,
      roughness: level.id === 'level02_abandoned_pool' ? 0.25 : 0.65,
    });
    const metalMat = this.makePBRMaterial('industrial_metal', 1, 1, {
      color: 0x7b8288,
      metalness: 0.72,
      roughness: 0.38,
    });
    const darkMetalMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x2a2d30, metalness: 0.78, roughness: 0.42 })
    );

    // 1. Rooms: Floors & Ceilings
    for (const room of level.rooms) {
      const rw = room.maxX - room.minX;
      const rd = room.maxZ - room.minZ;
      const cx = (room.minX + room.maxX) * 0.5;
      const cz = (room.minZ + room.maxZ) * 0.5;

      const overlappingWater = level.waterVolumes.find(
        (w) => w.minX < room.maxX && w.maxX > room.minX && w.minZ < room.maxZ && w.maxZ > room.minZ
      );

      const floorMat = this.makePBRMaterial(room.floorMaterial, Math.max(1, rw / 3), Math.max(1, rd / 3));

      if (!overlappingWater) {
        const floorGeo = this.trackGeo(new THREE.PlaneGeometry(rw, rd));
        const floorMesh = new THREE.Mesh(floorGeo, floorMat);
        floorMesh.rotation.x = -Math.PI / 2;
        floorMesh.position.set(cx, 0, cz);
        floorMesh.receiveShadow = options.shadowsEnabled;
        root.add(floorMesh);
      } else {
        this.buildPoolFloorAndBasin(root, room, overlappingWater, floorMat, options.shadowsEnabled);
      }

      // Acoustic / industrial ceiling
      const ceilMat = this.makePBRMaterial(
        'ceiling_tile',
        Math.max(1, rw / 2.4),
        Math.max(1, rd / 2.4),
        { color: level.ceilingColor }
      );
      const ceilGeo = this.trackGeo(new THREE.PlaneGeometry(rw, rd));
      const ceilMesh = new THREE.Mesh(ceilGeo, ceilMat);
      ceilMesh.rotation.x = Math.PI / 2;
      ceilMesh.position.set(cx, room.ceilingHeight, cz);
      root.add(ceilMesh);
    }

    // 2. Walls with bevelled edges, baseboards, crown moldings, and doorway frames
    for (const wall of level.walls) {
      const parts = getSolidWallParts(wall);
      for (const part of parts) {
        const dx = part.x2 - part.x1;
        const dz = part.z2 - part.z1;
        const len = Math.hypot(dx, dz);
        if (len < 0.08) continue;

        const cx = (part.x1 + part.x2) * 0.5;
        const cz = (part.z1 + part.z2) * 0.5;
        const angle = -Math.atan2(dz, dx);

        const wallGroup = new THREE.Group();
        wallGroup.position.set(cx, 0, cz);
        wallGroup.rotation.y = angle;

        const wallMat = this.makePBRMaterial(wall.material, Math.max(1, len / 3.2), 1);
        const wallGeo = this.trackGeo(
          createBevelledBoxGeometry(len, wall.height, wall.thickness, 0.022, 2)
        );
        const wallMesh = new THREE.Mesh(wallGeo, wallMat);
        wallMesh.position.y = wall.height * 0.5;
        wallMesh.castShadow = options.shadowsEnabled;
        wallMesh.receiveShadow = options.shadowsEnabled;
        wallGroup.add(wallMesh);

        // Moulded Baseboard trim
        const baseGeo = this.trackGeo(
          createBevelledBoxGeometry(len + 0.01, 0.14, wall.thickness + 0.045, 0.012, 1)
        );
        const baseMesh = new THREE.Mesh(baseGeo, baseboardMat);
        baseMesh.position.y = 0.07;
        baseMesh.receiveShadow = options.shadowsEnabled;
        wallGroup.add(baseMesh);

        // Crown Molding trim
        const crownGeo = this.trackGeo(
          createBevelledBoxGeometry(len + 0.01, 0.1, wall.thickness + 0.04, 0.012, 1)
        );
        const crownMesh = new THREE.Mesh(crownGeo, baseboardMat);
        crownMesh.position.y = wall.height - 0.05;
        wallGroup.add(crownMesh);

        root.add(wallGroup);
      }

      // Doorway lintel & detailed recessed door frame
      if (wall.hasDoorway) {
        const dx = wall.x2 - wall.x1;
        const dz = wall.z2 - wall.z1;
        const centerT = wall.doorCenterT ?? 0.5;
        const doorW = wall.doorWidth ?? 2.0;
        const doorH = wall.doorHeight ?? 2.55;
        const lintelH = wall.height - doorH;
        const cx = wall.x1 + dx * centerT;
        const cz = wall.z1 + dz * centerT;
        const angle = -Math.atan2(dz, dx);

        const frameGroup = new THREE.Group();
        frameGroup.position.set(cx, 0, cz);
        frameGroup.rotation.y = angle;

        if (lintelH > 0.08) {
          const lintelMat = this.makePBRMaterial(wall.material, 1, 0.35);
          const lintelGeo = this.trackGeo(
            createBevelledBoxGeometry(doorW + 0.06, lintelH, wall.thickness, 0.018, 1)
          );
          const lintel = new THREE.Mesh(lintelGeo, lintelMat);
          lintel.position.y = doorH + lintelH * 0.5;
          lintel.castShadow = options.shadowsEnabled;
          lintel.receiveShadow = options.shadowsEnabled;
          frameGroup.add(lintel);
        }

        // Architectural door jambs + header frame (unless hidden wall panel)
        if (!wall.isHiddenPassage) {
          const jambGeo = this.trackGeo(
            createBevelledBoxGeometry(0.11, doorH, wall.thickness + 0.07, 0.015, 2)
          );
          const leftJamb = new THREE.Mesh(jambGeo, darkMetalMat);
          leftJamb.position.set(-doorW * 0.5, doorH * 0.5, 0);
          const rightJamb = new THREE.Mesh(jambGeo, darkMetalMat);
          rightJamb.position.set(doorW * 0.5, doorH * 0.5, 0);

          const headerGeo = this.trackGeo(
            createBevelledBoxGeometry(doorW + 0.22, 0.11, wall.thickness + 0.08, 0.015, 2)
          );
          const header = new THREE.Mesh(headerGeo, darkMetalMat);
          header.position.set(0, doorH, 0);

          frameGroup.add(leftJamb, rightJamb, header);
        }

        root.add(frameGroup);
      }
    }

    // 3. Interactive Hinged Doors
    for (const doorDef of level.doors) {
      const doorVisual = this.buildDoor(doorDef, metalMat, baseboardMat, options.shadowsEnabled);
      root.add(doorVisual.pivot);
      doors.set(doorDef.id, doorVisual);
    }

    // 4. Detailed Bevelled Furniture & Machinery
    for (const prop of level.furniture) {
      const obj = this.buildFurnitureProp(prop, metalMat, darkMetalMat, baseboardMat, options.shadowsEnabled);
      obj.position.set(prop.x, prop.y, prop.z);
      obj.rotation.y = prop.rotationY;
      if (prop.scale) obj.scale.setScalar(prop.scale);
      root.add(obj);

      if (prop.physicsDynamic) {
        dynamicMeshes.push({ id: prop.id, mesh: obj, x: prop.x, y: prop.y, z: prop.z });
      }
      if (prop.kind === 'generator') {
        const rotor = obj.getObjectByName('rotor');
        if (rotor) animatedMachinery.push(rotor);
      }
    }

    // 5. Realistic Animated Water Volumes + Underwater Glow
    for (const water of level.waterVolumes) {
      const { mesh, uniform } = this.buildWaterSurface(water);
      root.add(mesh);
      waterMeshes.push(mesh);
      waterUniforms.push(uniform);

      const uwLight = new THREE.PointLight(
        0x36e6ff,
        8,
        14,
        1.6
      );
      uwLight.position.set(
        (water.minX + water.maxX) * 0.5,
        water.bottomY + 0.6,
        (water.minZ + water.maxZ) * 0.5
      );
      root.add(uwLight);
    }

    // 5b. Level-Specific Ceiling Architecture & Environmental Signatures
    if (level.id === 'level02_abandoned_pool') {
      // Vaulted pool ceiling ribs across the main pool hall
      const ribMat = this.makePBRMaterial('pool_tile_white', 2, 1);
      for (let z = -20; z <= 6; z += 6.5) {
        const beamGeo = this.trackGeo(createBevelledBoxGeometry(21.5, 0.38, 0.55, 0.04, 2));
        const beam = new THREE.Mesh(beamGeo, ribMat);
        beam.position.set(1, 3.92, z);
        root.add(beam);
      }
    } else if (level.id === 'level03_industrial_facility') {
      // Exposed steel I-beam trusses + rising steam hazard plume
      for (let z = -20; z <= 20; z += 8) {
        const trussGeo = this.trackGeo(createBevelledBoxGeometry(47, 0.32, 0.28, 0.02, 1));
        const truss = new THREE.Mesh(trussGeo, darkMetalMat);
        truss.position.set(0, 3.45, z);
        root.add(truss);
      }
      for (const haz of level.hazards) {
        if (haz.kind === 'steam') {
          const steamCount = 160;
          const sPos = new Float32Array(steamCount * 3);
          for (let i = 0; i < steamCount; i++) {
            sPos[i * 3] = haz.minX + Math.random() * (haz.maxX - haz.minX);
            sPos[i * 3 + 1] = 0.2 + Math.random() * 2.6;
            sPos[i * 3 + 2] = haz.minZ + Math.random() * (haz.maxZ - haz.minZ);
          }
          const sGeo = this.trackGeo(new THREE.BufferGeometry());
          sGeo.setAttribute('position', new THREE.BufferAttribute(sPos, 3));
          const sMat = this.trackMat(
            new THREE.PointsMaterial({
              color: 0xe6eef2,
              size: 0.26,
              transparent: true,
              opacity: 0.38,
              depthWrite: false,
            })
          );
          root.add(new THREE.Points(sGeo, sMat));
        }
      }
    } else if (level.id === 'level04_forgotten_office') {
      // Server room blinking LED strips & overhead air ducts
      const ductGeo = this.trackGeo(createBevelledBoxGeometry(0.55, 0.34, 44, 0.02, 1));
      const duct = new THREE.Mesh(ductGeo, metalMat);
      duct.position.set(0, 3.12, 0);
      root.add(duct);

      const ledMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x38ff8c, emissive: 0x26e878, emissiveIntensity: 1.8 })
      );
      for (let z = -18; z <= -6; z += 3) {
        const strip = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.06, 0.9, 0.55)), ledMat);
        strip.position.set(22.4, 1.2, z);
        root.add(strip);
      }
    }

    // 6. Recessed Fluorescent Fixtures & Dynamic Flicker Lights (using InstancedMesh for housings!)
    const housingGeo = this.trackGeo(createBevelledBoxGeometry(1.36, 0.07, 0.42, 0.012, 1));
    const housingMat = this.trackMat(
      new THREE.MeshStandardMaterial({ color: 0x353736, metalness: 0.6, roughness: 0.4 })
    );
    const housingInstanced = new THREE.InstancedMesh(housingGeo, housingMat, level.lights.length);
    const dummy = new THREE.Object3D();

    level.lights.forEach((lDef, idx) => {
      dummy.position.set(lDef.x, lDef.y + 0.07, lDef.z);
      dummy.rotation.set(0, idx % 2 === 0 ? 0 : Math.PI / 2, 0);
      dummy.updateMatrix();
      housingInstanced.setMatrixAt(idx, dummy.matrix);

      const tubeGeo = this.trackGeo(new THREE.BoxGeometry(1.24, 0.03, 0.3));
      const tubeMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: lDef.color,
          emissive: lDef.color,
          emissiveIntensity: lDef.isBroken ? 0.15 : 1.8,
        })
      );
      const tubeMesh = new THREE.Mesh(tubeGeo, tubeMat);
      tubeMesh.position.set(lDef.x, lDef.y + 0.03, lDef.z);
      tubeMesh.rotation.y = idx % 2 === 0 ? 0 : Math.PI / 2;
      root.add(tubeMesh);

      const pointLight = new THREE.PointLight(
        lDef.color,
        lDef.isBroken ? lDef.intensity * 0.2 : lDef.intensity,
        lDef.distance,
        1.75
      );
      pointLight.position.set(lDef.x, lDef.y - 0.15, lDef.z);
      // Enable shadows selectively on primary/emergency lights for 60 FPS performance
      pointLight.castShadow = options.shadowsEnabled && (idx % 3 === 0 || !!lDef.isEmergency);
      if (pointLight.castShadow) {
        pointLight.shadow.mapSize.set(512, 512);
        pointLight.shadow.bias = -0.002;
      }
      root.add(pointLight);

      flickerLights.push({
        light: pointLight,
        emissiveMesh: tubeMesh,
        baseIntensity: lDef.intensity,
        flickerRate: lDef.flickerRate,
        isBroken: !!lDef.isBroken,
        isEmergency: !!lDef.isEmergency,
        phase: idx * 1.73,
      });
    });
    housingInstanced.instanceMatrix.needsUpdate = true;
    root.add(housingInstanced);

    // 7. Collectibles & Puzzle Terminals
    for (const item of level.items) {
      const mesh = this.buildItemMesh(item.itemType);
      mesh.position.set(item.x, item.y, item.z);
      mesh.userData = { interactKind: 'item', id: item.id };
      root.add(mesh);
      interactableMeshes.set(item.id, mesh);
    }

    for (const puzzle of level.puzzles) {
      const mesh = this.buildPuzzleMesh(puzzle);
      mesh.position.set(puzzle.x, puzzle.y, puzzle.z);
      mesh.userData = { interactKind: 'puzzle', id: puzzle.id };
      root.add(mesh);
      interactableMeshes.set(puzzle.id, mesh);

      if (puzzle.secondaryX !== undefined && puzzle.secondaryZ !== undefined) {
        const secMesh = this.buildPuzzleMesh(puzzle);
        secMesh.position.set(puzzle.secondaryX, puzzle.secondaryY ?? puzzle.y, puzzle.secondaryZ);
        secMesh.userData = { interactKind: 'puzzle_secondary', id: puzzle.id };
        root.add(secMesh);
        interactableMeshes.set(`${puzzle.id}_secondary`, secMesh);
      }
    }

    // 8. Atmospheric Floating Dust / Spore Particles
    let particles: THREE.Points | null = null;
    if (options.particlesEnabled) {
      const count = 650;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (Math.random() - 0.5) * 48;
        positions[i * 3 + 1] = 0.25 + Math.random() * 2.9;
        positions[i * 3 + 2] = (Math.random() - 0.5) * 48;
      }
      const pGeo = this.trackGeo(new THREE.BufferGeometry());
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const pMat = this.trackMat(
        new THREE.PointsMaterial({
          color: 0xe6d9a8,
          size: 0.045,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      particles = new THREE.Points(pGeo, pMat);
      root.add(particles);
    }

    return {
      root,
      doors,
      lights: flickerLights,
      waterMeshes,
      waterUniforms,
      particles,
      animatedMachinery,
      dynamicMeshes,
      interactableMeshes,
      dispose: () => {
        this.geometriesToDispose.forEach((g) => g.dispose());
        this.materialsToDispose.forEach((m) => m.dispose());
        this.geometriesToDispose = [];
        this.materialsToDispose = [];
      },
    };
  }

  private buildPoolFloorAndBasin(
    root: THREE.Group,
    room: LevelDefinition['rooms'][number],
    w: WaterVolume,
    deckMat: THREE.MeshStandardMaterial,
    shadows: boolean
  ): void {
    const basinMat = this.makePBRMaterial('pool_bottom', 4, 4);
    const wcx = (w.minX + w.maxX) * 0.5;
    const wcz = (w.minZ + w.maxZ) * 0.5;
    const wsx = w.maxX - w.minX;
    const wsz = w.maxZ - w.minZ;

    // Pool bottom
    const botGeo = this.trackGeo(new THREE.PlaneGeometry(wsx, wsz));
    const botMesh = new THREE.Mesh(botGeo, basinMat);
    botMesh.rotation.x = -Math.PI / 2;
    botMesh.position.set(wcx, w.bottomY, wcz);
    botMesh.receiveShadow = shadows;
    root.add(botMesh);

    // Pool walls
    const wallH = Math.abs(w.bottomY);
    const wallY = w.bottomY * 0.5;
    const wallSpecs: Array<[number, number, number, number, number]> = [
      [w.minX, wallY, wcz, wsz, Math.PI / 2],
      [w.maxX, wallY, wcz, wsz, -Math.PI / 2],
      [wcx, wallY, w.minZ, wsx, 0],
      [wcx, wallY, w.maxZ, wsx, Math.PI],
    ];
    for (const [px, py, pz, len, rotY] of wallSpecs) {
      const g = this.trackGeo(new THREE.PlaneGeometry(len, wallH));
      const m = new THREE.Mesh(g, basinMat);
      m.position.set(px, py, pz);
      m.rotation.y = rotY;
      root.add(m);
    }

    // Surrounding tiled deck strips
    const deckStrips: Array<[number, number, number, number]> = [];
    if (w.minX > room.minX) {
      deckStrips.push([(room.minX + w.minX) * 0.5, (room.minZ + room.maxZ) * 0.5, w.minX - room.minX, room.maxZ - room.minZ]);
    }
    if (room.maxX > w.maxX) {
      deckStrips.push([(w.maxX + room.maxX) * 0.5, (room.minZ + room.maxZ) * 0.5, room.maxX - w.maxX, room.maxZ - room.minZ]);
    }
    if (w.minZ > room.minZ) {
      deckStrips.push([wcx, (room.minZ + w.minZ) * 0.5, wsx, w.minZ - room.minZ]);
    }
    if (room.maxZ > w.maxZ) {
      deckStrips.push([wcx, (w.maxZ + room.maxZ) * 0.5, wsx, room.maxZ - w.maxZ]);
    }
    for (const [dx, dz, sx, sz] of deckStrips) {
      const g = this.trackGeo(new THREE.PlaneGeometry(sx, sz));
      const m = new THREE.Mesh(g, deckMat);
      m.rotation.x = -Math.PI / 2;
      m.position.set(dx, 0, dz);
      m.receiveShadow = shadows;
      root.add(m);
    }
  }

  private buildWaterSurface(water: WaterVolume): {
    mesh: THREE.Mesh;
    uniform: { uTime: { value: number } };
  } {
    const sx = water.maxX - water.minX;
    const sz = water.maxZ - water.minZ;
    const cx = (water.minX + water.maxX) * 0.5;
    const cz = (water.minZ + water.maxZ) * 0.5;

    const uTime = { value: 0 };
    const mat = this.trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        side: THREE.DoubleSide,
        uniforms: {
          uTime,
          uDeepColor: { value: new THREE.Color(0x0c3f4a) },
          uShallowColor: { value: new THREE.Color(0x28909e) },
        },
        vertexShader: /* glsl */ `
          uniform float uTime;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            vUv = uv;
            vec3 pos = position;
            float wave = sin(pos.x * 2.4 + uTime * 2.1) * 0.035 + cos(pos.y * 2.8 + uTime * 1.7) * 0.03;
            pos.z += wave;
            vWave = wave;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uDeepColor;
          uniform vec3 uShallowColor;
          varying vec2 vUv;
          varying float vWave;
          void main() {
            float caustic = sin(vUv.x * 38.0 + uTime * 2.2) * cos(vUv.y * 38.0 - uTime * 1.9);
            float highlight = smoothstep(0.55, 0.98, caustic + vWave * 6.0);
            vec3 col = mix(uDeepColor, uShallowColor, 0.45 + vWave * 4.0) + vec3(0.18, 0.32, 0.35) * highlight;
            gl_FragColor = vec4(col, 0.72);
          }
        `,
      })
    );

    const geo = this.trackGeo(new THREE.PlaneGeometry(sx, sz, 32, 32));
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(cx, water.surfaceY, cz);
    return { mesh, uniform: { uTime } };
  }

  private buildDoor(
    def: DoorDefinition,
    metalMat: THREE.MeshStandardMaterial,
    woodMat: THREE.MeshStandardMaterial,
    shadows: boolean
  ): DoorVisual {
    const pivot = new THREE.Group();
    // Place pivot at hinge edge (-width/2 in local X)
    const cos = Math.cos(def.rotationY);
    const sin = Math.sin(def.rotationY);
    const hingeOffsetX = (-def.width * 0.5) * cos;
    const hingeOffsetZ = (def.width * 0.5) * sin;
    pivot.position.set(def.x + hingeOffsetX, def.y, def.z + hingeOffsetZ);
    pivot.rotation.y = def.rotationY;

    const panelMat = def.isHiddenPassageDoor
      ? this.makePBRMaterial('yellow_stained', 0.6, 1)
      : def.isExitDoor
        ? metalMat
        : woodMat;

    const leafGeo = this.trackGeo(
      createBevelledBoxGeometry(def.width - 0.04, def.height - 0.04, 0.09, 0.015, 2)
    );
    const leaf = new THREE.Mesh(leafGeo, panelMat);
    leaf.position.set(def.width * 0.5, def.height * 0.5, 0);
    leaf.castShadow = shadows;
    leaf.receiveShadow = shadows;
    leaf.userData = { interactKind: 'door', id: def.id };
    pivot.add(leaf);

    if (!def.isHiddenPassageDoor) {
      // Recessed decorative inset & metallic lever handle
      const handleMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: def.isExitDoor ? 0xd8a848 : 0xc0c4c8,
          metalness: 0.85,
          roughness: 0.25,
        })
      );
      const handleGeo = this.trackGeo(createBevelledBoxGeometry(0.16, 0.04, 0.16, 0.008, 1));
      const handle = new THREE.Mesh(handleGeo, handleMat);
      handle.position.set(def.width - 0.22, 1.05, 0);
      pivot.add(handle);

      if (def.isExitDoor) {
        const barGeo = this.trackGeo(createBevelledBoxGeometry(def.width * 0.72, 0.08, 0.14, 0.01, 1));
        const bar = new THREE.Mesh(barGeo, handleMat);
        bar.position.set(def.width * 0.5, 1.08, 0);
        pivot.add(bar);
      }
    }

    return {
      def,
      pivot,
      currentAngle: def.rotationY,
      targetAngle: def.rotationY,
      locked: def.locked,
      isOpen: false,
    };
  }

  private buildFurnitureProp(
    prop: FurnitureProp,
    metalMat: THREE.MeshStandardMaterial,
    darkMetalMat: THREE.MeshStandardMaterial,
    woodMat: THREE.MeshStandardMaterial,
    shadows: boolean
  ): THREE.Group {
    const g = new THREE.Group();

    if (prop.kind === 'pillar') {
      const shaftGeo = this.trackGeo(createBevelledBoxGeometry(0.86, 3.4, 0.86, 0.06, 2));
      const shaftMat = this.makePBRMaterial('yellow_stained', 0.5, 1);
      const shaft = new THREE.Mesh(shaftGeo, shaftMat);
      shaft.position.y = 1.7;
      shaft.castShadow = shadows;
      shaft.receiveShadow = shadows;
      const plinthGeo = this.trackGeo(createBevelledBoxGeometry(0.98, 0.18, 0.98, 0.02, 2));
      const plinth = new THREE.Mesh(plinthGeo, woodMat);
      plinth.position.y = 0.09;
      g.add(shaft, plinth);
    } else if (prop.kind === 'desk') {
      const topGeo = this.trackGeo(createBevelledBoxGeometry(1.6, 0.07, 0.82, 0.018, 2));
      const top = new THREE.Mesh(topGeo, woodMat);
      top.position.y = 0.78;
      top.castShadow = shadows;
      top.receiveShadow = shadows;
      g.add(top);
      const legGeo = this.trackGeo(createBevelledBoxGeometry(0.07, 0.76, 0.07, 0.01, 1));
      for (const [lx, lz] of [[-0.72, -0.34], [0.72, -0.34], [-0.72, 0.34], [0.72, 0.34]]) {
        const leg = new THREE.Mesh(legGeo, darkMetalMat);
        leg.position.set(lx, 0.38, lz);
        g.add(leg);
      }
    } else if (prop.kind === 'chair') {
      const seatGeo = this.trackGeo(createBevelledBoxGeometry(0.48, 0.06, 0.48, 0.015, 2));
      const seat = new THREE.Mesh(seatGeo, darkMetalMat);
      seat.position.y = 0.46;
      const backGeo = this.trackGeo(createBevelledBoxGeometry(0.46, 0.48, 0.06, 0.015, 2));
      const back = new THREE.Mesh(backGeo, darkMetalMat);
      back.position.set(0, 0.74, -0.21);
      const stemGeo = this.trackGeo(new THREE.CylinderGeometry(0.04, 0.04, 0.42, 10));
      const stem = new THREE.Mesh(stemGeo, metalMat);
      stem.position.y = 0.22;
      g.add(seat, back, stem);
    } else if (prop.kind === 'locker') {
      // Hollow steel locker with slatted eye-level peep vents so hiding players see outside!
      const sideGeo = this.trackGeo(createBevelledBoxGeometry(0.05, 2.08, 0.74, 0.01, 1));
      const leftWall = new THREE.Mesh(sideGeo, metalMat);
      leftWall.position.set(-0.4, 1.04, 0);
      const rightWall = new THREE.Mesh(sideGeo, metalMat);
      rightWall.position.set(0.4, 1.04, 0);

      const backGeo = this.trackGeo(createBevelledBoxGeometry(0.84, 2.08, 0.05, 0.01, 1));
      const backWall = new THREE.Mesh(backGeo, metalMat);
      backWall.position.set(0, 1.04, -0.35);

      const capGeo = this.trackGeo(createBevelledBoxGeometry(0.84, 0.05, 0.74, 0.01, 1));
      const roof = new THREE.Mesh(capGeo, metalMat);
      roof.position.set(0, 2.06, 0);
      const floor = new THREE.Mesh(capGeo, darkMetalMat);
      floor.position.set(0, 0.025, 0);

      // Front slatted door (solid bottom & top with horizontal peek slits at eye level y=1.3..1.65)
      const lowerDoor = new THREE.Mesh(
        this.trackGeo(createBevelledBoxGeometry(0.76, 1.28, 0.04, 0.008, 1)),
        darkMetalMat
      );
      lowerDoor.position.set(0, 0.66, 0.36);

      const upperDoor = new THREE.Mesh(
        this.trackGeo(createBevelledBoxGeometry(0.76, 0.36, 0.04, 0.008, 1)),
        darkMetalMat
      );
      upperDoor.position.set(0, 1.88, 0.36);

      const slatGeo = this.trackGeo(new THREE.BoxGeometry(0.76, 0.045, 0.035));
      const slatMid = new THREE.Mesh(slatGeo, darkMetalMat);
      slatMid.position.set(0, 1.48, 0.36);
      const slatTop = new THREE.Mesh(slatGeo, darkMetalMat);
      slatTop.position.set(0, 1.62, 0.36);

      const doorParts = [leftWall, rightWall, backWall, roof, floor, lowerDoor, upperDoor, slatMid, slatTop];
      for (const part of doorParts) {
        part.castShadow = shadows;
        part.receiveShadow = shadows;
        if (prop.hidingSpotId) {
          part.userData = { interactKind: 'hiding', id: prop.hidingSpotId };
        }
      }
      g.add(...doorParts);
    } else if (prop.kind === 'cabinet' || prop.kind === 'shelf') {
      const w = prop.kind === 'shelf' ? 1.8 : 0.9;
      const d = prop.kind === 'shelf' ? 0.56 : 0.68;
      const frameGeo = this.trackGeo(createBevelledBoxGeometry(w, 2.05, d, 0.02, 2));
      const frame = new THREE.Mesh(frameGeo, darkMetalMat);
      frame.position.y = 1.025;
      frame.castShadow = shadows;
      g.add(frame);
    } else if (prop.kind === 'crate') {
      const crateGeo = this.trackGeo(createBevelledBoxGeometry(0.84, 0.84, 0.84, 0.03, 2));
      const crate = new THREE.Mesh(crateGeo, woodMat);
      crate.position.y = 0.42;
      crate.castShadow = shadows;
      crate.receiveShadow = shadows;
      g.add(crate);
    } else if (prop.kind === 'generator') {
      const baseGeo = this.trackGeo(createBevelledBoxGeometry(1.9, 1.4, 1.15, 0.04, 2));
      const genMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3f4e45, metalness: 0.65, roughness: 0.45 })
      );
      const base = new THREE.Mesh(baseGeo, genMat);
      base.position.y = 0.72;
      base.castShadow = shadows;
      const rotorGeo = this.trackGeo(new THREE.CylinderGeometry(0.32, 0.32, 0.25, 16));
      const rotor = new THREE.Mesh(rotorGeo, metalMat);
      rotor.name = 'rotor';
      rotor.rotation.z = Math.PI / 2;
      rotor.position.set(1.0, 0.8, 0);
      const pipeGeo = this.trackGeo(new THREE.CylinderGeometry(0.08, 0.08, 1.4, 12));
      const pipe = new THREE.Mesh(pipeGeo, darkMetalMat);
      pipe.position.set(-0.5, 1.8, 0);
      g.add(base, rotor, pipe);
    } else if (prop.kind === 'crt_terminal') {
      const caseGeo = this.trackGeo(createBevelledBoxGeometry(0.54, 0.48, 0.46, 0.02, 2));
      const pc = new THREE.Mesh(caseGeo, darkMetalMat);
      pc.position.y = 0.24;
      const screenMat = this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x164a2e,
          emissive: 0x26b864,
          emissiveIntensity: 0.9,
        })
      );
      const scrGeo = this.trackGeo(new THREE.PlaneGeometry(0.4, 0.3));
      const scr = new THREE.Mesh(scrGeo, screenMat);
      scr.position.set(0, 0.26, 0.235);
      g.add(pc, scr);
    } else if (prop.kind === 'bench') {
      const seatGeo = this.trackGeo(createBevelledBoxGeometry(1.8, 0.08, 0.48, 0.018, 2));
      const seat = new THREE.Mesh(seatGeo, woodMat);
      seat.position.y = 0.45;
      const legGeo = this.trackGeo(createBevelledBoxGeometry(0.1, 0.44, 0.42, 0.01, 1));
      const l1 = new THREE.Mesh(legGeo, darkMetalMat);
      l1.position.set(-0.7, 0.22, 0);
      const l2 = new THREE.Mesh(legGeo, darkMetalMat);
      l2.position.set(0.7, 0.22, 0);
      g.add(seat, l1, l2);
    } else if (prop.kind === 'pool_ladder') {
      const railGeo = this.trackGeo(new THREE.CylinderGeometry(0.03, 0.03, 2.2, 10));
      const r1 = new THREE.Mesh(railGeo, metalMat);
      r1.position.set(-0.28, -0.3, 0);
      const r2 = new THREE.Mesh(railGeo, metalMat);
      r2.position.set(0.28, -0.3, 0);
      g.add(r1, r2);
      for (let i = 0; i < 4; i++) {
        const rungGeo = this.trackGeo(new THREE.CylinderGeometry(0.025, 0.025, 0.56, 8));
        const rung = new THREE.Mesh(rungGeo, metalMat);
        rung.rotation.z = Math.PI / 2;
        rung.position.set(0, -1.1 + i * 0.42, 0);
        g.add(rung);
      }
    } else if (prop.kind === 'fuse_box') {
      const boxGeo = this.trackGeo(createBevelledBoxGeometry(0.7, 0.9, 0.24, 0.02, 2));
      const box = new THREE.Mesh(boxGeo, darkMetalMat);
      const ledMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xdd3333, emissive: 0xdd3333, emissiveIntensity: 1.5 })
      );
      const led = new THREE.Mesh(this.trackGeo(new THREE.SphereGeometry(0.04, 10, 10)), ledMat);
      led.position.set(0.2, 0.25, 0.13);
      g.add(box, led);
    } else if (prop.kind === 'valve_wheel') {
      const rimGeo = this.trackGeo(new THREE.TorusGeometry(0.22, 0.035, 10, 20));
      const redMat = this.trackMat(
        new THREE.MeshStandardMaterial({ color: 0xa62626, metalness: 0.45, roughness: 0.4 })
      );
      const rim = new THREE.Mesh(rimGeo, redMat);
      g.add(rim);
    } else if (prop.kind === 'pipe_rack') {
      for (let i = 0; i < 3; i++) {
        const pGeo = this.trackGeo(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 12));
        const p = new THREE.Mesh(pGeo, metalMat);
        p.rotation.z = Math.PI / 2;
        p.position.set(0, 2.5 + i * 0.26, 0);
        g.add(p);
      }
    }

    return g;
  }

  private buildItemMesh(itemType: string): THREE.Group {
    const g = new THREE.Group();
    const glowColor =
      itemType === 'key'
        ? 0xe0b84c
        : itemType === 'battery'
          ? 0x4cc9f0
          : itemType === 'cable'
            ? 0xf77f00
            : itemType === 'medkit'
              ? 0xe63946
              : itemType === 'access_card'
                ? 0x52b788
                : 0xf4f1de;

    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: glowColor,
        emissive: glowColor,
        emissiveIntensity: 0.45,
        roughness: 0.35,
        metalness: itemType === 'key' || itemType === 'battery' ? 0.65 : 0.15,
      })
    );

    if (itemType === 'key') {
      const ring = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.06, 0.015, 8, 16)), mat);
      const shaft = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.18, 0.02, 0.025)), mat);
      shaft.position.x = 0.12;
      g.add(ring, shaft);
    } else if (itemType === 'battery') {
      const cyl = new THREE.Mesh(this.trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.16, 12)), mat);
      g.add(cyl);
    } else if (itemType === 'medkit') {
      const box = new THREE.Mesh(this.trackGeo(createBevelledBoxGeometry(0.32, 0.14, 0.24, 0.015, 2)), mat);
      g.add(box);
    } else if (itemType === 'cable') {
      const coil = new THREE.Mesh(this.trackGeo(new THREE.TorusGeometry(0.14, 0.035, 10, 20)), mat);
      coil.rotation.x = Math.PI / 2;
      g.add(coil);
    } else if (itemType === 'access_card') {
      const card = new THREE.Mesh(this.trackGeo(createBevelledBoxGeometry(0.18, 0.015, 0.11, 0.004, 1)), mat);
      g.add(card);
    } else {
      const doc = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.24, 0.02, 0.32)), mat);
      g.add(doc);
    }

    return g;
  }

  private buildPuzzleMesh(puzzle: LevelDefinition['puzzles'][number]): THREE.Group {
    const g = new THREE.Group();
    const color =
      puzzle.type === 'password_lock'
        ? 0x38b000
        : puzzle.type === 'electrical_circuit'
          ? 0xff9f1c
          : puzzle.type === 'sequence_valves'
            ? 0xd62828
            : 0x4cc9f0;
    const mat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x222629,
        metalness: 0.7,
        roughness: 0.35,
      })
    );
    const panel = new THREE.Mesh(
      this.trackGeo(createBevelledBoxGeometry(0.42, 0.52, 0.14, 0.015, 2)),
      mat
    );
    const beaconMat = this.trackMat(
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 1.4,
      })
    );
    const beacon = new THREE.Mesh(this.trackGeo(new THREE.BoxGeometry(0.26, 0.14, 0.03)), beaconMat);
    beacon.position.set(0, 0.08, 0.075);
    g.add(panel, beacon);
    return g;
  }
}
