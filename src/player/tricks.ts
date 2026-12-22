import * as THREE from 'three';
import type { Input } from '../input';
import type { Gesture } from './gesture';
import type { Skier } from './skier';

const { smoothstep, clamp } = THREE.MathUtils;

/** Rotations : une à la fois, à finir avant de toucher la neige. */
const SPINS = {
  spin: { name: '360°', time: 0.72, turns: 1, points: 360 },
  flip: { name: 'Salto arrière', time: 0.87, turns: 1, points: 500 },
  front: { name: 'Salto avant', time: 0.87, turns: 1, points: 550 },
  cork: { name: 'Cork 720', time: 1.12, turns: 2, points: 900 },
};
/** Figures tenues : elles rapportent tant que la touche reste enfoncée, seules ou pendant une rotation. */
const STYLES = {
  grab: { name: 'Mute grab', points: 200 },
  eagle: { name: 'Aigle écarté', points: 150 },
  daffy: { name: 'Daffy', points: 200 },
  superman: { name: 'Superman', points: 300 },
};
export type Spin = keyof typeof SPINS;
export type Style = keyof typeof STYLES;
export const SPIN_IDS = Object.keys(SPINS) as Spin[], STYLE_IDS = Object.keys(STYLES) as Style[];
/** Un saut court se tourne plus vite, jusqu'à 70 % de la durée normale. */
const QUICK = 0.7, SPARE = 0.06;
/** Temps de vol nécessaire pour finir une rotation (s). */
export const airFor = (id: Spin) => SPINS[id].time * QUICK + SPARE;
export const trickName = (id: Spin | Style) => (id in SPINS ? SPINS[id as Spin] : STYLES[id as Style]).name;

const CORK = new THREE.Vector3(0.35, 0.8, -0.5).normalize(), HIPS = 0.85;

export interface Landing { ok: boolean; title: string; sub: string; score: number; }

export class Tricks {
  points = 0;
  spin: Spin | null = null;
  /** Avancement de la rotation, 0..1. */
  rotation = 0;
  style: Style | null = null;
  readonly weight: Record<Style, number> = { grab: 0, eagle: 0, daffy: 0, superman: 0 };
  /** Figure commencée à cette image, pour le son. */
  started: Spin | Style | null = null;
  private time = 1;           // durée de la rotation en cours (s)
  private queued: Spin | null = null;
  private held = 0;
  private combo: { name: string; points: number }[] = [];

  reset() { this.points = 0; this.clear(); }

  private clear() {
    this.spin = this.queued = this.style = null; this.rotation = this.held = 0; this.combo = [];
  }

  /** Part de la figure en cours, pour regrouper le corps au milieu de la rotation. */
  get gather() { return Math.sin(Math.PI * this.rotation) ** 2; }
  get active() { return this.spin !== null || this.weight.superman > 0.02; }
  get label() {
    const parts = [];
    if (this.spin) parts.push(`${SPINS[this.spin].name} ${Math.round(this.rotation * 100)} %`);
    if (this.style) parts.push(STYLES[this.style].name);
    return parts.join(' · ');
  }

  /** Temps restant de la rotation en cours (s). */
  get spinLeft() { return this.spin ? (1 - this.rotation) * this.time : 0; }
  canTurnInto(id: Spin) { return id === 'cork' && this.spin !== null && this.spin !== 'cork' && this.rotation * this.time < 0.13; }
  private begin(id: Spin, sk: Skier) { this.spin = this.started = id; this.time = clamp(sk.airLeft - SPARE, SPINS[id].time * QUICK, SPINS[id].time); }

  update(dt: number, sk: Skier, inp: Input, gesture: Gesture, wasFlying: boolean): Landing | null {
    this.started = null;
    let result: Landing | null = null;
    if (sk.airborne) {
      const asked = gesture.spin ?? SPIN_IDS.find(id => inp.hit(id));
      if (asked && this.canTurnInto(asked)) { const elapsed = this.rotation * this.time; this.begin(asked, sk); this.rotation = elapsed / this.time; }
      else if (asked && !this.spin) { this.begin(asked, sk); this.rotation = 0; }
      else if (asked && this.rotation > 0.45) this.queued = asked;
      if (this.spin) {
        const s = SPINS[this.spin];
        this.rotation += dt / this.time;
        if (this.rotation >= 1) {
          this.combo.push(s);
          this.spin = null; this.rotation = 0;
          if (this.queued) this.begin(this.queued, sk);
          this.queued = null;
        }
      }
      // la pose se relâche d'elle-même avant la neige
      const wanted = gesture.style ?? STYLE_IDS.find(id => inp.held(id));
      if (this.style && (wanted !== this.style || sk.airLeft < 0.25)) this.release();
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
    return result;
  }

  private release() {
    if (this.held > 0.25) { const s = STYLES[this.style!]; this.combo.push({ name: s.name, points: Math.round((s.points + 300 * (this.held - 0.25)) / 10) * 10 }); }
    this.style = null; this.held = 0;
  }

  private land(sk: Skier): Landing | null {
    let missed = '';
    if (this.spin) {
      const s = SPINS[this.spin], turned = smoothstep(this.rotation, 0, 1) * s.turns, part = turned % 1;
      if (part > 0.05 && part < 0.95) missed = 'Termine ta rotation avant de toucher la neige';
      else if (Math.round(turned) === s.turns) this.combo.push(s);
      else if (Math.round(turned) > 0) this.combo.push({ name: 'Cork 360', points: 450 });
    }
    if (this.style && Math.max(...Object.values(this.weight)) > 0.6) missed ||= 'Relâche la figure avant de toucher la neige';
    this.style = null;
    const tried = this.spin !== null || this.combo.length > 0 || !!missed;
    if (missed) sk.crash();
    let result: Landing | null = null;
    if (sk.fallen > 0) { if (tried) result = { ok: false, title: 'Réception ratée', sub: missed || 'Garde les skis dans l\'axe', score: 0 }; }
    else if (this.combo.length) {
      const score = this.combo.reduce((sum, c) => sum + c.points, 0) * this.combo.length;
      this.points += score;
      result = { ok: true, title: this.combo.map(c => c.name).join(' + '), sub: `+${score} pts · Total ${this.points} pts`, score };
    }
    this.clear();
    return result;
  }

  /** Fait tourner le skieur autour de ses hanches. */
  apply(root: THREE.Object3D) {
    const { spin } = this, lying = smoothstep(this.weight.superman, 0, 1);
    if (!spin && lying <= 0) return;
    root.translateY(HIPS);
    if (spin) {
      const angle = smoothstep(this.rotation, 0, 1) * Math.PI * 2 * SPINS[spin].turns;
      if (spin === 'spin') root.rotateY(angle);
      else if (spin === 'cork') root.rotateOnAxis(CORK, angle);
      else root.rotateX(spin === 'flip' ? -angle : angle);
    }
    root.rotateX(1.2 * lying);
    root.translateY(-HIPS);
  }
}
