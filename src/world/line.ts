import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeightField, Loaded } from './data';
import type { Rocks } from './rocks';
import { fade } from './tiles';

const { smoothstep, clamp, lerp } = THREE.MathUtils;
const FONT = '"Barlow Condensed", sans-serif';

/** Tracé vu du ciel, de la crête du Drouvet jusqu'à Rocherousse. */
const ROUTE = [[700, -2692], [765, -2625], [815, -2555], [865, -2480], [922, -2402], [985, -2325], [1064, -2268], [1160, -2216], [1236, -2146], [1295, -2055], [1360, -1950], [1440, -1862]];
/** Profil en long : distance, altitude, pente. Deux points très proches font une lèvre suivie du vide. */
const PROFILE = [
  [0, 2648, -0.08], [34, 2642.6, -0.17], [60, 2638.8, -0.1], [70, 2638.4, 0.02], [73.5, 2632, -1.05], [112, 2589, -1.02], [150, 2556, -0.74],
  [176, 2538.4, -0.64], [214, 2514.2, -0.62], [250, 2492.6, -0.5], [262, 2488.4, -0.18], [269, 2488, 0.02],
  [272, 2475.5, -0.7], [300, 2458.4, -0.52], [326, 2448.6, -0.28], [352, 2442, -0.32], [388, 2425, -0.55], [428, 2405.2, -0.4], [445, 2401, -0.05], [454, 2401.7, 0.2],
  [457.5, 2387, -0.6], [520, 2352, -0.55], [560, 2332.5, -0.38], [600, 2319.5, -0.24], [640, 2312.4, -0.1], [656, 2311.4, 0], [668, 2314, 0.4],
  [671, 2306.4, 0], [687, 2306.4, 0.1], [692, 2309.6, 0], [700, 2308.9, -0.2], [728, 2301.5, -0.25], [760, 2296.6, -0.1], [790, 2294.8, -0.03], [803, 2296.6, 0.28],
  [806, 2293.6, 0], [818, 2294.4, -0.08], [850, 2292.2, -0.05], [900, 2290.7, -0.025], [950, 2289.8, -0.015], [1000, 2289.4, 0],
];
const END = 1000, REACH = 44;
const CAVE = [178, 212], CAT = 679, FENCE = 809;
/** Lèvre de la cascade de glace, puis celle du grand vide. */
export const FALLS = 268.4, VOID = 452.4;

/** Passages à enchaîner ; `at` : là où il faut arriver debout pour qu'il compte. */
export const PASSES = [
  { name: 'La Corniche', from: 44, at: 100, hint: 'Laisse-toi tomber dans la pente' },
  { name: 'L\'Avalanche', from: 106, at: 158, hint: 'La plaque est partie : fonce !' },
  { name: 'La Grotte', from: 164, at: 222, hint: 'Vise la lumière' },
  { name: 'La Cascade', from: 232, at: 312, hint: 'Saute le mur de glace' },
  { name: 'La Paroi', from: 340, at: 432, hint: 'Monte sur le mur de droite' },
  { name: 'Le Grand Vide', from: 436, at: 545, hint: 'Par-dessus l\'hélico, tout droit' },
  { name: 'La Dameuse', from: 620, at: 704, hint: 'Par-dessus la machine' },
  { name: 'La Barrière', from: 770, at: 830, hint: 'Le public t\'attend derrière' },
] as const;

/** Lèvres : où, demi-largeur, élan vertical, vitesse à plat au-delà de laquelle on dépasserait la réception. */
const LIPS = [
  { a: 68.4, half: 9, up: (v: number) => 0.8 + v * 0.1, flat: 13 },
  { a: FALLS, half: 12, up: (v: number) => 1.2 + v * 0.13, flat: 15.5 },
  { a: VOID, half: 15, up: (v: number) => 1.6 + v * 0.14, flat: 17.5 },
  { a: 666.4, half: 7, up: (v: number) => 2.4 + v * 0.26, flat: 17, least: 13.6 },
  { a: 801.4, half: 7, up: (v: number) => 2.2 + v * 0.2, flat: 15, least: 9.5 },
] as { a: number; half: number; up: (v: number) => number; flat: number; least?: number }[];

