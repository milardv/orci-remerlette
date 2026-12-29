import * as THREE from 'three';
import type { Input } from '../../input';
import { Course } from '../../world/courses';
import type { Avatar } from '../avatar';
import { clockOf, facing, G, gear, Glows, guest, lay, nf, Outing, type Skis, type Terrain } from './outing';

const { clamp, damp, smoothstep } = THREE.MathUtils;
const RUN = 'Marmotte', LONG = 900, GAP = 6.5, MINE = 4, PACE = 6.4, NEAR = 7;
/** Skieurs dessinés en entier : ceux qui entourent le joueur. */
const CLOSE = [3, 5, 2, 6, 1, 7, 0];
const SPARK = 130, SHOTS = 14, TINTS = [0xffc46b, 0xff5a3c, 0x7fd0ff, 0xfff2d8, 0xc58bff, 0x86f0a0];

/** Bouquet final : chaque fusée monte, éclate et retombe, calculée par la carte graphique. */
class Fireworks {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; private start: THREE.BufferAttribute; private from: THREE.BufferAttribute; private tint: THREE.BufferAttribute; private next = 0; private c = new THREE.Color();
  constructor() {
    const n = SPARK * 8, g = new THREE.BufferGeometry(), dir = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const y = Math.random() * 2 - 1, a = Math.random() * 6.283, r = Math.sqrt(1 - y * y); dir.set([Math.cos(a) * r, y, Math.sin(a) * r, i % SPARK], i * 4); }
    this.start = new THREE.BufferAttribute(new Float32Array(n).fill(-99), 1); this.from = new THREE.BufferAttribute(new Float32Array(n * 4), 4); this.tint = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3)); g.setAttribute('aDir', new THREE.BufferAttribute(dir, 4)); g.setAttribute('aStart', this.start); g.setAttribute('aFrom', this.from); g.setAttribute('aTint', this.tint);
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uT: { value: 0 }, uH: { value: 700 } }, vertexShader: /* glsl */`
      attribute vec4 aDir, aFrom; attribute float aStart; attribute vec3 aTint; uniform float uT, uH; varying vec4 vC;
      void main() {
        float t = uT - aStart, up = clamp(t / 1.1, 0.0, 1.0), age = max(0.0, t - 1.1), k = aDir.w / ${SPARK}.0;
        vec3 p = aFrom.xyz; float size, a;
        if (t < 1.1) { float lag = clamp(up - k * 0.12, 0.0, 1.0); p.y -= 62.0 * (1.0 - lag) * (1.0 - lag); size = 0.7; a = aDir.w < 14.0 ? (1.0 - k * 6.0) * 0.8 : 0.0; }
        else { p += aDir.xyz * aFrom.w * (0.72 + 0.28 * fract(aDir.w * 0.618)) * (1.0 - exp(-2.6 * age)); p.y -= 2.6 * age * age; size = 2.6; a = (1.0 - smoothstep(1.1, 2.9, age)) * (0.7 + 0.3 * sin(uT * 34.0 + aDir.w * 2.4)); }
        if (t < 0.0 || t > 4.2) a = 0.0;
        vC = vec4(mix(aTint, vec3(1.0, 0.86, 0.62), t < 1.1 ? 1.0 : smoothstep(0.0, 0.25, 0.25 - age)) * 3.2, a); vec4 v = viewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = a > 0.0 ? clamp(size * uH / -v.z, 1.5, 40.0) : 0.0;
      }`, fragmentShader: 'varying vec4 vC; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vC.rgb, vC.a * pow(max(0.0, 1.0 - d), 1.7)); }' }));
    this.points.frustumCulled = false; this.points.renderOrder = 6;
  }
  fire(t: number, x: number, y: number, z: number, r: number, color: number) {
    const o = this.next++ % 8 * SPARK; this.c.set(color); for (let i = o; i < o + SPARK; i++) { this.start.setX(i, t); this.from.setXYZW(i, x, y, z, r); this.tint.setXYZ(i, this.c.r, this.c.g, this.c.b); } this.start.needsUpdate = this.from.needsUpdate = this.tint.needsUpdate = true;
  }
  clear() { (this.start.array as Float32Array).fill(-99); this.start.needsUpdate = true; }
}

