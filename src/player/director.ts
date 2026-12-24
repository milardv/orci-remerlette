import * as THREE from 'three';
import type { Skier } from './skier';

const { smoothstep, lerp } = THREE.MathUtils, UP = THREE.Object3D.DEFAULT_UP;
const SLOWEST = 0.26, SHOT = 1.25, LONGEST = 3.7, WAKE = 0.5;    // vitesse du temps, durée d'un plan et du ralenti (s réelles), vol gardé pour préparer la réception (s de jeu)

/** Un plan : place de la caméra autour du skieur (côté, hauteur, devant) au début et à la fin. */
export interface Shot { from: [number, number, number]; to: [number, number, number]; fov: number; }
const SHOTS: Shot[] = [
  { from: [5.2, 0.4, 1.2], to: [4.4, 0.2, 3.4], fov: 42 },       // de côté, à hauteur du skieur
  { from: [1.6, -1.2, 6.2], to: [-1.4, -0.9, 5.2], fov: 46 },    // de face, en contre-plongée
  { from: [-2.6, 3.8, -2.2], to: [-4.2, 2.6, 0.6], fov: 48 },    // d'en haut, la vallée dessous
  { from: [-4.6, -0.7, -2.8], to: [-5, 0.3, 1], fov: 44 },       // de l'autre côté, par en dessous
];

/** Ralenti et changements de plan pendant une belle figure. */
export class Director {
  /** Force du ralenti, 0..1. */
  k = 0;
  /** Place et visée de la caméra pour ce plan. */
  readonly eye = new THREE.Vector3(); readonly aim = new THREE.Vector3();
  fov = 45;
  private age = -1; private shot = 0; private since = 0; private rest = 0; private last = 0;
  private way = new THREE.Vector3(); private side = new THREE.Vector3(); private probe = new THREE.Vector3();

  /** `clear` : rien entre la caméra et le skieur ; `ground` : hauteur de la neige. */
  constructor(private clear: (eye: THREE.Vector3, at: THREE.Vector3) => boolean, private ground: (x: number, z: number) => number) { }

  get rolling() { return this.age >= 0; }

  /** Lance le ralenti si le saut le mérite. `rare` : figure jamais réussie. */
  consider(stake: number, rare: boolean, sk: Skier) {
    if (this.rolling || sk.airLeft < 0.85 || (stake < 850 && !rare) || (this.rest > 0 && stake < 1500)) return false;
    this.way.set(sk.vel.x, 0, sk.vel.z); if (this.way.lengthSq() < 1) sk.forward(this.way); this.way.normalize(); this.side.crossVectors(this.way, UP);
    this.age = 0; this.last = (this.last + 1) % SHOTS.length; this.cut(this.last, sk.pos);
    return true;
  }

  stop() { this.age = -1; this.k = 0; this.scene = null; }

  /** Plan décidé par la Grande Ligne : un seul angle, pendant `length` secondes réelles. */
  play(shot: Shot, length: number, slow: number, sk: Skier) {
    this.way.set(sk.vel.x, 0, sk.vel.z); if (this.way.lengthSq() < 1) sk.forward(this.way); this.way.normalize(); this.side.crossVectors(this.way, UP);
    this.scene = { shot, length, slow }; this.age = this.since = 0; this.shot = SHOTS.length;
  }
  private scene: { shot: Shot; length: number; slow: number } | null = null;

  /** Avance en temps réel ; rend la vitesse du temps de jeu. */
  pace(real: number, sk: Skier) {
    this.rest -= real;
    if (!this.rolling) return 1;
    this.age += real; this.since += real;
    if (this.scene) {
      const { length, slow } = this.scene; this.k = smoothstep(this.age, 0, 0.12) * (1 - smoothstep(this.age, length - 0.35, length));
      if (this.age >= length || sk.fallen > 0) { this.stop(); return 1; }
      return lerp(1, slow, this.k);
    }
    this.k = smoothstep(this.age, 0, 0.16) * (1 - smoothstep(this.age, LONGEST - 0.6, LONGEST)) * smoothstep(sk.airLeft, WAKE * 0.55, WAKE + 0.12);
    if (!sk.airborne || sk.fallen > 0 || (this.age > 0.3 && this.k <= 0.02)) { this.stop(); this.rest = 14; return 1; }
    return lerp(1, SLOWEST, this.k);
  }

  private place(i: number, t: number, at: THREE.Vector3, out: THREE.Vector3) {
    const { from, to } = this.scene?.shot ?? SHOTS[i], e = smoothstep(t, 0, 1), [s, h, f] = [0, 1, 2].map(j => lerp(from[j], to[j], e));
    out.copy(at).addScaledVector(this.side, s).addScaledVector(this.way, f); out.y += 0.9 + h;
    out.y = Math.max(out.y, this.ground(out.x, out.z) + 0.55); return out;
  }

  /** Premier plan dégagé à partir de `i`. */
  private cut(i: number, at: THREE.Vector3) {
    this.since = 0;
    for (let n = 0; n < SHOTS.length; n++) {
      const j = (i + n) % SHOTS.length;
      if ([0, 0.5, 1].every(t => this.clear(this.place(j, t, at, this.probe), at))) { this.shot = j; return; }
    }
    this.shot = -1;
  }

  /** Règle la caméra ; faux si aucun angle n'est dégagé. */
  frame(at: THREE.Vector3) {
    if (!this.rolling) return false;
    if (this.scene) { this.place(0, this.age / this.scene.length, at, this.eye); this.aim.copy(at); this.aim.y += 0.95; this.fov = this.scene.shot.fov; return true; }
    if (this.since > SHOT) { this.last = this.shot < 0 ? this.last + 1 : this.shot + 1; this.cut(this.last % SHOTS.length, at); }
    if (this.shot < 0) return false;
    this.place(this.shot, this.since / SHOT, at, this.eye); this.aim.copy(at); this.aim.y += 0.95; this.fov = SHOTS[this.shot].fov;
    return true;
  }
}