const between = (a: number, from: number, to: number, soft: number) => smoothstep(a, from - soft, from) * (1 - smoothstep(a, to, to + soft));
const wave = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
/** Bruit doux, -1..1. */
const noise = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), u = smoothstep(x - i, 0, 1), v = smoothstep(y - j, 0, 1);
  return 2 * lerp(lerp(wave(i, j), wave(i + 1, j), u), lerp(wave(i, j + 1), wave(i + 1, j + 1), u), v) - 1;
};

/** La Grande Ligne : un enchaînement de passages naturels dans la face raide entre le Drouvet et Rocherousse. */
export class Line {
  readonly group = new THREE.Group();
  readonly start = new THREE.Vector3();
  readonly heading: number;
  private p: { x: number; z: number; dx: number; dz: number; y: number }[] = [];
  /** Point du tracé le plus proche de chaque nœud du relief, dans le rectangle qui l'entoure. */
  private map: Int16Array; private i0 = 0; private j0 = 0; private w = 0; private h = 0;

  constructor(private field: HeightField) {
    const curve = new THREE.CatmullRomCurve3(ROUTE.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal'), v = new THREE.Vector3(), t = new THREE.Vector3();
    curve.arcLengthDivisions = 1200;
    const long = curve.getLength();
    for (let a = 0; a <= END; a++) { curve.getPointAt(a / long, v); curve.getTangentAt(a / long, t); this.p.push({ x: v.x, z: v.z, dx: t.x, dz: t.z, y: profile(a) }); }
    const hf = field, cell = (c: number) => (c + hf.half) / hf.cell, xs = this.p.map(q => q.x), zs = this.p.map(q => q.z), m = REACH + 6;
    this.i0 = Math.floor(cell(Math.min(...xs) - m)); this.j0 = Math.floor(cell(Math.min(...zs) - m));
    this.w = Math.ceil(cell(Math.max(...xs) + m)) - this.i0 + 1; this.h = Math.ceil(cell(Math.max(...zs) + m)) - this.j0 + 1;
    this.map = new Int16Array(this.w * this.h).fill(-1);
    const best = new Float32Array(this.map.length).fill(1e9), r = Math.ceil(m / hf.cell);
    this.p.forEach((q, a) => {
      const ci = Math.round(cell(q.x)) - this.i0, cj = Math.round(cell(q.z)) - this.j0;
      for (let j = Math.max(0, cj - r); j <= Math.min(this.h - 1, cj + r); j++) for (let i = Math.max(0, ci - r); i <= Math.min(this.w - 1, ci + r); i++) {
        const d = Math.hypot((i + this.i0) * hf.cell - hf.half - q.x, (j + this.j0) * hf.cell - hf.half - q.z), k = j * this.w + i;
        if (d < best[k] && d < m) { best[k] = d; this.map[k] = a; }
      }
    });
    this.shape();
    // passé la crête : avant, le relief remonte et le skieur repartirait en arrière
    const s = this.p[15]; this.heading = Math.atan2(s.dx, s.dz); this.start.set(s.x, hf.height(s.x, s.z), s.z);
  }

  /** Avancée le long du tracé et écart à droite ; rien loin de lui. */
  along(x: number, z: number): [number, number] | null {
    const hf = this.field, i = Math.round((x + hf.half) / hf.cell) - this.i0, j = Math.round((z + hf.half) / hf.cell) - this.j0;
    if (i < 0 || j < 0 || i >= this.w || j >= this.h) return null;
    let k = this.map[j * this.w + i]; if (k < 0) return null;
    let q = this.p[k], a = 0;
    for (let n = 0; n < 2; n++) { q = this.p[k]; a = k + (x - q.x) * q.dx + (z - q.z) * q.dz; const next = clamp(Math.round(a), 0, END); if (next === k) break; k = next; }
    return [a, (z - q.z) * q.dx - (x - q.x) * q.dz];
  }

  /** Point du tracé : position, cap et altitude, `side` mètres à droite. */
  spot(a: number, side = 0) {
    const t = clamp(a, 0, END - 0.001), i = Math.floor(t), f = t - i, p = this.p[i], q = this.p[i + 1], dx = lerp(p.dx, q.dx, f), dz = lerp(p.dz, q.dz, f);
    return { x: lerp(p.x, q.x, f) - dz * side, z: lerp(p.z, q.z, f) + dx * side, yaw: Math.atan2(dx, dz), y: lerp(p.y, q.y, f) };
  }

  /** Profil en travers : arête, murs du couloir, paroi relevée. */
  private cross(a: number, side: number) {
    const s = Math.abs(side);
    let y = 0;
    y -= between(a, 14, 62, 14) * 7 * smoothstep(s, 2.6, 13);
    y += between(a, 84, 150, 16) * 9.5 * smoothstep(s, 4.6, 13);
    y += between(a, CAVE[0] - 4, CAVE[1] + 4, 12) * 3.4 * smoothstep(s, 3.4, 8);
    // quart de tuyau à droite : la paroi se redresse jusqu'à la verticale
    const lean = between(a, 356, 418, 30), up = clamp(side - 2.5, 0, 11.4);
    if (lean > 0 && side > 0) y += lean * (12 - Math.sqrt(144 - up * up) + Math.max(0, side - 13.9) * 1.5);
    if (lean > 0 && side < 0) y += lean * 1.1 * smoothstep(-side, 5, 9);
    // cuvettes : la neige ramène vers l'axe avant et après les grands sauts
    // au pied de la paroi, la neige rabat vers l'axe avant le grand saut
    if (side > 0) y += between(a, 424, 446, 14) * 2.6 * smoothstep(side, 5, 15);
    y += (between(a, 226, 330, 14) * 1.6 + between(a, 470, 610, 16) * 2 + between(a, 730, 780, 12) * 0.8 + between(a, 830, 940, 20) * 0.7) * smoothstep(s, 4, 11);
    return y;
  }
  private shape() {
    const hf = this.field;
    for (let j = 0; j < this.h; j++) for (let i = 0; i < this.w; i++) {
      if (this.map[j * this.w + i] < 0) continue;
      const x = (i + this.i0) * hf.cell - hf.half, z = (j + this.j0) * hf.cell - hf.half, at = this.along(x, z); if (!at) continue;
      const [a, side] = at, out = Math.abs(side), wall = between(a, 356, 456, 18) * (side > 0 ? 1 : 0), inner = 10 + 5 * wall, outer = lerp(side < 0 ? 38 : 32, 34, wall);
      const w = smoothstep(a, -4, 10) * (1 - smoothstep(a, END - 60, END)) * (1 - smoothstep(out, inner, outer)); if (w <= 0) continue;
      const k = (j + this.j0) * hf.n + i + this.i0;
      hf.data[k] = lerp(hf.data[k], profile(clamp(a, 0, END)) + this.cross(a, side), w);
    }
  }

  // ----- questions du skieur
  contains(x: number, z: number) { const at = this.along(x, z); return !!at && at[0] > -2 && at[0] < END - 60 && Math.abs(at[1]) < 20; }
  claims(x: number, z: number, r = 0) { const at = this.along(x, z); return !!at && at[0] > -6 - r && at[0] < END - 40 && Math.abs(at[1]) < Math.min(REACH, 20 + r); }
  /** Neige tassée 0..1 : ferme sur les appels, profonde ailleurs ; jamais nulle, pour que l'ombre suive le relief modifié. */
  smoothed(x: number, z: number) {
    const at = this.along(x, z); if (!at) return 0;
    const [a, side] = at, k = smoothstep(a, -4, 6) * (1 - smoothstep(a, END - 60, END)) * (1 - smoothstep(Math.abs(side), 36, 44)); if (k <= 0) return 0;
    let firm = between(a, CAVE[0] - 4, CAVE[1] + 4, 8);
    firm = Math.max(firm, 0.8 * between(a, 596, 670, 20), 0.85 * smoothstep(a, 700, 730));
    for (const l of LIPS) firm = Math.max(firm, between(a, l.a - 24, l.a + 1, 8) * 0.9);
    return k * Math.max(0.06, firm * (1 - smoothstep(Math.abs(side), 8, 13)));
  }
  /** Neige profonde des grandes pentes : elle retient, on y descend vite sans s'emballer. */
  deep(x: number, z: number) { const at = this.along(x, z); return at ? smoothstep(at[0], 74, 100) * (1 - 0.7 * between(at[0], 290, 350, 14)) * (1 - 0.55 * smoothstep(at[0], 456, 480)) * (1 - smoothstep(at[0], 570, 610)) * (1 - between(at[0], 430, 456, 4)) * (1 - smoothstep(Math.abs(at[1]), 22, 32)) : 0; }
  soft(x: number, z: number) {
    const at = this.along(x, z); if (!at || Math.abs(at[1]) > 22) return 1;
    const a = at[0]; return 1 + 1.9 * Math.max(between(a, 76, 130, 4), 0.6 * between(a, 400, 448, 10), 0.8 * between(a, 274, 318, 4), between(a, 462, 590, 4), 0.7 * between(a, 690, 740, 3), 0.6 * between(a, 808, 850, 3));
  }
  private pace = 0;
  lip(position: THREE.Vector3, velocity: THREE.Vector3) {
    const at = this.along(position.x, position.z); if (!at) return false;
    const q = this.p[clamp(Math.round(at[0]), 0, END)], go = velocity.x * q.dx + velocity.z * q.dz;
    const l = LIPS.find(l => at[0] > l.a - 9 && at[0] < l.a && Math.abs(at[1]) < l.half); if (!l || go < 4) return false;
    // au ras du vide la pente mesurée plonge déjà : on retient l'élan pris juste avant
    if (at[0] < l.a - 3) this.pace = velocity.length();
    return true;
  }
  takeoff(from: THREE.Vector3, position: THREE.Vector3, velocity: THREE.Vector3) {
    const at = this.along(position.x, position.z), was = at && this.along(from.x, from.z); if (!at || !was) return false;
    const l = LIPS.find(l => was[0] < l.a && at[0] >= l.a && Math.abs(at[1]) < l.half); if (!l) return false;
    const q = this.p[Math.round(l.a)], go = velocity.x * q.dx + velocity.z * q.dz; if (go < 3) return false;
    const speed = Math.max(Math.hypot(velocity.x, velocity.z), Math.min(this.pace, 30)); this.pace = 0;
    velocity.setY(0).setLength(clamp(speed, speed > 6 ? l.least ?? 0 : 0, l.flat)).setY(l.up(Math.min(speed, 24)));
    return true;
  }

  /** Plafond de la grotte au-dessus d'un point, sinon l'infini. `lead` : portée supplémentaire devant l'entrée. */
  roof(x: number, z: number) {
    const at = this.along(x, z); if (!at || at[0] < CAVE[0] - 1 || at[0] > CAVE[1] + 1 || Math.abs(at[1]) > 5.4) return Infinity;
    return this.spot(at[0]).y + TALL * Math.sqrt(1 - (at[1] / 5.5) ** 2) - 0.7;
  }
  /** Sous la roche, 0..1. */
  inside(x: number, z: number, lead = 0) { const at = this.along(x, z); return at && Math.abs(at[1]) < 9 ? between(at[0], CAVE[0] - lead, CAVE[1] - 2, 6) : 0; }
  /** Parois de la grotte, dameuse et barrière. */
  hit(p: THREE.Vector3, r: number) {
    const at = this.along(p.x, p.z); if (!at) return null;
    const [a, side] = at, q = this.p[clamp(Math.round(a), 0, END)], s = Math.abs(side), way = Math.sign(side) || 1;
    const push = (along: number, across: number, deep: number) => { const n = new THREE.Vector3(q.dx * along - q.dz * across, 0, q.dz * along + q.dx * across); p.addScaledVector(n, deep); return n; };
    const floor = this.spot(a).y, high = p.y - floor;
    if (a > CAVE[0] && a < CAVE[1] && s < 11 && high < 10.5 * Math.sqrt(1 - (s / 11.5) ** 2)) {
      if (a < CAVE[0] + 1.5 && high > this.roof(p.x, p.z) - floor + 0.6) return push(-1, 0, a - CAVE[0]);
      if (s > WIDE - 0.5 - r) return s < 8 ? push(0, -way, s - (WIDE - 0.5 - r)) : push(0, way, 11 - s);
    }
    if (Math.abs(a - CAT) < 4.6 + r && s < 2.4 + r && p.y < floor + 3) return a < CAT ? push(-1, 0, a - (CAT - 4.6 - r)) : push(1, 0, CAT + 4.6 + r - a);
    if (Math.abs(a - FENCE) < 0.3 + r && s < 11 && p.y < floor + 1.7) return a < FENCE ? push(-1, 0, a - (FENCE - 0.3 - r)) : push(1, 0, FENCE + 0.3 + r - a);
    return null;
  }

  // ----- décor
  /** Façonne la ligne et range arbres et rochers : ôtés du passage, remis à hauteur sur ses abords. */
  static carve(L: Loaded) {
    const before = [L.trees, L.rocks].map(t => { const y = new Float32Array(t.length / 6); for (let i = 0; i < y.length; i++) y[i] = L.near.height(t[i * 6], t[i * 6 + 2]); return y; }), line = new Line(L.near);
    [L.trees, L.rocks].forEach((t, n) => {
      const keep: number[] = [];
      for (let i = 0; i < t.length; i += 6) {
        const x = t[i], z = t[i + 2], at = line.along(x, z), rock = n ? t[i + 3] : 0;
        if (at && at[0] > -5 && at[0] < END - 30 && Math.abs(at[1]) < 15 + rock) continue;
        if (at) t[i + 1] += L.near.height(x, z) - before[n][i / 6];
        keep.push(i);
      }
      const out = new Float32Array(keep.length * 6); keep.forEach((k, i) => out.set(t.subarray(k, k + 6), i * 6));
      if (n) L.rocks = out; else L.trees = out;
    });
    return line;
  }

  dress(rocks: Rocks, color: THREE.Color) {
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), put: { m: THREE.Matrix4; kind: number }[] = [], y = (x: number, z: number) => this.field.height(x, z);
    // `tall` : aiguille ; `lean` : inclinaison vers l'axe
    const rock = (a: number, side: number, size: number, tall: number, seed: number, sink = 0.35, lean = 0) => {
      const p = this.spot(a, side);
      put.push({ kind: Math.floor(wave(seed, 3) * 6), m: new THREE.Matrix4().compose(new THREE.Vector3(p.x, y(p.x, p.z) - size * tall * sink + size * tall * 0.3, p.z), q.setFromEuler(e.set(0, p.yaw + wave(seed, 1) * 6.3, lean * Math.sign(-side))).clone(), new THREE.Vector3(size, size * tall, size * (0.75 + 0.4 * wave(seed, 2)))) });
    };
    let n = 0;
    // corniche : deux aiguilles ouvrent la porte du couloir
    rock(71, -13.5, 3.6, 2.5, 1); rock(72, 14, 4.2, 2.1, 2); rock(64, -16.5, 2.2, 1.2, 3); rock(66, 18, 2.6, 1.4, 4);
    for (const s of [-1, 1]) for (let a = 84; a < 158; a += 7.5) { n++; rock(a + wave(n, 8) * 4, s * (13.5 + wave(n, 9) * 3.5), 2.4 + wave(n, 7) * 2.6, 1 + wave(n, 6) * 1.1, 20 + n, 0.42); }
    // la paroi et le bord du vide
    for (let a = 352; a < 432; a += 9) { n++; rock(a, 21.5 + wave(n, 5) * 5, 2.8 + wave(n, 4) * 3, 1.2 + wave(n, 3), 60 + n, 0.4); }
    rock(455, -14.5, 4.4, 2.3, 101); rock(457, 20.5, 5, 2.1, 102); rock(458, -20, 3.4, 1.5, 103); rock(460, 26, 4, 1.4, 104);
    for (let k = 0; k < 9; k++) rock(462 + wave(k, 40) * 9, (k % 2 ? 1 : -1) * (15 + wave(k, 41) * 7), 1.6 + wave(k, 42) * 2.2, 1.1, 110 + k);
    this.group.add(...rocks.place(put), rocks.carve(this.cave(color)), this.gloom(), this.props());
    const box = new THREE.Sphere();
    for (const o of this.group.children as THREE.Mesh[]) { if (o instanceof THREE.InstancedMesh) { o.computeBoundingSphere(); box.copy(o.boundingSphere!); } else { o.geometry.computeBoundingSphere(); box.copy(o.geometry.boundingSphere!); } fade(o, box.center, box.radius, 4); }
  }