/** Descente du 31 décembre : une file de flambeaux, chacun à sa place dans la trace. */
export class Torches extends Outing {
  readonly id = 'torches'; readonly gate; private xs: number[] = []; private zs: number[] = []; private hs: number[] = []; private glows!: Glows; private flash!: Glows; private show = new Fireworks(); private team: { who: Avatar; i: number; h: number; lean: number }[] = []; private sticks: THREE.Object3D[] = []; private count: number;
  private phase: 'wait' | 'light' | 'run' | 'show' | 'done' = 'wait'; private lead = 0; private pace = 0; private lit = 0; private held = 0; private whole = 0; private far = 0; private falls = 0; private down = false; private met = false; private clock = 0; private shots = 0; private wait = 0; private pops: { t: number; at: THREE.Vector3; heard: boolean }[] = [];
  private p = new THREE.Vector3(); private q = new THREE.Quaternion(); private n = new THREE.Vector3(); private e = new THREE.Vector3(); private s = new THREE.Vector3(); private slot = { x: 0, z: 0 };
  constructor(w: Terrain) {
    super(w); this.hour = 19.3; this.quiet = this.skis = true; this.count = w.light ? 18 : 26; const r = w.runs.find(r => r.name === RUN) ?? w.runs[0], c = new Course(r.name, r.difficulty, r.half, r.pts, 0), from = Math.max(0, c.length - LONG - 40), wide = Math.min(11, r.half * 0.55);
    for (let d = 0; d <= Math.min(LONG, c.length - 40); d++) { const a = c.at(from + d), k = wide * Math.sin(d / 15) * smoothstep(d, 20, 70) * (1 - smoothstep(d, LONG - 60, LONG - 20)); this.xs.push(a.x + a.dz * k); this.zs.push(a.z - a.dx * k); }
    for (let k = 0; k < 30; k++) for (const l of [this.xs, this.zs]) for (let i = 1; i < l.length - 1; i++) l[i] = (l[i - 1] + 2 * l[i] + l[i + 1]) / 4;
    // un pas tous les mètres, une fois les virages dessinés
    const line = new THREE.CatmullRomCurve3(this.xs.filter((_, i) => i % 6 === 0).map((x, i) => new THREE.Vector3(x, 0, this.zs[i * 6]))), n = Math.round(line.getLength()), pts = line.getSpacedPoints(n); this.xs = pts.map(p => p.x); this.zs = pts.map(p => p.z);
    for (let i = 0; i <= n; i++) { const a = Math.max(0, i - 2), b = Math.min(n, i + 2); this.hs.push(Math.atan2(this.xs[b] - this.xs[a], this.zs[b] - this.zs[a])); }
    const o = this.count * GAP + 8, i = Math.round(o - MINE * GAP); this.first = o; this.gate = { x: this.xs[i], z: this.zs[i], h: this.hs[i] };
  }
  private first: number;
  private get end() { return this.xs.length - 1; }
  private point(s: number, out = this.slot) { const f = clamp(s, 0, this.end - 0.001), i = Math.floor(f), t = f - i; out.x = this.xs[i] + (this.xs[i + 1] - this.xs[i]) * t; out.z = this.zs[i] + (this.zs[i + 1] - this.zs[i]) * t; return this.hs[Math.round(f)]; }

  protected async build() {
    const k = await gear(), near = CLOSE.slice(0, this.w.light ? 4 : 7); this.team = near.map((i, j) => { const who = guest(j + 60, true); who.worn = { skis: true, poles: false }; this.group.add(who.root); return { who, i, h: 0, lean: 0 }; });
    for (let i = 0; i < (near.length + 1) * 2; i++) { const o = k.Flambeau.clone(true); o.traverse(m => { m.castShadow = false; }); this.sticks.push(o); this.group.add(o); }
    this.glows = new Glows(this.w, this.count + this.sticks.length, 0xff8a2e); this.flash = new Glows(this.w, 3, 0xffd9a8); this.group.add(this.glows.group, this.flash.group, this.show.points);
  }
  protected begin() {
    this.phase = 'wait'; this.lead = this.first; this.pace = this.lit = this.held = this.whole = this.falls = this.clock = this.shots = this.wait = 0; this.down = false; this.pops = []; this.show.clear(); for (const m of this.team) { m.h = this.point(this.lead - m.i * GAP); m.lean = 0; } for (let i = 0; i < 3; i++) this.flash.hide(i); this.flash.flush();
  }
  get exit() { return { x: this.me.x, z: this.me.z, h: this.me.h }; }
  private me = { x: 0, z: 0, h: 0 };

