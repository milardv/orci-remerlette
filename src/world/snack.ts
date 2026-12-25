import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type Food = 'fries' | 'panini';
export const FRIES = 9, BITES = 6;
/** Panini, le long de z : longueur, demi-largeur, demi-hauteur (m). */
const LONG = 0.21, WIDE = 0.046, TALL = 0.027;

const paint = (g: THREE.BufferGeometry, tint: (x: number, y: number, z: number, i: number) => THREE.Color) => {
  const p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) tint(p.getX(i), p.getY(i), p.getZ(i), i).toArray(c, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
};
const rand = (i: number) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };

/** Ce qui se mange au restaurant : barquette de frites et panini, qui diminuent à chaque bouchée. */
export class Snack {
  readonly tray = new THREE.Group(); readonly panini = new THREE.Group();
  /** Frite tenue entre les doigts, pointe vers le haut. */
  readonly fry: THREE.Mesh;
  private pile: THREE.InstancedMesh; private slices: THREE.Mesh[] = []; private readonly count = 44;

  constructor(readonly root: THREE.Group) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide });
    // barquette en carton à rayures
    const red = new THREE.Color('#d8342a'), white = new THREE.Color('#fbf6ea'), wall = new THREE.CylinderGeometry(0.062, 0.044, 0.055, 32, 1, true).toNonIndexed(), base = new THREE.CircleGeometry(0.044, 32).rotateX(-Math.PI / 2).toNonIndexed();
    paint(wall, (_x, _y, _z, i) => Math.floor(i / 12) % 2 ? red : white); paint(base, () => white);
    const box = mergeGeometries([wall, base])!; box.translate(0, 0.0275, 0); box.scale(1.25, 1, 0.9); box.computeVertexNormals();
    const tray = new THREE.Mesh(box, mat); tray.castShadow = true;
    base.translate(0, 0.0005, 0);
    const stick = paint(new THREE.BoxGeometry(0.0085, 0.074, 0.0085), (_x, y) => new THREE.Color('#e9ae3c').lerp(new THREE.Color('#b96f1c'), Math.abs(y) > 0.03 ? 0.6 : 0));
    this.pile = new THREE.InstancedMesh(stick, mat, this.count); this.pile.castShadow = true;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
    // du fond vers le dessus : les dernières posées partent les premières
    for (let i = 0; i < this.count; i++) {
      const k = i / this.count, a = i * 2.39996, r = 0.042 * Math.sqrt(rand(i)); q.setFromEuler(e.set((rand(i + 60) - 0.5) * 1.1 * (1.2 - k * 0.6), rand(i + 90) * 3, (rand(i + 120) - 0.5) * 1.1 * (1.2 - k * 0.6)));
      this.pile.setMatrixAt(i, m.compose(v.set(Math.cos(a) * r * 1.2, 0.03 + 0.036 * k + rand(i + 30) * 0.01, Math.sin(a) * r * 0.85), q, one));
    }
    this.pile.computeBoundingSphere(); this.tray.add(tray, this.pile);
    this.fry = new THREE.Mesh(stick, mat); this.fry.castShadow = true;

    // panini : tranches successives, la première croquée est à l'avant (z le plus grand)
    const crust = new THREE.Color('#c98b45'), burnt = new THREE.Color('#5d3214'), crumb = new THREE.Color('#f0d9a8'), cheese = new THREE.Color('#ffd257'), ham = new THREE.Color('#e08a80'), green = new THREE.Color('#5f8f35');
    const N = 28, step = LONG / BITES, layer = (y: number, x: number) => y > 0.0075 || y < -0.009 ? null : y > 0.003 ? green : y > -0.003 ? (Math.sin(x * 160) > 0.2 ? ham : cheese) : cheese;
    for (let i = 0; i < BITES; i++) {
      const pos: number[] = [], col: number[] = [], from = LONG / 2 - i * step, rings = 7, end = i === BITES - 1;
      const at = (z: number, a: number) => { const near = Math.min(LONG / 2 - z, z + LONG / 2), round = Math.sqrt(Math.min(1, 0.32 + near / 0.03)), c = Math.cos(a), s = Math.sin(a), w = Math.sign(c) * Math.abs(c) ** 0.55 * WIDE * round, h = Math.sign(s) * Math.abs(s) ** 0.6 * TALL * (0.72 + 0.28 * round); return [w, h, z]; };
      const push = (p: number[], c: THREE.Color) => { pos.push(...p); col.push(c.r, c.g, c.b); };
      const skin = (p: number[]) => layer(p[1], p[0] + p[2]) ?? (p[1] > TALL * 0.55 && Math.sin((p[2] + p[0] * 0.5) * 210) > 0.35 ? burnt : crust);
      for (let r = 0; r < rings; r++) for (let k = 0; k < N; k++) {
        const z0 = from - step * r / rings, z1 = from - step * (r + 1) / rings, a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2, A = at(z0, a0), B = at(z0, a1), C = at(z1, a0), D = at(z1, a1), c = skin([(A[0] + D[0]) / 2, (A[1] + D[1]) / 2, (z0 + z1) / 2]);
        for (const p of [A, C, B, B, C, D]) push(p, c);
      }
      // intérieur visible une fois entamé, bord mordu irrégulier
      for (const front of end ? [true, false] : [true]) for (let y = 0; y < 8; y++) for (let k = 0; k < N; k++) {
        const z = front ? from : -LONG / 2, a0 = k / N * Math.PI * 2, a1 = (k + 1) / N * Math.PI * 2, A = at(z, a0), B = at(z, a1), bite = (s: number, x: number) => front && i ? z - 0.007 * (1 - s) - 0.003 * Math.sin(x * 300) * (1 - s) : z, s0 = y / 8, s1 = (y + 1) / 8;
        const mid = [(A[0] + B[0]) / 2 * (s0 + s1) / 2, (A[1] + B[1]) / 2 * (s0 + s1) / 2], c = i || !front ? layer(mid[1], mid[0]) ?? crumb : crust, P = (p: number[], s: number) => [p[0] * s, p[1] * s, bite(s, p[0])];
        for (const p of [P(A, s0), P(A, s1), P(B, s1), P(A, s0), P(B, s1), P(B, s0)]) push(p, c);
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, mat); mesh.castShadow = true; this.slices.push(mesh); this.panini.add(mesh);
    }
    // papier autour de la moitié arrière
    const paper = new THREE.CylinderGeometry(1, 1, 0.1, 26, 3, true).rotateX(Math.PI / 2), p = paper.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), f = 1 + 0.05 * Math.sin(i * 7.3); p.setXYZ(i, Math.sign(x) * Math.abs(x) ** 0.55 * (WIDE + 0.004) * f, Math.sign(y) * Math.abs(y) ** 0.6 * (TALL + 0.004) * f, z - LONG / 2 + 0.043 + (z > 0.04 ? 0.006 * Math.sin(i * 2.1) : 0)); }
    paper.computeVertexNormals(); const wrap = new THREE.Mesh(paint(paper, () => white), mat); wrap.castShadow = true; this.panini.add(wrap);
    root.add(this.tray, this.fry, this.panini); this.show(null, 0);
  }

  /** `left` : part restante, 0..1. */
  show(food: Food | null, left: number) {
    this.tray.visible = food === 'fries'; this.panini.visible = food === 'panini'; this.fry.visible = false;
    if (food === 'fries') this.pile.count = Math.round(this.count * left);
    if (food === 'panini') { const gone = this.gone(left); this.slices.forEach((s, i) => { s.visible = i >= gone; }); }
  }
  private gone(left: number) { return Math.round((1 - left) * BITES); }
  /** Bout entamé du panini, sur son axe (m). */
  tip(left: number) { return LONG / 2 - this.gone(left) * LONG / BITES; }
}
