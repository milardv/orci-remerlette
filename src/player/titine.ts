import * as THREE from 'three';
import type { Pose } from './avatar';

const { clamp } = THREE.MathUtils;

/** Le corps supplémentaire reprend les articulations du skieur et possède
 * huit points souples. Seul ce maillage a besoin des matrices supplémentaires. */
export class TitineMotion {
  readonly skeleton: THREE.Skeleton;
  private last = -1;
  private height = 0;
  private bank = 0;
  private vertical = 0;
  private springs: {
    bone: THREE.Bone; rest: THREE.Vector3; offset: THREE.Vector3; velocity: THREE.Vector3;
    bust: boolean; low: boolean; side: number;
  }[] = [];

  constructor(base: THREE.Skeleton, source: THREE.Skeleton) {
    const bones = source.bones.map(b => {
      const common = base.getBoneByName(b.name);
      if (common) return common;
      const bone = new THREE.Bone();
      bone.name = b.name; bone.position.copy(b.position);
      base.getBoneByName(b.parent!.name)!.add(bone);
      this.springs.push({ bone, rest: b.position, offset: new THREE.Vector3(), velocity: new THREE.Vector3(),
        bust: b.name.startsWith('Bust'), low: b.name.includes('Low'), side: b.name.endsWith('Left') ? 1 : -1 });
      return bone;
    });
    this.skeleton = new THREE.Skeleton(bones, source.boneInverses);
  }

  dispose() {
    for (const { bone } of this.springs) bone.removeFromParent();
    this.skeleton.dispose();
  }

  update(p: Pose, hip: THREE.Bone, spine: THREE.Bone) {
    const dt = p.t - this.last, height = hip.position.y - .13 * spine.rotation.x - .055 * (p.absorb ?? 0);
    const bank = p.lean + .4 * (p.cross ?? 0) + .25 * (p.twist ?? 0);
    const vertical = p.verticalSpeed ?? 0;
    const dh = height - this.height, db = bank - this.bank, dv = clamp(vertical - this.vertical, -2.5, 2.5);
    this.height = height; this.bank = bank; this.vertical = vertical; this.last = p.t;
    const steps = Math.ceil(dt * 120), h = steps > 0 ? dt / steps : 0;
    for (const { bone, rest, offset, velocity, bust, low, side } of this.springs) {
      if (dt <= 0 || dt > .15) {
        velocity.setScalar(0); offset.setScalar(0); bone.position.copy(rest); continue;
      }
      // Le tissu retient davantage la base du bonnet. L'appui sur une carre
      // soulève une hanche, les aspérités et les réceptions sollicitent les deux.
      const w = (bust ? low ? 27 : 22 : low ? 26 : 31);
      const drive = (-dh - side * .07 * db) * (bust ? 5 : 6) - dv * .12;
      velocity.x += db * (bust ? .62 : .51);
      velocity.y += drive;
      velocity.z += drive * (bust ? .45 : -.35);
      velocity.clampLength(0, .95);
      const damping = Math.exp(-.68 * w * h);
      for (let i = 0; i < steps; i++) {
        velocity.addScaledVector(offset, -w * w * h).multiplyScalar(damping);
        offset.addScaledVector(velocity, h).clampLength(0, bust ? .035 : .029);
      }
      bone.position.copy(rest).add(offset);
    }
  }
}
