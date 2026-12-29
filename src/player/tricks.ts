import * as THREE from 'three';
import type { Input } from '../input';
import type { Gesture } from './gesture';
import type { Skier } from './skier';
import { labelOf, BASIC, SPIN_SLOTS, STYLES, STYLE_IDS, STYLE_SLOTS, turnOf, type FigureId, type Kit, type Spin, type SpinSlot, type Style } from './figures';

const { smoothstep, clamp } = THREE.MathUtils;

/** Un saut court se tourne plus vite, jusqu'à 82 % de la durée normale. */
const QUICK = 0.82, SPARE = 0.06;
/** Temps de vol nécessaire pour finir une rotation (s). */
export const airFor = (id: Spin) => turnOf(id).time * QUICK + SPARE;

const CORK = new THREE.Vector3(0.35, 0.8, -0.5).normalize(), RODEO = new THREE.Vector3(-0.78, 0.6, 0.18).normalize(), HIPS = 0.85;
const TAU = Math.PI * 2;
/** L'élan est donné à la lèvre : la rotation part vite, s'accélère regroupé, puis flotte avant la neige. */
const turned = (r: number) => r * (0.6 + r * (1.8 - 1.4 * r));
/** Figures qui se tournent par le côté ou l'avant : le regard y suit une autre voie que l'épaule. */
const NOD = { front: 0.5, crepe: 0.2, flip: -0.62, dflip: -0.62, laid: -0.72, broche: 0, lincoln: -0.1 } as Partial<Record<Spin, number>>;

const MIRROR = [new THREE.Vector3(1, 1, 1), new THREE.Vector3(1, -1, -1)];

/** Part de tour manquante ou en trop : au-delà de `SHAKY` la réception est limite, au-delà de `FAIL` c'est la chute. */
const SHAKY = 0.03, FAIL = 0.09;

/** `made` : figures réussies. */
export interface Landing { ok: boolean; shaky?: boolean; title: string; sub: string; score: number; made: FigureId[]; }

export class Tricks {
  points = 0;
  /** Ce que vaut la figure ivre selon les verres bus. */
  stakeUp = 1;
  /** Figure attribuée à chaque direction. */
  kit: Kit = BASIC;
  spin: Spin | null = null;
  /** Avancement de la rotation, 0..1. */
  rotation = 0;
  style: Style | null = null;
  /** Sens de la rotation : 1 vers la gauche, -1 vers la droite. */
  side = 1;
  readonly weight = Object.fromEntries(STYLE_IDS.map(id => [id, 0])) as Record<Style, number>;
  /** Figure commencée à cette image, pour le son. */
  started: Spin | Style | null = null;
  private time = 1;           // durée de la rotation en cours (s)
  private queued: SpinSlot | null = null;
  private held = 0;
  private whip = 0; private spot = 0; private lead = 0; private nod = 0; private laid = 0;
  private since = 1;          // depuis la fin de la dernière rotation (s)
  private combo: { id?: FigureId; name: string; points: number }[] = [];

  reset() { this.points = 0; this.clear(); }

  clear() {
    this.spin = this.queued = this.style = null; this.rotation = this.held = 0; this.combo = [];
    this.whip = this.lead = this.nod = this.laid = 0;
  }

