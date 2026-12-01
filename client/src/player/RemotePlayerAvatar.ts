import * as THREE from 'three';
import type { PlayerSnapshot } from '@backrooms/shared';

export class RemotePlayerAvatar {
  public readonly root = new THREE.Group();
  private bodyGroup = new THREE.Group();
  private headMesh: THREE.Mesh;
  private leftLeg: THREE.Mesh;
  private rightLeg: THREE.Mesh;
  private rightArm: THREE.Mesh;
  private flashlight: THREE.SpotLight;
  private flashTarget = new THREE.Object3D();
  private nameplate: THREE.Sprite;
  private animPhase = 0;

  private targetPos = new THREE.Vector3();
  private targetYaw = 0;

  constructor(name: string, scene: THREE.Scene) {
    const suitMat = new THREE.MeshStandardMaterial({
      color: 0xb99d45,
      roughness: 0.72,
      metalness: 0.1,
    });
    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x1a1e24,
      roughness: 0.25,
      metalness: 0.8,
    });

    this.root.add(this.bodyGroup);

    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.56, 6, 10), suitMat);
    torso.position.y = 1.1;
    torso.castShadow = true;
    this.bodyGroup.add(torso);

    this.headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.18, 12, 12), suitMat);
    this.headMesh.position.y = 1.62;
    this.headMesh.castShadow = true;
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.1, 0.08), visorMat);
    visor.position.set(0, 0.02, -0.15);
    this.headMesh.add(visor);
    this.bodyGroup.add(this.headMesh);

    const legGeo = new THREE.CapsuleGeometry(0.08, 0.55, 6, 8);
    this.leftLeg = new THREE.Mesh(legGeo, suitMat);
    this.leftLeg.position.set(-0.12, 0.42, 0);
    this.rightLeg = new THREE.Mesh(legGeo, suitMat);
    this.rightLeg.position.set(0.12, 0.42, 0);
    this.bodyGroup.add(this.leftLeg, this.rightLeg);

    const armGeo = new THREE.CapsuleGeometry(0.06, 0.45, 6, 8);
    this.rightArm = new THREE.Mesh(armGeo, suitMat);
    this.rightArm.position.set(0.3, 1.15, -0.1);
    this.rightArm.rotation.x = Math.PI / 2.2;
    this.bodyGroup.add(this.rightArm);

    this.flashlight = new THREE.SpotLight(0xfff1c9, 14, 18, Math.PI / 5, 0.5, 1.6);
    this.flashlight.position.set(0.3, 1.22, -0.35);
    this.bodyGroup.add(this.flashlight);
    this.bodyGroup.add(this.flashTarget);
    this.flashTarget.position.set(0.3, 1.2, -6);
    this.flashlight.target = this.flashTarget;

    // Floating Uzbek nameplate canvas sprite
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 64;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = 'rgba(10,10,9,0.72)';
    ctx.fillRect(8, 12, 240, 40);
    ctx.strokeStyle = 'rgba(200,168,75,0.6)';
    ctx.strokeRect(8, 12, 240, 40);
    ctx.fillStyle = '#e8e2d0';
    ctx.font = 'bold 24px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(name.slice(0, 16), 128, 32);

    const tex = new THREE.CanvasTexture(canvas);
    const spriteMat = new THREE.SpriteMaterial({ map: tex, transparent: true });
    this.nameplate = new THREE.Sprite(spriteMat);
    this.nameplate.position.set(0, 2.05, 0);
    this.nameplate.scale.set(1.25, 0.31, 1);
    this.root.add(this.nameplate);

    scene.add(this.root);
  }

  applySnapshot(snap: PlayerSnapshot, dt: number): void {
    this.targetPos.set(snap.x, snap.y, snap.z);
    this.targetYaw = snap.yaw;

    this.root.position.lerp(this.targetPos, Math.min(1, dt * 14));
    let diff = this.targetYaw - this.root.rotation.y;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    this.root.rotation.y += diff * Math.min(1, dt * 14);

    this.root.visible = !snap.hiding && !snap.dead;
    this.flashlight.intensity = snap.flashlightOn && !snap.downed ? 14 : 0;

    if (snap.downed) {
      this.bodyGroup.rotation.x = Math.PI / 2.2;
      this.bodyGroup.position.y = 0.25;
    } else if (snap.crouching) {
      this.bodyGroup.rotation.x = 0;
      this.bodyGroup.scale.y = 0.68;
      this.bodyGroup.position.y = 0;
    } else {
      this.bodyGroup.rotation.x = 0;
      this.bodyGroup.scale.y = 1;
      this.bodyGroup.position.y = 0;
    }

    if (snap.animState === 'walk' || snap.animState === 'run' || snap.animState === 'swim') {
      this.animPhase += dt * (snap.animState === 'run' ? 12 : 7);
      const s = Math.sin(this.animPhase) * 0.5;
      this.leftLeg.rotation.x = s;
      this.rightLeg.rotation.x = -s;
    } else {
      this.leftLeg.rotation.x = 0;
      this.rightLeg.rotation.x = 0;
    }
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root);
  }
}
