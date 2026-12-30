import * as THREE from 'three';
import type { Loaded } from './data';
import { DIFF_COLOR, halfW } from './pistes';

const M = 2048;              // carte d'enneigement : un point tous les 4,9 m
const EDGE = 12;             // distance au bord de piste encodée, ± m
const LUMP = 512;
const LUMP_SIZE = 51.2;      // motif de surface répété, 10 cm par texel
export const TRACK_SIZE = 102.4;
const LAYER = 0.3;           // poudreuse ordinaire hors piste (m) ; au-delà, elle s'accumule sur le relief
const MEAN = 0.218;           // épaisseur moyenne du motif de surface (m)

const { smoothstep, clamp } = THREE.MathUtils;

/**
 * Couche de neige posée sur le relief : hauteur (m) et tassement.
 * SnowCover.surface() refait le même calcul côté processeur, garder les deux en accord.
 */
export const LAYER_GLSL = /* glsl */`
uniform sampler2D uSnowMap, uLump, uTrack, uFlow, uPass;
uniform vec2 uTrackC;
uniform vec4 uDepth;      // poudreuse : part de la couche ordinaire, accumulation (m), pistes comprises, enfoncement des skis (m)
uniform float uFresh;
// tassement (r), bourrelet (g), creux large laissé dans la neige profonde (b)
vec3 trackAt(vec2 p, vec2 texel) {
  vec2 d = abs(p - uTrackC);
  float inside = 1.0 - smoothstep(38.0, 44.0, max(d.x, d.y));
  return inside > 0.0 ? textureLod(uTrack, p / ${TRACK_SIZE.toFixed(1)} + texel / 2048.0, 0.0).rgb * inside : vec3(0.0);
}
// part de neige restante selon le sol : routes déneigées, rochers
float snowKeep(vec4 ground) { return (1.0 - clamp(ground.a * 1.3, 0.0, 1.0)) * (1.0 - 0.85 * ground.b); }
float pisteEdge(vec4 m) { return (m.g - 0.5) * ${(EDGE * 2).toFixed(1)}; }
// bourrelet repoussé par la lame de la dameuse, au bord de la piste
float rolledAt(float edge) { return (1.0 - smoothstep(-1.0, 1.5, edge)) * (1.0 - 0.9 * uFresh); }
// accumulation : nulle sur les pistes damées, les gares et les abords des bâtiments
float bedAt(vec4 m) { return mix(smoothstep(0.0, 7.0, pisteEdge(m)), 1.0, uDepth.z) * smoothstep(0.2, 1.0, m.b); }
float bumpBand(float edge) { float e = edge - 0.7; return exp(-e * e * (e < 0.0 ? 2.6 : 0.55)); }
vec4 lumpAt(vec2 p, vec2 texel, float lod) { return textureLod(uLump, p / ${LUMP_SIZE.toFixed(1)} + texel / ${LUMP.toFixed(1)}, lod); }
float snowLayer(vec4 t, vec3 track, vec4 m, float keep) {
  float edge = pisteEdge(m);
  float groomed = rolledAt(edge);
  float soft = mix(uDepth.x * ((0.05 + 0.27 * m.r) * (0.65 + 0.7 * t.g) + 0.05 * t.b + 0.02 * t.a) + 0.01, 0.012 + 0.02 * t.a * (0.4 + m.r) + smoothstep(0.58, 0.9, m.r) * (0.13 * t.g + 0.05 * t.b), groomed);
  float bump = bumpBand(edge) * (0.05 + 0.2 * t.g + 0.24 * t.r) * (0.45 + 0.75 * m.r);
  float k = keep * m.b;
  soft = mix(0.012, soft, k); bump *= k;
  return soft * (1.0 - track.r) + bump * (1.0 - 0.55 * track.r) + track.g * (0.012 + 0.25 * soft) * (1.0 - track.r) - uDepth.w * bedAt(m) * track.b;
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
export function periodicNoise(nx: number, nz: number, seed: number) {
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

/** Pentes du motif calculées d'avance, par texel : congères (rg, × 12), vagues et grumeaux (ba, × 1,2). */
function slopes(lump: Float32Array) {
  const out = new Uint8Array(LUMP * LUMP * 4), at = (x: number, z: number, c: number) => lump[((z & (LUMP - 1)) * LUMP + (x & (LUMP - 1))) * 4 + c], fine = (x: number, z: number) => at(x, z, 2) + 0.4 * at(x, z, 3);
  const pack = (v: number) => clamp(127.5 + 127.5 * v, 0, 255);
  for (let z = 0, o = 0; z < LUMP; z++) for (let x = 0; x < LUMP; x++, o += 4) {
    out[o] = pack((at(x + 1, z, 1) - at(x - 1, z, 1)) * 6); out[o + 1] = pack((at(x, z + 1, 1) - at(x, z - 1, 1)) * 6);
    out[o + 2] = pack((fine(x + 1, z) - fine(x - 1, z)) * 0.6); out[o + 3] = pack((fine(x, z + 1) - fine(x, z - 1)) * 0.6);
  }
  return tile(out, LUMP);
}

/** Texture carrée répétable, avec ses réductions. */
export function tile(data: Uint8Array, size: number) {
  const t = new THREE.DataTexture(data, size, size); t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const PASS_X = 24, PASS_Z = 48;   // motif de traces : largeur et longueur de piste (m)
const LANE = 32;                  // front de neige : largeur d'une bande damée (m)

/** Repère de piste au point p : x écart à l'axe, y avancée, zw sens de la piste ; suit le tronçon le plus proche. */
export const FLOW_GLSL = /* glsl */`
vec4 pisteFlow(vec2 p, float half_) {
  vec2 g = (p + half_) / (2.0 * half_) * ${M.toFixed(1)} - 0.5, f = fract(g); ivec2 i = ivec2(floor(g));
  float step_ = 2.0 * half_ / ${M.toFixed(1)}, w[4]; vec4 c[4]; int best = 0;
  for (int k = 0; k < 4; k++) {
    ivec2 o = ivec2(k & 1, k >> 1);
    vec4 q = texelFetch(uFlow, clamp(i + o, ivec2(0), ivec2(${M - 1})), 0);
    vec2 d = (vec2(o) - f) * -step_;
    q.xy += vec2(d.x * q.w - d.y * q.z, dot(d, q.zw));
    c[k] = q; w[k] = (o.x == 0 ? 1.0 - f.x : f.x) * (o.y == 0 ? 1.0 - f.y : f.y);
    if (dot(q.zw, q.zw) > 0.5 && (dot(c[best].zw, c[best].zw) < 0.5 || abs(q.x) < abs(c[best].x))) best = k;
  }
  vec4 sum = vec4(0.0); float total = 0.0;
  for (int k = 0; k < 4; k++) {
    float near_ = w[k] * (1.0 - smoothstep(0.8, 2.0, abs(c[k].x - c[best].x) + abs(c[k].y - c[best].y))) + (k == best ? 0.001 : 0.0);
    sum += c[k] * near_; total += near_;
  }
  return sum / total;
}
`;

/** Traces laissées par les autres skieurs, répétées le long des pistes : pente (r, g), sillon (b), neige brassée (a). */
function passes() {
  const W = 1024, H = 2048, px = W / PASS_X, rand = random(74), cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true })!;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.globalCompositeOperation = 'lighter'; g.lineCap = 'round';
  for (let n = 0; n < 26; n++) {
    const turns = [1, 2, 3, 3, 4, 5][Math.floor(rand() * 6)], swing = (0.5 + 4.6 * rand() ** 1.3) / Math.sqrt(turns), x0 = rand() * PASS_X, phase = rand() * 6.28;
    const skid = rand() ** 1.5, bold = 0.35 + 0.65 * rand(), gauge = 0.16 + 0.22 * rand(), drift = (rand() - 0.5) * 2.4, wave = 1 + Math.floor(rand() * 2);
    const at = (t: number, side: number) => x0 + swing * Math.sin(t * turns * 6.2832 + phase) + drift * Math.sin(t * wave * 6.2832 + n) + side;
    for (let k = 0; k < 480; k++) {
      const t = k / 480, u = (k + 1.15) / 480, bend = Math.abs(Math.sin(t * turns * 6.2832 + phase));
      for (const shift of [-PASS_X, 0, PASS_X]) for (const side of [-gauge, gauge]) {
        const ax = (at(t, side) + shift) * px, bx = (at(u, side) + shift) * px;
        if (Math.max(ax, bx) < -60 || Math.min(ax, bx) > W + 60) continue;
        const line = (width: number, color: string) => { g.strokeStyle = color; g.lineWidth = width * px; g.beginPath(); g.moveTo(ax, t * H); g.lineTo(bx, u * H); g.stroke(); };
        line(0.055 + 0.03 * bend, `rgb(${Math.round(150 * bold * (0.45 + 0.55 * bend))},0,0)`);
        if (skid > 0.25) line(0.16 + 0.75 * skid * bend, `rgb(0,${Math.round(34 * bend * skid)},0)`);
      }
    }
  }
  const src = g.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4), rough = periodicNoise(160, 320, 21), clods = periodicNoise(330, 660, 22);
  const h = new Float32Array(W * H);
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const k = z * W + x, u = x / W, v = z / H, smear = Math.min(1, src[k * 4 + 1] / 120);
    h[k] = -Math.min(1, src[k * 4] / 200) + smear * ((rough(u, v) - 0.5) * 1.5 + (clods(u, v) - 0.5) * 1.1);
  }
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) {
    const k = z * W + x, row = z * W, dx = h[row + (x + 1) % W] - h[row + (x + W - 1) % W], dz = h[((z + 1) % H) * W + x] - h[((z + H - 1) % H) * W + x];
    out[k * 4] = clamp(128 - dx * 110, 0, 255); out[k * 4 + 1] = clamp(128 - dz * 110, 0, 255);
    out[k * 4 + 2] = Math.min(255, src[k * 4] * 1.3); out[k * 4 + 3] = Math.min(255, src[k * 4 + 1] * 2.1);
  }
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = 8; tex.needsUpdate = true;
  return tex;
}
export const PASS_SIZE = [PASS_X, PASS_Z];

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
    const edge = new Float32Array(M * M).fill(EDGE), flow = new Float32Array(M * M * 4), breadth = new Uint8Array(M * M);
    L.world.pistes.forEach(p => {
      const tint = p.area ? 0 : p.kind === 'connection' ? DIFF_COLOR.length + 1 : p.difficulty + 1;
      const w = p.area ? 0 : halfW(p), reach = w + EDGE, n = p.pts.length;
      const visit = (x0: number, x1: number, z0: number, z1: number, distance: (x: number, z: number) => number, frame: (x: number, z: number) => number[]) => {
        for (let iz = index(z0 - reach); iz <= index(z1 + reach); iz++) for (let ix = index(x0 - reach); ix <= index(x1 + reach); ix++) {
          const k = iz * M + ix, d = distance(world(ix), world(iz));
          if (d < edge[k]) { edge[k] = d; map[k * 4 + 3] = tint * 32; flow.set(frame(world(ix), world(iz)), k * 4); breadth[k] = w; }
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
        const mx = (Math.min(...xs) + Math.max(...xs)) / 2, mz = (Math.min(...zs) + Math.max(...zs)) / 2;
        const sx = hf.smooth(mx - 30, mz) - hf.smooth(mx + 30, mz), sz = hf.smooth(mx, mz - 30) - hf.smooth(mx, mz + 30), steep = Math.hypot(sx, sz) || 1, fall = [sx / steep, sz / steep];
        visit(Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs), (x, z) => {
          let inside = false;
          for (let i = 0, j = n - 1; i < n; j = i++) {
            const [ax, az] = p.pts[j], [bx, bz] = p.pts[i];
            if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
          }
          return Math.min(...sides.map(d => d(x, z))) * (inside ? -1 : 1);
        }, (x, z) => {
          const across = (x - xs[0]) * fall[1] - (z - zs[0]) * fall[0];
          return [((across % LANE) + LANE * 1.5) % LANE - LANE / 2, (((x - xs[0]) * fall[0] + (z - zs[0]) * fall[1]) % PASS_Z + PASS_Z) % PASS_Z, fall[0], fall[1]];
        });
      } else for (let i = 0, run = 0; i < n - 1; i++) {
        const a = p.pts[i], b = p.pts[i + 1], d = toSegment(a, b), long = Math.hypot(b[0] - a[0], b[1] - a[1]), from = run;
        if (long < 0.01) continue;
        run += long;
        const tx = (b[0] - a[0]) / long, tz = (b[1] - a[1]) / long;
        visit(Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1]), (x, z) => d(x, z) - w,
          (x, z) => { const s = (x - a[0]) * tx + (z - a[1]) * tz; return [(x - a[0]) * tz - (z - a[1]) * tx, (from + s) % PASS_Z, tx, tz]; });
      }
    });

    // creux et versants sous le vent chargés, crêtes et bosses pelées par le vent d'ouest-nord-ouest
    const h = hf.data, n = hf.n, last = n - 1;
    const at = (x: number, z: number) => h[Math.min(last, Math.max(0, z)) * n + Math.min(last, Math.max(0, x))];
    const patch = periodicNoise(70, 70, 7), wide = periodicNoise(19, 19, 8), small = periodicNoise(290, 290, 9), streak = periodicNoise(410, 410, 10);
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
      let cover = depth;
      if (edge[k] < 0) {
        // sur la piste : axe et raidillons râpés par les passages, neige chassée vers les bords et dans les creux
        const side = breadth[k] ? clamp(1 + edge[k] / breadth[k], 0, 1) : 0.5;
        const worn = 0.5 + (depth - 0.55) * 0.35 + near * 0.12 + (streak(u, v) - 0.5) * 0.75 + (small(u, v) - 0.5) * 0.45
          + 0.24 * smoothstep(side, 0.55, 1) - (1 - side) * (0.06 + 0.42 * smoothstep(slope, 0.22, 0.5));
        cover = THREE.MathUtils.lerp(depth, worn, smoothstep(-edge[k], 0, 3));
      }
      const bare = clear(world(ix), world(iz));
      if (bare > 0) cover = Math.max(cover, smoothstep(bare, 0.004, 0.045) * (0.56 + (wide(u, v) - 0.5) * 0.3));
      map[k * 4] = clamp(cover, 0, 1) * 255;
      map[k * 4 + 1] = clamp(edge[k] / (EDGE * 2) + 0.5, 0, 1) * 255;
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
    const flowTex = new THREE.DataTexture(Uint16Array.from(flow, THREE.DataUtils.toHalfFloat), M, M, THREE.RGBAFormat, THREE.HalfFloatType);
    flowTex.minFilter = flowTex.magFilter = THREE.NearestFilter; flowTex.needsUpdate = true;
    const lumpTex = new THREE.DataTexture(Uint16Array.from(this.lump, THREE.DataUtils.toHalfFloat), LUMP, LUMP, THREE.RGBAFormat, THREE.HalfFloatType);
    lumpTex.wrapS = lumpTex.wrapT = THREE.RepeatWrapping;
    lumpTex.magFilter = THREE.LinearFilter; lumpTex.minFilter = THREE.LinearMipmapLinearFilter;
    lumpTex.generateMipmaps = true;
    lumpTex.needsUpdate = true;
    this.uniforms = { uDepth: { value: new THREE.Vector4(1, 0, 0, 0) }, uFresh: { value: 0 }, uSnowMap: { value: mapTex }, uLump: { value: lumpTex }, uLumpS: { value: slopes(this.lump) }, uTrack: { value: null }, uFlow: { value: flowTex }, uPass: { value: passes() }, uTrackC: { value: new THREE.Vector2(1e6, 1e6) } };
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

  /** Règle la poudreuse : `depth` en mètres hors piste, `all` pour en couvrir aussi les pistes. */
  fill(depth: number, all: boolean) {
    const extra = Math.max(0, depth - LAYER), u = this.uniforms.uDepth.value as THREE.Vector4; this.powder = depth; this.all = all;
    u.set(Math.min(depth, LAYER) / MEAN, extra, all ? 1 : 0, 0.3 * (1 - Math.exp(-extra / 0.4)));
  }
  powder = LAYER; all = false;
  /** Part de l'accumulation reçue au point, 0 à 1. */
  private bed(x: number, z: number) {
    const free = smoothstep(this.mapAt(x, z, 2), 0.2, 1); if (free <= 0 || this.all) return free;
    return free * smoothstep((this.mapAt(x, z, 1) - 0.5) * EDGE * 2, 0, 7);
  }
  /** Neige accumulée au-dessus de la couche ordinaire (m). */
  heap = (x: number, z: number) => (this.uniforms.uDepth.value as THREE.Vector4).y * this.bed(x, z);

  /** Quantité relative de neige, 0 (pelé) à 1 (congère). */
  depth(x: number, z: number) { return this.mapAt(x, z, 0); }

  /** Épaisseur de glace posée sur la neige (m). */
  glaze: (x: number, z: number) => number = () => 0;
  /** Hauteur du dessus des skis dans la couche tassée à `press` (0..1). */
  surface(x: number, z: number, press: number) {
    const depth = this.mapAt(x, z, 0), edge = (this.mapAt(x, z, 1) - 0.5) * EDGE * 2, k = this.mapAt(x, z, 2);
    const { x: part, w: sink } = this.uniforms.uDepth.value as THREE.Vector4, groomed = (1 - smoothstep(edge, -1, 1.5)) * (1 - 0.9 * (this.uniforms.uFresh.value as number)), crumbs = this.lumpAt(x, z, 3), drift = this.lumpAt(x, z, 1), ripple = this.lumpAt(x, z, 2);
    const powder = part * ((0.05 + 0.27 * depth) * (0.65 + 0.7 * drift) + 0.05 * ripple + 0.02 * crumbs) + 0.01;
    const soft = THREE.MathUtils.lerp(0.012, THREE.MathUtils.lerp(powder, 0.012 + 0.02 * crumbs * (0.4 + depth) + smoothstep(depth, 0.58, 0.9) * (0.13 * drift + 0.05 * ripple), groomed), k);
    const off = edge - 0.7, band = Math.exp(-off * off * (off < 0 ? 2.6 : 0.55));
    return this.glaze(x, z) + soft * (1 - press) + band * (0.05 + 0.2 * drift + 0.24 * this.lumpAt(x, z, 0)) * (0.45 + 0.75 * depth) * k * (1 - 0.55 * press) - (sink > 0 ? sink * this.bed(x, z) * press : 0);
  }
}