  update(dt: number, inp: Input, _rider: Avatar, sk: Skis) {
    this.t += dt; this.show.points.material.uniforms.uT.value = this.t; const { w } = this, end = this.end - 4; this.me.x = sk.pos.x; this.me.z = sk.pos.z; this.me.h = sk.heading;
    // tout le monde attend le signal
    if (this.phase !== 'run' && this.phase !== 'done') { const k = Math.exp(-dt * 8); sk.speed *= k; sk.vel.multiplyScalar(k); }
    if (this.phase === 'wait') { this.ask = { title: 'Allumer les flambeaux', key: 'lift' }; if (this.t > 0.4 && inp.hit('lift')) { this.phase = 'light'; this.ask = null; w.play('cheer', 0.5); } }
    else this.lit = Math.min(this.count + 2, this.lit + dt * 11);
    if (this.phase === 'light' && this.lit > this.count) { this.phase = 'run'; w.toast('C\'est parti', 'Suis le flambeau de devant'); }
    // retard du joueur : la file l'attend un peu
    const place = this.lead - MINE * GAP; let best = place, d = 1e9; for (let i = Math.max(0, Math.floor(place - 60)); i < Math.min(this.end, place + 40); i++) { const e = Math.hypot(this.xs[i] - sk.pos.x, this.zs[i] - sk.pos.z); if (e < d) { d = e; best = i; } }
    const lag = place - best; this.point(place); this.far = Math.hypot(this.slot.x - sk.pos.x, this.slot.z - sk.pos.z);
    if (this.phase === 'run') {
      this.clock += dt; const left = end - this.lead, want = Math.min(PACE * clamp(1.15 - Math.max(0, lag - 5) / 26, 0.22, 1), Math.sqrt(2 * 1.2 * Math.max(0, left)) + 0.2); this.pace = damp(this.pace, want, 1.4, dt); this.lead = Math.min(end, this.lead + this.pace * dt);
      this.whole += dt; if (this.far < NEAR) this.held += dt; if (sk.fallen > 0 && !this.down) this.falls++; this.down = sk.fallen > 0;
      if (left < 1.5) { this.pace = 0; this.wait += dt; if (this.far < 16 || this.wait > 25) { this.phase = 'show'; this.wait = 0; this.met = this.far < 16; w.toast('Bonne année !', 'Lève les yeux'); } }
    } else this.pace = damp(this.pace, 0, 2, dt);
    if (this.phase === 'show' || this.phase === 'done') this.party(dt);
    if (this.phase === 'show' && this.wait > 13) this.finish();
    this.guide(dt, lag);
  }
  private guide(dt: number, lag: number) {
    this.team.forEach(m => {
      const h = this.point(this.lead - m.i * GAP, this.slot), { x, z } = this.slot, y = this.w.height(x, z), turn = Math.atan2(Math.sin(h - m.h), Math.cos(h - m.h)); m.h += turn * (1 - Math.exp(-dt * 6)); m.lean = damp(m.lean, clamp(-turn * 1.6 - (this.hs[Math.min(this.end, Math.round(this.lead - m.i * GAP) + 4)] - h) * this.pace * 0.12, -0.35, 0.35), 4, dt);
      const r = m.who.root; r.position.set(x, y, z); lay(r.quaternion, this.w.normal(x, z, this.n, 1.2), m.h); const cheer = this.phase === 'show' && Math.sin(this.t * 1.3 + m.i) > 0.2 ? 1 : 0;
      m.who.pose({ mode: 'ski', crouch: 0.32 + 0.05 * Math.sin(this.t * 1.2 + m.i), lean: m.lean, tuck: 0, pole: 0, wedge: 0.55 * smoothstep(this.pace, 0.5, 3), speed: this.pace, joy: 0, t: this.t + m.i }); m.who.worn = { skis: true, poles: false }; m.who.root.updateMatrixWorld(true); this.hold(m.who, cheer * 0.35, m.i);
    });
    this.point(this.lead - MINE * GAP); const off = this.far > NEAR, late = lag > 0, left = Math.max(0, this.end - this.lead), on = this.phase === 'run', pct = this.whole ? this.held / this.whole : 1;
    this.status = this.phase === 'done' ? null : { title: this.phase === 'show' ? 'Bonne année !' : !on ? `${this.count} flambeaux` : off ? late ? 'Rattrape la file' : 'Ralentis' : 'Bien placé', sub: !on ? this.phase === 'show' ? 'Tout le front de neige lève les yeux' : 'La station a éteint ses lumières' : `${nf(left)} m · ${nf(pct * 100)} % dans la trace`, gauge: 'Place', k: on ? 1 - smoothstep(this.far, 3, 24) : 1, low: on && off, to: on && off ? { ...this.slot } : null };
  }
  /** Un flambeau dans chaque main, levé devant les épaules. */
  private hold(a: Avatar, up: number, seed: number) {
    const m = a.root.matrixWorld; for (const i of [0, 1]) a.reach(i, this.p.set((i ? 1 : -1) * (0.46 - up * 0.3) * a.tall, (1.12 + up * 1.4 + 0.02 * Math.sin(this.t * 2.2 + seed + i)) * a.tall, 0.42 * a.tall).applyMatrix4(m), 1, this.s.set(i ? 0.8 : -0.8, -0.6, -0.2));
  }