  private worth(id: Spin) { const t = turnOf(id); return Math.round(t.points * (t.drunk ? this.stakeUp : 1)); }
  /** Part de la figure en cours, pour regrouper le corps au milieu de la rotation. */
  get gather() { return smoothstep(this.rotation, 0.06, 0.32) * (1 - smoothstep(this.rotation, 0.6, 0.9)); }
  get active() { return this.spin !== null || this.weight.superman > 0.02 || this.weight.crawl > 0.02 || this.weight.sieste > 0.02; }
  /** Ce que rapporterait le saut si tout passe. */
  get stake() {
    const now = [...this.combo.map(c => c.points), ...(this.spin ? [this.worth(this.spin)] : []), ...(this.style ? [STYLES[this.style].points] : [])];
    return now.reduce((a, b) => a + b, 0) * now.length;
  }
  /** Attitude du corps : regroupé, en étoile ou allongé selon la rotation. */
  get posture() {
    const w = { ...this.weight, spin: 0, flip: 0, side: this.side, whip: this.whip, spot: this.spot, lead: this.lead, nod: this.nod, laid: this.laid, cheers: 0 }, g = this.gather, { spin } = this; if (!spin) return w;
    if (spin === 'helico' || spin === 'crepe') w.eagle = Math.max(w.eagle, Math.min(1, g * 1.6));
    else if (spin === 'broche') w.superman = Math.max(w.superman, Math.min(1, g * 1.6));
    else if (spin === 'tournee') { const r = this.rotation; w.cheers = smoothstep(r, 0.02, 0.14) * (1 - smoothstep(r, 0.84, 0.98)); w.daffy = Math.max(w.daffy, 0.4 * g); w.spin = 0.2 * g; w.nod += 0.3 * g * Math.sin(r * 26); }
    else if (spin === 'laid') w.flip = 0.12 * g;
    else if (spin === 'cork3') { w.spin = 0.45 * g; w.croise = Math.max(w.croise, 0.85 * g * (1 - Math.max(...STYLE_IDS.map(id => this.weight[id])))); }
    else if (spin === 'dspin' || spin === 'lincoln') { w.flip = 0.6 * g; w.spin = 0.55 * g; }
    else if (turnOf(spin).slot === 'flip' || spin === 'front') w.flip = g;
    else w.spin = g;
    return w;
  }
  get label() {
    const parts = [];
    if (this.spin) parts.push(`${turnOf(this.spin).name} ${Math.round(this.rotation * 100)} %`);
    if (this.style) parts.push(labelOf(this.style));
    return parts.join(' · ');
  }

  /** Temps restant de la rotation en cours (s). */
  get spinLeft() { return this.spin ? (1 - this.rotation) * this.time : 0; }
  canTurnInto(slot: SpinSlot) { return slot === 'cork' && this.spin !== null && turnOf(this.spin).slot !== 'cork' && this.rotation * this.time < 0.13; }
  /** Le saut est trop court pour la figure choisie : on lance la plus simple de cette direction. */
  private pick(slot: SpinSlot, sk: Skier): Spin { const id = this.kit[slot] as Spin; return sk.airLeft >= airFor(id) ? id : slot; }
  private begin(slot: SpinSlot, sk: Skier) { const id = this.spin = this.started = this.pick(slot, sk), { time } = turnOf(id); this.time = clamp(sk.airLeft - SPARE, time * QUICK, time); }

  /** Phases du geste : bras fouettés, regard en avance, puis corps ouvert face à la réception. */
  private shape(dt: number, sk: Skier) {
    const { spin, rotation: r } = this, ease = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
    const flying = sk.airborne, elapsed = r * this.time;
    let lead = 0, nod = 0;
    if (spin) {
      const t = turnOf(spin), left = (1 - turned(r)) * t.turns * TAU, k = NOD[spin];
      if (k === undefined || spin === 'lincoln') lead = this.side * Math.min(left, k === undefined ? 1.2 : 0.5);
      // tête en arrière jusqu'à voir la neige ; en salto avant, menton rentré puis relevé
      if (k !== undefined) nod = k < 0 ? k * (1 - smoothstep(r, 0.82, 1)) : k * (1 - 1.7 * smoothstep(r, 0.5, 0.8));
      else nod = spin === 'spin' || spin === 'spin720' ? 0.1 : -0.22 * (1 - smoothstep(r, 0.7, 1)) + 0.2 * smoothstep(r, 0.7, 0.95);
    }
    this.whip = ease(this.whip, spin && NOD[spin] === undefined ? 1 - smoothstep(elapsed, 0.1, 0.3) : 0, 20);
    this.spot = ease(this.spot, !flying ? 0 : spin ? smoothstep(r, 0.6, 0.85) : sk.airTime > 0.35 ? 1 : 0, 9);
    this.lead = ease(this.lead, lead, 16); this.nod = ease(this.nod, nod, 13);
    this.laid = ease(this.laid, spin === 'laid' ? smoothstep(r, 0.02, 0.15) * (1 - smoothstep(r, 0.78, 0.98)) : 0, 10);
  }