  /** Voûte de roche posée sur la pente : l'intérieur s'assombrit loin des deux ouvertures. */
  private cave(color: THREE.Color) {
    const from = CAVE[0], long = CAVE[1] - from, U = 30, V = 30, pos: number[] = [], paint: number[] = [], idx: number[] = [];
    const point = (u: number, v: number, layer: number) => {
      // `layer` 0 : paroi intérieure, 1 : dessus du rocher
      const f = u / U, t = v / V * Math.PI, c = Math.cos(t), s = Math.sin(t), ends = Math.min(f, 1 - f) * long, seed = layer * 40;
      const rough = noise(f * 9 + seed, t * 2.6) * 0.55 + noise(f * 21 + seed, t * 6.5) * 0.28;
      const fat = 0.7 + 0.42 * Math.sin(Math.PI * clamp(f * 1.15 - 0.05, 0, 1)) + 0.16 * noise(f * 3.1 + 9, t * 1.2);
      const wide = layer ? 10.5 * fat + rough * 2.4 : WIDE + rough * 0.55, tall = layer ? 11.2 * fat + rough * 2.2 : TALL + rough * 0.6;
      // les gueules sont déchiquetées
      const a = from + f * long + (u === 0 || u === U ? (u ? 1 : -1) * (noise(t * 3.3, layer * 5 + u) * 1.5 + layer * -1.6) : 0), p = this.spot(a, c * wide);
      pos.push(p.x, p.y + s * tall - (layer ? 2.4 * (1 - s) : 0.9 * (1 - s)), p.z);
      const dark = layer ? 1 : lerp(1, 0.38, smoothstep(ends, 0, 12)); paint.push(color.r * dark, color.g * dark, color.b * dark);
    };
    for (const layer of [0, 1]) for (let u = 0; u <= U; u++) for (let v = 0; v <= V; v++) point(u, v, layer);
    const at = (l: number, u: number, v: number) => (l * (U + 1) + u) * (V + 1) + v, quad = (a: number, b: number, c: number, d: number) => idx.push(a, c, b, b, c, d);
    for (let u = 0; u < U; u++) for (let v = 0; v < V; v++) { quad(at(0, u, v), at(0, u + 1, v), at(0, u, v + 1), at(0, u + 1, v + 1)); quad(at(1, u, v), at(1, u, v + 1), at(1, u + 1, v), at(1, u + 1, v + 1)); }
    for (let v = 0; v < V; v++) { quad(at(0, 0, v), at(0, 0, v + 1), at(1, 0, v), at(1, 0, v + 1)); quad(at(0, U, v), at(1, U, v), at(0, U, v + 1), at(1, U, v + 1)); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(paint, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }

  /** Pénombre au sol de la grotte. */
  private gloom() {
    const pos: number[] = [], paint: number[] = [], idx: number[] = [], S = Array.from({ length: 19 }, (_, i) => i - 9);
    for (let a = CAVE[0] - 4; a <= CAVE[1] + 4; a++) for (const s of S) {
      const p = this.spot(a, s), k = Math.min(a - CAVE[0] + 4, CAVE[1] + 4 - a);
      pos.push(p.x, this.field.height(p.x, p.z) + 0.24, p.z); 
      // la clarté des deux gueules glisse sur l'axe, les pieds de paroi restent sombres
      const glow = Math.exp(-(((a - CAVE[1] - 2) / 11) ** 2)) * (1 - 0.6 * smoothstep(Math.abs(s), 1, 6));
      paint.push(lerp(0.02, 0.1, glow), lerp(0.035, 0.17, glow), lerp(0.075, 0.27, glow), (0.84 - 0.5 * glow + 0.1 * smoothstep(Math.abs(s), 2, 6)) * smoothstep(k, 0.5, 13));
    }
    for (let i = 0; i < pos.length / 3 / S.length - 1; i++) for (let j = 0; j < S.length - 1; j++) { const k = i * S.length + j; idx.push(k, k + 1, k + S.length, k + 1, k + S.length + 1, k + S.length); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(paint, 4)); g.setIndex(idx);
    const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60 }));
    o.renderOrder = 2; return o;
  }

  /** Dameuse, barrière à neige, jalons, lignes sur les lèvres et panneau de départ. */
  private props() {
    const parts: THREE.BufferGeometry[] = [], m = new THREE.Matrix4(), y = (x: number, z: number) => this.field.height(x, z);
    const add = (g: THREE.BufferGeometry, hex: number, a: number, side: number, up = 0, turn = 0, level?: number) => {
      const c = new THREE.Color(hex), k = g.attributes.position.count, paint = new Float32Array(k * 3); for (let i = 0; i < k; i++) c.toArray(paint, i * 3);
      g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(paint, 3));
      const p = this.spot(a, side); parts.push((g.index ? g.toNonIndexed() : g).applyMatrix4(m.makeRotationY(p.yaw + turn).setPosition(p.x, (level ?? y(p.x, p.z)) + up, p.z)));
    };
    const box = (w: number, h: number, d: number, x = 0, yy = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, yy, z);
    // dameuse garée en travers : chenilles arrondies, cabine vitrée, lame et fraise
    const turn = Math.PI / 2, base = this.spot(CAT).y, cat = (g: THREE.BufferGeometry, hex: number) => add(g, hex, CAT, 0, 0, turn, base);
    for (const s of [-1, 1]) {
      const track = new THREE.Shape(); track.moveTo(-2.2, 0); track.lineTo(2.1, 0); track.quadraticCurveTo(3.1, 0.15, 3, 0.75); track.quadraticCurveTo(2.9, 1.2, 2.2, 1.2); track.lineTo(-2.3, 1.2); track.quadraticCurveTo(-3.1, 1.15, -3.1, 0.7); track.quadraticCurveTo(-3.1, 0.1, -2.2, 0);
      cat(new THREE.ExtrudeGeometry(track, { depth: 1.25, bevelEnabled: false, curveSegments: 6 }).rotateY(-Math.PI / 2).translate(s * 1.5 + 0.62, 0.05, 0), 0x14181d);
      for (let k = -4; k <= 4; k++) cat(box(1.36, 0.08, 0.12, s * 1.5, 1.28, k * 0.56), 0x3a424b);
      for (let k = -2; k <= 2; k++) cat(new THREE.CylinderGeometry(0.34, 0.34, 0.1, 12).rotateZ(Math.PI / 2).translate(s * 2.16, 0.56, k * 1.02), 0x7c8792);
      cat(box(0.07, 0.62, 1.5, s * 1.07, 2.25, 0.75), 0x16222e);
      cat(box(0.1, 0.5, 0.1, s * 1.15, 2.05, 1.72), 0x14181d); cat(new THREE.CylinderGeometry(0.13, 0.13, 0.1, 10).rotateX(Math.PI / 2).translate(s * 0.75, 1.75, 2.2), 0xfff3d0);
    }
    cat(box(1.9, 0.75, 4.6, 0, 1.1, -0.1), 0xc8201c); cat(box(2.1, 0.5, 1.9, 0, 1.68, -1.25), 0xc8201c); cat(box(1.7, 0.12, 1.5, 0, 1.98, -1.25), 0x2a3138);
    cat(box(2.05, 1.05, 1.7, 0, 1.95, 0.75), 0xd8261f); cat(box(1.86, 0.66, 0.08, 0, 2.2, 1.63), 0x16222e); cat(box(2.2, 0.12, 1.9, 0, 2.54, 0.72), 0xf2f4f5);
    cat(new THREE.CylinderGeometry(0.1, 0.12, 0.2, 10).translate(0.7, 2.7, 0.3), 0xff8a1a);
    cat(box(5, 1.05, 0.14, 0, 0.62, 3.85), 0xe9edf0); cat(box(5, 0.12, 0.24, 0, 1.18, 3.82), 0xc8201c); for (const s of [-0.8, 0.8]) cat(box(0.18, 0.18, 1.5, s, 0.62, 3.1), 0x2a3138);
    cat(box(4.8, 0.55, 0.7, 0, 0.42, -3.6), 0xc8201c); cat(box(4.8, 0.12, 0.6, 0, 0.1, -4.1), 0x14181d);
    // barrière à neige en planches, un peu de travers
    for (let s = -10.5, i = 0; s <= 10.5; s += 2.1, i++) {
      add(box(0.14, 2.3, 0.14, 0, 0.85, 0), 0x6d5238, FENCE, s, 0, 0.06 * (wave(i, 60) - 0.5)); add(box(0.1, 1.9, 0.1, 0, 0.75, 0).applyMatrix4(new THREE.Matrix4().makeRotationX(0.55)), 0x5e4630, FENCE + 0.62, s);
      if (s < 10) for (let k = 0; k < 4; k++) add(box(2.16, 0.24, 0.05, 1.05, 0.42 + k * 0.4, -0.09).applyMatrix4(new THREE.Matrix4().makeRotationZ(0.035 * (wave(i, 61 + k) - 0.5))), [0x9a7550, 0x8b6845, 0xa88159, 0x7d5e40][(i + k) % 4], FENCE, s);
    }
    // bambous à disque orange de part et d'autre des passages
    const poles = [6, 24, 42, 58, 228, 246, 264, 312, 332, 440, 450, 600, 626, 648, 662, 740, 766, 786, 798, 850, 880, 910];
    for (const a of poles) for (const s of [-1, 1]) {
      const off = a < 62 ? 4.2 : a > 430 && a < 452 ? 9.6 : a > 240 && a < 268 ? 10.4 : 8.6;
      add(new THREE.CylinderGeometry(0.022, 0.03, 1.9, 5).translate(0, 0.75, 0), 0xc9a662, a, s * off); add(new THREE.CylinderGeometry(0.17, 0.17, 0.03, 14).rotateX(Math.PI / 2).translate(0, 1.62, 0), 0xf2531b, a, s * off);
    }
    // traits à la bombe sur les lèvres
    for (const l of LIPS) for (const [back, deep] of [[0.7, 0.34], [1.9, 0.2]]) for (let s = -l.half + 2.4; s < l.half - 2.4; s += 0.6) {
      const c = [[l.a - back, s], [l.a - back, s + 0.6], [l.a - back - deep, s], [l.a - back - deep, s + 0.6]].map(([a, w]) => { const p = this.spot(a, w); return [p.x, y(p.x, p.z) + 0.09, p.z]; });
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 1, 2, 1, 3, 2].flatMap(k => c[k]), 3)); g.computeVertexNormals();
      const paint = new Float32Array(18); for (let i = 0; i < 6; i++) new THREE.Color(0xf2531b).toArray(paint, i * 3); g.setAttribute('color', new THREE.BufferAttribute(paint, 3)); parts.push(g);
    }
    // stalactites de glace aux deux gueules de la grotte
    for (let i = 0; i < 34; i++) {
      const out = i % 2, a = out ? CAVE[1] - 0.6 - wave(i, 70) * 2 : CAVE[0] + 0.6 + wave(i, 70) * 2, side = (wave(i, 71) - 0.5) * 8.4, long = 0.35 + wave(i, 72) ** 2 * 1.5, top = this.spot(a).y + TALL * Math.sqrt(1 - (side / WIDE) ** 2) - 0.25;
      add(new THREE.ConeGeometry(0.05 + long * 0.055, long, 6).rotateX(Math.PI).translate(0, -long / 2, 0), 0xbfe2f5, a, side, 0, 0, top);
    }
    // panneau de départ
    for (const s of [-1.05, 1.05]) add(box(0.1, 2.3, 0.1, s, 0.9, 0), 0x6d5238, 11, 4.6, 0, 0.45);
    add(box(2.5, 1.1, 0.07, 0, 1.55, 0), 0x10212f, 11, 4.6, 0, 0.45);
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); mesh.castShadow = mesh.receiveShadow = true;
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 224; const c = cv.getContext('2d')!;
    c.fillStyle = '#10212f'; c.fillRect(0, 0, 512, 224); c.fillStyle = '#f2531b'; c.fillRect(0, 0, 14, 224); c.fillStyle = '#fff'; c.font = `800 82px ${FONT}`; c.textBaseline = 'middle'; c.fillText('LA GRANDE LIGNE', 40, 78, 440);
    c.fillStyle = '#ffc21a'; c.font = `700 44px ${FONT}`; c.fillText('Hors-piste engagé · 8 passages', 40, 160, 440);
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4;
    const p = this.spot(11, 4.6), sheet = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.02).translate(0, 1.55, 0.045).applyMatrix4(m.makeRotationY(p.yaw + 0.45 + Math.PI).setPosition(p.x, y(p.x, p.z), p.z)), new THREE.MeshStandardMaterial({ map, roughness: 0.75 }));
    this.group.add(sheet);
    return mesh;
  }
}

/** Demi-largeur et hauteur du passage dans la roche (m). */
const WIDE = 5.4, TALL = 5.8;

/** Altitude voulue le long du tracé : courbes d'Hermite entre les points du profil. */
function profile(a: number) {
  let i = 1; while (i < PROFILE.length - 1 && PROFILE[i][0] < a) i++;
  const [a0, y0, m0] = PROFILE[i - 1], [a1, y1, m1] = PROFILE[i], w = a1 - a0, t = clamp((a - a0) / w, 0, 1), t2 = t * t, t3 = t2 * t;
  // le vide derrière une lèvre tombe d'un trait
  if (w < 5) return lerp(y0, y1, smoothstep(t, 0, 0.9));
  return y0 * (2 * t3 - 3 * t2 + 1) + m0 * w * (t3 - 2 * t2 + t) + y1 * (3 * t2 - 2 * t3) + m1 * w * (t3 - t2);
}
