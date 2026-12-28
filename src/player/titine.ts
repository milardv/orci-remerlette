import * as THREE from 'three';
import type { Pose } from './avatar';

const { clamp } = THREE.MathUtils;

type Point = {
  bone: THREE.Bone; rest: THREE.Vector3; offset: THREE.Vector3; velocity: THREE.Vector3;
  bust: boolean; low: boolean; side: number;
};

/** Les cheveux et le maillot utilisent les mêmes articulations que le corps.
 * Les huit points de déformation et les deux mèches ont leur inertie propre. */
export class TitineMotion {
  readonly skeleton: THREE.Skeleton;
  private last = -1;
  private height = 0;
  private bank = 0;
  private vertical = 0;
  private speed = 0;
  private pitch = 0;
  private springs: Point[] = [];
  private locks: Point[] = [];
  private target = new THREE.Vector3();

  constructor(base: THREE.Skeleton, source: THREE.Skeleton) {
    const bones = source.bones.map(b => {
      const common = base.getBoneByName(b.name);
      if (common) return common;
      const bone = new THREE.Bone();
      bone.name = b.name; bone.position.copy(b.position);
      base.getBoneByName(b.parent!.name)!.add(bone);
      const points = b.name.startsWith('Locks') ? this.locks : this.springs;
      points.push({ bone, rest: b.position, offset: new THREE.Vector3(), velocity: new THREE.Vector3(),
        bust: b.name.startsWith('Bust'), low: b.name.includes('Low'), side: b.name.endsWith('Left') ? 1 : -1 });
      return bone;
    });
    this.skeleton = new THREE.Skeleton(bones, source.boneInverses);
  }

  dispose() {
    for (const { bone } of [...this.springs, ...this.locks]) bone.removeFromParent();
    this.skeleton.dispose();
  }

  private integrate(point: Point, dt: number, w: number, drag: number, limit: number) {
    const { velocity, offset, bone, rest } = point;
    if (dt <= 0 || dt > .15) {
      velocity.setScalar(0); offset.setScalar(0);
    } else {
      const steps = Math.ceil(dt * 120), h = dt / steps, damping = Math.exp(-drag * w * h);
      velocity.clampLength(0, 1.35);
      for (let i = 0; i < steps; i++) {
        velocity.addScaledVector(this.target, w*w*h).addScaledVector(offset, -w*w*h).multiplyScalar(damping);
        offset.addScaledVector(velocity, h).clampLength(0, limit);
      }
    }
    bone.position.copy(rest).add(offset);
  }

  update(p: Pose, hip: THREE.Bone, spine: THREE.Bone) {
    const dt = p.t - this.last, pitch = spine.rotation.x, speed = p.speed ?? 0;
    const height = hip.position.y - .16 * pitch - .075 * (p.absorb ?? 0) + .55 * (p.shake ?? 0);
    const bank = p.lean + .4 * (p.cross ?? 0) + .25 * (p.twist ?? 0);
    const vertical = p.verticalSpeed ?? 0;
    const dh = height - this.height, db = bank - this.bank, dp = pitch - this.pitch;
    const dv = clamp(vertical - this.vertical, -2.5, 2.5), ds = clamp(speed - this.speed, -1.5, 1.5);
    this.height = height; this.bank = bank; this.vertical = vertical;
    this.speed = speed; this.pitch = pitch; this.last = p.t;
    const air = p.air ?? 0, stride = p.stride ?? 0, load = Math.sin(bank) * (1 - air);
    const inclination = Math.sin(pitch - .1);
    for (const point of this.springs) {
      const { velocity, bust, low, side } = point;
      // L'appui latéral persiste en courbe. L'impulsion se propage de la base
      // au haut du bonnet, avec un retard différent de chaque côté.
      if (bust) {
        const gain = low ? .77 : 1;
        this.target.set(-.023 * load, .021 * air + .011 * inclination - side * .009 * load,
          .024 * inclination + .009 * Math.abs(stride)).multiplyScalar(gain);
        velocity.x += db * 1.06;
        velocity.y += (-dh * 8.6 - dv * .19 - side * db * .77) * gain;
        velocity.z += -dh * 3.2 - ds * .13 - dp * .65;
        this.integrate(point, dt, low ? 23 : 18.5, .47, low ? .043 : .055);
      } else {
        this.target.set(-.012 * load, -side * .011 * (load + stride), -.01 * Math.abs(stride));
        velocity.x += db * .61;
        velocity.y -= dh * 6 + dv * .12 + side * .42 * db;
        velocity.z += dh * 2.1 - ds * .065;
        this.integrate(point, dt, low ? 26 : 31, .68, .029);
      }
    }
    for (const point of this.locks) {
      const front = point.bone.name === 'LocksFront';
      const wind = clamp(speed / 20, 0, 1);
      this.target.set(-load * .048, .035 * wind, front ? .018 * inclination : -.089 * wind);
      point.velocity.x += db * .83;
      point.velocity.y -= dh * 3.4 + dv * .1;
      this.integrate(point, dt, front ? 15 : 12, .66, front ? .055 : .13);
    }
  }
}
