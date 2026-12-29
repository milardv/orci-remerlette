import * as THREE from 'three';
import type { SkiInput, Skier } from './skier';

const { clamp, damp, lerp, smoothstep, smootherstep } = THREE.MathUtils, UP = THREE.Object3D.DEFAULT_UP;
const G = 9.81, RHO = 0.98, TAU = Math.PI * 2;
const AREA = 15 / 82;          // surface de voile par kilo : chacun a une aile à son poids (m²/kg)
const MOST = 2.4;              // au-delà, le pilote relâche les poignées (g)
const TURN = 1.4, DOUBLE = 0.4;  // durée d'un tonneau, délai entre deux appuis (s)
/** Hauteur et vitesse qu'il faut pour un tonneau. */
export const ROOM = 7; const PACE = 10.5;

// portance, puis finesse, selon ce que font les mains
const FREE = [0.62, 2.35], PULL = [1.3, 3.9], DIVE = [0.28, 1.9], DUMP = [0.95, 1.15];

/**
 * Petite voile de speed riding. Au sol elle allège les skis ; les deux poignées tirées, elle décolle.
 * En l'air c'est un planeur : portance et traînée selon l'incidence, virage par inclinaison, vitesse échangée contre de la hauteur.
 */
export class Wing {
  out = false;                 // dépliée ; sinon rangée dans le sac
  fill = 0;                    // gonflement, 0..1 ; à 0 elle est roulée dans le dos et les bâtons ressortent
  pull = 0; side = 0;          // poignées : traction, écart (> 0 à droite)
  bank = 0;                    // inclinaison (rad), > 0 à droite
  load = 0;                    // poids ressenti en vol (g)
  /** Du skieur vers la voile, amorti comme un pendule. */
  readonly up = new THREE.Vector3(0, 1, 0);
  /** Tonneau en cours, 0..1 ; -1 sinon. */
  roll = -1; way = 1;
  rolls = 0;                   // tonneaux de ce vol
  low = false;                 // tonneau refusé, trop bas ou trop lent
  private cl = 0.28; private ld = 3; private aim = 0; private tapped = 0; private since = 9;
  private swing = new THREE.Vector3(); private goal = new THREE.Vector3(); private u = new THREE.Vector3(); private r = new THREE.Vector3(); private f = new THREE.Vector3(); private d = new THREE.Vector3();

  reset() { this.fill = this.pull = this.side = this.bank = this.load = this.rolls = 0; this.roll = -1; this.low = false; this.up.set(0, 1, 0); this.swing.set(0, 0, 0); this.cl = 0.28; this.since = 9; this.lit = false; }

  get flying() { return this.out && this.fill > 0.5; }

  private grip(dt: number, inp: SkiInput) { this.pull = damp(this.pull, inp.jumpHeld ? 1 : 0, 7, dt); this.side = damp(this.side, inp.steer, 9, dt); }

  /** Sur la neige : freine un peu et rend ce que la voile porte (m/s²). */
  tow(dt: number, inp: SkiInput, v: THREE.Vector3, a: THREE.Vector3) {
    const speed = v.length(), q = 0.5 * RHO * AREA * speed * speed * this.fill ** 2; this.grip(dt, inp); this.since += dt; this.rolls = 0; this.roll = -1; this.bank = damp(this.bank, 0, 5, dt);
    this.cl = damp(this.cl, inp.jumpHeld ? PULL[0] : inp.tuck ? 0.1 : inp.brake ? 0.15 : 0.28, inp.jumpHeld ? 5 : 8, dt); this.ld = 3;
    a.addScaledVector(v, -q * (0.018 + this.cl * 0.12) / Math.max(speed, 1));
    return Math.min(2 * G, q * this.cl);
  }