  update(dt: number, sk: Skier, inp: Input, gesture: Gesture, wasFlying: boolean): Landing | null {
    this.started = null;
    let result: Landing | null = null;
    this.since += dt;
    if (sk.airborne) {
      const asked = gesture.spin ?? SPIN_SLOTS.find(id => inp.hit(id));
      if (asked && this.canTurnInto(asked)) { const elapsed = this.rotation * this.time; if (gesture.spin) this.side = gesture.side; this.begin(asked, sk); this.rotation = elapsed / this.time; }
      else if (asked && !this.spin) { if (gesture.spin) this.side = gesture.side; this.begin(asked, sk); this.rotation = 0; }
      else if (asked && this.rotation > 0.2) this.queued = asked;
      if (this.spin) {
        const id = this.spin, { name } = turnOf(id), points = this.worth(id), { grab: _, ...open } = this.weight;
        // corps ouvert, on tourne moins vite
        this.rotation += dt / this.time * (1 - 0.3 * Math.max(...Object.values(open))); this.since = 0;
        if (this.rotation >= 1) {
          this.combo.push({ id, name, points });
          this.spin = null; this.rotation = 0;
          if (this.queued) this.begin(this.queued, sk);
          this.queued = null;
        }
      }
      const slot = gesture.style ?? STYLE_SLOTS.find(id => inp.held(id)), wanted = slot ? this.kit[slot] as Style : undefined;
      if (this.style && wanted !== this.style) this.release();
      if (!this.style && sk.airTime > 0.1 && sk.airLeft > 0.35) {
        const style = wanted;
        if (style) { this.style = this.started = style; this.held = 0; }
      }
      if (this.style) this.held += dt;
    } else if (wasFlying) result = this.land(sk);
    for (const id of STYLE_IDS) {
      const goal = this.style === id ? 1 : 0;
      this.weight[id] += clamp(goal - this.weight[id], -dt * 7, dt * 5.5);
    }
    this.shape(dt, sk);
    return result;
  }

  private release() {
    if (this.held > 0.25) { const s = STYLES[this.style!]; this.combo.push({ id: this.style!, name: labelOf(this.style!), points: Math.round((s.points + 300 * (this.held - 0.25)) / 10) * 10 }); }
    this.style = null; this.held = 0;
  }

  private land(sk: Skier): Landing | null {
    let missed = '', shaky = '';
    const greedy = this.combo.length > 0 || this.style !== null;
    if (this.spin) {
      const s = turnOf(this.spin), done = turned(this.rotation) * s.turns, part = done % 1;
      const off = s.whole ? s.turns - done : Math.min(part, 1 - part);
      if (off > FAIL) missed = greedy ? 'Trop gourmand : une figure de moins passait' : 'La rotation n\'était pas finie';
      else if (off > SHAKY) shaky = 'Rotation finie de justesse';
      if (missed) { /* rien de compté */ } else if (Math.round(done) === s.turns) this.combo.push({ id: this.spin, name: s.name, points: this.worth(this.spin) });
      else if (Math.round(done) > 0) { const n = Math.round(done); this.combo.push({ name: s.part?.(n) ?? `${s.name} écourté`, points: Math.round(s.points * n / s.turns / 10) * 10 }); }
    }
    const pose = Math.max(...Object.values(this.weight));
    if (this.style && pose > 0.45) missed ||= 'Relâche la pose avant de toucher la neige';
    else if (pose > 0.3) shaky ||= 'Pose relâchée de justesse';
    if (this.combo.length && this.since < 0.07) shaky ||= 'Réception au dernier moment';
    // une réception limite ne pardonne pas quand on retombe lourdement
    if (shaky && sk.impact > 0.62) missed ||= `${shaky}, et la chute était haute`;
    this.style = null;
    const tried = this.spin !== null || this.combo.length > 0 || !!missed;
    if (missed) sk.crash();
    let result: Landing | null = null;
    if (sk.fallen > 0) { if (tried) result = { ok: false, title: 'Réception ratée', sub: missed || 'Garde les skis dans l\'axe', score: 0, made: [] }; }
    else if (this.combo.length) {
      const score = Math.round(this.combo.reduce((sum, c) => sum + c.points, 0) * this.combo.length * (shaky ? 0.5 : 1) / 10) * 10;
      this.points += score;
      result = { ok: true, shaky: !!shaky, title: this.combo.map(c => c.name).join(' + '), sub: `${shaky ? `${shaky} · ` : ''}+${score} pts · Total ${this.points} pts`, score, made: this.combo.flatMap(c => c.id ?? []) };
    } else if (shaky) result = { ok: true, shaky: true, title: 'Tout juste', sub: shaky, score: 0, made: [] };
    if (shaky && sk.fallen <= 0) {
      // rattrapée : on y laisse de la vitesse
      sk.vel.multiplyScalar(0.72); sk.landed = 0.55; sk.impact = Math.max(sk.impact, 0.6);
    }
    this.clear();
    return result;
  }

