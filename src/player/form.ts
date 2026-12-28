import * as THREE from 'three';
import type { Skier, SkiInput } from './skier';

const { clamp, lerp, smoothstep: ss } = THREE.MathUtils;
const TAU = Math.PI * 2;
const SWING = 0.16;      // du début du geste au contact du bâton (s)
const BITE = 0.36;       // angle à partir duquel la carre mord (rad)
const SWAY = 8.5;        // vivacité du basculement du corps (1/s)
const RATTLE = 9.6;      // battements par seconde dans la boucle « ski-chatter »

export type Beat = 'pole' | 'bite' | 'stop' | 'pop' | 'land' | 'step' | 'swing' | 'bump';
/** Un bruit à jouer dans `after` secondes ; `side` : -1 gauche .. 1 droite. */
export interface Cue { beat: Beat; force: number; side: number; after: number; }

/** Un bâton : lancé, planté à un point fixe de la neige, puis relâché. */
class Stick {
  readonly tip = new THREE.Vector3();     // pointe : repère du monde une fois plantée, du skieur sinon
  state: 'idle' | 'swing' | 'planted' = 'idle';
  weight = 0; t = 0; contact = 0; cued = false; force = 0; back = 0; reach = 0;
}

/**
 * Geste du skieur : appuis, carres, plantés de bâton, amorti. Le corps et les sons lisent les mêmes instants ;
 * un contact est annoncé un peu avant d'avoir lieu, pour compenser le retard de la sortie audio.
 */
export class Form {
  flex = 0.2; lean = 0; twist = 0; gaze = 0; wedge = 0; shake = 0; chatter = 0; spread = 0;
  /** Appel d'un saut : ramassé bras derrière, buste armé à l'opposé du virage, bras lancés, puis choc encaissé. */
  load = 0; coil = 0; toss = 0; absorb = 0;
  /** Sans bâtons, on pousse du pied ou de la main. */
  poles = true;
  readonly sticks = [new Stick(), new Stick()];      // droite, gauche
  readonly cues: Cue[] = [];
  /** Pointes qui viennent de toucher la neige. */
  readonly touched: THREE.Vector3[] = [];
  private leanV = 0; private turn = 0; private straight = 0; private armed = false; private rest = 0; private edge = 0;
  private skidding = 0; private entry = 0; private airborne = false; private air = 0; private announced = false;
  private squash = 0; private squashV = 0; private bumped = 0; private phase = 0; private stepped = 0; private speed = 0;
  private last = -1; private vel = new THREE.Vector3(); private v = new THREE.Vector3(); private inv = new THREE.Matrix4();

  constructor(private ground: (x: number, z: number) => number) { }

  private cue(beat: Beat, force: number, side = 0, after = 0) { this.cues.push({ beat, force: clamp(force, 0, 1), side, after: Math.max(0, after) }); }

  private reset(sk: Skier) {
    this.load = this.coil = this.toss = this.absorb = 0;
    this.lean = this.leanV = this.twist = this.gaze = this.wedge = this.shake = this.chatter = this.spread = 0;
    this.turn = this.rest = this.edge = this.skidding = this.squash = this.squashV = this.air = this.phase = this.stepped = 0;
    this.armed = this.announced = false; this.airborne = sk.airborne; this.flex = sk.crouch; this.speed = sk.speed; this.vel.copy(sk.vel);
    for (const s of this.sticks) { s.state = 'idle'; s.weight = 0; }
  }