  /** En l'air : fait évoluer la vitesse. */
  fly(dt: number, inp: SkiInput, v: THREE.Vector3, high: number) {
    this.grip(dt, inp);
    const { u, r, f } = this, speed = Math.max(0.5, v.length()), q = 0.5 * RHO * AREA * speed * speed * this.fill ** 2;
    this.taps(dt, inp.aim, high, speed);
    // la brise de pente porte près du relief et s'éteint plus haut : on vole au ras de la montagne
    const [cl, best] = inp.jumpHeld ? PULL : inp.brake ? DUMP : inp.tuck || inp.push ? DIVE : FREE, ld = best * lerp(1, 0.55, smoothstep(high, 10, 40));
    this.cl = damp(this.cl, cl, 3.5, dt); this.ld = damp(this.ld, ld, 4, dt); this.bank = damp(this.bank, this.roll < 0 ? inp.steer * 0.92 : 0, 3.2, dt);
    // la portance est perpendiculaire à la trajectoire et penche avec la voile
    f.copy(v).divideScalar(speed); u.copy(UP).addScaledVector(f, -f.y); if (u.lengthSq() < 0.01) u.set(0, 1, 0); u.normalize(); r.crossVectors(f, u);
    // le pilote amortit le tangage : pas de montagnes russes sans fin
    const path = Math.asin(clamp(f.y, -1, 1)), trim = clamp(1 - 1.1 * (path + Math.atan(1 / this.ld)), 0, 1.6);
    let lift = Math.min(MOST * G, q * this.cl * trim / Math.max(0.6, Math.cos(this.bank)) ** 0.7);
    const drag = q * this.cl / this.ld + 0.5 * RHO * 0.42 / 82 * (1 - this.fill) * speed * speed;
    if (this.roll >= 0) {
      this.roll += dt / TURN; const a = this.angle; v.addScaledVector(r, Math.sin(a) * this.way * 5 * dt); lift = Math.max(lift, 0.86 * G);
      if (this.roll >= 1) { this.roll = -1; this.rolls++; }
    }
    this.load = lift / G;
    v.addScaledVector(u, Math.cos(this.bank) * lift * dt).addScaledVector(r, Math.sin(this.bank) * lift * dt).addScaledVector(f, -Math.min(drag, speed / dt * 0.2) * dt); v.y -= G * dt;
  }

  /** Deux appuis rapides du même côté : la voile passe sous le pilote. */
  private taps(dt: number, aim: number, high: number, speed: number) {
    this.since += dt; const now = Math.abs(aim) > 0.6 ? Math.sign(aim) : 0; if (now === this.aim) return; this.aim = now; if (!now) return;
    if (now === this.tapped && this.since < DOUBLE && this.roll < 0) { if (high > ROOM && speed > PACE) { this.roll = 0; this.way = now; } else this.low = true; this.tapped = 0; }
    else { this.tapped = now; this.since = 0; }
  }

  /** Angle parcouru dans le tonneau (rad). */
  get angle() { return this.roll < 0 ? 0 : TAU * lerp(this.roll, smootherstep(this.roll, 0, 1), 0.6); }

  private lit = false;
  /** Place la voile : au-dessus en vol et lancé ; elle monte de derrière en se gonflant et se range dans le dos quand on ralentit. */
  hang(dt: number, sk: Skier) {
    if (dt <= 0) return;
    const { goal, up, u, r, f, d } = this, speed = sk.vel.length(), lit = this.out && sk.fallen <= 0;
    this.fill = clamp(this.fill + dt * (lit && (sk.airborne || speed > (this.lit ? 2.6 : 4.2)) ? 1.15 : sk.fallen > 0 ? -2.2 : -1.6), 0, 1); this.lit = lit && this.fill > 0 && (sk.airborne || speed > 2.6);
    f.set(Math.sin(sk.heading), 0, Math.cos(sk.heading)); r.crossVectors(f, UP);
    if (sk.airborne && this.fill > 0.4) {
      // sous voile, tout est en ligne avec la charge ; la voile recule quand on tire, plonge devant quand on pique
      f.copy(sk.vel).normalize(); u.copy(UP).addScaledVector(f, -f.y).normalize(); r.crossVectors(f, u); const a = this.bank + this.angle * this.way, ahead = 0.16 * (1 - this.pull) - 0.14 * this.pull;
      goal.copy(u).lerp(UP, 0.6).normalize().multiplyScalar(Math.cos(a)).addScaledVector(r, Math.sin(a)).addScaledVector(f, ahead).normalize();
    } else {
      // jamais entre la caméra et le skieur
      const back = lerp(0.62, 0.2 + 0.1 * this.pull, smoothstep(this.fill, 0.1, 0.8));
      goal.copy(UP).multiplyScalar(Math.cos(back)).addScaledVector(f, -Math.sin(back)).addScaledVector(r, 0.38 * this.side * smoothstep(speed, 3, 9)).normalize();
    }
    const w = this.roll >= 0 ? 22 : sk.airborne ? 9 : 5.5, z = this.roll >= 0 ? 1 : 0.75, n = Math.ceil(dt / 0.012), h = dt / n;
    for (let i = 0; i < n; i++) { this.swing.addScaledVector(d.copy(goal).sub(up), w * w * h).multiplyScalar(Math.max(0, 1 - 2 * z * w * h)); up.addScaledVector(this.swing, h); }
    if (up.lengthSq() < 0.05) up.copy(goal); up.normalize();
  }
}