  private axis = new THREE.Vector3();
  /** Fait tourner le skieur autour de ses hanches. */
  apply(root: THREE.Object3D) {
    const { spin } = this, flat = smoothstep(Math.max(this.weight.superman, this.weight.crawl), 0, 1), back = smoothstep(this.weight.sieste, 0, 1);
    if (!spin && flat <= 0 && back <= 0) return;
    root.translateY(HIPS);
    if (spin) {
      const { side } = this, f = turned(this.rotation), angle = f * TAU * turnOf(spin).turns, tilt = smoothstep(this.rotation, 0, 0.22) * (1 - smoothstep(this.rotation, 0.78, 1));
      if (spin === 'spin' || spin === 'spin720') root.rotateY(side * angle);
      else if (spin === 'cork' || spin === 'dcork') root.rotateOnAxis(this.axis.copy(CORK).multiply(MIRROR[side < 0 ? 1 : 0]), angle);
      else if (spin === 'rodeo') root.rotateOnAxis(this.axis.copy(RODEO).multiply(MIRROR[side < 0 ? 1 : 0]), angle);
      // le corps vrille sur sa longueur pendant que cette longueur bascule par-dessus l'épaule
      else if (spin === 'dspin') { root.rotateOnAxis(this.axis.set(-0.86, 0, -0.5 * side).normalize(), f * TAU); root.rotateY(side * angle); }
      // couché sur le côté au milieu du tour, sans jamais passer la tête en bas
      else if (spin === 'cork3') { root.rotateOnAxis(this.axis.set(-0.8, 0, -0.6 * side), 1.35 * Math.sin(Math.PI * f)); root.rotateY(side * angle); }
      else if (spin === 'lincoln') root.rotateZ(-side * angle);
      else if (spin === 'helico') { root.rotateY(side * angle); root.rotateX(1.5 * tilt); }
      else if (spin === 'broche') { root.rotateX(1.45 * tilt); root.rotateY(angle); }
      else if (spin === 'toupie') { root.rotateOnAxis(this.axis.set(Math.cos(angle * 0.4), 0, Math.sin(angle * 0.4)), 0.75 * tilt); root.rotateY(angle); }
      // l'axe tourne à rebours et penche de plus en plus ; la vrille hésite deux fois avant de repartir
      else if (spin === 'tournee') { const a = -side * f * TAU, reel = angle + 0.85 * Math.sin(2 * f * TAU); root.rotateOnAxis(this.axis.set(Math.cos(a), 0, Math.sin(a)), (0.55 + 0.5 * f) * tilt); root.rotateY(side * reel); }
      else root.rotateX(turnOf(spin).slot === 'flip' ? -angle : angle);
    }
    root.rotateX(1.2 * flat - 1.4 * back);
    root.translateY(-HIPS);
  }
}