  /** `root` : skieur posé sur la pente ; `lead` : avance à donner aux sons (s). */
  update(t: number, dt: number, sk: Skier, inp: SkiInput, root: THREE.Object3D, lead: number) {
    this.cues.length = this.touched.length = 0;
    if (dt <= 0) return;
    if (this.last < 0 || t - this.last > 0.25) this.reset(sk);
    this.last = t;
    const soon = (eta: number) => eta <= lead + dt, up = sk.fallen <= 0;
    const ground = !sk.airborne && up, v = sk.speed, firm = 1 - sk.powder;
    const ease = (from: number, to: number, rate: number) => from + (to - from) * (1 - Math.exp(-rate * dt));
    this.rest -= dt; this.bumped -= dt;

    this.leap(sk, up, soon, lead);

    // ----- dérapage : le corps se couche à l'opposé du glissement et reste tourné vers la descente
    const drift = ground && v > 0.6 ? Math.atan2(sk.vel.x, sk.vel.z) - sk.heading : 0;
    const skew = clamp(Math.atan2(Math.sin(drift), Math.cos(drift)), -1.35, 1.35) * ss(v, 0.6, 2.5);
    const slide = ground ? clamp(sk.slip / 4, -1, 1) * sk.skid : 0;
    const carved = ground ? sk.edge * (0.35 + 0.65 * Math.min(1, v / 10)) : 0;
    // le corps bascule comme une masse : il part doucement, passe d'un côté à l'autre et se pose sans à-coup
    this.leanV += (SWAY * SWAY * (clamp(carved + slide * 0.62, -1.1, 1.1) - this.lean) - 2 * SWAY * this.leanV) * dt;
    this.lean += this.leanV * dt;
    this.twist = ease(this.twist, skew * 0.62 + this.lean * 0.26, 9);
    this.gaze = ease(this.gaze, skew * 0.85 - (ground ? sk.edge : 0) * 0.32, 9);
    this.spread = ease(this.spread, ground ? Math.min(1, sk.skid) : 0, 12);
    this.wedge = ease(this.wedge, ground && inp.brake && v > 0.15 && v <= 2.6 && Math.abs(skew) < 0.6 ? 1 : 0, 9);

    // ----- appel : les bras reculent pendant que les jambes se chargent, puis montent avec la détente
    const lip = ground && v > 6 && !!sk.env.lip?.(sk.pos, sk.vel), charged = Math.max(sk.jumpCharge, lip ? 1 : 0);
    this.load = ease(this.load, ground ? charged : 0, ground ? 9 : 22);
    this.coil = ease(this.coil, ground && charged > 0.15 && Math.abs(inp.steer) > 0.3 ? Math.sign(inp.steer) * 0.5 * charged : 0, ground ? 8 : 16);
    this.toss = ease(this.toss, sk.airborne && !sk.lifted && sk.airTime < 0.26 ? 1 : 0, sk.airborne && sk.airTime < 0.26 ? 24 : 6);
    this.absorb = ease(this.absorb, ground ? Math.min(1, sk.landed * (1.2 + 1.8 * sk.impact)) : 0, 14);

    // ----- changement de carre, puis la carre mord
    const steer = Math.abs(inp.aim) > 0.3 ? Math.sign(inp.aim) : 0;
    this.straight = steer ? 0 : this.straight + dt;
    if (this.straight > 1.1) this.turn = 0;
    const poling = sk.polePhase >= 0, free = ground && !poling && !sk.stepping && !inp.brake;
    if (steer && steer !== this.turn && ground) {
      this.turn = steer; this.armed = true;
      if (this.poles && free && v > 3.5 && v < 27 && sk.tuckAmt < 0.35 && this.rest <= 0) {
        // d'un virage à l'autre, le bâton touche juste avant que les skis passent à plat
        this.throw(steer > 0 ? 0 : 1, SWING + 0.08 * Math.max(0, -inp.steer * steer), 0.35 + 0.4 * Math.min(1, v / 16), 0.62, -0.4); this.rest = 0.45;
      }
    }
    const angle = sk.edge * this.turn, rate = (angle - this.edge * this.turn) / dt;
    if (this.armed && ground && v > 4 && (angle >= BITE || (rate > 0.5 && soon((BITE - angle) / rate)))) {
      this.armed = false;
      this.cue('bite', Math.min(1, v / 18) * (0.45 + 0.55 * firm), -this.turn * 0.35, angle >= BITE ? 0 : (BITE - angle) / rate - lead);
    }
    this.edge = sk.edge;

    // ----- freinage : prise d'appui, raclement, puis la neige retombe à l'arrêt
    if (ground && sk.skid > 0.3 && inp.brake && v > 2.5) {
      if (!this.skidding) { this.entry = v; this.cue('bite', 0.35 + Math.min(0.65, v / 20)); }
      this.skidding += dt; this.armed = false;
    } else if (this.skidding && ground) {
      const slowing = (this.speed - v) / dt, eta = v <= 0.7 ? 0 : slowing > 0.5 ? (v - 0.7) / slowing : 9;
      if (!inp.brake && v > 2.5) this.skidding = 0;
      else if (soon(eta)) { if (this.skidding > 0.2) this.cue('stop', this.entry / 16, 0, eta - lead); this.skidding = 0; }
    } else this.skidding = 0;

    // ----- jambes : extension au changement de carre, flexion sous la charge, amorti des bosses
    const an = ground && this.air <= 0 ? this.v.copy(sk.vel).sub(this.vel).dot(sk.normal) / dt : 0;
    this.vel.copy(sk.vel); this.speed = v;
    if (an > 11 && v > 6 && this.bumped <= 0) { this.bumped = 0.3; this.cue('bump', (an - 6) / 40); }
    this.squashV += (clamp(an, -20, 30) * 0.32 - 260 * this.squash - 20 * this.squashV) * dt;
    this.squash = clamp(this.squash + this.squashV * dt, -0.14, 0.4);
    const load = ground ? sk.carveLoad : 0;
    const swinging = this.sticks.some(s => s.state === 'swing') && !poling && !sk.stepping ? 0.08 : 0;
    const want = 0.13 + Math.abs(sk.edge) * 0.2 + load * 0.34 + this.spread * 0.26 + this.wedge * 0.2 + sk.landed * (0.8 + sk.impact * 1.6) + Math.max(sk.jumpCharge, this.load * 0.8) * 0.6 - swinging;
    this.flex = ground ? ease(this.flex, clamp(want, 0.02, 1), 13) : sk.popped > 0.12 ? ease(this.flex, 0.02, 24) : ease(this.flex, sk.crouch, 12);
    this.chatter = ground ? Math.min(1, ss(v, 14, 27) * (0.4 + 0.6 * load) * firm + sk.skid * ss(v, 5, 14) * 0.5 * firm) : 0;
    this.phase = (this.phase + dt * TAU * RATTLE * this.rattle(v)) % TAU;
    this.shake = this.chatter * 0.014 * Math.sin(this.phase);

    // ----- bâtons : poussée simultanée, pas glissés
    if (poling && ground) {
      const eta = (0.3 - sk.polePhase) * sk.period;
      for (const i of [0, 1]) {
        const s = this.sticks[i];
        if (eta > 0 && s.state !== 'swing') this.throw(i, eta, 0.75 * (0.5 + 0.5 * sk.stamina), 0.42, -1.15);
        else if (s.state === 'swing') s.contact = s.t + Math.max(0, eta);
      }
    }
    if (sk.stepping && ground) {
      // un ski part vers l'avant à chaque demi-tour de la phase, le bâton opposé se plante
      const { kick } = sk.rig, half = kick ? Math.PI * 2 : Math.PI, beat = sk.stepAngle / half - (kick ? 0 : 0.5), next = Math.floor(beat) + 1, eta = (next - beat) * half / sk.cadence;
      const right = kick || next % 2 === 0;
      if (this.stepped !== next && soon(eta)) { this.stepped = next; this.cue('step', 0.55, right ? 0.3 : -0.3, eta - lead); }
      const s = this.sticks[right ? 0 : 1];
      if (this.poles && s.state === 'idle' && eta < 0.24) this.throw(right ? 0 : 1, eta, 0.4, 0.45, -0.55);
    }
    if (!ground || inp.brake || sk.tuckAmt > 0.5) for (const s of this.sticks) if (s.state !== 'idle') this.release(s, root);
    this.sticks.forEach((s, i) => this.move(s, i, dt, root, soon, lead));
  }

