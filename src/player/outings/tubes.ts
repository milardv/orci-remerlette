import * as THREE from 'three';
import type { Input } from '../../input';
import type { Avatar } from '../avatar';
import { G, gear, guest, nf, Outing, recline, type Terrain, UP } from './outing';

const { clamp, damp, smoothstep } = THREE.MathUtils;
/** Piste damée au creux du plateau : départ, direction, longueur, zone de freinage (m). */
const AT = { x: 1930, z: -1820, a: 5.76 }, LONG = 262, STOP = 218, STEP = 1, WIDE = 2.4, LANES = [0, 13, -13], ROLLERS = [96, 158, 196], GAP = 1.5;
const RIB = [-6, -3.5, -2.75, -2.4, -2, -1.5, -0.9, -0.3, 0.3, 0.9, 1.5, 2, 2.4, 2.75, 3.5, 6], HANDS = [new THREE.Vector3(-0.56, 0.41, 0.02), new THREE.Vector3(0.56, 0.41, 0.02)];
interface Buoy { model: THREE.Object3D; who: Avatar; w: number; wv: number; spin: number; turn: number; y: number; vy: number; air: boolean; s: number; v: number; }

let cord: THREE.Texture | null = null;
/** Neige travaillée : sillons de la fraise dans le sens de la piste, grain et mottes. */
function velvet() {
  if (cord) return cord; const c = document.createElement('canvas'), n = 512; c.width = c.height = n; const g = c.getContext('2d')!, d = g.createImageData(n, n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const v = 226 + 13 * Math.sin(x / n * Math.PI * 2 * 52) + (Math.random() - 0.5) * 22 + 7 * Math.sin(x / n * 6.283 * 3 + 2 * Math.sin(y / n * 6.283 * 2)) * Math.sin(y / n * 6.283 * 5); d.data.set([v, v, v + 3, 255], (y * n + x) * 4); }
  g.putImageData(d, 0, 0); cord = new THREE.CanvasTexture(c); cord.wrapS = cord.wrapT = THREE.RepeatWrapping; cord.anisotropy = 8; return cord;
}