  late(_dt: number, rider: Avatar, limp: boolean) {
    rider.worn = { skis: true, poles: false }; rider.root.updateMatrixWorld(true); if (!limp) this.hold(rider, this.phase === 'show' ? 0.35 : 0, 4); const all = [...this.team.map(t => ({ who: t.who, i: t.i })), { who: rider, i: MINE }], { glows: g, count } = this, seen = new Set(all.map(a => a.i));
    const flick = (k: number) => 0.8 + 0.13 * Math.sin(this.t * 13 + k * 5) + 0.1 * Math.sin(this.t * 21.7 + k * 9), alight = (i: number) => clamp(this.lit - i, 0, 1);
    all.forEach(({ who, i }, j) => [0, 1].forEach(k => {
      const o = this.sticks[j * 2 + k], b = this.p.setFromMatrixPosition(who.grip(k)); o.position.copy(b); o.quaternion.setFromAxisAngle(this.e.set(Math.cos(who.root.rotation.y), 0, -Math.sin(who.root.rotation.y)), 0.16); const s = count + j * 2 + k, on = alight(i); if (!on) { g.hide(s); return; }
      const tip = this.p.set(0, 0.56, 0).applyQuaternion(o.quaternion).add(o.position), f = flick(i * 2 + k) * on; g.set(s, tip, 0.85 * (0.9 + 0.2 * f), 7.5, f, facing(tip, this.w.eye, this.q));
    }));
    for (let i = 0; i < count; i++) { const on = alight(i); if (seen.has(i) || !on) { g.hide(i); continue; } this.point(this.lead - i * GAP); this.p.set(this.slot.x, this.w.height(this.slot.x, this.slot.z) + 1.5, this.slot.z); const f = flick(i) * on, d = this.p.distanceTo(this.w.eye); g.set(i, this.p, 1.1 + Math.min(2.2, d / 70), 7.5, f * 1.15, facing(this.p, this.w.eye, this.q)); }
    g.flush();
  }

  private party(dt: number) {
    this.wait += dt; const { w } = this, h = this.hs[this.end], s = Math.sin(h), c = Math.cos(h);
    if (this.shots < SHOTS && this.wait > 0.4 + this.shots * 0.72 + (this.shots > 9 ? -(this.shots - 9) * 0.4 : 0)) {
      const i = this.shots++, side = (i % 2 ? 1 : -1) * (6 + (i * 7) % 26), out = 92 + (i * 13) % 36, x = this.xs[this.end] + s * out + c * side, z = this.zs[this.end] + c * out - s * side, y = w.height(this.xs[this.end], this.zs[this.end]) + 26 + (i * 11) % 20; this.show.fire(this.t, x, y, z, 24 + (i * 5) % 14, TINTS[i % TINTS.length]); this.pops.push({ t: this.t + 1.1, at: new THREE.Vector3(x, y, z), heard: false });
    }
    this.pops.forEach((p, i) => { const age = this.t - p.t; if (age >= 0 && !p.heard) { p.heard = true; w.play('firework', 0.8, 0.9 + Math.random() * 0.2, clamp((i % 2 ? 1 : -1) * 0.4, -1, 1), 0.2); if (i % 4 === 1) w.play('cheer', 0.4, 1, 0, 0.5); } }); this.pops = this.pops.filter(p => this.t - p.t < 1.4);
    for (let i = 0; i < 3; i++) { const p = this.pops.filter(p => this.t >= p.t)[i]; if (!p) { this.flash.hide(i); continue; } const k = Math.exp(-(this.t - p.t) * 2.6); this.flash.set(i, this.p.copy(p.at), 60 * k + 6, 130, k * 0.55, facing(p.at, w.eye, this.q)); } this.flash.flush();
  }
  private finish() {
    this.phase = 'done'; const pct = Math.round(this.held / (this.whole || 1) * 100); this.w.play('cheer', 0.8);
    this.result = { title: `${pct} % dans la trace`, note: `${this.count} flambeaux, ${clockOf(this.clock)} de descente`, mark: pct, shown: `${pct} %`, stars: [{ on: pct >= 80, label: 'Dans la trace' }, { on: !this.falls, label: 'Sans tomber' }, { on: this.met, label: 'Arrivé ensemble' }] };
  }
}
void G;
