import * as THREE from 'three';
import type { Loaded } from './data';

const { smoothstep, lerp } = THREE.MathUtils;
const BACK = 6, FLAT = 7, WIDE = 6.5, SOFT = 7;   // lâcher avant la poulie, quai avant le lâcher, demi-largeur, raccord (m)

interface Ramp { x: number; z: number; dx: number; dz: number; y: number; fall: number; long: number; }

/** Rampes de sortie des télésièges : un quai puis une pente douce droit devant le siège, qui rejoint le terrain sans creux. */
export class Exits {
  readonly ramps: Ramp[] = [];

  constructor(L: Loaded) {
    const hf = L.near;
    for (const d of L.world.lifts) {
      if (d.type !== 'chair_lift' && d.type !== 'mixed_lift') continue;
      const a = d.pts[0], b = d.pts[d.pts.length - 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]), dx = (b[0] - a[0]) / l, dz = (b[2] - a[2]) / l;
      const side = d.type === 'mixed_lift' ? 3 : d.occupancy >= 6 ? 3.2 : 2.6;
      // sous le câble montant, là où l'on se lève
      const x = b[0] - dx * BACK - dz * side, z = b[2] - dz * BACK + dx * side, at = (m: number) => hf.smooth(x + dx * m, z + dz * m), y = at(0);
      let best: Ramp | null = null, least = Infinity;
      for (let long = 16; long <= 44; long += 2) for (let up = -0.4; up <= 1.61; up += 0.2) {
        const fall = (y + up - at(long)) / long; if (fall < 0.03 || fall > 0.13) continue;
        let work = 0;
        const way = (m: number) => m < long ? y + up - fall * m : at(m);
        for (let m = 0; m <= long; m += 2) work = Math.max(work, Math.abs(y + up - fall * m - at(m)));
        // laissé à lui-même, le skieur ne doit pas repartir en arrière
        let m = 0, v = 4.4, far = 0; for (let t = 0; t < 14 && m < 70; t += 0.1) { v -= ((way(m + 0.5) - way(m - 0.5)) * 9.8 + Math.sign(v) * 0.4) * 0.1; m = Math.max(0, m + v * 0.1); far = Math.max(far, m); }
        const cost = Math.abs(up) * 0.8 + work + (far - m) * 0.25 + Math.abs(fall - 0.06) * 14 - far * 0.03;
        if (cost < least) { least = cost; best = { x, z, dx, dz, y: y + up, fall, long }; }
      }
      if (best) this.ramps.push(best);
    }
    for (const r of this.ramps) {
      const m = Math.ceil((r.long + 16) / hf.cell), ci = Math.round((r.x + hf.half) / hf.cell), cj = Math.round((r.z + hf.half) / hf.cell);
      for (let j = cj - m; j <= cj + m; j++) for (let i = ci - m; i <= ci + m; i++) {
        const x = i * hf.cell - hf.half, z = j * hf.cell - hf.half, w = this.on(r, x, z, SOFT), k = j * hf.n + i;
        if (w > 0) hf.data[k] = lerp(hf.data[k], r.y - r.fall * Math.max(0, (x - r.x) * r.dx + (z - r.z) * r.dz), w);
      }
    }
  }

  private on(r: Ramp, x: number, z: number, soft: number) {
    const a = (x - r.x) * r.dx + (z - r.z) * r.dz, l = Math.abs((z - r.z) * r.dx - (x - r.x) * r.dz);
    return smoothstep(a, -FLAT - 7, -FLAT) * (1 - smoothstep(a, r.long - 3, r.long + 5)) * (1 - smoothstep(l, WIDE, WIDE + soft));
  }
  /** Neige damée de la rampe, 0..1. */
  smoothed(x: number, z: number) { let best = 0; for (const r of this.ramps) if (Math.abs(x - r.x) < 60 && Math.abs(z - r.z) < 60) best = Math.max(best, this.on(r, x, z, 3)); return best; }
}