/** Une piste de bouées : tracé sinueux, virages relevés, bosses. */
class Lane {
  readonly xs: number[] = []; readonly zs: number[] = []; readonly ys: number[] = []; readonly bend: number[] = []; readonly mesh: THREE.Mesh; private n: number;
  constructor(w: Terrain, off: number) {
    const s = Math.sin(AT.a), c = Math.cos(AT.a), n = this.n = Math.round(LONG / STEP), top: number[] = [];
    for (let i = 0; i <= n; i++) { const d = i * STEP, m = off + 5.4 * Math.sin(d / 14.5) * smoothstep(d, 12, 45) * (1 - smoothstep(d, STOP - 25, STOP)); this.xs.push(AT.x + s * d + c * m); this.zs.push(AT.z + c * d - s * m); }
    for (let i = 0; i <= n; i++) { const { x, z } = this.side(i); let h = -1e9; for (const u of [-3.2, -1.6, 0, 1.6, 3.2]) h = Math.max(h, w.height(this.xs[i] + x * u, this.zs[i] + z * u)); top.push(h); }
    // profil adouci, qui descend toujours assez pour glisser
    for (let i = 0; i <= n; i++) { let a = 0, k = 0; for (let j = Math.max(0, i - 9); j <= Math.min(n, i + 9); j++) { a += top[j]; k++; } this.ys.push(Math.max(a / k, top[i] - 0.1) + 0.3); }
    for (let i = n - 1; i >= 0; i--) this.ys[i] = Math.max(this.ys[i], this.ys[i + 1] + (i * STEP > STOP ? 0 : i * STEP < 8 ? 0.02 : 0.055) * STEP);
    for (let k = 0; k < 3; k++) for (let i = 1; i < n; i++) this.ys[i] = (this.ys[i - 1] + 2 * this.ys[i] + this.ys[i + 1]) / 4;
    for (let i = 0; i <= n; i++) for (const r of ROLLERS) this.ys[i] += 0.75 * Math.exp(-(((i * STEP - r) / 4.2) ** 2));
    for (let i = 0; i <= n; i++) { const a = Math.max(0, i - 3), b = Math.min(n, i + 3), p = this.head(a), q = this.head(b); this.bend.push(Math.atan2(Math.sin(q - p), Math.cos(q - p)) / ((b - a) * STEP)); }
    const pos: number[] = [], col: number[] = [], uv: number[] = [], idx: number[] = [], m = RIB.length;
    for (let i = 0; i <= n; i++) { const { x, z } = this.side(i); RIB.forEach((u, j) => {
      const X = this.xs[i] + x * u, Z = this.zs[i] + z * u, edge = j === 0 || j === m - 1; pos.push(X, edge ? w.height(X, Z) - 0.5 : this.level(i * STEP, u), Z);
      uv.push(u / 4, i * STEP / 4); const ice = 1 - smoothstep(Math.abs(u), 0.4, 2.2), g = 0.93 - 0.1 * ice; col.push(g - 0.05 * ice, g, Math.min(1, g + 0.05)); if (i && j) { const o = i * m + j; idx.push(o - m - 1, o - 1, o - m, o - m, o - 1, o); } }); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals();
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, side: THREE.DoubleSide, map: velvet(), bumpMap: velvet(), bumpScale: 2.2 })); this.mesh.receiveShadow = this.mesh.castShadow = true;
  }
  private head(i: number) { const a = Math.max(0, i - 1), b = Math.min(this.n, i + 1); return Math.atan2(this.xs[b] - this.xs[a], this.zs[b] - this.zs[a]); }
  private side(i: number) { const h = this.head(i); return { x: Math.cos(h), z: -Math.sin(h) }; }
  private mix(list: number[], s: number) { const f = clamp(s / STEP, 0, this.n - 0.001), i = Math.floor(f), t = f - i; return list[i] + (list[i + 1] - list[i]) * t; }
  /** Hauteur de la neige à `s` mètres du départ, `u` mètres à gauche de l'axe. */
  level(s: number, u: number) { const k = Math.abs(u), lip = k > 2.6 ? 1.25 * (2.6 / WIDE) ** 2.3 : 1.25 * (k / WIDE) ** 2.3; return this.mix(this.ys, s) + lip * (1 + clamp(-this.mix(this.bend, s) * Math.sign(u) * 9, -0.45, 0.8)) * smoothstep(s, 0, 10) * (1 - 0.8 * smoothstep(s, LONG - 16, LONG)); }
  slope(s: number) { return (this.mix(this.ys, s + 1) - this.mix(this.ys, s - 1)) / 2; }
  curve(s: number) { return this.mix(this.bend, s); }
  yaw(s: number) { const i = Math.min(this.n - 2, Math.max(0, Math.floor(s / STEP))), a = this.head(i), b = this.head(i + 1), t = s / STEP - i; return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * clamp(t, 0, 1); }
  place(s: number, u: number, out: THREE.Vector3) { const h = this.yaw(s); return out.set(this.mix(this.xs, s) + Math.cos(h) * u, this.level(s, u), this.mix(this.zs, s) - Math.sin(h) * u); }
}

/** Bouées du Winterparc, seul ou en convoi. */
export class Tubes extends Outing {
  readonly id = 'tubes'; readonly gate = { x: AT.x - Math.sin(AT.a) * 5, z: AT.z - Math.cos(AT.a) * 5, h: AT.a }; private lanes: Lane[] = []; private train: Buoy[] = []; private others: Buoy[] = []; private guests: Avatar[] = []; private path = new Float32Array(LONG + 2);
  private s = 0; private u = 0; private uv = 0; private phase: 'wait' | 'run' | 'done' = 'wait'; private top = 0; private aired = 0; private touch = 0; private clock = 0; private laugh = 0; private wake = 0;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private n = new THREE.Vector3(); private q = new THREE.Quaternion(); private yaw = new THREE.Quaternion(); private seat = new THREE.Quaternion();
  constructor(w: Terrain) { super(w); }
  protected async build() {
    const k = await gear(), make = (i: number): Buoy => { const model = k.Bouee.clone(true); this.group.add(model); return { model, who: this.guests[i], w: 0, wv: 0, spin: 0, turn: 0, y: 0, vy: 0, air: false, s: 0, v: 0 }; };
    for (const off of LANES) { const l = new Lane(this.w, off); this.lanes.push(l); this.group.add(l.mesh); }
    for (let i = 0; i < (this.w.light ? 9 : 11); i++) { const a = guest(i + 40); this.guests.push(a); this.group.add(a.root); }
    for (let i = 0; i < 8; i++) this.train.push(make(i)); for (let i = 7; i < this.guests.length; i++) { const o = make(i); o.s = (i - 7) * 70; this.others.push(o); }
  }
  protected begin(rider: Avatar) {
    const count = [1, 4, 8][this.option] ?? 1; this.s = 3; this.u = this.uv = this.top = this.aired = this.touch = this.clock = this.wake = 0; this.phase = 'wait'; this.laugh = 2; this.path.fill(0); this.heading = this.lanes[0].yaw(3);
    this.train.forEach((t, i) => { t.who = i ? this.guests[i - 1] : rider; t.model.visible = i < count; if (i) t.who.root.visible = i < count; t.w = t.wv = t.vy = 0; t.turn = 0; t.spin = i * 0.7 * (i ? 1 : 0); t.air = false; t.y = -1e9; });
  }
  get exit() { const p = this.lanes[0].place(LONG - 2, 0, this.a); return { x: p.x + Math.sin(AT.a) * 5, z: p.z + Math.cos(AT.a) * 5, h: AT.a }; }