  /** Vitesse de lecture du tremblement, la même pour l'image et le son. */
  rattle(v: number) { return 0.9 + 0.9 * ss(v, 5, 30); }

  /** Impulsion, vol et réception. */
  private leap(sk: Skier, up: boolean, soon: (eta: number) => boolean, lead: number) {
    if (sk.airborne) {
      if (!this.airborne) { this.announced = false; this.air = 0; if (sk.popped > 0.2) this.cue('pop', 0.4 + Math.min(0.6, sk.speed / 25)); }
      if (this.air < 0.22 && sk.airTime >= 0.22) this.cue('swing', sk.speed / 28);
      this.air = sk.airTime;
      const closing = -sk.vel.dot(sk.normal) / Math.max(0.3, sk.normal.y), eta = closing > 0.4 ? sk.clearance / closing : 9;
      if (!this.announced && this.air > 0.15 && soon(eta)) { this.announced = true; this.cue('land', -sk.vel.dot(sk.normal) / 10, 0, eta - lead); }
    } else if (this.airborne) {
      if (!this.announced && this.air > 0.15 && up) this.cue('land', sk.impact);
      this.squashV += this.air > 0.1 ? 1 + sk.impact * 3.5 : 0;
      this.air = 0; this.vel.copy(sk.vel);
    }
    this.airborne = sk.airborne;
  }

