import * as THREE from 'three';
import type { HeightField, Loaded } from './data';
import type { Jump } from './hoops';
import { CHALET } from './chalet';
import { halfW } from './pistes';
import { split } from './tiles';

const { smoothstep, clamp } = THREE.MathUtils;
const RUN = 10, FALL = 5.5, FLAT = 2, WIDE = 4.4;   // élan, retombée, demi-largeur plate puis totale (m)
const EVERY = 95, LIP = -0.6, CELL = 40;

const LUMP = 7, DROP = 4;                          // élan et retombée d'un tas (m)

interface Kicker { x: number; z: number; dx: number; dz: number; height: number; grade: number; lip: number; small?: boolean; }

/** Grosses bosses au bord des pistes : elles se voient de loin (trait bleu, fanions) et font décoller. */
export class Kickers {
  readonly group = new THREE.Group();
  readonly list: Kicker[] = [];
  /** Tas de neige poussés au bord des pistes : pas balisés, plus petits, plus nombreux. */
  readonly lumps: Kicker[] = [];
  private grid = new Map<string, Kicker[]>();

  constructor(L: Loaded, park: (x: number, z: number) => boolean) {
    const hf = L.near, free = this.obstacles(L);
    const pistes = L.world.pistes.filter(p => !p.area && p.pts.length > 1);
    pistes.forEach((piste, rank) => {
      if (piste.kind !== 'downhill' || piste.name === 'Le Goulet') return;
      let pts = piste.pts;
      const last = pts[pts.length - 1];
      if (hf.smooth(pts[0][0], pts[0][1]) < hf.smooth(last[0], last[1])) pts = pts.slice().reverse();
      const cum = [0];
      for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
      const total = cum[cum.length - 1];
      const at = (s: number) => {
        let i = 1; while (i < cum.length - 1 && cum[i] < s) i++;
        const t = clamp((s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1), 0, 1);
        return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t];
      };
      // entre deux jalons (tous les 40 m), d'un bord puis de l'autre
      let side = rank % 2 ? 1 : -1, next = 60;
      for (let s = 60; s < total - 50; s += 40) {
        if (s < next) continue;
        for (const edge of [side, -side]) {
          const a = at(s - 16), b = at(s + 26), c = at(s), l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (l < 38) break;                       // virage trop serré
          const dx = (b[0] - a[0]) / l, dz = (b[1] - a[1]) / l, out = (halfW(piste) - 3.2) * edge;
          const x = c[0] - dz * out, z = c[1] + dx * out;
          const drop = (from: number, to: number) => (hf.smooth(x + dx * from, z + dz * from) - hf.smooth(x + dx * to, z + dz * to)) / (to - from);
          const entry = drop(-16, 0), exit = drop(2, 26);
          if (entry < 0.09 || entry > 0.5 || exit < 0.1 || exit > 0.6 || exit < entry - 0.16) continue;
          if (park(x, z) || !free(x, z, dx, dz)) continue;
          if (pistes.some(p => p !== piste && this.crosses(p.pts, halfW(p) * 0.6, x, z))) continue;
          this.add({ x, z, dx, dz, grade: -exit, lip: 0, height: 1.35 + 1.15 * ((this.list.length * 0.618) % 1) * smoothstep(entry, 0.08, 0.24) });
          side = -edge; next = s + EVERY;
          break;
        }
      }
    });
    this.heap(L, park);
    // le relief n'est modifié qu'une fois tous les emplacements choisis
    const all = [...this.list, ...this.lumps];
    for (const k of all) this.raise(L, k);
    // pente la plus forte juste après la lèvre : le saut doit passer au-dessus
    for (const k of all) {
      const y = (a: number) => hf.height(k.x + k.dx * a, k.z + k.dz * a);
      k.lip = Math.max(...[0.4, 0.8, 1.2, 1.8].map(d => (y(LIP + d) - y(LIP)) / d));
    }
    this.dress(L);
  }

  private heap(L: Loaded, park: (x: number, z: number) => boolean) {
    const hf = L.near, free = this.obstacles(L, LUMP + 2, 16, 2), pistes = L.world.pistes.filter(p => !p.area && p.pts.length > 1);
    let seed = 7; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (const piste of pistes) {
      if (piste.kind !== 'downhill' || piste.name === 'Le Goulet') continue;
      const first = piste.pts[0], last = piste.pts[piste.pts.length - 1], pts = hf.smooth(first[0], first[1]) < hf.smooth(last[0], last[1]) ? piste.pts.slice().reverse() : piste.pts;
      let along = 0, next = 25 + rnd() * 30;
      for (let i = 1; i < pts.length; i++) {
        const [ax, az] = pts[i - 1], l = Math.hypot(pts[i][0] - ax, pts[i][1] - az); if (l < 0.1) continue;
        const dx = (pts[i][0] - ax) / l, dz = (pts[i][1] - az) / l;
        for (; next < along + l; next += 26 + rnd() * 34) {
          // à l'écart des jalons, plantés tous les 40 m
          const s = next % 40 < 6 ? next + 7 : next % 40 > 34 ? next - 7 : next, side = rnd() < 0.5 ? 1 : -1, out = (halfW(piste) - 1.4 - rnd() * 1.6) * side;
          // calé sur un point du relief, pour que le sommet ne soit pas raboté
          const snap = (v: number) => Math.round((v + hf.half) / hf.cell) * hf.cell - hf.half, x = snap(ax + dx * (s - along) - dz * out), z = snap(az + dz * (s - along) + dx * out);
          const fall = (hf.smooth(x - dx * 6, z - dz * 6) - hf.smooth(x + dx * 14, z + dz * 14)) / 20;
          if (fall < 0.06 || fall > 0.55 || park(x, z) || !free(x, z, dx, dz)) continue;
          if (this.list.some(k => Math.hypot(k.x - x, k.z - z) < 24) || this.around(x, z).some(k => Math.hypot(k.x - x, k.z - z) < 14)) continue;
          if (pistes.some(p => p !== piste && this.crosses(p.pts, halfW(p) * 0.5, x, z))) continue;
          this.add({ x, z, dx, dz, grade: -fall, lip: 0, height: 0.6 + rnd() * 0.55, small: true });
        }
        along += l;
      }
    }
  }

  private crosses(pts: [number, number][], reach: number, x: number, z: number) {
    for (let i = 1; i < pts.length; i++) {
      const [ax, az] = pts[i - 1], dx = pts[i][0] - ax, dz = pts[i][1] - az;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
      if (Math.hypot(x - ax - dx * t, z - az - dz * t) < reach + 4) return true;
    }
    return false;
  }

  /** Couloir d'élan et de réception sans arbre, rocher, bâtiment ni remontée. */
  private obstacles(L: Loaded, before = 14, after = 34, wide = 4) {
    const taken = new Set<number>(), key = (x: number, z: number) => Math.floor((x + 6000) / 3) * 8192 + Math.floor((z + 6000) / 3);
    for (const data of [L.trees, L.rocks]) for (let i = 0; i < data.length; i += 6) taken.add(key(data[i], data[i + 2]));
    const buildings = L.world.buildings.map(b => {
      const xs = b.pts.map(p => p[0]), zs = b.pts.map(p => p[1]);
      return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    });
    const [cx0, cx1, cz0, cz1] = buildings[CHALET];
    return (x: number, z: number, dx: number, dz: number) => {
      if (x > cx0 - 60 && x < cx1 + 60 && z > cz0 - 60 && z < cz1 + 60) return false;
      for (let a = -before; a <= after; a += 2.5) for (let l = -wide; l <= wide; l += 2) if (taken.has(key(x + dx * a - dz * l, z + dz * a + dx * l))) return false;
      if (buildings.some(b => x > b[0] - 28 && x < b[1] + 28 && z > b[2] - 28 && z < b[3] + 28)) return false;
      return !L.world.lifts.some(lift => {
        const pts = lift.pts.map(p => [p[0], p[2]] as [number, number]), ends = [pts[0], pts[pts.length - 1]];
        return ends.some(e => Math.hypot(e[0] - x, e[1] - z) < 45) || this.crosses(pts, 7, x, z) || this.crosses(pts, 3, x + dx * 18, z + dz * 18);
      });
    };
  }

  private add(k: Kicker) {
    (k.small ? this.lumps : this.list).push(k);
    const gx = Math.floor(k.x / CELL), gz = Math.floor(k.z / CELL);
    for (let i = gx - 1; i <= gx + 1; i++) for (let j = gz - 1; j <= gz + 1; j++) {
      const id = `${i},${j}`, cell = this.grid.get(id);
      if (cell) cell.push(k); else this.grid.set(id, [k]);
    }
  }

  private around(x: number, z: number) { return this.grid.get(`${Math.floor(x / CELL)},${Math.floor(z / CELL)}`) ?? []; }

  private raise(L: Loaded, k: Kicker) {
    const run = k.small ? LUMP : RUN, end = k.small ? DROP : FALL, flat = k.small ? 1 : FLAT, wide = k.small ? 3.6 : WIDE;
    const hf = L.near, r = Math.ceil((run + 2) / hf.cell), ci = Math.round((k.x + hf.half) / hf.cell), cj = Math.round((k.z + hf.half) / hf.cell);
    for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
      const x = i * hf.cell - hf.half - k.x, z = j * hf.cell - hf.half - k.z;
      const a = x * k.dx + z * k.dz, l = Math.abs(z * k.dx - x * k.dz);
      const profile = a < 0 ? clamp(1 + a / run, 0, 1) ** (k.small ? 1.35 : 1.7) : clamp(1 - a / end, 0, 1) ** 1.6;
      hf.data[j * hf.n + i] += k.height * profile * (1 - smoothstep(l, flat, wide));
    }
  }

  /** Trait bleu sur la lèvre et fanions de part et d'autre. */
  private dress(L: Loaded) {
    const hf = L.near, pos: number[] = [], idx: number[] = [], N = 18;
    const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.035, 1.9, 6).translate(0, 0.75, 0), new THREE.MeshStandardMaterial({ color: 0xff5010, roughness: 0.7 }), this.list.length * 2);
    const flags = new THREE.InstancedMesh(new THREE.BoxGeometry(0.03, 0.9, 0.42).translate(0, 1.2, 0.23), new THREE.MeshStandardMaterial({ color: 0x0b7fd6, roughness: 0.8 }), this.list.length * 2);
    const m = new THREE.Matrix4();
    this.list.forEach((k, n) => {
      const base = pos.length / 3;
      for (let i = 0; i <= N; i++) for (const a of [-1.35, -0.95]) {
        const l = (i / N * 2 - 1) * 2.7, x = k.x + k.dx * a - k.dz * l, z = k.z + k.dz * a + k.dx * l;
        pos.push(x, hf.height(x, z) + 0.06, z);
      }
      for (let i = 0; i < N; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      for (const s of [0, 1]) {
        const l = s ? 3.3 : -3.3, x = k.x - k.dx - k.dz * l, z = k.z - k.dz + k.dx * l;
        m.makeRotationY(Math.atan2(-k.dz * (s ? 1 : -1), k.dx * (s ? 1 : -1))).setPosition(x, hf.height(x, z), z);
        poles.setMatrixAt(n * 2 + s, m); flags.setMatrixAt(n * 2 + s, m);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const line = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x0f74c4, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    line.receiveShadow = true;
    this.group.add(line, split(poles, 900), split(flags, 900));
  }

  /** Neige damée et sans grumeaux sur la bosse et son élan, 0..1. */
  smoothed(x: number, z: number) {
    let best = 0;
    for (const k of this.around(x, z)) {
      if (k.small) continue;
      const rx = x - k.x, rz = z - k.z, a = rx * k.dx + rz * k.dz, l = Math.abs(rz * k.dx - rx * k.dz);
      best = Math.max(best, smoothstep(a, -RUN - 4, -RUN + 1) * (1 - smoothstep(a, FALL, FALL + 5)) * (1 - smoothstep(l, WIDE - 0.5, WIDE + 2)));
    }
    return best;
  }

  /** Face à une lèvre, à moins de quatre mètres. */
  lip(position: THREE.Vector3, velocity: THREE.Vector3) {
    return this.around(position.x, position.z).some(k => {
      const a = (position.x - k.x) * k.dx + (position.z - k.z) * k.dz, along = velocity.x * k.dx + velocity.z * k.dz;
      return a < LIP && a > LIP - 4 && along > (k.small ? 5.5 : 4.5) && Math.abs((position.z - k.z) * k.dx - (position.x - k.x) * k.dz) < (k.small ? 2.4 : 3);
    });
  }

  /** Bosses et tas, pour y dresser des cerceaux. */
  jumps(hf: HeightField): Jump[] {
    return [...this.list, ...this.lumps].map(k => ({ x: k.x + k.dx * LIP, z: k.z + k.dz * LIP, dx: k.dx, dz: k.dz, small: !!k.small, fly: (speed, d) => {
      const { along, up } = this.launch(k, speed, speed), t = d / along, y = (a: number) => hf.height(k.x + k.dx * (LIP + a), k.z + k.dz * (LIP + a));
      return Math.max(0, y(0) + up * t - 4.905 * t * t - y(d));
    } }));
  }

  /** Vitesse horizontale et verticale en quittant la lèvre. */
  private launch(k: Kicker, speed: number, along: number) {
    const push = k.small ? Math.min(5, 0.5 + speed * (0.1 + k.height * 0.1)) : Math.min(6.5, speed * (0.17 + k.height * 0.06));
    return { along: Math.sqrt(Math.max(1, speed * speed - push * push)), up: Math.max(along * k.grade + push, along * k.lip + (k.small ? 1 : 1.6)) };
  }

  /** Décollage au passage de la lèvre, d'autant plus haut qu'on arrive vite. */
  takeoff(from: THREE.Vector3, position: THREE.Vector3, velocity: THREE.Vector3) {
    for (const k of this.around(position.x, position.z)) {
      const a = (position.x - k.x) * k.dx + (position.z - k.z) * k.dz, before = (from.x - k.x) * k.dx + (from.z - k.z) * k.dz;
      if (before >= LIP || a < LIP || Math.abs((position.z - k.z) * k.dx - (position.x - k.x) * k.dz) > (k.small ? 2.4 : 3)) continue;
      const along = velocity.x * k.dx + velocity.z * k.dz;
      if (along < (k.small ? 5.5 : 4.5)) return false;
      const go = this.launch(k, velocity.length(), along);
      velocity.setY(0).setLength(go.along).y = go.up;
      return true;
    }
    return false;
  }
}
