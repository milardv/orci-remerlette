import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Loaded, Piste } from './data';
import type { LiftRuntime } from './lifts';
import { halfW, type PisteNetwork } from './pistes';

/** Pistes équipées en neige de culture. */
const SNOWMAKING = new Set(['Les Pépés', 'Mézelle', 'Chardonnets', 'Rochasson', 'Sirènes', 'Les Bouquetins', 'Charpenet', 'Marmotte', 'Les Crêtes', 'Bartavelle', 'Manrouse', 'Botte Croze', 'Les Vallons', 'Le Goulet', 'Stade de slalom']);
const PANEL = 3, NET = 1.25;        // panneau de filet : longueur et hauteur (m)
const REACH = 650;                  // au-delà, un équipement ne se distingue plus (m)

interface Solid { x: number; z: number; trunk: number; d: number; }
type Taken = (x: number, z: number, r: number) => boolean;

/** Équipements vus sur les webcams : canons à neige, filets, chalets de pisteurs, mâts directionnels et matelas. */
export class Details {
  readonly group = new THREE.Group();
  private solids = new Map<number, Solid[]>();
  private spots = new Map<string, THREE.Matrix4[]>();
  private sets: { mesh: THREE.InstancedMesh; all: THREE.Matrix4[] }[] = [];
  private last = new THREE.Vector3(1e9, 0, 0);