  private throw(i: number, contact: number, force: number, reach: number, back: number) {
    const s = this.sticks[i];
    s.state = 'swing'; s.t = 0; s.contact = contact; s.force = force; s.cued = false; s.reach = reach; s.back = back;
  }

  private release(s: Stick, root: THREE.Object3D) {
    if (s.state === 'planted') { root.updateMatrixWorld(); root.worldToLocal(s.tip); }
    s.state = 'idle';
  }

  private move(s: Stick, i: number, dt: number, root: THREE.Object3D, soon: (eta: number) => boolean, lead: number) {
    const side = i === 0 ? -1 : 1;
    s.t += dt;
    if (s.state === 'swing') {
      const left = s.contact - s.t, k = ss(s.t / Math.max(0.02, s.contact), 0, 1);
      if (!s.cued && soon(left)) { s.cued = true; if (this.poles) this.cue('pole', s.force, -side * 0.35, left - lead); else if (!i) this.cue('step', s.force, 0, left - lead); }
      s.tip.set(side * lerp(0.5, 0.4, k), 0.3 * (1 - k), lerp(-0.35, s.reach, k));
      s.weight = Math.max(s.weight, ss(s.t / Math.max(0.02, s.contact), 0, 0.7));
      if (left <= 0) {
        root.updateMatrixWorld(); root.localToWorld(s.tip);
        s.tip.y = this.ground(s.tip.x, s.tip.z) - 0.03;
        s.state = 'planted'; s.weight = 1; this.touched.push(s.tip.clone());
      }
    } else if (s.state === 'planted') {
      root.updateMatrixWorld();
      if (this.v.copy(s.tip).applyMatrix4(this.inv.copy(root.matrixWorld).invert()).z < s.back || s.t - s.contact > 0.7) this.release(s, root);
    } else {
      s.weight = Math.max(0, s.weight - dt * 5.5);
      s.tip.y += dt * 0.9;
    }
  }

  /** Pointe du bâton dans le monde. */
  tipOf(i: number, root: THREE.Object3D, out: THREE.Vector3) {
    const s = this.sticks[i];
    out.copy(s.tip);
    return s.state === 'planted' ? out : root.localToWorld(out);
  }
}
