import * as THREE from 'three';
import type { Input } from '../input';
import type { Drive, Sled } from './sled';

const { clamp, damp } = THREE.MathUtils, TAU = Math.PI * 2;

export type Stunt = 'nohander' | 'superman' | 'tsunami' | 'whip' | 'cancan' | 'backflip';
/** Figures de motoneige freestyle ; `off` : on quitte la selle, à finir avant de toucher la neige. */
export const STUNTS: Record<Stunt, { name: string; short: string; points: number; way: string; note: string; off?: boolean }> = {
  nohander: { name: 'No-hander', short: 'No hander', points: 400, way: '', note: 'Mains lâchées, bras grands ouverts', off: true },
  superman: { name: 'Superman', short: 'Superman', points: 900, way: '↑', note: 'Corps tendu derrière le guidon', off: true },
  tsunami: { name: 'Tsunami', short: 'Tsunami', points: 1300, way: '↗ ↖', note: 'À la verticale au-dessus du guidon', off: true },
  whip: { name: 'Whip', short: 'Whip', points: 500, way: '← →', note: 'La machine part en travers, puis revient droite' },
  cancan: { name: 'Can-can', short: 'Can-can', points: 600, way: '↙ ↘', note: 'Une jambe passe par-dessus la selle', off: true },
  backflip: { name: 'Backflip', short: 'Backflip', points: 1500, way: '↓', note: 'Un tour en arrière avec la machine' },
};
/** Figure de chaque direction, dans le sens horaire depuis le haut. */
export const WAYS: Stunt[] = ['superman', 'tsunami', 'whip', 'cancan', 'backflip', 'cancan', 'whip', 'tsunami'];
export type Holds = Record<Exclude<Stunt, 'whip' | 'backflip'>, number>;

const LONG = 0.85, LATE = 0.45;      // vol assez long pour une figure, puis trop tard pour en lancer une (s)
const HELD = 0.3, SWIPE = 28;        // pose comptée (s), glissé du pouce (px)
const NAMES: Record<number, string> = { 2: 'Double', 3: 'Triple' };

/** Un saut terminé. */
export interface Jump { title: string; points: number; air: number; far: number; loops: number; made: number; }

/** Figures en vol : on tient Espace et une direction, on relâche avant la neige. */
export class Stunts {
  /** Le saut est assez long pour une figure. */
  open = false;
  /** Figure tenue en ce moment. */
  now: Stunt | null = null;
  readonly holds: Holds = { nohander: 0, superman: 0, tsunami: 0, cancan: 0 };
  /** Côté du whip et de la jambe : 1 à gauche, -1 à droite. */
  side = 1;
  private made: Stunt[] = []; private kept = 0; private loops = 0; private flip = 0; private rate = 0; private spent = false; private thumbs = 0; private dir = -1;
  private out: Drive = { gas: 0, brake: false, steer: 0 };

  reset() { this.open = false; this.now = null; this.made = []; this.kept = this.loops = this.flip = this.rate = 0; this.dir = -1; for (const k in this.holds) this.holds[k as keyof Holds] = 0; }

  /** Pas encore revenu sur la selle, 0..1. */
  get away() { const h = this.holds; return Math.max(h.superman, h.tsunami, h.cancan, h.nohander * 0.8); }

  /** Lit les commandes et place la machine ; `free` : ni traîneau ni passager. */
  update(dt: number, s: Sled, inp: Input, free: boolean): Drive {
    const { out, holds } = this, held = inp.down('jump') || inp.jumpHeld, x = (inp.down('right') ? 1 : 0) - (inp.down('left') ? 1 : 0), y = (inp.down('brake') ? 1 : 0) - (inp.down('forward') ? 1 : 0);
    if (!s.airborne) { this.open = false; this.now = null; this.dir = -1; this.spent = held; }
    else if (free) this.open ||= s.air.t + s.air.left >= LONG;
    let want: Stunt | null = null;
    if (this.open) {
      const { thumb } = inp, fresh = thumb.count !== this.thumbs, swipe = thumb.on && Math.hypot(thumb.x, thumb.y) > SWIPE; this.thumbs = thumb.count; if (fresh || !held && !thumb.on) this.dir = -1;
      if (!held) this.spent = false;
      const on = held && !this.spent || thumb.on && (thumb.steady || swipe), px = swipe ? thumb.x : x || Math.sign(inp.stick.on && Math.abs(inp.stick.x) > 0.5 ? inp.stick.x : 0), py = swipe ? thumb.y : y || Math.sign(inp.stick.on && Math.abs(inp.stick.y) > 0.5 ? inp.stick.y : 0);
      if (on) {
        if (px || py) { this.dir = (Math.round(Math.atan2(px, -py) / (Math.PI / 4)) + 8) % 8; if (px) this.side = px < 0 ? 1 : -1; }
        want = this.dir < 0 ? 'nohander' : WAYS[this.dir];
        if (want === 'backflip') { if (!this.rate && s.air.left > LATE) this.rate = TAU / clamp(s.air.left * 0.86, 1.05, 2); want = null; if (this.rate) this.now = 'backflip'; }
        else if (s.air.left < LATE && this.now !== want) want = null;
      }
      if (want !== this.now && !(this.rate && !want)) { this.now = want; this.kept = 0; }
      else if (!want && !this.rate) this.now = null;
      out.gas = on ? 0 : inp.push || inp.tuck ? 1 : 0; out.brake = !on && inp.brake; out.steer = on ? 0 : inp.steer;
    } else { this.now = null; out.gas = inp.push || inp.tuck ? 1 : 0; out.brake = inp.brake; out.steer = inp.steer; }
    for (const k in holds) { const id = k as keyof Holds; holds[id] = damp(holds[id], want === id ? 1 : 0, want === id ? 8 : 9, dt); if (holds[id] < 0.002) holds[id] = 0; }
    s.whip = damp(s.whip, want === 'whip' ? this.side : 0, want === 'whip' ? 5.5 : 6.5, dt);
    if (want && (want === 'whip' ? Math.abs(s.whip) : holds[want as keyof Holds]) > 0.75) { const was = this.kept; this.kept += dt; if (was < HELD && this.kept >= HELD && !this.made.includes(want)) this.made.push(want); }
    if (this.rate && s.airborne) {
      this.flip = Math.min(TAU, this.flip + this.rate * dt); s.loop = this.flip;
      if (this.flip >= TAU) { this.loops++; this.flip = this.rate = s.loop = 0; if (this.now === 'backflip') this.now = null; this.dir = -1; this.spent = held; }
    }
    return out;
  }

  /** Réception réussie : ce qui vaut des points. */
  land(s: Sled): Jump {
    // encore loin de la selle : la chute est dans la machine
    // le dernier quart de tour se finit sur la neige
    if (this.flip > TAU * 0.8) this.loops++;
    const { loops, made } = this, names = made.map(id => STUNTS[id].name), n = made.length + loops, { t: air, far } = s.air;
    if (loops) names.unshift(`${NAMES[loops] ? NAMES[loops] + ' b' : 'B'}ackflip`);
    const points = Math.round((made.reduce((p, id) => p + STUNTS[id].points, 0) + loops * loops * STUNTS.backflip.points) * (1 + 0.25 * Math.max(0, n - 1)) / 10) * 10;
    this.reset(); return { title: names.join(' + '), points, air, far, loops, made: n };
  }
}
