import * as THREE from 'three';
import type { AIState, MonsterArchetype } from '@backrooms/shared';

export interface MonsterVisual {
  root: THREE.Group;
  updateAnimation: (dt: number, state: AIState, speed: number) => void;
  dispose: () => void;
}

export function createMonsterVisual(archetype: MonsterArchetype): MonsterVisual {
  const root = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];

  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const bodyColor =
    archetype === 'crawler_01'
      ? 0x262119
      : archetype === 'drowned_02'
        ? 0x1e383d
        : archetype === 'machinist_03'
          ? 0x3b2a24
          : 0x17171c;

  const eyeColor =
    archetype === 'crawler_01'
      ? 0xffcf56
      : archetype === 'drowned_02'
        ? 0x56f0ff
        : archetype === 'machinist_03'
          ? 0xff4526
          : 0xffffff;

  const skinMat = track(
    new THREE.MeshStandardMaterial({
      color: bodyColor,
      roughness: archetype === 'drowned_02' ? 0.22 : 0.72,
      metalness: archetype === 'machinist_03' ? 0.65 : 0.12,
    })
  );

  const eyeMat = track(
    new THREE.MeshStandardMaterial({
      color: eyeColor,
      emissive: eyeColor,
      emissiveIntensity: 2.5,
    })
  );

  // Torso (hunched elongated horror silhouette)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.y = 1.25;
  root.add(torsoGroup);

  const ribGeo = track(new THREE.CapsuleGeometry(0.24, 0.78, 8, 12));
  const torsoMesh = new THREE.Mesh(ribGeo, skinMat);
  torsoMesh.rotation.x = 0.28;
  torsoMesh.castShadow = true;
  torsoGroup.add(torsoMesh);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.set(0, 0.58, 0.16);
  torsoGroup.add(headGroup);

  const headGeo = track(new THREE.SphereGeometry(0.2, 14, 14));
  headGeo.scale(0.86, 1.28, 0.92);
  const headMesh = new THREE.Mesh(headGeo, skinMat);
  headMesh.castShadow = true;
  headGroup.add(headMesh);

  const eyeGeo = track(new THREE.SphereGeometry(0.035, 8, 8));
  const leftEye = new THREE.Mesh(eyeGeo, eyeMat);
  leftEye.position.set(-0.07, 0.04, 0.16);
  const rightEye = new THREE.Mesh(eyeGeo, eyeMat);
  rightEye.position.set(0.07, 0.04, 0.16);
  headGroup.add(leftEye, rightEye);

  // Elongated arms
  const armGeo = track(new THREE.CapsuleGeometry(0.065, 1.05, 6, 10));
  const leftArm = new THREE.Mesh(armGeo, skinMat);
  leftArm.position.set(-0.34, -0.1, 0.12);
  leftArm.castShadow = true;
  const rightArm = new THREE.Mesh(armGeo, skinMat);
  rightArm.position.set(0.34, -0.1, 0.12);
  rightArm.castShadow = true;
  torsoGroup.add(leftArm, rightArm);

  // Legs
  const legGeo = track(new THREE.CapsuleGeometry(0.085, 0.95, 6, 10));
  const leftLeg = new THREE.Mesh(legGeo, skinMat);
  leftLeg.position.set(-0.16, 0.58, 0);
  leftLeg.castShadow = true;
  const rightLeg = new THREE.Mesh(legGeo, skinMat);
  rightLeg.position.set(0.16, 0.58, 0);
  rightLeg.castShadow = true;
  root.add(leftLeg, rightLeg);

  // Archetype-specific details
  if (archetype === 'machinist_03') {
    const sawGeo = track(new THREE.CylinderGeometry(0.22, 0.22, 0.04, 16));
    const sawMat = track(new THREE.MeshStandardMaterial({ color: 0x8a9299, metalness: 0.9, roughness: 0.25 }));
    const saw = new THREE.Mesh(sawGeo, sawMat);
    saw.rotation.z = Math.PI / 2;
    saw.position.set(0, -0.55, 0.12);
    rightArm.add(saw);
  } else if (archetype === 'hollow_04') {
    // Tall shadow tendrils / crown silhouette
    const haloGeo = track(new THREE.TorusGeometry(0.32, 0.025, 8, 24));
    const halo = new THREE.Mesh(haloGeo, eyeMat);
    halo.position.set(0, 0.36, -0.04);
    headGroup.add(halo);
  }

  // Subtle eerie aura light
  const aura = new THREE.PointLight(eyeColor, 1.6, 5.5, 2.0);
  aura.position.set(0, 1.7, 0.3);
  root.add(aura);

  let animTime = 0;

  return {
    root,
    updateAnimation: (dt: number, state: AIState, speed: number) => {
      const rate = state === 'chasing' || state === 'attacking' ? 9.5 : 4.2;
      animTime += dt * rate * Math.max(0.4, speed / 2.5);

      const swing = Math.sin(animTime) * (state === 'chasing' ? 0.65 : 0.38);
      leftLeg.rotation.x = swing;
      rightLeg.rotation.x = -swing;

      if (state === 'attacking') {
        leftArm.rotation.x = -1.3 + Math.sin(animTime * 2) * 0.4;
        rightArm.rotation.x = -1.3 - Math.sin(animTime * 2) * 0.4;
      } else {
        leftArm.rotation.x = -0.35 - swing * 0.8;
        rightArm.rotation.x = -0.35 + swing * 0.8;
      }

      // Uncanny head twitch during detecting/searching/hearing
      if (state === 'detecting' || state === 'hearing' || state === 'searching') {
        headGroup.rotation.z = Math.sin(animTime * 3.1) * 0.28;
        headGroup.rotation.y = Math.cos(animTime * 1.4) * 0.35;
      } else {
        headGroup.rotation.z = Math.sin(animTime * 0.7) * 0.08;
        headGroup.rotation.y = 0;
      }

      torsoGroup.position.y = 1.25 + Math.abs(Math.sin(animTime)) * 0.06;
      aura.intensity = state === 'chasing' || state === 'attacking' ? 3.2 : 1.3;
    },
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}
