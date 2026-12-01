import * as THREE from 'three';
import type { AIState, MonsterArchetype } from '@backrooms/shared';

export interface MonsterVisual {
  root: THREE.Group;
  updateAnimation: (dt: number, state: AIState, speed: number) => void;
  dispose: () => void;
}

function makeTwistedTendril(
  points: Array<[number, number, number]>,
  radius: number,
  tubularSegments = 20,
  radialSegments = 6
): THREE.TubeGeometry {
  const vecs = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const curve = new THREE.CatmullRomCurve3(vecs);
  return new THREE.TubeGeometry(curve, tubularSegments, radius, radialSegments, false);
}

export function createMonsterVisual(archetype: MonsterArchetype): MonsterVisual {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const wireColor =
    archetype === 'crawler_01'
      ? 0x090909
      : archetype === 'drowned_02'
        ? 0x0a1c20
        : archetype === 'machinist_03'
          ? 0x1a120f
          : 0x050508;

  const eyeColor =
    archetype === 'crawler_01'
      ? 0xffcf56
      : archetype === 'drowned_02'
        ? 0x4ae8ff
        : archetype === 'machinist_03'
          ? 0xff4526
          : 0xffffff;

  const wireMat = track(
    new THREE.MeshStandardMaterial({
      color: wireColor,
      roughness: 0.34,
      metalness: 0.28,
    })
  );

  const eyeMat = track(
    new THREE.MeshStandardMaterial({
      color: eyeColor,
      emissive: eyeColor,
      emissiveIntensity: archetype === 'crawler_01' ? 0.55 : 1.6,
    })
  );

  // Upper tangled Bacteria head & shoulder knot (~2.35m height)
  const upperGroup = new THREE.Group();
  upperGroup.position.set(0, 2.25, 0);
  root.add(upperGroup);

  const knotMatGeo = track(new THREE.DodecahedronGeometry(0.24, 1));
  const knotCore = new THREE.Mesh(knotMatGeo, wireMat);
  knotCore.scale.set(1.15, 0.95, 0.9);
  knotCore.castShadow = true;
  upperGroup.add(knotCore);

  // Twin curved horn/loop growths at the top (matching the Bacteria silhouette)
  const leftHornGeo = track(
    makeTwistedTendril([
      [-0.12, 0.05, 0],
      [-0.28, 0.22, 0.05],
      [-0.3, 0.48, -0.02],
      [-0.18, 0.58, 0.04],
    ], 0.055, 16, 6)
  );
  const rightHornGeo = track(
    makeTwistedTendril([
      [0.12, 0.05, 0],
      [0.29, 0.24, -0.04],
      [0.28, 0.5, 0.03],
      [0.17, 0.6, -0.02],
    ], 0.055, 16, 6)
  );
  const leftHorn = new THREE.Mesh(leftHornGeo, wireMat);
  const rightHorn = new THREE.Mesh(rightHornGeo, wireMat);
  leftHorn.castShadow = true;
  rightHorn.castShadow = true;
  upperGroup.add(leftHorn, rightHorn);

  // Tangled head wire loops
  const crownLoopGeo = track(
    makeTwistedTendril([
      [-0.22, -0.05, 0.14],
      [0.0, 0.18, 0.22],
      [0.24, -0.02, 0.12],
      [0.08, -0.18, -0.12],
      [-0.18, 0.04, -0.14],
    ], 0.028, 20, 5)
  );
  const crownLoop = new THREE.Mesh(crownLoopGeo, wireMat);
  upperGroup.add(crownLoop);

  // Subtle eerie pinpoints inside the tangled head mass
  const eyeGeo = track(new THREE.SphereGeometry(0.022, 6, 6));
  const eyeL = new THREE.Mesh(eyeGeo, eyeMat);
  eyeL.position.set(-0.07, 0.04, 0.21);
  const eyeR = new THREE.Mesh(eyeGeo, eyeMat);
  eyeR.position.set(0.08, 0.06, 0.2);
  upperGroup.add(eyeL, eyeR);

  // Central twisted spine connecting head knot down to the hip fork (~1.05m)
  const spineGeo = track(
    makeTwistedTendril([
      [0, 2.22, 0],
      [-0.06, 1.85, 0.05],
      [0.08, 1.48, -0.04],
      [-0.04, 1.15, 0.03],
      [0, 0.92, 0],
    ], 0.034, 24, 6)
  );
  const spineWrapGeo = track(
    makeTwistedTendril([
      [0.07, 2.15, -0.04],
      [-0.1, 1.75, -0.06],
      [0.09, 1.38, 0.07],
      [-0.08, 1.05, -0.02],
    ], 0.018, 20, 5)
  );
  const spine = new THREE.Mesh(spineGeo, wireMat);
  const spineWrap = new THREE.Mesh(spineWrapGeo, wireMat);
  spine.castShadow = true;
  root.add(spine, spineWrap);

  // Long spindly knotted legs splitting from y=0.92 down to y=0
  const leftLegGroup = new THREE.Group();
  leftLegGroup.position.set(-0.05, 0.94, 0);
  root.add(leftLegGroup);
  const leftLegMain = new THREE.Mesh(
    track(
      makeTwistedTendril([
        [0, 0, 0],
        [-0.24, -0.22, 0.05],
        [-0.34, -0.56, -0.04],
        [-0.36, -0.94, 0.02],
      ], 0.026, 18, 5)
    ),
    wireMat
  );
  const leftLegStrand = new THREE.Mesh(
    track(
      makeTwistedTendril([
        [0.02, -0.04, 0.02],
        [-0.18, -0.32, -0.06],
        [-0.38, -0.68, 0.06],
        [-0.3, -0.94, -0.03],
      ], 0.015, 16, 5)
    ),
    wireMat
  );
  leftLegMain.castShadow = true;
  leftLegGroup.add(leftLegMain, leftLegStrand);

  const rightLegGroup = new THREE.Group();
  rightLegGroup.position.set(0.05, 0.94, 0);
  root.add(rightLegGroup);
  const rightLegMain = new THREE.Mesh(
    track(
      makeTwistedTendril([
        [0, 0, 0],
        [0.24, -0.22, -0.04],
        [0.35, -0.58, 0.05],
        [0.37, -0.94, -0.02],
      ], 0.026, 18, 5)
    ),
    wireMat
  );
  const rightLegStrand = new THREE.Mesh(
    track(
      makeTwistedTendril([
        [-0.02, -0.05, -0.02],
        [0.19, -0.34, 0.06],
        [0.38, -0.7, -0.05],
        [0.32, -0.94, 0.04],
      ], 0.015, 16, 5)
    ),
    wireMat
  );
  rightLegMain.castShadow = true;
  rightLegGroup.add(rightLegMain, rightLegStrand);

  // Ultra-long dangling Bacteria arms from upper shoulders down to near floor (y=2.2 -> y=0.05)
  const leftArmGroup = new THREE.Group();
  leftArmGroup.position.set(-0.22, 2.22, 0);
  root.add(leftArmGroup);
  const leftArmMain = new THREE.Mesh(
    track(
      makeTwistedTendril([
        [0, 0, 0],
        [-0.36, -0.12, 0.06],
        [-0.44, -0.75, -0.05],
        [-0.48, -1.45, 0.07],
        [-0.52, -2.14, -0.02],
      ], 0.028, 24, 5)
    ),
    wireMat
  );
  const leftArmStrand = new THREE.Mesh(
    track(
      makeTwistedTendril([
        [-0.05, -0.04, -0.04],
        [-0.32, -0.28, -0.08],
        [-0.48, -0.95, 0.08],
        [-0.42, -1.68, -0.06],
        [-0.49, -2.12, 0.04],
      ], 0.016, 22, 5)
    ),
    wireMat
  );
  leftArmMain.castShadow = true;
  leftArmGroup.add(leftArmMain, leftArmStrand);

  const rightArmGroup = new THREE.Group();
  rightArmGroup.position.set(0.22, 2.22, 0);
  root.add(rightArmGroup);
  const rightArmMain = new THREE.Mesh(
    track(
      makeTwistedTendril([
        [0, 0, 0],
        [0.36, -0.14, -0.05],
        [0.44, -0.78, 0.06],
        [0.49, -1.48, -0.06],
        [0.54, -2.14, 0.03],
      ], 0.028, 24, 5)
    ),
    wireMat
  );
  const rightArmStrand = new THREE.Mesh(
    track(
      makeTwistedTendril([
        [0.04, -0.05, 0.04],
        [0.31, -0.32, 0.09],
        [0.48, -0.98, -0.07],
        [0.43, -1.72, 0.05],
        [0.5, -2.12, -0.04],
      ], 0.016, 22, 5)
    ),
    wireMat
  );
  rightArmMain.castShadow = true;
  rightArmGroup.add(rightArmMain, rightArmStrand);

  if (archetype === 'machinist_03') {
    const sawGeo = track(new THREE.CylinderGeometry(0.22, 0.22, 0.035, 16));
    const sawMat = track(
      new THREE.MeshStandardMaterial({ color: 0x7b8288, metalness: 0.9, roughness: 0.25 })
    );
    const saw = new THREE.Mesh(sawGeo, sawMat);
    saw.rotation.z = Math.PI / 2;
    saw.position.set(0.5, -1.85, 0.05);
    rightArmGroup.add(saw);
  }

  // Subtle dark-void aura light when chasing
  const aura = new THREE.PointLight(eyeColor, 0.9, 4.5, 2.0);
  aura.position.set(0, 2.2, 0.25);
  root.add(aura);

  let animTime = 0;

  return {
    root,
    updateAnimation: (dt: number, state: AIState, speed: number) => {
      const rate = state === 'chasing' || state === 'attacking' ? 9.5 : 4.2;
      animTime += dt * rate * Math.max(0.4, speed / 2.2);

      const swing = Math.sin(animTime) * (state === 'chasing' ? 0.55 : 0.32);
      leftLegGroup.rotation.x = swing;
      rightLegGroup.rotation.x = -swing;

      if (state === 'attacking') {
        leftArmGroup.rotation.x = -1.05 + Math.sin(animTime * 2.2) * 0.35;
        rightArmGroup.rotation.x = -1.05 - Math.sin(animTime * 2.2) * 0.35;
      } else {
        leftArmGroup.rotation.x = -0.15 - swing * 0.55;
        rightArmGroup.rotation.x = -0.15 + swing * 0.55;
      }

      // Uncanny erratic Bacteria head twitching
      if (state === 'detecting' || state === 'hearing' || state === 'searching' || state === 'chasing') {
        upperGroup.rotation.z = Math.sin(animTime * 3.7) * 0.22;
        upperGroup.rotation.y = Math.cos(animTime * 1.9) * 0.26;
      } else {
        upperGroup.rotation.z = Math.sin(animTime * 0.8) * 0.06;
        upperGroup.rotation.y = 0;
      }

      upperGroup.position.y = 2.25 + Math.abs(Math.sin(animTime)) * 0.04;
      aura.intensity = state === 'chasing' || state === 'attacking' ? 2.1 : 0.45;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
