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
  static readonly LAG = LAG;
  /** Durée du geste : sortir la rondelle d'entre les jambes, la tenir devant soi, ouvrir la main (s). */
  static readonly LET = 0.62;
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
  /** Geste pour s'en défaire, en secondes : -1 tant qu'on est tiré. */
  letting = -1;
  private aim = 0; private rise = 0; private t = 0;
  private swing = new THREE.Vector3(); private top = new THREE.Vector3();
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private dir = new THREE.Vector3();

  constructor(readonly lift: LiftRuntime, readonly idx: number, private lifts: LiftSystem) { this.s = lift.sBoard; }

  private cable() { return this.lifts.carrierAt(this.lift, this.lifts.carrierS(this.lift, this.idx), this.top, this.dir); }

  /** Fait avancer le skieur derrière la perche à l'abscisse `at` ; faux si elle échappe. */
  update(dt: number, inp: Input, at: number, mult: number) {
    const speed = this.lift.data.speed;
    this.t += dt; this.landed = false;
    if (this.letting >= 0) this.letting += dt;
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
    if (ground) this.aim += ((this.letting >= 0 ? 0.34 : inp.steer * 0.5) - this.aim) * (1 - Math.exp(-dt * 6));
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
    this.crouch += ((this.letting >= 0 ? 0.42 - 0.3 * ss(this.letting, 0.25, Tow.LET) : inp.tuck ? 0.55 : 0.2 + this.skid * 0.12) - this.crouch) * (1 - Math.exp(-dt * 8));
    // petit saut, retenu par la perche
    if (ground && this.letting < 0 && inp.hit('jump') && this.t > 0.8) { this.rise = 2.5; this.hop = 0.001; }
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
    const hand = this.a.set(this.top.x, avatar.root.position.y + 1.28 * avatar.tall, this.top.z);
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
    // la main tire la perche vers l'avant droit, la rondelle se dégage puis tout est tenu à bout de bras
    const out = ss(this.letting, 0.06, 0.4);
    if (out > 0) {
      this.b.set(-0.36, lerp(0.85, 1.02, ss(this.letting, 0.35, Tow.LET)), lerp(0.3, 0.55, ss(this.letting, 0.3, Tow.LET))).multiplyScalar(avatar.tall).applyQuaternion(avatar.root.quaternion).add(avatar.root.position);
      this.hook.lerp(this.b, out);
      this.hook.addScaledVector(this.a.set(-0.12, -0.1, 0.12).applyQuaternion(avatar.root.quaternion), Math.sin(Math.PI * out));
    }
    const up = this.a.copy(this.top).sub(this.hook).normalize();
    const grip = lerp(lerp(clamp(avatar.root.position.y + 1.28 * avatar.tall - this.hook.y, 0.3, 1.2), 0.6, k), 0.2, out);
    avatar.reach(0, up.multiplyScalar(grip).add(this.hook));
  }

  release() { this.cable(); this.swing.subVectors(this.hook, this.top); this.free = 0; }

  /** Main qui s'ouvre et retombe juste après le lâcher. */
  follow(avatar: Avatar) {
    const w = 1 - ss(this.free, 0.05, 0.45);
    if (w > 0) avatar.reach(0, this.a.set(-0.4, 1.18 - this.free * 0.5, 0.58).multiplyScalar(avatar.tall).applyQuaternion(avatar.root.quaternion).add(avatar.root.position), w);
  }

  /** Perche vide : le ressort la rappelle en cliquetant, puis elle se balance sous le câble qui l'emporte. */
  recoil(dt: number) {
    this.free += dt; this.cable();
    const t = this.free, long = this.swing.length(), flat = Math.hypot(this.swing.x, this.swing.z) || 1;
    const length = HANG + (long - HANG) * Math.exp(-5.5 * t) * Math.cos(7 * t) - 0.35 * Math.exp(-3 * t) * Math.sin(Math.min(Math.PI, 5 * t));
    const lean = Math.atan2(flat, -this.swing.y) * Math.exp(-0.5 * t) * Math.cos(2.1 * t), rattle = 0.1 * Math.exp(-2.2 * t) * Math.sin(17 * t);
    const x = this.swing.x / flat, z = this.swing.z / flat, away = length * Math.sin(lean), side = length * rattle;
    this.hook.copy(this.top).add(this.a.set(x * away - z * side, -length * Math.cos(lean), z * away + x * side));
    return t < 8;
  }

  /** Position au sol et cap. */
  place(out: THREE.Vector3, dir: THREE.Vector3) {
    this.lift.up.at(this.s, out, dir).addScaledVector(this.lift.right, this.off);
    return Math.atan2(dir.x, dir.z) - this.turn;
  }
}
