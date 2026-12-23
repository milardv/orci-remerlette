import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeightField } from './data';
import { fade } from './tiles';

const { smoothstep, clamp, lerp } = THREE.MathUtils;
/** Repères le long de l'axe (m) : portique, creux, lèvre, bord de la réception, pied de la pente. */
const GATE = 12, DIP = 84, LIP = 112, KNUCKLE = 158, FOOT = 240, END = 300;
const HALF = 8, SIDE = 21;                 // demi-largeur damée, puis raccord au relief (m)
const DEEP = 2.5, KICK = 4.4, STEEP = 0.4, RISE = 11.5;   // creux avant la lèvre, hauteur et pente de la lèvre, remblai au bord de la réception
const FONT = '"Barlow Condensed", sans-serif';

/** Très gros saut à côté de la piste Manrouse : longue prise d'élan, lèvre raide, réception en forte pente. */
export class BigAir {
  readonly group = new THREE.Group();
  readonly start = new THREE.Vector3(960, 0, -1805);
  readonly heading: number;
  private dx = Math.cos(0.052); private dz = Math.sin(0.052);
  private line: number[] = [];

  constructor(private field: HeightField) {
    this.heading = Math.atan2(this.dx, this.dz);
    this.shape(field);
    const at = this.spot(GATE - 8, 0); this.start.set(at.x, field.height(at.x, at.z), at.z);
    this.dress();
  }

  /** Avancée le long de l'axe et écart à droite. */
  private along(x: number, z: number) { const rx = x - 960, rz = z + 1805; return [rx * this.dx + rz * this.dz, rz * this.dx - rx * this.dz]; }
  private spot(a: number, side: number) { return { x: 960 + this.dx * a - this.dz * side, z: -1805 + this.dz * a + this.dx * side }; }

  private shape(hf: HeightField) {
    // axe du relief, adouci sur une vingtaine de mètres
    const raw = (a: number) => { const p = this.spot(a, 0); return hf.smooth(p.x, p.z); };
    const ground = (a: number) => { let s = 0; for (let k = -4; k <= 4; k++) s += raw(a + k * 2.5); return s / 9; };
    const top = ground(0), dip = ground(DIP) - DEEP, lip = ground(LIP) + KICK, edge = ground(KNUCKLE) + RISE, foot = ground(FOOT);
    const height = (a: number) => {
      if (a <= 0) return ground(a);
      if (a < DIP) { const t = a / DIP; return lerp(lerp(top, dip, t), ground(a), 0.35 * (1 - t) * smoothstep(a, 0, 30)); }
      // cuillère : de la pente d'élan à celle de la lèvre
      if (a <= LIP) { const t = (a - DIP) / (LIP - DIP), w = LIP - DIP, m0 = (dip - top) / DIP * w, m1 = STEEP * w, t2 = t * t, t3 = t2 * t; return dip * (2 * t3 - 3 * t2 + 1) + m0 * (t3 - 2 * t2 + t) + lip * (3 * t2 - 2 * t3) + m1 * (t3 - t2); }
      if (a < KNUCKLE) return lerp(lip - 3.4, edge, (a - LIP) / (KNUCKLE - LIP)) + 3.4 * (1 - smoothstep(a, LIP, LIP + 4));
      if (a < FOOT) { const t = (a - KNUCKLE) / (FOOT - KNUCKLE); return lerp(edge, foot, t) + 1.2 * Math.sin(Math.PI * t) * (1 - t); }
      return ground(a);
    };
    for (let a = 0; a <= END; a++) this.line.push(height(a));
    const y = (a: number) => { const t = clamp(a, 0, END - 0.01), i = Math.floor(t); return lerp(this.line[i], this.line[i + 1], t - i); };
    const box = [this.spot(-10, SIDE), this.spot(-10, -SIDE), this.spot(END, SIDE), this.spot(END, -SIDE)], cell = (v: number) => (v + hf.half) / hf.cell;
    for (let j = Math.floor(cell(Math.min(...box.map(b => b.z)))); j <= cell(Math.max(...box.map(b => b.z))); j++) for (let i = Math.floor(cell(Math.min(...box.map(b => b.x)))); i <= cell(Math.max(...box.map(b => b.x))); i++) {
      const [a, side] = this.along(i * hf.cell - hf.half, j * hf.cell - hf.half), out = Math.abs(side); if (a < 0 || a > END || out > SIDE) continue;
      const k = j * hf.n + i, w = smoothstep(a, 0, 14) * (1 - smoothstep(a, FOOT, END)) * (1 - smoothstep(out, HALF, SIDE));
      hf.data[k] = lerp(hf.data[k], y(a), w);
    }
  }

