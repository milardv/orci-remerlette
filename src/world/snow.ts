import * as THREE from 'three';
import type { Loaded } from './data';
import { DIFF_COLOR, halfW } from './pistes';

const M = 2048;              // carte d'enneigement : un point tous les 4,9 m
const EDGE = 12;             // distance au bord de piste encodée, ± m
const LUMP = 512;
const LUMP_SIZE = 51.2;      // motif de surface répété, 10 cm par texel
export const TRACK_SIZE = 102.4;

const { smoothstep, clamp } = THREE.MathUtils;

/**
 * Couche de neige posée sur le relief : hauteur (m) et tassement.
 * SnowCover.surface() refait le même calcul côté processeur, garder les deux en accord.
 */
export const LAYER_GLSL = /* glsl */`
uniform sampler2D uSnowMap, uLump, uTrack;
uniform vec2 uTrackC;
vec2 trackAt(vec2 p, vec2 texel) {
  vec2 d = abs(p - uTrackC);
  float inside = 1.0 - smoothstep(38.0, 44.0, max(d.x, d.y));
  return inside > 0.0 ? textureLod(uTrack, p / ${TRACK_SIZE.toFixed(1)} + texel / 2048.0, 0.0).rg * inside : vec2(0.0);
}
// part de neige restante selon le sol : routes déneigées, rochers
float snowKeep(vec4 ground) { return (1.0 - clamp(ground.a * 1.3, 0.0, 1.0)) * (1.0 - 0.85 * ground.b); }
float pisteEdge(vec4 m) { return (m.g - 0.5) * ${(EDGE * 2).toFixed(1)}; }
float bumpBand(float edge) { return smoothstep(-3.0, -0.8, edge) * (1.0 - smoothstep(1.2, 4.4, edge)); }
vec4 lumpAt(vec2 p, vec2 texel, float lod) { return textureLod(uLump, p / ${LUMP_SIZE.toFixed(1)} + texel / ${LUMP.toFixed(1)}, lod); }
float snowLayer(vec4 t, vec2 track, vec4 m, float keep) {
  float edge = pisteEdge(m);
  float groomed = 1.0 - smoothstep(-1.0, 1.5, edge);
  float soft = mix((0.05 + 0.27 * m.r) * (0.65 + 0.7 * t.g) + 0.05 * t.b + 0.02 * t.a, 0.012 + 0.022 * t.a * (0.4 + m.r), groomed);
  float bump = bumpBand(edge) * t.r * (0.3 + 0.28 * m.r);
  float k = keep * m.b;
  soft = mix(0.012, soft, k); bump *= k;
  return soft * (1.0 - track.r) + bump * (1.0 - 0.55 * track.r) + track.g * (0.012 + 0.25 * soft) * (1.0 - track.r);
}
`;

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Bruit de valeur périodique sur le motif, `nx` × `nz` cellules. */
function periodicNoise(nx: number, nz: number, seed: number) {
  const rand = random(seed), v = Float32Array.from({ length: nx * nz }, rand);
  return (u: number, w: number) => {
    const x = u * nx, z = w * nz, ix = Math.floor(x), iz = Math.floor(z);
    const fx = x - ix, fz = z - iz, sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz);
    const at = (a: number, b: number) => v[(b % nz) * nx + a % nx];
    return (at(ix, iz) * (1 - sx) + at(ix + 1, iz) * sx) * (1 - sz) + (at(ix, iz + 1) * (1 - sx) + at(ix + 1, iz + 1) * sx) * sz;
  };
}

/** Motif répétable : bosses arrondies (r), congères (g), vagues de vent (b), grumeaux (a). */
function lumps() {
  const out = new Float32Array(LUMP * LUMP * 4), rand = random(1850);
  const cell = LUMP_SIZE / LUMP;
  for (let n = 0; n < 5200; n++) {
    const cx = rand() * LUMP, cz = rand() * LUMP;
    const size = 0.28 + 0.62 * rand() ** 1.8, stretch = 0.75 + rand() * 0.5, turn = rand() * Math.PI;
    const top = (0.35 + 0.65 * rand()) * Math.min(1, size / 0.65);
    const c = Math.cos(turn), s = Math.sin(turn), reach = Math.ceil(size * 1.35 / cell);
    for (let dz = -reach; dz <= reach; dz++) for (let dx = -reach; dx <= reach; dx++) {
      const a = (dx * c + dz * s) * cell / (size * stretch), b = (dz * c - dx * s) * cell / (size / stretch);
      const q = 1 - a * a - b * b;
      if (q <= 0) continue;
      const k = (((Math.round(cz) + dz + LUMP) % LUMP) * LUMP + (Math.round(cx) + dx + LUMP) % LUMP) * 4;
      out[k] = Math.max(out[k], top * q ** 1.25);
    }
  }
  const g1 = periodicNoise(9, 9, 1), g2 = periodicNoise(23, 23, 2);
  const w1 = periodicNoise(16, 58, 3), w2 = periodicNoise(38, 130, 4);
  const c1 = periodicNoise(120, 120, 5), c2 = periodicNoise(230, 230, 6);
  for (let z = 0; z < LUMP; z++) for (let x = 0; x < LUMP; x++) {
    const k = (z * LUMP + x) * 4, u = x / LUMP, w = z / LUMP;
    out[k + 1] = 0.7 * g1(u, w) + 0.3 * g2(u, w);
    out[k + 2] = 0.65 * w1(u, w) + 0.35 * w2(u, w);
    out[k + 3] = 0.6 * c1(u, w) + 0.4 * c2(u, w);
    out[k] *= 0.92 + 0.08 * out[k + 3] * 2;
  }
  return out;
}

