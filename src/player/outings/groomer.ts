import * as THREE from 'three';
import type { Input } from '../../input';
import type { Avatar } from '../avatar';
import { Beam, clockOf, facing, gear, Glows, lay, nf, Outing, recline, type Terrain } from './outing';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
/** Bas de la piste, au-dessus du front de neige : coin de départ, direction de la descente, longueur, demi-largeur. */
const AT = { x: 673, z: 279, h: -0.54 }, LONG = 90, HALF = 13, RIM = 2.5, TILL = 5.2, CELL = 0.5, DONE = 0.96, BARS = 74, WHEEL = [new THREE.Vector3(-0.17, 1.62, 1.5), new THREE.Vector3(0.17, 1.62, 1.5)];

/** Dameuse : refaire le velours du front de neige après la fermeture. */
export class Groomer extends Outing {
  readonly id = 'groomer'; readonly gate; private body = new THREE.Group(); private blade!: THREE.Object3D; private till!: THREE.Object3D; private bars: THREE.InstancedMesh[] = []; private tour: [number, number][] = []; private long = 1; private run = [0, 0]; private lamps!: Glows; private beams: Beam[] = [];
  private paint!: CanvasRenderingContext2D; private tex!: THREE.CanvasTexture; private comb!: HTMLCanvasElement; private px: number; private done = new Uint8Array(0); private cols = Math.round(LONG / CELL); private rows = Math.round(HALF * 2 / CELL); private count = 0;
  private yawRate = 0; private phase: 'work' | 'done' = 'work'; private clock = 0; private dist = 0; private mark = 0; private fresh = 0; private lift = 0; private grind = 0; private next: { x: number; z: number } | null = null; private seek = 0; private halfway = false; private pitch = new THREE.Quaternion();
  private n = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private q = new THREE.Quaternion(); private m = new THREE.Matrix4(); private s = Math.sin(AT.h); private c = Math.cos(AT.h);
  constructor(w: Terrain) { super(w); this.hour = 17.35; this.quiet = true; this.px = w.light ? 10 : 18; const p = this.world(1, HALF - TILL / 2 - 0.1); this.gate = { ...p, h: AT.h }; }
  /** Repère du chantier : `d` mètres vers l'aval, `u` vers la gauche. */
  private world(d: number, u: number) { return { x: AT.x + this.s * d + this.c * u, z: AT.z + this.c * d - this.s * u }; }
  private local(x: number, z: number) { const dx = x - AT.x, dz = z - AT.z; return { d: dx * this.s + dz * this.c, u: dx * this.c - dz * this.s }; }

