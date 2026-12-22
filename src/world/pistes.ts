import * as THREE from 'three';
import type { Loaded, Piste } from './data';
import { boards, markers, type Board, type Marker } from './signs';

// difficulté OSM en France : novice = verte, easy = bleue, intermediate = rouge, advanced/expert = noire
export const DIFF_COLOR = ['#3fae49', '#1f6fd1', '#d8262b', '#151515', '#151515'];
export const DIFF_NAME = ['Verte', 'Bleue', 'Rouge', 'Noire', 'Noire'];
export const WIDTH = [38, 36, 32, 28, 22];
export const halfW = (p: Piste) => (p.kind === 'connection' ? 14 : WIDTH[p.difficulty]) / 2;

/** Point au cœur d'une piste. */
function inside(p: Piste, x: number, z: number) {
  const lim = (halfW(p) - 2.5) ** 2;
  for (let i = 1; i < p.pts.length; i++) {
    const [ax, az] = p.pts[i - 1], dx = p.pts[i][0] - ax, dz = p.pts[i][1] - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    if ((x - ax - dx * t) ** 2 + (z - az - dz * t) ** 2 < lim) return true;
  }
  return false;
}

interface Seg { ax: number; az: number; bx: number; bz: number; p: number; }

/** Balisage (jalons, panneaux) et recherche de la piste la plus proche. */
export class PisteNetwork {
  readonly group = new THREE.Group();
  private segs: Seg[] = [];
  private grid = new Map<number, number[]>();
  private areas: { piste: Piste; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  readonly pistes: Piste[];

  constructor(L: Loaded) {
    this.pistes = L.world.pistes;
    const hf = L.near;
    const marks: Marker[] = [], signs: Board[] = [];
    const seenSign = new Set<string>();
    this.pistes.forEach((p, pi) => {
      if (p.area) {
        const xs = p.pts.map(point => point[0]), zs = p.pts.map(point => point[1]);
        this.areas.push({ piste: p, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) });
        return;
      }
      for (let i = 0; i < p.pts.length - 1; i++) {
        const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1];
        const id = this.segs.length;
        this.segs.push({ ax, az, bx, bz, p: pi });
        const minx = Math.min(ax, bx) - 40, maxx = Math.max(ax, bx) + 40, minz = Math.min(az, bz) - 40, maxz = Math.max(az, bz) + 40;
        for (let gx = Math.floor(minx / 50); gx <= Math.floor(maxx / 50); gx++) for (let gz = Math.floor(minz / 50); gz <= Math.floor(maxz / 50); gz++) {
          const k = ((gx + 500) << 16) | (gz + 500); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(id);
        }
      }
      if (p.kind !== 'downhill') return;
      // sens de descente : du point haut vers le point bas
      let pts = p.pts;
      if (hf.smooth(pts[0][0], pts[0][1]) < hf.smooth(pts[pts.length - 1][0], pts[pts.length - 1][1])) pts = pts.slice().reverse();
      const half = WIDTH[p.difficulty] / 2;
      let acc = 0;
      const total = pts.slice(1).reduce((l, q, i) => l + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]), 0);
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az); if (len < 0.1) continue;
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (let s = (40 - acc % 40) % 40; s < len; s += 40) {
          const x = ax + (bx - ax) * s / len, z = az + (bz - az) * s / len;
          const yaw = Math.atan2(ax - bx, az - bz), along = acc + s;
          for (const side of [-1, 1]) {
            const px = x + nx * (half + 0.4) * side, pz = z + nz * (half + 0.4) * side;
            // pas de jalon au milieu d'une autre piste, à un croisement
            if (this.pistes.some(o => o !== p && !o.area && inside(o, px, pz))) continue;
            marks.push({ x: px, y: hf.height(px, pz), z: pz, yaw, name: p.name ?? '', d: p.difficulty, n: Math.max(1, Math.ceil((total - along) / 40)), right: side < 0 });
          }
          // rappel du nom de la piste, à droite
          if (p.name && Math.round(along / 40) % 10 === 9) {
            const px = x - nx * (half + 2.2), pz = z - nz * (half + 2.2);
            if (!this.pistes.some(o => o !== p && !o.area && inside(o, px, pz))) signs.push({ name: p.name, d: p.difficulty, x: px, y: hf.height(px, pz), z: pz, yaw });
          }
        }
        acc += len;
      }
      if (p.name && !seenSign.has(p.name)) {
        seenSign.add(p.name);
        const [ax, az] = pts[0], [bx, bz] = pts[1];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        const x = ax + ((bz - az) / len) * (half + 2), z = az - ((bx - ax) / len) * (half + 2);
        signs.push({ name: p.name, d: p.difficulty, x, y: hf.height(x, z), z, yaw: Math.atan2(ax - bx, az - bz) });
      }
    });

    this.group.add(markers(marks), boards(signs));
  }

  private areaAt(x: number, z: number) {
    for (const area of this.areas) {
      if (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ) continue;
      const points = area.piste.pts;
      let inside = false;
      for (let index = 0, prev = points.length - 1; index < points.length; prev = index++) {
        const [ax, az] = points[prev], [bx, bz] = points[index];
        if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
      }
      if (inside) return area.piste;
    }
    return null;
  }

  grooming(x: number, z: number) {
    if (this.areaAt(x, z)) return 1;
    const ids = this.grid.get(((Math.floor(x / 50) + 500) << 16) | (Math.floor(z / 50) + 500));
    if (!ids) return 0;
    let coverage = 0;
    for (const id of ids) {
      const segment = this.segs[id], piste = this.pistes[segment.p];
      const dx = segment.bx - segment.ax, dz = segment.bz - segment.az;
      const rx = x - segment.ax, rz = z - segment.az;
      const along = THREE.MathUtils.clamp((rx * dx + rz * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const edge = Math.hypot(rx - along * dx, rz - along * dz) - halfW(piste);
      coverage = Math.max(coverage, 1 - THREE.MathUtils.smoothstep(edge, -1, 2));
      if (coverage === 1) break;
    }
    return coverage;
  }

  /** Piste la plus proche (distance à l'axe) ; null si hors piste. */
  nearest(x: number, z: number): { piste: Piste; d: number } | null {
    const k = ((Math.floor(x / 50) + 500) << 16) | (Math.floor(z / 50) + 500);
    const ids = this.grid.get(k) ?? [];
    let best: Piste | null = null, bd = Infinity;
    for (const id of ids) {
      const s = this.segs[id];
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
      const d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
      const p = this.pistes[s.p];
      const lim = halfW(p);
      // privilégier les pistes nommées à distance égale
      const score = d - (p.name ? 3 : 0);
      if (d < lim && score < bd) { bd = score; best = p; }
    }
    if (best) return { piste: best, d: bd + (best.name ? 3 : 0) };
    const area = this.areaAt(x, z);
    return area ? { piste: area, d: 0 } : null;
  }
}