/** Enneigement du domaine : épaisseur selon le relief et le vent, distance au bord des pistes, zones dégagées. */
export class SnowCover {
  private map = new Uint8Array(M * M * 4);   // épaisseur, bord de piste, neige libre, couleur de la piste
  private lump = lumps();
  private half: number;
  readonly uniforms: Record<string, THREE.IUniform>;

  constructor(L: Loaded, clear: (x: number, z: number) => number) {
    const hf = L.near, size = hf.size;
    this.half = hf.half;
    const map = this.map, step = size / M;
    const index = (v: number) => clamp(Math.floor((v + hf.half) / step), 0, M - 1);
    const world = (i: number) => (i + 0.5) * step - hf.half;

    // distance signée au bord de l'ensemble des pistes, négative à l'intérieur
    const edge = new Float32Array(M * M).fill(EDGE);
    L.world.pistes.forEach(p => {
      const tint = p.area ? 0 : p.kind === 'connection' ? DIFF_COLOR.length + 1 : p.difficulty + 1;
      const w = p.area ? 0 : halfW(p), reach = w + EDGE, n = p.pts.length;
      const visit = (x0: number, x1: number, z0: number, z1: number, distance: (x: number, z: number) => number) => {
        for (let iz = index(z0 - reach); iz <= index(z1 + reach); iz++) for (let ix = index(x0 - reach); ix <= index(x1 + reach); ix++) {
          const k = iz * M + ix, d = distance(world(ix), world(iz));
          if (d < edge[k]) { edge[k] = d; map[k * 4 + 3] = tint * 32; }
        }
      };
      const toSegment = (a: number[], b: number[]) => {
        const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1;
        return (x: number, z: number) => {
          const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / l2, 0, 1);
          return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
        };
      };
      if (p.area) {
        const sides = p.pts.map((a, i) => toSegment(a, p.pts[(i + 1) % n]));
        const xs = p.pts.map(q => q[0]), zs = p.pts.map(q => q[1]);
        visit(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), (x, z) => {
          let inside = false;
          for (let i = 0, j = n - 1; i < n; j = i++) {
            const [ax, az] = p.pts[j], [bx, bz] = p.pts[i];
            if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
          }
          return Math.min(...sides.map(d => d(x, z))) * (inside ? -1 : 1);
        });
      } else for (let i = 0; i < n - 1; i++) {
        const a = p.pts[i], b = p.pts[i + 1], d = toSegment(a, b);
        visit(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), (x, z) => d(x, z) - w);
      }
    });

    // creux et versants sous le vent chargés, crêtes et bosses pelées par le vent d'ouest-nord-ouest
    const h = hf.data, n = hf.n, last = n - 1;
    const at = (x: number, z: number) => h[Math.min(last, Math.max(0, z)) * n + Math.min(last, Math.max(0, x))];
    const patch = periodicNoise(70, 70, 7), wide = periodicNoise(19, 19, 8), small = periodicNoise(290, 290, 9);
    for (let iz = 0; iz < M; iz++) for (let ix = 0; ix < M; ix++) {
      const x = ix * 2 + 1, z = iz * 2 + 1, c = at(x, z);
      const e = at(x + 5, z), w = at(x - 5, z), s = at(x, z + 5), o = at(x, z - 5);
      const near = (e + w + s + o) / 4 - c;
      const far = (at(x + 14, z) + at(x - 14, z) + at(x, z + 14) + at(x, z - 14)) / 4 - c;
      const gx = (w - e) / (10 * hf.cell), gz = (o - s) / (10 * hf.cell);   // vers l'aval
      const slope = Math.hypot(gx, gz);
      const lee = (gx * 0.92 + gz * 0.38) / (0.35 + slope);
      const u = ix / M, v = iz / M, k = iz * M + ix;
      const depth = 0.55 + near * 0.22 + far * 0.035 + lee * 0.2 + (c - 2150) / 4500
        - Math.max(0, slope - 0.7) * 0.5 + (patch(u, v) - 0.5) * 0.3 + (wide(u, v) - 0.5) * 0.2 + (small(u, v) - 0.5) * 0.3;
      map[k * 4] = clamp(depth, 0, 1) * 255;
      map[k * 4 + 1] = clamp(edge[k] / (EDGE * 2) + 0.5, 0, 1) * 255;
      const bare = clear(world(ix), world(iz));
      map[k * 4 + 2] = 255 * (1 - bare);
      // bit réservé : relief à ombrer d'après le terrain modifié
      if (bare > 0) map[k * 4 + 3] |= 8;
    }

    // neige tassée autour des gares, sur les lignes de téléski et au pied des bâtiments
    const pack = (x0: number, x1: number, z0: number, z1: number, free: (x: number, z: number) => number) => {
      for (let iz = index(z0); iz <= index(z1); iz++) for (let ix = index(x0); ix <= index(x1); ix++) {
        const k = (iz * M + ix) * 4 + 2;
        map[k] = Math.min(map[k], free(world(ix), world(iz)) * 255);
      }
    };
    for (const lift of L.world.lifts) {
      for (const [x, , z] of [lift.pts[0], lift.pts[lift.pts.length - 1]])
        pack(x - 32, x + 32, z - 32, z + 32, (px, pz) => smoothstep(Math.hypot(px - x, pz - z), 18, 30));
      if (!['drag_lift', 'platter', 'rope_tow', 'magic_carpet'].includes(lift.type)) continue;
      for (let i = 0; i < lift.pts.length - 1; i++) {
        const [ax, , az] = lift.pts[i], [bx, , bz] = lift.pts[i + 1];
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
        pack(Math.min(ax, bx) - 12, Math.max(ax, bx) + 12, Math.min(az, bz) - 12, Math.max(az, bz) + 12, (px, pz) => {
          const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
          return smoothstep(Math.hypot(px - ax - dx * t, pz - az - dz * t), 5, 10);
        });
      }
    }
    for (const b of L.world.buildings) {
      const xs = b.pts.map(p => p[0]), zs = b.pts.map(p => p[1]);
      pack(Math.min(...xs) - 4, Math.max(...xs) + 4, Math.min(...zs) - 4, Math.max(...zs) + 4, () => 0.15);
    }

    const mapTex = new THREE.DataTexture(map, M, M, THREE.RGBAFormat);
    mapTex.minFilter = mapTex.magFilter = THREE.LinearFilter;
    mapTex.needsUpdate = true;
    const lumpTex = new THREE.DataTexture(Uint16Array.from(this.lump, THREE.DataUtils.toHalfFloat), LUMP, LUMP, THREE.RGBAFormat, THREE.HalfFloatType);
    lumpTex.wrapS = lumpTex.wrapT = THREE.RepeatWrapping;
    lumpTex.magFilter = THREE.LinearFilter; lumpTex.minFilter = THREE.LinearMipmapLinearFilter;
    lumpTex.generateMipmaps = true;
    lumpTex.needsUpdate = true;
    this.uniforms = { uSnowMap: { value: mapTex }, uLump: { value: lumpTex }, uTrack: { value: null }, uTrackC: { value: new THREE.Vector2(1e6, 1e6) } };
  }

  private mapAt(x: number, z: number, channel: number) {
    const fx = clamp((x + this.half) / (2 * this.half) * M - 0.5, 0, M - 1.001), fz = clamp((z + this.half) / (2 * this.half) * M - 0.5, 0, M - 1.001);
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = (iz * M + ix) * 4 + channel, d = this.map;
    return ((d[k] * (1 - tx) + d[k + 4] * tx) * (1 - tz) + (d[k + M * 4] * (1 - tx) + d[k + M * 4 + 4] * tx) * tz) / 255;
  }

  private lumpAt(x: number, z: number, channel: number) {
    const fx = x / LUMP_SIZE * LUMP - 0.5, fz = z / LUMP_SIZE * LUMP - 0.5, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    const at = (a: number, b: number) => this.lump[((b & (LUMP - 1)) * LUMP + (a & (LUMP - 1))) * 4 + channel];
    return (at(ix, iz) * (1 - tx) + at(ix + 1, iz) * tx) * (1 - tz) + (at(ix, iz + 1) * (1 - tx) + at(ix + 1, iz + 1) * tx) * tz;
  }

  /** Quantité relative de neige, 0 (pelé) à 1 (congère). */
  depth(x: number, z: number) { return this.mapAt(x, z, 0); }

  /** Hauteur du dessus des skis dans la couche tassée à `press` (0..1). */
  surface(x: number, z: number, press: number) {
    const depth = this.mapAt(x, z, 0), edge = (this.mapAt(x, z, 1) - 0.5) * EDGE * 2, k = this.mapAt(x, z, 2);
    const groomed = 1 - smoothstep(edge, -1, 1.5), crumbs = this.lumpAt(x, z, 3);
    const powder = (0.05 + 0.27 * depth) * (0.65 + 0.7 * this.lumpAt(x, z, 1)) + 0.05 * this.lumpAt(x, z, 2) + 0.02 * crumbs;
    const soft = THREE.MathUtils.lerp(0.012, THREE.MathUtils.lerp(powder, 0.012 + 0.022 * crumbs * (0.4 + depth), groomed), k);
    const band = smoothstep(edge, -3, -0.8) * (1 - smoothstep(edge, 1.2, 4.4));
    return soft * (1 - press) + band * this.lumpAt(x, z, 0) * (0.3 + 0.28 * depth) * k * (1 - 0.55 * press);
  }
}