  update(dt: number, inp: Input) {
    this.t += dt; const { lanes: [lane], w } = this, solo = this.option === 0; let v = this.speed;
    if (this.phase === 'wait') { this.ask = { title: 'Se lancer', key: 'lift' }; v = 0; if (this.t > 0.4 && (inp.hit('lift') || inp.hit('jump') || inp.push)) { this.phase = 'run'; this.ask = null; v = 2.2; w.play('giggle', solo ? 0.3 : 0.7); } }
    else {
      const stop = this.s > STOP, first = this.train[0]; if (this.phase === 'run') this.clock += dt;
      v = Math.max(0, v + (-G * lane.slope(this.s) * (first.air ? 0.2 : 1) - (first.air ? 0 : (stop ? 0.42 : 0.018) * G) - 0.0021 * v * v - (inp.brake ? 1.8 : 0) + (inp.push && v < 5 ? 1.5 : 0)) * dt); this.top = Math.max(this.top, v); this.s = Math.min(LONG - 3, this.s + v * dt);
      // dans la gouttière : la courbe pousse dehors, le bord relevé ramène, le poids du corps aide
      const du = (lane.level(this.s, this.u + 0.15) - lane.level(this.s, this.u - 0.15)) / 0.3; if (!first.air) this.uv += (-G * du * 0.8 - lane.curve(this.s) * v * v - inp.steer * 3.6 * Math.min(1, v / 4) - this.uv * 0.85) * dt; this.u += this.uv * dt;
      if (Math.abs(this.u) > WIDE) { this.u = Math.sign(this.u) * WIDE; if (this.uv * this.u > 0) { if (Math.abs(this.uv) > 1.2) { this.touch++; w.shake(0.4); w.play('land-soft', 0.6); w.puff(this.pos, 16); } this.uv *= -0.35; } }
      if (this.phase === 'run' && stop && v < 0.4) { this.phase = 'done'; v = 0; const kmh = this.top * 3.6; w.play('cheer', 0.7); this.result = { title: `${nf(kmh)} km/h`, note: `${nf(STOP)} m en ${nf(this.clock, 1)} s, ${nf(this.aired, 1)} s en l'air`, mark: Math.round(kmh * 10) / 10, shown: `${nf(kmh)} km/h`, stars: [{ on: kmh >= 45, label: '45 km/h' }, { on: this.touch === 0, label: 'Sans toucher' }, { on: this.aired >= 0.8, label: 'En l\'air' }] }; }
    }
    this.speed = v; const from = Math.floor(this.wake), to = Math.min(this.path.length - 1, Math.floor(this.s)); for (let i = from; i <= to; i++) this.path[i] = this.u; this.wake = to;
    const count = [1, 4, 8][this.option] ?? 1; for (let i = 0; i < count; i++) { const t = this.train[i], s = Math.max(0.5, this.s - i * GAP), k = Math.floor(s);
      if (i) { t.wv += (-lane.curve(s) * v * v * 0.5 * (i / count) - t.w * 6 - t.wv * 1.6) * dt; t.w = clamp(t.w + t.wv * dt, -1, 1); } this.float(dt, t, lane, s, clamp((i ? this.path[k] * 0.9 : this.u) + t.w, -WIDE, WIDE), v, i ? 0 : inp.steer, i === 0); if (!i) { this.pos.copy(t.model.position); if (t.air && this.phase === 'run') this.aired += dt; } }
    // d'autres descendent à côté
    this.others.forEach((o, i) => { const l = this.lanes[1 + i % 2]; o.v = clamp(o.v + (-G * l.slope(o.s) - (o.s > STOP ? 0.42 : 0.024) * G - 0.003 * o.v * o.v) * dt, 0, 16); o.s += o.v * dt; if (o.s > STOP && o.v < 0.3) { o.s = 3; o.v = 2; } if (o.s < 6) o.v = Math.max(1.5, o.v); this.float(dt, o, l, o.s, Math.sin(o.s / 9 + i) * 0.8, o.v, 0, false); });
    this.heading = lane.yaw(this.s); this.vel.set(Math.sin(this.heading) * v, 0, Math.cos(this.heading) * v); if (!solo && (this.laugh -= dt * smoothstep(v, 3, 12)) <= 0) { this.laugh = 3 + Math.random() * 3; w.play('giggle', 0.5, 0.95 + Math.random() * 0.15); }
    this.noise.glide = this.train[0].air ? 0 : Math.min(1, v / 12); this.noise.scrape = this.s > STOP ? 0.5 * Math.min(1, v / 6) : 0; const left = Math.max(0, STOP - this.s), f = this.frame; f.at.copy(this.pos); f.yaw = this.heading; f.dist = 5 + count * 0.95; f.tilt = (solo ? 0.36 : 0.48) - Math.atan(lane.slope(this.s)) * 0.5; f.up = 0.6; f.ahead = 3 + v * 0.2; f.fov = 14 * Math.min(1, v / 16);
    const edge = Math.abs(this.u) / WIDE; this.status = this.phase === 'done' ? null : { title: solo ? 'En solo' : `Convoi de ${count}`, sub: this.phase === 'wait' ? 'Un gros élan et c\'est parti' : left ? `${nf(left)} m · penche-toi à l'intérieur` : 'Zone de freinage', gauge: 'Bord', k: Math.min(1, edge), low: edge > 0.85 };
  }

