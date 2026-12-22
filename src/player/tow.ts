import * as THREE from 'three';
import type { Input } from '../input';
import type { LiftRuntime, LiftSystem } from '../world/lifts';
import type { Avatar } from './avatar';

const { lerp, clamp, smoothstep: ss } = THREE.MathUtils;
const LAG = 2.2, LOST = 3.75;      // retard du skieur sur la perche, normal puis à la rupture (m)
const HANG = 3.9;                  // longueur de la perche au repos
const LEFT = -0.75, RIGHT = 2.2;   // débattement de part et d'autre de la trace ; les pylônes sont à gauche

/** Un téléski vu du skieur : attraper la perche, se faire tirer, se déplacer, lâcher. */
export class Tow {
  /** Place d'attente : juste à gauche de la ligne, la perche arrive à main droite. */
  static readonly STAND = -0.36;
  off = Tow.STAND;
  s: number; v = 0;
  /** Écart de cap des skis par rapport à la trace, > 0 vers la droite. */
  turn = 0;
  hop = 0;
  skid = 0; lean = 0; crouch = 0.2;
  landed = false;
  /** Bas de la perche, tenu par le skieur. */
  readonly hook = new THREE.Vector3();
  /** Perche lâchée qui se balance, en secondes. */
  free = -1;
  private aim = 0; private rise = 0; private t = 0;
  private swing = new THREE.Vector3(); private top = new THREE.Vector3();
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private dir = new THREE.Vector3();

  constructor(readonly lift: LiftRuntime, readonly idx: number, private lifts: LiftSystem) { this.s = lift.sBoard; }

  private cable() { return this.lifts.carrierAt(this.lift, this.lifts.carrierS(this.lift, this.idx), this.top, this.dir); }

  /** Fait avancer le skieur derrière la perche à l'abscisse `at` ; faux si elle échappe. */
  update(dt: number, inp: Input, at: number, mult: number) {
    const speed = this.lift.data.speed;
    this.t += dt; this.landed = false;
    if (mult > 1) { this.s = at - LAG; this.v = speed * mult; }
    else {
      this.v = Math.min(this.v, speed * 2);
      let a = clamp(6 * (at - this.s - LAG) + 5 * (speed - this.v), -12, 9);
      if (inp.brake) a -= 11;
      if (this.t > 0.55) this.v = Math.max(0, this.v + a * dt);
      this.s = Math.min(at, this.s + this.v * dt);
      if (at - this.s > LOST) return false;
    }
    // les skis pivotent, la perche ramène vers la trace
    const ground = this.hop <= 0;
    if (ground) this.aim += (inp.steer * 0.5 - this.aim) * (1 - Math.exp(-dt * 6));
    const before = this.off, glide = Math.min(this.v, speed * 1.3);
    this.off += (glide * Math.sin(this.aim) - Math.min(1, this.t) * 0.7 * this.off) * dt;
    let room = LEFT;
    for (const m of this.lift.masts) room = Math.max(room, lerp(-0.06, LEFT, ss(Math.abs(m - this.s), 1.5, 6)));
    if (this.off < room) this.off += (room - this.off) * Math.min(1, dt * 9);
    this.off = clamp(this.off, LEFT, RIGHT);
    const slip = dt > 0 && this.v > 0.4 ? Math.atan2((this.off - before) / dt, glide) : 0;
    this.turn += (0.5 * this.aim + 0.5 * slip - this.turn) * (1 - Math.exp(-dt * 9));
    this.skid = ground ? clamp(Math.abs(this.aim - slip) * 1.5 + (inp.brake ? 0.6 : 0), 0, 1) * Math.min(1, this.v / 2) : 0;
    this.lean += (this.aim * 0.55 - this.off * 0.1 - this.lean) * (1 - Math.exp(-dt * 7));
    this.crouch += ((inp.tuck ? 0.55 : 0.2 + this.skid * 0.12) - this.crouch) * (1 - Math.exp(-dt * 8));
    // petit saut, retenu par la perche
    if (ground && inp.hit('jump') && this.t > 0.8) { this.rise = 2.5; this.hop = 0.001; }
    if (this.hop > 0) {
      this.rise -= 9.81 * dt; this.hop += this.rise * dt;
      if (this.hop <= 0) { this.hop = 0; this.landed = true; this.crouch = 0.5; }
    }
    return true;
  }

  /** Avant l'arrivée : regard en arrière, main tendue. `eta` en secondes. */
  wait(avatar: Avatar, eta: number) {
    const near = 1 - ss(eta, 0.12, 0.62);
    if (near <= 0) return;
    this.cable();
    const hand = this.a.set(this.top.x, avatar.root.position.y + 1.28, this.top.z);
    avatar.reach(0, hand, near);
  }

  /** Après la pose : perche entre les cuisses, main droite dessus. */
  hold(avatar: Avatar) {
    const seat = avatar.seat(this.b);
    this.cable();
    const k = ss(this.t, 0.08, 0.8);
    this.hook.set(this.top.x, this.top.y - HANG, this.top.z).lerp(seat, k);
    // la rondelle contourne la hanche par l'avant
    this.a.set(-0.16, 0, 0.34).applyQuaternion(avatar.root.quaternion);
    this.hook.addScaledVector(this.a, Math.sin(Math.PI * k));
    const up = this.a.copy(this.top).sub(this.hook).normalize();
    const grip = lerp(clamp(avatar.root.position.y + 1.28 - this.hook.y, 0.3, 1.2), 0.6, k);
    avatar.reach(0, up.multiplyScalar(grip).add(this.hook));
  }

  release() { this.cable(); this.swing.subVectors(this.hook, this.top); this.free = 0; }

  /** Perche vide : elle remonte d'un coup puis se balance. */
  recoil(dt: number) {
    this.free += dt; this.cable();
    const sway = Math.exp(-1.7 * this.free) * Math.cos(5 * this.free), back = Math.exp(-7 * this.free);
    this.hook.copy(this.top).add(this.a.set(this.swing.x * sway, lerp(-HANG, this.swing.y, back), this.swing.z * sway));
    return this.free < 3;
  }

  /** Position au sol et cap. */
  place(out: THREE.Vector3, dir: THREE.Vector3) {
    this.lift.up.at(this.s, out, dir).addScaledVector(this.lift.right, this.off);
    return Math.atan2(dir.x, dir.z) - this.turn;
  }
}
