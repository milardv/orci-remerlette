import * as THREE from 'three';
import type { SkiInput, Skier } from './skier';

const { clamp, damp, lerp, smoothstep, smootherstep } = THREE.MathUtils, UP = THREE.Object3D.DEFAULT_UP;
const G = 9.81, RHO = 0.98, TAU = Math.PI * 2;
const AREA = 13 / 90;          // surface de voile par kilo, matériel compris : chacun a une aile à son poids (m²/kg)
const MOST = 3.4;              // au-delà, le pilote relâche les poignées (g)
const TURN = 1.9, DOUBLE = 0.4;  // durée d'un tonneau, délai entre deux appuis (s)
/** Hauteur et vitesse qu'il faut pour un tonneau. */
export const ROOM = 20, PACE = 16;

// profil : portance par radian d'incidence, cambrure donnée par les freins ; traînée à vide (suspentes et pilote compris), induite, des freins
const SLOPE = 3.6, CAMBER = 0.42, BARE = 0.112, INDUCED = 0.195, FLAPS = 0.13;
// incidence de vol selon les mains : libre, poignées tirées, élévateurs avant, demi-freins
const FREE = 0.139, PULL = 0.17, DIVE = 0.055, SLOW = 0.15;

/**
 * Petite voile de speed riding. Au sol elle allège les skis ; les deux poignées tirées, elle décolle.
 * En l'air c'est un planeur chargé (finesse 3 environ, 60 km/h bras hauts) : rien ne le fait monter que sa vitesse.
 * Tirer donne une ressource puis ralentit ; relâcher laisse plonger ; un virage coûte de la hauteur ; trop lent, trop cabré, elle décroche.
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
  stalled = 0;                 // décrochage, 0..1
  private cl = 0.28; private pitch = FREE; private nose = 0; private spin = 0; private sink = 0; private aim = 0; private tapped = 0; private since = 9;
  private swing = new THREE.Vector3(); private goal = new THREE.Vector3(); private u = new THREE.Vector3(); private r = new THREE.Vector3(); private f = new THREE.Vector3(); private d = new THREE.Vector3();

  reset() { this.fill = this.pull = this.side = this.bank = this.load = this.rolls = 0; this.roll = -1; this.low = false; this.up.set(0, 1, 0); this.swing.set(0, 0, 0); this.cl = 0.28; this.pitch = FREE; this.nose = this.spin = this.sink = this.stalled = 0; this.since = 9; this.lit = false; }

  get flying() { return this.out && this.fill > 0.5; }

  private grip(dt: number, inp: SkiInput, air: boolean) { this.pull = damp(this.pull, inp.jumpHeld ? 1 : air && inp.brake ? 0.45 : 0, 6, dt); this.side = damp(this.side, inp.steer, 8, dt); }

  /** Sur la neige : freine un peu et rend ce que la voile porte (m/s²). */
  tow(dt: number, inp: SkiInput, v: THREE.Vector3, a: THREE.Vector3) {
    const speed = v.length(), q = 0.5 * RHO * AREA * speed * speed * this.fill ** 2; this.grip(dt, inp, false); this.since += dt; this.rolls = 0; this.roll = -1; this.bank = damp(this.bank, 0, 5, dt);
    this.nose = this.spin = this.sink = this.stalled = 0;
    // poignées lâches, le skieur la garde à plat au-dessus de lui : elle porte peu
    this.cl = damp(this.cl, inp.jumpHeld ? SLOPE * PULL + CAMBER : inp.tuck ? 0.1 : inp.brake ? 0.15 : 0.28, inp.jumpHeld ? 10 : 8, dt); this.pitch = clamp((this.cl - CAMBER * this.pull) / SLOPE, 0, PULL);
    a.addScaledVector(v, -q * (0.07 + INDUCED * this.cl * this.cl + FLAPS * this.pull * this.pull) / Math.max(speed, 1));
    return Math.min(2 * G, q * this.cl);
  }

  /** En l'air : fait évoluer la vitesse. */
  fly(dt: number, inp: SkiInput, v: THREE.Vector3, high: number) {
    this.grip(dt, inp, true);
    const { u, r, f } = this, speed = Math.max(0.5, v.length()), q = 0.5 * RHO * AREA * speed * speed * this.fill ** 2, side = Math.abs(this.side);
    this.taps(dt, inp.aim, high, speed);
    f.copy(v).divideScalar(speed); u.copy(UP).addScaledVector(f, -f.y); if (u.lengthSq() < 0.01) u.set(0, 1, 0); u.normalize(); r.crossVectors(f, u);
    // roulis : la voile s'incline avec du retard, plus vive quand elle va vite ; au ras de la neige on garde de la marge
    const quick = 3 * clamp(speed / 16, 0.45, 1.35), lean = this.roll < 0 ? inp.steer * lerp(0.5, 1.02, smoothstep(high, 3, 18)) : 0;
    this.spin += (quick * quick * (lean - this.bank) - 1.6 * quick * this.spin) * dt; this.bank += this.spin * dt;
    if (this.roll >= 0) { this.roll += dt / TURN; if (this.roll >= 1) { this.roll = -1; this.rolls++; } }
    const tilt = this.bank + this.angle * this.way, up = Math.cos(tilt);
    // profil : l'incidence fait la portance, jusqu'au décrochage
    const camber = CAMBER * this.pull + 0.1 * side, limit = 0.36 - 0.08 * this.pull, past = smoothstep(this.pitch, limit, limit + 0.14); this.stalled = damp(this.stalled, past, 6, dt);
    const cl = Math.max(-0.1, SLOPE * Math.min(this.pitch, limit + 0.05) + camber) * (1 - 0.5 * past);
    const cd = BARE + INDUCED * cl * cl + FLAPS * this.pull * this.pull + 0.05 * side * side + (inp.brake && !inp.jumpHeld ? 0.1 : 0) + 0.45 * past;
    const lift = Math.min(MOST * G, q * cl * (this.roll < 0 ? 1 : 1 + 0.5 * up)), drag = Math.min(q * cd + 0.5 * RHO * 0.42 / 82 * (1 - this.fill) * speed * speed, speed / dt * 0.2);
    // tangage : le pilote pend sous la voile et la ramène à son incidence ; la trajectoire suit avec du retard
    const aim = inp.jumpHeld ? PULL : inp.brake ? SLOW : inp.tuck || inp.push ? DIVE : FREE, w = clamp(0.22 * speed, 1.6, 5), bend = (lift * up - G * Math.hypot(f.x, f.z)) / speed;
    this.nose += (w * w * (aim - this.pitch) - 1.3 * w * (this.nose - bend)) * dt; this.pitch = clamp(this.pitch + (this.nose - bend) * dt, -0.12, 0.7);
    this.load = lift / G; this.sink = Math.atan2(drag, Math.max(0.5, lift)) + 0.9 * (this.pitch - aim);
    v.addScaledVector(u, up * lift * dt).addScaledVector(r, Math.sin(tilt) * lift * dt).addScaledVector(f, -drag * dt); v.y -= G * dt;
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
      // sous voile, tout est en ligne avec la force de l'air : la voile recule quand on tire, plonge devant quand on relâche
      f.copy(sk.vel).normalize(); u.copy(UP).addScaledVector(f, -f.y).normalize(); r.crossVectors(f, u); const a = this.bank + this.angle * this.way, back = clamp(this.sink, -0.5, 0.9);
      goal.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(r, Math.sin(a)).multiplyScalar(Math.cos(back)).addScaledVector(f, -Math.sin(back)).normalize();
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