  /** Pose une bouée dans la gouttière ; sur une bosse elle décolle, et elle tourne sur elle-même. */
  private float(dt: number, t: Buoy, lane: Lane, s: number, u: number, v: number, steer: number, mine: boolean) {
    const p = lane.place(s, u, this.a), h = lane.yaw(s), floor = p.y; if (t.y < -1e8) t.y = floor; t.vy -= G * dt; const y = t.y + t.vy * dt, was = t.air;
    if (y > floor + 0.02 && v > 4) { t.air = true; t.y = y; } else { if (was && t.vy < -1.5 && mine) { this.w.shake(Math.min(0.7, -t.vy * 0.12)); this.w.play('land-soft', Math.min(0.9, -t.vy * 0.16)); this.w.puff(p, 18); } t.air = false; t.vy = clamp((floor - t.y) / Math.max(dt, 0.004), -12, 6); t.y = floor; }
    t.turn += (-lane.curve(s) * v * 2.6 - steer * 1.1 - t.turn * 0.7) * dt; t.spin += t.turn * dt; if (v < 0.5) t.turn *= Math.exp(-dt * 3);
    const ahead = lane.place(s + 0.5, u, this.b).sub(p), l = this.n.set(Math.cos(h) * 0.6, lane.level(s, u + 0.3) - lane.level(s, u - 0.3), -Math.sin(h) * 0.6); this.n.crossVectors(ahead, l).normalize(); if (this.n.y < 0) this.n.negate(); if (t.air) this.n.lerp(UP, 0.4).normalize();
    this.q.setFromUnitVectors(UP, this.n); t.model.quaternion.slerp(this.seat.copy(this.q).multiply(this.yaw.setFromAxisAngle(UP, h + t.spin)), v < 0.1 ? 1 : 1 - Math.exp(-dt * 14)); t.model.position.set(p.x, t.y + 0.02, p.z); t.model.updateMatrixWorld(true);
    t.who.root.position.copy(t.model.position); t.who.root.quaternion.copy(t.model.quaternion); const bounce = clamp(-t.vy * 0.012, -0.05, 0.08);
    recline(t.who, this.t + s * 0.01, { hip: 0.24 + bounce, back: -0.22, foot: [0.17, 0.46, 0.6], fwd: -0.22 + Math.min(0.2, v * 0.012), lean: clamp(-steer * 0.35 * Math.cos(t.spin), -0.4, 0.4), joy: !mine && t.air ? 1 : 0, hands: HANDS, into: t.model }); void damp;
  }
  eye(pos: THREE.Vector3, quat: THREE.Quaternion) { const t = this.train[0]; if (!t) return false; quat.copy(t.model.quaternion); pos.copy(t.model.position).add(this.b.set(0, 0.92, -0.2).applyQuaternion(quat)); quat.multiply(this.q.setFromAxisAngle(SIDE, 0.12)); return true; }
}
const SIDE = new THREE.Vector3(1, 0, 0);
