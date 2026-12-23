import * as THREE from 'three';
import { Avatar } from './avatar';
import { Fall, type FallEnv } from './fall';
import { DEFAULT } from './look';
import { Skier, type SkiEnv } from './skier';

const UP = THREE.Object3D.DEFAULT_UP, MOST = 2;
/** Skieur fauché : place, vitesse au sol et cap au moment du choc. */
export interface Struck { id: number; at: THREE.Vector3; vel: THREE.Vector3; heading: number; jacket: number; coat: number; legs: number; }
interface Body { avatar: Avatar; fall: Fall; sk: Skier; gear: THREE.Group; id: number; color: THREE.Color; }

/** Skieurs du domaine renversés : même corps articulé que le joueur, prêté le temps de la chute. */
export class Victims {
  readonly group = new THREE.Group();
  private bodies: Body[] = [];
  private q = new THREE.Quaternion(); private yaw = new THREE.Quaternion();
  /** Un corps touche la neige. */
  onHit: (at: THREE.Vector3, force: number) => void = () => { };

  constructor(env: SkiEnv, fall: FallEnv, private ground: (x: number, z: number) => number) {
    for (let i = 0; i < MOST; i++) {
      const color = new THREE.Color(0x206ade), avatar = new Avatar(DEFAULT, color), loose = avatar.loose(), pieces = [...loose.skis, ...loose.poles], gear = new THREE.Group();
      gear.add(...pieces); for (const p of pieces) p.matrixAutoUpdate = false;
      gear.visible = avatar.root.visible = false; this.group.add(avatar.root, gear);
      this.bodies.push({ avatar, gear, fall: new Fall(fall, avatar, pieces, gear), sk: new Skier(env), id: -1, color });
    }
  }

  /** Montre les corps le temps d'une image, sous terre : la première chute n'a plus rien à préparer. */
  warm(on: boolean) { for (const b of this.bodies) if (b.id < 0) { b.avatar.root.visible = b.gear.visible = on; b.avatar.root.position.set(0, -500, 0); } }

  /** Corps encore à terre ou qui se relève. */
  find(id: number) { return this.bodies.find(b => b.id === id)?.sk; }

  /** Rend faux si tous les corps servent déjà. */
  start({ id, at, vel, heading, jacket, coat, legs }: Struck) {
    const b = this.bodies.find(b => b.id < 0); if (!b) return false;
    const { avatar, sk } = b; b.id = id; b.color.setHex(jacket);
    avatar.dress({ ...DEFAULT, topMotif: coat % 2, bottom1: [4, 2, 1, 21][legs], hat1: coat % 2 ? 3 : 0 }, b.color);
    sk.place(at.x, at.z, heading); sk.env.hf.normal(at.x, at.z, sk.normal); sk.vel.copy(vel).addScaledVector(sk.normal, -vel.dot(sk.normal)); sk.speed = vel.length();
    this.stand(b, 0.4); avatar.root.visible = true; b.fall.start(sk);
    return true;
  }

  private stand({ avatar, sk, fall }: Body, crouch: number) {
    const { root } = avatar, { hf } = sk.env; root.position.set(sk.pos.x, this.ground(sk.pos.x, sk.pos.z), sk.pos.z);
    root.quaternion.copy(this.q.setFromUnitVectors(UP, hf.normal(sk.pos.x, sk.pos.z, sk.normal)).multiply(this.yaw.setFromAxisAngle(UP, sk.heading)));
    avatar.pose({ crouch, lean: 0, tuck: 0, pole: 0, mode: 'ski', t: fall.t });
  }

  update(dt: number) {
    for (const b of this.bodies) {
      if (b.id < 0 || dt <= 0) continue;
      const { fall, sk, avatar } = b, way = sk.heading;
      // il se relève en travers de la pente, du côté où il allait
      fall.update(dt, sk, (x, z) => { const n = sk.env.hf.normal(x, z, sk.normal), a = Math.atan2(n.x, n.z) + Math.PI / 2; return Math.hypot(n.x, n.z) < 0.06 ? way : Math.cos(a - way) > 0 ? a : a + Math.PI; });
      for (const h of fall.hits) this.onHit(h.at, h.force);
      if (fall.limp) fall.pose();
      else if (fall.active) { const up = fall.up; this.stand(b, 0.1 + 0.95 * (1 - THREE.MathUtils.smoothstep(up, 0.4, 1))); fall.blend(); }
      else { b.id = -1; avatar.root.visible = false; }
    }
  }
}