  constructor(private L: Loaded, models: THREE.Group, private lifts: LiftRuntime[], private pistes: PisteNetwork, private taken: Taken) {
    this.cannons();
    this.summits();
    this.nets();
    for (const [name, list] of this.spots) {
      const part = models.getObjectByName(name);
      if (!(part instanceof THREE.Mesh)) throw new Error('Équipement manquant ' + name);
      const mesh = new THREE.InstancedMesh(part.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05 }), list.length);
      mesh.count = 0; mesh.frustumCulled = false; mesh.castShadow = mesh.receiveShadow = true;
      this.sets.push({ mesh, all: list });
      this.group.add(mesh);
    }
  }

  /** Ne garde que les équipements proches. */
  update(focus: THREE.Vector3) {
    if (this.last.distanceToSquared(focus) < 40 ** 2) return;
    this.last.copy(focus);
    for (const { mesh, all } of this.sets) {
      let n = 0;
      for (const m of all) if (Math.hypot(m.elements[12] - focus.x, m.elements[14] - focus.z) < REACH) mesh.setMatrixAt(n++, m);
      mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true;
    }
  }

  /** Obstacle touché, comme pour les arbres. */
  hit(x: number, z: number, r: number): Solid | null {
    for (const s of this.solids.get(this.cell(x, z)) ?? []) {
      const d = Math.hypot(x - s.x, z - s.z);
      if (d < r + s.trunk) return { ...s, d };
    }
    return null;
  }

  /** Un objet posé à moins de `r`. */
  crowded(x: number, z: number, r: number) { for (const list of this.spots.values()) for (const { elements: e } of list) if (Math.abs(e[12] - x) < r && Math.hypot(e[12] - x, e[14] - z) < r) return true; return false; }

  private cell(x: number, z: number) { return Math.floor((x + 6000) / 20) * 1000 + Math.floor((z + 6000) / 20); }

  private put(name: string, x: number, z: number, yaw: number, trunk: number) {
    if (!this.spots.has(name)) this.spots.set(name, []);
    this.spots.get(name)!.push(new THREE.Matrix4().makeRotationY(yaw).setPosition(x, this.L.near.height(x, z), z));
    const cells = new Set([-1, 0, 1].flatMap(i => [-1, 0, 1].map(j => this.cell(x + i * (trunk + 1), z + j * (trunk + 1)))));
    for (const c of cells) this.solids.set(c, [...this.solids.get(c) ?? [], { x, z, trunk, d: 0 }]);
  }

  /** Emplacement hors piste, loin des câbles, des arbres et des bâtiments. */
  private free(x: number, z: number, r: number) {
    if (Math.abs(x) > 4900 || Math.abs(z) > 4900) return false;
    for (let i = 0; i < 8; i++) if (this.pistes.grooming(x + Math.cos(i * Math.PI / 4) * r, z + Math.sin(i * Math.PI / 4) * r) > 0.02) return false;
    if (this.pistes.grooming(x, z) > 0.02 || this.taken(x, z, r + 0.5) || this.hit(x, z, r + 1)) return false;
    return !this.lifts.some(l => {
      if (Math.hypot(l.exit.x - x, l.exit.z - z) < 9 + r || Math.hypot(l.board.x - x, l.board.z - z) < 9 + r) return true;
      const a = l.up.pts[0], b = l.up.pts[l.up.pts.length - 1], dx = b.x - a.x, dz = b.z - a.z;
      const t = THREE.MathUtils.clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), -0.02, 1.02);
      return Math.hypot(x - a.x - dx * t, z - a.z - dz * t) < 9 + r;
    });
  }

  private seek(x: number, z: number, r: number, far = 45): [number, number] | null {
    for (let d = 0; d <= far; d += 3) for (let i = 0, n = Math.max(1, Math.round(d * 1.2)); i < n; i++) {
      const a = i / n * Math.PI * 2, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d;
      if (this.free(px, pz, r)) return [px, pz];
    }
    return null;
  }

  /** Points régulièrement espacés le long d'une piste, avec la direction. */
  private *walk(p: Piste, step: number, from = step / 2) {
    let left = from;
    for (let i = 1; i < p.pts.length; i++) {
      const [ax, az] = p.pts[i - 1], dx = p.pts[i][0] - ax, dz = p.pts[i][1] - az, len = Math.hypot(dx, dz);
      if (len < 0.1) continue;
      for (; left <= len; left += step) yield { x: ax + dx * left / len, z: az + dz * left / len, dx: dx / len, dz: dz / len };
      left -= len;
    }
  }

  private cannons() {
    const placed: [number, number][] = [];
    for (const p of this.pistes.pistes) {
      if (p.area || p.kind !== 'downhill' || !p.name || !SNOWMAKING.has(p.name)) continue;
      const out = halfW(p) + 3.2;
      for (const at of this.walk(p, 115)) for (const side of [1, -1]) {
        const x = at.x - at.dz * out * side, z = at.z + at.dx * out * side;
        if (placed.some(q => Math.hypot(q[0] - x, q[1] - z) < 75) || !this.free(x, z, 0.4)) continue;
        // la turbine souffle vers la piste, un peu dans l'axe
        this.put('Cannon', x, z, Math.atan2(at.x - x + at.dx * 9, at.z - z + at.dz * 9), 0.36);
        placed.push([x, z]);
        break;
      }
    }
  }

  private summits() {
    const place = (name: string, l: LiftRuntime, ahead: number, side: number, r: number, trunk: number, turn = 0) => {
      const top = l.up.pts[l.up.pts.length - 1], f = l.exitDir;
      const at = this.seek(top.x + f.x * ahead + l.right.x * side, top.z + f.z * ahead + l.right.z * side, r);
      if (at) this.put(name, at[0], at[1], Math.atan2(top.x - at[0], top.z - at[1]) + turn, trunk);
      if (at && name === 'Hut') this.huts.push({ x: at[0], z: at[1], name: `Sommet ${l.data.name}` });
    };
    for (const l of this.lifts) {
      if (l.kind !== 'chair' && l.kind !== 'gondola') continue;
      place('Totem', l, 15, 11, 1.2, 0.75);
      for (const [a, s] of [[12, -11], [14, -13], [20, 14]]) place('Mattress', l, a, s, 0.7, 0.6, a);
      if (/^(Drouvet 2|Estaris|Muande)$/.test(l.data.name)) place('Hut', l, 26, l.data.name === 'Estaris' ? -20 : 18, 4, 2.3);
    }
    // cabane de départ du boardercross
    for (const p of this.pistes.pistes) if (p.name?.startsWith('Boardercross')) {
      const at = this.seek(p.pts[0][0], p.pts[0][1], 3.4, 30);
      if (at) this.put('Hut', at[0], at[1], Math.atan2(p.pts[0][0] - at[0], p.pts[0][1] - at[1]), 2.3);
    }
  }

  /** Chalets de pisteurs : lieu et remontée voisine. */
  readonly huts: { x: number; z: number; name: string }[] = [];
  private fences: number[] = [];
  /** Un filet barre-t-il la ligne droite de `a` à `b` ? */
  fenced(a: THREE.Vector3, b: THREE.Vector3) {
    const f = this.fences, dx = b.x - a.x, dz = b.z - a.z;
    for (let i = 0; i < f.length; i += 4) {
      const ex = f[i + 2] - f[i], ez = f[i + 3] - f[i + 1], ox = f[i] - a.x, oz = f[i + 1] - a.z, det = dx * ez - dz * ex; if (!det) continue;
      const t = (ox * ez - oz * ex) / det, u = (ox * dz - oz * dx) / det; if (t > -0.06 && t < 1.06 && u >= 0 && u <= 1) return true;
    }
    return false;
  }

  /** Filets : rouges là où le bord de piste domine un à-pic, bleus près des gares. */
  private nets() {
    const hf = this.L.near, runs: { color: number; pts: [number, number][] }[] = [];
    for (const p of this.pistes.pistes) {
      if (p.area || p.kind !== 'downhill') continue;
      const edge = halfW(p) + 2.6;
      for (const side of [1, -1]) {
        let run: [number, number][] = [], miss = 0;
        const close = () => { if (run.length > 6) runs.push({ color: 0xf04a20, pts: run }); run = []; miss = 0; };
        for (const at of this.walk(p, PANEL, 0)) {
          const nx = -at.dz * side, nz = at.dx * side, x = at.x + nx * edge, z = at.z + nz * edge;
          const drop = hf.smooth(x, z) - hf.smooth(x + nx * 9, z + nz * 9), last = run[run.length - 1];
          const open = this.pistes.grooming(x, z) < 0.05 && this.pistes.grooming(x + nx * 5, z + nz * 5) < 0.05 && !this.taken(x, z, 0.5) && !this.hit(x, z, 0.8)
            && (!last || Math.hypot(last[0] - x, last[1] - z) < PANEL * 1.8);
          if (!open) { close(); continue; }
          if (drop > 4.9) { run.push([x, z]); miss = 0; } else if (run.length && ++miss < 4) run.push([x, z]); else close();
        }
        close();
      }
    }
    for (const l of this.lifts) if (l.kind === 'chair' || l.kind === 'gondola') {
      const top = l.up.pts[l.up.pts.length - 1], f = l.exitDir;
      for (const side of [-1, 1]) {
        let run: [number, number][] = [];
        for (let a = -16; a <= 17; a += PANEL) {
          const s = side * (13.5 + Math.max(0, a) * 0.25), x = top.x + f.x * a + l.right.x * s, z = top.z + f.z * a + l.right.z * s;
          if (this.pistes.grooming(x, z) < 0.05 && !this.taken(x, z, 0.8) && !this.hit(x, z, 0.8)) run.push([x, z]);
          else { if (run.length > 2) runs.push({ color: 0x2f74c8, pts: run }); run = []; }
        }
        if (run.length > 2) runs.push({ color: 0x2f74c8, pts: run });
      }
    }
    // maille dessinée une fois, teintée par la couleur du filet
    const canvas = document.createElement('canvas'); canvas.width = canvas.height = 128;
    const g = canvas.getContext('2d')!; g.strokeStyle = '#fff'; g.lineWidth = 2.4;
    for (let i = 0; i <= 14; i++) { const k = i * 128 / 14; g.beginPath(); g.moveTo(k, 0); g.lineTo(k, 128); g.moveTo(0, k); g.lineTo(128, k); g.stroke(); }
    g.lineWidth = 9; g.beginPath(); g.moveTo(0, 3); g.lineTo(128, 3); g.moveTo(0, 125); g.lineTo(128, 125); g.stroke();
    const mesh = new THREE.CanvasTexture(canvas); mesh.wrapS = THREE.RepeatWrapping; mesh.anisotropy = 8;
    const posts: THREE.BufferGeometry[] = [], stick = new THREE.CylinderGeometry(0.026, 0.026, 1.75, 3, 1, true);
    for (const color of new Set(runs.map(r => r.color))) {
      const pos: number[] = [], uv: number[] = [], idx: number[] = [];
      for (const { pts } of runs.filter(r => r.color === color)) pts.forEach(([x, z], i) => {
        const y = hf.height(x, z), base = pos.length / 3;
        posts.push(stick.clone().translate(x, y + 0.72, z));
        pos.push(x, y + 0.12, z, x, y + 0.12 + NET, z); uv.push(i * 2.4, 0, i * 2.4, 1);
        if (i) { idx.push(base - 2, base, base - 1, base - 1, base, base + 1); this.fences.push(pts[i - 1][0], pts[i - 1][1], x, z); }
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx); geo.computeVertexNormals();
      this.group.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, alphaMap: mesh, transparent: true, depthWrite: false, side: THREE.DoubleSide, roughness: 0.8 })));
    }
    if (posts.length) this.group.add(new THREE.Mesh(mergeGeometries(posts)!, new THREE.MeshStandardMaterial({ color: 0xe8451c, roughness: 0.6 })));
  }
}