  protected async build() {
    const k = await gear(), put = (o: THREE.Object3D) => { this.body.add(o); return o; }; put(k.Dameuse.clone(true)); put(k.DameuseVitres.clone(true)); this.blade = put(k.Lame.clone(true)); this.till = put(k.Fraise.clone(true)); this.group.add(this.body); this.body.rotation.order = 'YXZ';
    const flat = k.Bande.userData.tour as number[] | [number, number][]; this.tour = Array.isArray(flat[0]) ? flat as [number, number][] : Array.from({ length: flat.length / 2 }, (_, i) => [(flat as number[])[i * 2], (flat as number[])[i * 2 + 1]]); this.long = k.Bande.userData.longueur; const bar = k.Barrette as THREE.Mesh;
    for (const s of [1, -1]) { const side = new THREE.Group(); side.scale.x = s; const lugs = new THREE.InstancedMesh(bar.geometry, bar.material, BARS); lugs.frustumCulled = false; lugs.castShadow = true; side.add(k.Bande.clone(true), lugs); this.bars.push(lugs); this.body.add(side); this.roll(this.bars.length - 1, 0.001); }
    this.lamps = new Glows(this.w, 4, 0xffdf9e); this.beams = [new Beam(this.w, 17, 26, 0x8a7850), new Beam(this.w, 12, 9, 0x5e5238)]; this.group.add(this.lamps.group, ...this.beams.map(b => b.mesh)); this.ground();
  }
  /** Neige du chantier : brassée au départ, peignée là où passe la fraise. */
  private ground() {
    const L = LONG + RIM * 2, W = HALF * 2 + RIM * 2, nx = this.w.light ? 62 : 94, nz = this.w.light ? 20 : 30, pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) { const d = i / nx * L - RIM, u = j / nz * W - HALF - RIM, { x, z } = this.world(d, u), e = Math.min(d + RIM, LONG + RIM - d, u + HALF + RIM, HALF + RIM - u); let y = -1e9; for (const o of [-0.45, 0, 0.45]) { const p = this.world(d + o, u + o); y = Math.max(y, this.w.crust(p.x, p.z, 0)); } pos.push(x, y + 0.07, z); uv.push(i / nx, j / nz); col.push(0.95, 0.96, 1, smoothstep(e, 0.1, RIM)); if (i && j) { const a = j * (nx + 1) + i; idx.push(a - nx - 2, a - 1, a - nx - 1, a - nx - 1, a - 1, a); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx); g.computeVertexNormals();
    const c = document.createElement('canvas'); c.width = Math.round(L * this.px); c.height = Math.round(W * this.px); this.paint = c.getContext('2d')!; this.tex = new THREE.CanvasTexture(c); this.tex.flipY = false; this.tex.anisotropy = 8; this.tex.wrapS = this.tex.wrapT = THREE.ClampToEdgeWrapping;
    const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: this.tex, bumpMap: this.tex, bumpScale: 9, vertexColors: true, transparent: true, roughness: 0.85, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); mesh.receiveShadow = true; mesh.renderOrder = 1; this.group.add(mesh);
    // velours : une rainure tous les 21 cm dans le sens de la marche
    this.comb = document.createElement('canvas'); this.comb.width = Math.round(0.9 * this.px); this.comb.height = Math.round(TILL * this.px); const p = this.comb.getContext('2d')!, img = p.createImageData(this.comb.width, this.comb.height);
    for (let y = 0; y < this.comb.height; y++) for (let x = 0; x < this.comb.width; x++) { const v = 224 + 24 * Math.sin(y / this.px / 0.21 * 6.283) + (Math.random() - 0.5) * 10, edge = Math.min(y, this.comb.height - 1 - y) / this.px; img.data.set([v, v, v + 3, 255 * smoothstep(edge, 0, 0.12) * smoothstep(Math.min(x, this.comb.width - x) / this.px, 0, 0.14)], (y * this.comb.width + x) * 4); } p.putImageData(img, 0, 0);
  }
  private churn() {
    const { paint: p, px } = this, { width: W, height: H } = p.canvas; let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647; p.globalAlpha = 1; p.fillStyle = '#c3c7d0'; p.fillRect(0, 0, W, H);
    // bosses, plaques et traces de la journée
    for (let i = 0; i < 620; i++) { const x = rnd() * W, y = rnd() * H, r = (0.5 + rnd() * 1.8) * px, g = p.createRadialGradient(x - r * 0.25, y, 0, x, y, r), light = rnd() > 0.5; g.addColorStop(0, light ? 'rgba(255,255,255,.5)' : 'rgba(120,130,150,.36)'); g.addColorStop(1, 'rgba(200,205,215,0)'); p.fillStyle = g; p.fillRect(x - r, y - r, r * 2, r * 2); }
    p.lineCap = 'round'; for (let i = 0; i < 300; i++) { let x = rnd() * W, y = rnd() * H, a = (rnd() - 0.5) * 1.6; const bend = (rnd() - 0.5) * 0.16, n = 10 + rnd() * 26; for (const [off, tone] of [[0, 'rgba(110,122,146,.5)'], [0.09, 'rgba(255,255,255,.55)']] as const) { p.strokeStyle = tone; p.lineWidth = Math.max(1, 0.085 * px); p.beginPath(); let X = x, Y = y + off * px, b = a; p.moveTo(X, Y); for (let k = 0; k < n; k++) { X += Math.cos(b) * 0.5 * px; Y += Math.sin(b) * 0.5 * px; b += bend; p.lineTo(X, Y); } p.stroke(); } x = y = a = 0; }
  }
  protected begin() { this.churn(); this.tex.needsUpdate = true; this.done = new Uint8Array(this.cols * this.rows); this.count = 0; const { x, z, h } = this.gate; this.pos.set(x, this.w.height(x, z), z); this.heading = h; this.yawRate = this.clock = this.dist = this.mark = this.lift = this.grind = this.seek = 0; this.phase = 'work'; this.next = null; this.halfway = false; this.place(0); }

  update(dt: number, inp: Input, rider: Avatar) {
    this.t += dt; const { w } = this, fwd = inp.tuck || inp.push, back = inp.brake, over = this.phase === 'done'; const want = over ? 0 : fwd ? 5.8 : back ? -3.4 : 0; this.speed += clamp(want - this.speed, -(want ? 2.6 : 4) * dt, (want ? 2 : 4) * dt); const v = this.speed; if (!over) this.clock += dt;
    // deux chenilles : elle tourne presque sur place, moins vite quand elle roule
    const turn = over ? 0 : -inp.steer * (0.62 - 0.22 * smoothstep(Math.abs(v), 1, 6)) * (v < -0.3 ? -1 : 1); this.yawRate = damp(this.yawRate, turn, 4, dt); this.heading += this.yawRate * dt; const s = Math.sin(this.heading), c = Math.cos(this.heading);
    this.pos.x += s * v * dt; this.pos.z += c * v * dt; for (const f of [1.5, -1.2]) { const p = this.a.set(this.pos.x + s * f, this.pos.y + 0.6, this.pos.z + c * f), x = p.x, z = p.z; if (w.block(p, 1.9)) { this.pos.x += p.x - x; this.pos.z += p.z - z; this.speed *= 1 - 3 * dt; } }
    const at = this.local(this.pos.x, this.pos.z), out = Math.max(at.d - LONG - 14, -14 - at.d, Math.abs(at.u) - HALF - 12); if (out > 0) { const p = this.world(clamp(at.d, -14, LONG + 14), clamp(at.u, -HALF - 12, HALF + 12)); this.pos.x = damp(this.pos.x, p.x, 8, dt); this.pos.z = damp(this.pos.z, p.z, 8, dt); }
    this.vel.set(s * v, 0, c * v); this.dist += Math.abs(v) * dt; this.roll(0, (v - this.yawRate * 1.35) * dt); this.roll(1, (v + this.yawRate * 1.35) * dt); this.place(dt); this.lift = damp(this.lift, v > 0.3 ? 0 : 1, 3, dt); this.blade.position.y = 0.72 + 0.35 * this.lift; this.till.position.y = 0.42 + 0.3 * this.lift;
    // la fraise ne travaille qu'en marche avant
    if (v > 0.3 && this.lift < 0.6) { this.mark += v * dt; while (this.mark > 0.25) { this.mark -= 0.25; this.comb_(s, c); } if (Math.random() < 0.7) { const k = (Math.random() - 0.5) * 5; w.spray(this.a.set(this.pos.x - s * 3 + c * k, this.pos.y + 0.25, this.pos.z - c * 3 - s * k), this.b.set(-s * 0.8, 0.5 + Math.random() * 0.7, -c * 0.8)); w.spray(this.a.set(this.pos.x + s * 3.4 + c * k, this.pos.y + 0.3, this.pos.z + c * 3.4 - s * k), this.b.set(s * v * 1.1, 0.5 + Math.random() * 0.8, c * v * 1.1)); } }
    if ((this.fresh -= dt) <= 0 && this.dirty) { this.fresh = w.light ? 0.12 : 0.05; this.dirty = false; this.tex.needsUpdate = true; }
    const part = this.count / this.done.length; if (!this.halfway && part > 0.5) { this.halfway = true; w.toast('La moitié est faite', 'Fais se chevaucher un peu les passages'); }
    if ((this.seek -= dt) <= 0) { this.seek = 0.5; this.next = part > 0.55 ? this.rest() : null; }
    if (part >= DONE && !over) this.finish();
    this.strain = damp(this.strain, Math.min(1, Math.abs(v) / 5.8 * 0.6 + (fwd ? 0.4 : 0) + Math.abs(this.yawRate) * 0.4), 3, dt); this.noise.diesel = 0.55 + 0.45 * this.strain; this.noise.load = this.strain; this.noise.scrape = v > 0.3 ? 0.18 * Math.min(1, v / 4) : 0;
    this.shine(s, c); this.seat(rider, inp.steer); const f = this.frame; f.at.copy(this.pos); f.yaw = this.heading; f.dist = 12.5; f.tilt = 0.55; f.up = 1.7; f.ahead = 4; f.fov = 0;
    this.status = over ? null : { title: `${nf(Math.floor(part / DONE * 100))} % refait`, sub: !this.dist ? 'La fraise travaille en marche avant' : this.next ? 'Encore une bande oubliée' : `${clockOf(this.clock)} · suis le bord du passage d'avant`, gauge: 'Velours', k: part / DONE, to: this.next };
  }
  private strain = 0; private dirty = false;

  /** Peigne la neige derrière la fraise et compte les cases refaites. */
  private comb_(s: number, c: number) {
    const { d, u } = this.local(this.pos.x - s * 2.9, this.pos.z - c * 2.9), a = this.heading - AT.h, { paint: p, px } = this; p.save(); p.translate((d + RIM) * px, (u + HALF + RIM) * px); p.rotate(a); p.drawImage(this.comb, -this.comb.width / 2, -this.comb.height / 2); p.restore(); this.dirty = true;
    const ca = Math.cos(a), sa = Math.sin(a); for (let k = -TILL / 2; k <= TILL / 2; k += CELL * 0.8) for (const e of [-0.25, 0.1]) { const i = Math.floor((d + ca * e - sa * k) / CELL), j = Math.floor((u + sa * e + ca * k + HALF) / CELL); if (i < 0 || j < 0 || i >= this.cols || j >= this.rows || this.done[j * this.cols + i]) continue; this.done[j * this.cols + i] = 1; this.count++; }
  }
  /** Neige oubliée la plus proche. */
  private rest() { let best: { x: number; z: number } | null = null, near = 1e9; for (let j = 1; j < this.rows; j += 2) for (let i = 1; i < this.cols; i += 2) { if (this.done[j * this.cols + i]) continue; const p = this.world((i + 0.5) * CELL, (j + 0.5) * CELL - HALF), e = Math.hypot(p.x - this.pos.x, p.z - this.pos.z); if (e < near) { near = e; best = p; } } return best; }

  private place(dt: number) {
    const { pos, w } = this, s = Math.sin(this.heading), c = Math.cos(this.heading), h = (f: number, l: number) => w.crust(pos.x + s * f + c * l, pos.z + c * f - s * l, 0.5) + this.over(pos.x + s * f + c * l, pos.z + c * f - s * l), a = h(1.7, 1.3), b = h(1.7, -1.3), e = h(-1.7, 1.3), g = h(-1.7, -1.3), y = (a + b + e + g) / 4;
    pos.y = dt ? damp(pos.y, y, 12, dt) : y; const n = this.n.set(c, (a + e - b - g) / 5.2, -s).cross(this.b.set(s, (a + b - e - g) / 6.8, c)).negate().normalize(); if (n.y < 0) n.negate(); this.pitch.slerp(lay(this.q, n, this.heading), dt ? 1 - Math.exp(-dt * 9) : 1); this.body.position.copy(pos); this.body.quaternion.copy(this.pitch); this.body.updateMatrixWorld(true);
  }
  /** Épaisseur de la neige du chantier. */
  private over(x: number, z: number) { const { d, u } = this.local(x, z); return 0.07 * smoothstep(Math.min(d + RIM, LONG + RIM - d, HALF + RIM - Math.abs(u)), 0, RIM); }
  /** Avance une chenille de `d` mètres. */
  private roll(side: number, d: number) {
    if (!d) return; const { tour, long, bars } = this, n = tour.length, gap = long / BARS, run = this.run[side] = (((this.run[side] - d) % long) + long) % long; let k = 0, from = 0, next = run % gap, len = Math.hypot(tour[1][0] - tour[0][0], tour[1][1] - tour[0][1]); const at = this.a, one = ONE;
    for (let i = 0; i < BARS; i++) { while (from + len < next && k < n - 1) { from += len; k++; const a = tour[k], b = tour[(k + 1) % n]; len = Math.hypot(b[0] - a[0], b[1] - a[1]); } const a = tour[k], b = tour[(k + 1) % n], u = clamp((next - from) / (len || 1), 0, 1); at.set(0, lerp(a[1], b[1], u), lerp(a[0], b[0], u)); bars[side].setMatrixAt(i, this.m.compose(at, this.q.setFromAxisAngle(SIDE, Math.atan2(-(b[1] - a[1]) * this.way, (b[0] - a[0]) * this.way)), one)); next += gap; } bars[side].instanceMatrix.needsUpdate = true;
  }
  private turnway = 0;
  private get way() { return this.turnway ||= this.tour.reduce((s, a, i) => { const b = this.tour[(i + 1) % this.tour.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) < 0 ? 1 : -1; }
  private shine(s: number, c: number) {
    const g = this.lamps; [-0.8, 0.8].forEach((x, i) => { const p = this.a.set(x, 2.86, 1.7).applyMatrix4(this.body.matrixWorld); g.set(i, p, 1.1, 0, 0.8, facing(p, this.w.eye, this.q)); });
    [13, -6].forEach((d, i) => this.beams[i].set(this.pos.x + s * d, this.pos.z + c * d, this.heading));
    const p = this.a.set(0, 3.1, 0.6).applyMatrix4(this.body.matrixWorld), k = Math.max(0, Math.sin(this.t * 7)) ** 3; g.set(2, p, 1.6 * k + 0.2, 0, k, facing(p, this.w.eye, this.q)); g.flush();
  }
  private seat(rider: Avatar, steer: number) {
    const r = rider.root; r.position.set(0, 0.92, 0.95).applyMatrix4(this.body.matrixWorld); r.quaternion.copy(this.pitch); const a = steer * 0.5, hands = WHEEL.map((h, i) => this.grips[i].set(h.x * Math.cos(a), h.y + h.x * Math.sin(a), h.z));
    recline(rider, this.t, { hip: 0.42, back: -0.12, foot: [0.16, 0.12, 0.42], fwd: -0.02, hands, into: this.body });
  }
  private grips = [new THREE.Vector3(), new THREE.Vector3()];
  private finish() {
    this.phase = 'done'; const area = LONG * HALF * 2, clean = Math.min(1, area / (this.dist * TILL)); this.w.play('cheer', 0.5); this.next = null;
    this.result = { title: 'Velours parfait', note: `${nf(area)} m² en ${clockOf(this.clock)}, ${nf(this.dist)} m parcourus`, mark: this.clock, less: true, shown: clockOf(this.clock), stars: [{ on: true, label: 'Front de neige prêt' }, { on: this.clock < 210, label: 'Moins de 3 min 30' }, { on: clean > 0.68, label: 'Sans détour' }] };
  }
  get exit() { const s = Math.sin(this.heading), c = Math.cos(this.heading); return { x: this.pos.x + c * 4.5, z: this.pos.z - s * 4.5, h: this.heading }; }
  eye(pos: THREE.Vector3, quat: THREE.Quaternion) { quat.copy(this.pitch); pos.set(0, 2.22, 1.05).applyQuaternion(quat).add(this.body.position); quat.multiply(this.q.setFromAxisAngle(SIDE, 0.16)); return true; }
}
const SIDE = new THREE.Vector3(1, 0, 0), ONE = new THREE.Vector3(1, 1, 1);