  /** Portique, fanions, lignes bleues et distances. */
  private dress() {
    const y = (x: number, z: number) => this.field.height(x, z), yaw = this.heading, colored = (g: THREE.BufferGeometry, hex: number) => {
      const c = new THREE.Color(hex), n = g.attributes.position.count, paint = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(paint, i * 3);
      g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(paint, 3)); return g.index ? g.toNonIndexed() : g;
    };
    const m = new THREE.Matrix4(), parts: THREE.BufferGeometry[] = [], put = (g: THREE.BufferGeometry, hex: number, a: number, side: number, up = 0, turn = 0) => {
      const p = this.spot(a, side); parts.push(colored(g, hex).applyMatrix4(m.makeRotationY(yaw + turn).setPosition(p.x, y(p.x, p.z) + up, p.z)));
    };
    // lignes peintes à la bombe : bords de l'élan, lèvre, paliers de la réception
    const blue: number[] = [], ribbon = (points: [number, number][], wide: number, across: boolean) => {
      for (let i = 1; i < points.length; i++) {
        const q = [points[i - 1], points[i]].flatMap(([a, s]) => [-wide, wide].map(w => { const p = this.spot(across ? a + w : a, across ? s : s + w); return [p.x, y(p.x, p.z) + 0.1, p.z]; }));
        for (const k of [0, 2, 1, 1, 2, 3]) blue.push(...q[k]);
      }
    };
    const run = (from: number, to: number, side: number) => Array.from({ length: Math.ceil((to - from) / 0.6) + 1 }, (_, i): [number, number] => [Math.min(to, from + i * 0.6), side]);
    const row = (a: number, half: number) => Array.from({ length: Math.ceil(half * 2 / 0.6) + 1 }, (_, i): [number, number] => [a, Math.min(half, -half + i * 0.6)]);
    for (const s of [-6.5, 6.5]) ribbon(run(GATE + 2, LIP - 1, s), 0.13, false);
    for (const a of [LIP - 0.9, LIP - 2.2]) ribbon(row(a, 6.6), 0.26, true);
    for (let a = KNUCKLE; a <= FOOT; a += 10) ribbon(row(a, 7.4), a === KNUCKLE ? 0.3 : 0.13, true);
    const paint = new THREE.BufferGeometry(); paint.setAttribute('position', new THREE.Float32BufferAttribute(blue, 3)); paint.computeVertexNormals();
    const lines = new THREE.Mesh(paint, new THREE.MeshStandardMaterial({ color: 0x0b6fcb, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    lines.receiveShadow = true;

    // portique de départ
    for (const s of [-7.4, 7.4]) {
      put(new THREE.BoxGeometry(0.9, 7.4, 0.9).translate(0, 3.2, 0), 0xf2531b, GATE, s);
      put(new THREE.BoxGeometry(1.5, 0.7, 1.5).translate(0, 0.1, 0), 0x1b2430, GATE, s);
    }
    const mid = this.spot(GATE, 0), base = Math.max(...[-7.4, 0, 7.4].map(s => { const p = this.spot(GATE, s); return y(p.x, p.z); }));
    const beam = colored(new THREE.BoxGeometry(15.7, 2.3, 0.7), 0xf2531b).applyMatrix4(m.makeRotationY(yaw).setPosition(mid.x, base + 6.1, mid.z)); parts.push(beam);
    // oriflammes le long de la lèvre et de la réception, piquets de l'élan
    const flag = (a: number, s: number, tall: number, hex: number) => {
      put(new THREE.CylinderGeometry(0.035, 0.05, tall, 6).translate(0, tall / 2 - 0.3, 0), 0x2a333d, a, s);
      const g = new THREE.BoxGeometry(0.9, tall * 0.66, 0.04, 1, 5, 1), p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) { const v = p.getY(i) / tall / 0.66 + 0.5; p.setX(i, p.getX(i) * (0.72 + 0.28 * Math.sin(Math.PI * Math.min(1, v * 1.25))) + 0.42); }
      g.computeVertexNormals(); put(g.translate(0, tall * 0.62, 0), hex, a, s, 0, s > 0 ? Math.PI : 0);
    };
    for (const s of [-1, 1]) {
      flag(LIP - 1.5, s * 8.6, 6.2, 0xf2531b); flag(LIP - 5, s * 9, 5, 0x1580d8); flag(LIP - 8.5, s * 9.2, 4.2, 0xffc21a);
      for (let a = GATE + 10; a < LIP - 12; a += 8) put(new THREE.CylinderGeometry(0.035, 0.035, 1.5, 5).translate(0, 0.55, 0), 0xf2531b, a, s * 8.2);
      for (let a = KNUCKLE + 20; a <= FOOT; a += 20) flag(a, s * 11, 3.6, a % 40 ? 0x1580d8 : 0xffc21a);
    }
    const solid = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.65 })); solid.castShadow = true; solid.receiveShadow = true;

    // toiles imprimées : nom sur le portique, distance de saut au bord de la réception
    const marks = Array.from({ length: Math.floor((FOOT - KNUCKLE) / 10) + 1 }, (_, i) => KNUCKLE - LIP + i * 10).map(d => Math.round(d / 5) * 5);
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const g = cv.getContext('2d')!;
    g.fillStyle = '#f2531b'; g.fillRect(0, 0, 1024, 160); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#fff'; g.font = `800 134px ${FONT}`; g.fillText('LE GRAND SAUT', 512, 86, 980);
    marks.forEach((d, i) => { const x = i % 8 * 128, h = 176 + Math.floor(i / 8) * 160; g.fillStyle = '#10212f'; g.fillRect(x, h, 124, 156); g.fillStyle = '#ffc21a'; g.fillRect(x, h + 140, 124, 16); g.fillStyle = '#fff'; g.font = `800 92px ${FONT}`; g.fillText(String(d), x + 62, h + 72, 112); });
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const cloth: THREE.BufferGeometry[] = [], sheet = (w: number, h: number, u: number[], a: number, s: number, level: number | null, up: number, turn: number, front = 0) => {
      const q = new THREE.PlaneGeometry(w, h), uv = q.attributes.uv as THREE.BufferAttribute, p = this.spot(a, s);
      for (let i = 0; i < 4; i++) uv.setXY(i, lerp(u[0], u[2], uv.getX(i)) / 1024, 1 - lerp(u[3], u[1], uv.getY(i)) / 512);
      cloth.push(q.translate(0, 0, front).applyMatrix4(m.makeRotationY(yaw + turn).setPosition(p.x, (level ?? y(p.x, p.z)) + up, p.z)));
    };
    for (const turn of [0, Math.PI]) sheet(13.6, 2.1, [0, 0, 1024, 160], GATE, 0, base, 6.1, turn, 0.37);
    marks.forEach((_, i) => { const u = i % 8 * 128, v = 176 + Math.floor(i / 8) * 160; for (const s of [-9.6, 9.6]) sheet(1.25, 1.55, [u, v, u + 124, v + 156], KNUCKLE + i * 10, s, null, 1.05, Math.PI); });
    const prints = new THREE.Mesh(mergeGeometries(cloth)!, new THREE.MeshStandardMaterial({ map, roughness: 0.7, side: THREE.DoubleSide })); prints.castShadow = true;
    this.group.add(lines, solid, prints);
    for (const o of [lines, solid, prints]) { o.geometry.computeBoundingSphere(); const { center, radius } = o.geometry.boundingSphere!; fade(o, center, radius, 2.4); }
  }

  /** Neige damée, sans bosses, 0..1. */
  smoothed(x: number, z: number) {
    const [a, side] = this.along(x, z);
    return smoothstep(a, -4, 4) * (1 - smoothstep(a, END - 30, END)) * (1 - smoothstep(Math.abs(side), HALF + 1, HALF + 5));
  }
  contains(x: number, z: number) { const [a, side] = this.along(x, z); return a > -2 && a < END - 25 && Math.abs(side) < HALF + 6; }
  /** Emprise à laisser libre de jalons, de tas et de figurants. */
  claims(x: number, z: number, r = 0) { const [a, side] = this.along(x, z); return a > -6 - r && a < END + r && Math.abs(side) < SIDE + r; }
  /** Réception préparée : neige brassée, plus tendre. */
  soft(x: number, z: number) { const [a, side] = this.along(x, z); return a > LIP + 8 && a < FOOT + 25 && Math.abs(side) < SIDE ? lerp(1.5, 2.9, smoothstep(a, KNUCKLE - 16, KNUCKLE)) : 1; }

  lip(position: THREE.Vector3, velocity: THREE.Vector3) {
    const [a, side] = this.along(position.x, position.z);
    return a > LIP - 7 && a < LIP && Math.abs(side) < HALF && velocity.x * this.dx + velocity.z * this.dz > 6;
  }

  takeoff(from: THREE.Vector3, position: THREE.Vector3, velocity: THREE.Vector3) {
    const [a, side] = this.along(position.x, position.z);
    if (a < LIP - 0.4 || this.along(from.x, from.z)[0] >= LIP - 0.4 || Math.abs(side) > HALF) return false;
    const speed = velocity.length(), go = velocity.x * this.dx + velocity.z * this.dz; if (go < 6) return false;
    // la lèvre redresse d'autant plus qu'on arrive vite ; au-delà, on ne dépasse pas la réception
    const up = Math.min(13.6, go * 0.6 + 2.2), flat = Math.min(Math.sqrt(Math.max(16, speed * speed - up * up * 0.4)), 19.5);
    velocity.setY(0).setLength(flat).setY(up);
    return true;
  }
}
