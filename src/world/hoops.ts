import * as THREE from 'three';
import type { Course } from './courses';

/** Cerceau à traverser : sur le tracé, à une distance donnée du départ. `up` : hauteur du centre ; `air` : suspendu, il faut décoller. */
export interface Hoop { s: number; x: number; y: number; z: number; dx: number; dz: number; r: number; up: number; air: boolean; }
/** Bosse qui fait décoller : place, axe, et hauteur des skis au-dessus de la neige à `d` mètres de la lèvre. */
export interface Jump { x: number; z: number; dx: number; dz: number; small: boolean; fly(speed: number, d: number): number; }
const RADIUS = 4.5, BODY = 0.9;                // rayon du modèle, milieu du corps au-dessus des skis (m)
const NEXT = new THREE.Color(0xff5a1f), LATER = new THREE.Color(0xffa47d), DONE = new THREE.Color(0x35d07f), SHOWN = 4;
const PACES = [8, 10, 12, 14, 16, 18, 20, 23]; // allures auxquelles un cerceau suspendu doit rester à portée (m/s)

/** Suite de hasards propre à une piste : les mêmes cerceaux pour tout le monde, à chaque fois. */
function dice(name: string) { let h = 2166136261; for (const c of name) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507) + 0x6d2b79f5 | 0; return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }; }

/** Cerceau suspendu derrière un tremplin : au-dessus de la neige, mais sur la trajectoire de toutes les allures. */
function hang(j: Jump) {
  let best: { d: number; up: number; r: number } | null = null, most = 1.4;
  for (let d = 3; d <= 11; d += 0.5) {
    const ys = PACES.map(v => j.fly(v, d) + BODY), low = Math.min(...ys), high = Math.max(...ys);
    if (low < BODY + 0.35) continue;
    for (const r of [3, 3.4, 3.8]) { const up = Math.max(low - 0.35 + r, (low + high) / 2), clear = up - r; if (high < up + r - 0.5 && low >= up - r + 0.35 && clear > most + (3.8 - r) * 0.1) { best = { d, up, r }; most = clear; } }
  }
  return best;
}

/** Place les cerceaux d'une descente : derrière les bosses d'abord, parfois suspendus, sinon d'un bord à l'autre, là où rien ne gêne. */
export function setHoops(c: Course, line: number, ground: (x: number, z: number) => number, free: (x: number, z: number) => boolean, jumps: Jump[] = []): Hoop[] {
  // plus la piste est raide, plus les cerceaux sont grands et près de l'axe
  const out: Hoop[] = [], every = THREE.MathUtils.clamp(60 + c.length * 0.045, 70, 200), size = [4.5, 4.5, 5.5, 6.5][c.difficulty] ?? 4.5, rnd = dice(c.name);
  const wide = (r: number) => Math.max(0, Math.min(c.half - r - 1, [6, 6, 4, 2][c.difficulty] ?? 4)), last = c.finish - 22;
  const bend = (s: number) => { const a = c.at(s - 30), b = c.at(s + 12); return Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz)); };
  const clear = (x: number, z: number, dx: number, dz: number, r: number) => { for (const l of [-0.8, -0.4, 0, 0.4, 0.8]) for (const e of [-7, 0, 6]) if (!free(x + dz * l * r + dx * e, z - dx * l * r + dz * e)) return false; return true; };
  // écart à l'axe, vers la droite de la direction de descente
  const aside = (x: number, z: number, s: number) => { const p = c.at(s); return (x - p.x) * p.dz - (z - p.z) * p.dx; };

  // bosses de la piste, puis ruptures de pente du relief
  const spots: { s: number; at: number; off: number; cost: number; edge: boolean; make(air: boolean): Hoop | null }[] = [];
  for (const j of jumps) {
    const near = c.project(j.x, j.z, 0, c.length); if (near.d > c.half + 1) continue;
    const p = c.at(near.s); if (p.dx * j.dx + p.dz * j.dz < 0.88) continue;
    // sur le plat, un saut au bord casse l'élan ; dans un virage, il finit hors de la piste
    const a = c.at(near.s - 25), b = c.at(near.s + 35); if ((ground(a.x, a.z) - ground(b.x, b.z)) / 60 < 0.13) continue;
    if ([18, 34].some(d => c.project(j.x + j.dx * d, j.z + j.dz * d, near.s, near.s + 60).d > c.half - 1)) continue;
    const off = aside(j.x, j.z, near.s), high = j.small ? null : hang(j);
    spots.push({ s: near.s, at: near.s + 8, off, cost: j.small ? 0.35 : high ? -0.25 : 0, edge: true, make: air => {
      if (air && !high) return null;
      // retombée dégagée, jalons compris
      for (let d = 12; d <= (j.small ? 24 : 40); d += 2) for (const l of [-1.6, 0, 1.6]) if (!free(j.x + j.dx * d + j.dz * l, j.z + j.dz * d - j.dx * l)) return null;
      for (const d of air ? [high!.d] : j.small ? [6, 8, 4.5] : [9, 11, 7, 13]) {
        // un cerceau posé se recentre un peu vers la piste, sans quitter l'axe de la bosse
        const r = air ? high!.r : Math.max(4.5, size * 0.9), shift = air ? 0 : -Math.sign(off) * Math.min(Math.max(0, Math.abs(off) + r - c.half), 1.8);
        const x = j.x + j.dx * d + j.dz * shift, z = j.z + j.dz * d - j.dx * shift; if (!clear(x, z, j.dx, j.dz, r)) continue;
        return { s: near.s + d, x, y: ground(x, z), z, dx: j.dx, dz: j.dz, r, up: air ? high!.up : r * 0.72 + (j.small ? 0.2 : 0.7), air };
      }
      return null;
    } });
  }
  for (let s = line + 40; s < last; s += 4) {
    const h = (d: number, off: number) => { const p = c.at(s + d); return ground(p.x + p.dz * off, p.z - p.dx * off); }, sharp = (off: number) => (h(0, off) - h(12, off)) / 12 - (h(-12, off) - h(0, off)) / 12;
    if (sharp(0) < 0.06) continue;
    let top = true; for (const d of [-8, -4, 4, 8]) { const k = (h(d, 0) * 2 - h(d - 12, 0) - h(d + 12, 0)) / 12; if (k > sharp(0)) top = false; }
    if (!top) continue;
    const off = (rnd() * 2 - 1) * wide(size), p = c.at(s + 9);
    spots.push({ s, at: s + 9, off, cost: 0.1 - Math.min(0.2, sharp(0)), edge: false, make: () => { const x = p.x + p.dz * off, z = p.z - p.dx * off; return clear(x, z, p.dx, p.dz, size) ? { s: s + 9, x, y: ground(x, z), z, dx: p.dx, dz: p.dz, r: size, up: size * 0.72 + 0.35, air: false } : null; } });
  }

  let from = line, was = 0, flown = 1, side = rnd() < 0.5 ? 1 : -1;
  for (;;) {
    const goal = from + every * (0.7 + rnd() * 0.55), least = from + Math.max(flown === 0 ? 62 : 42, every * 0.45); if (goal > last && least > last) break;
    // de quoi se replacer entre deux cerceaux
    const reach = (at: number, off: number, ease = 1) => Math.abs(off - was) < (at - from) * [0.11, 0.11, 0.09, 0.08][c.difficulty] * ease;
    let hoop: Hoop | null = null, jumped = false;
    for (const q of spots.filter(q => q.at > least && q.at < Math.min(last, from + every * 1.45) && bend(q.s) < 0.45 && reach(q.at, q.off, q.edge ? 0.85 : 1) && (!q.edge || flown > 0)).sort((a, b) => a.cost + Math.abs(a.at - goal) / every - b.cost - Math.abs(b.at - goal) / every)) {
      hoop = q.make(true) ?? q.make(false); if (hoop) { jumped = q.edge; break; }
    }
    if (!hoop && goal < last) {
      const r = size * (0.88 + rnd() * 0.24), wish = side * wide(r) * [1, 0.55, 1, 0.8, 0.15][Math.floor(rnd() * 5)]; let cost = 1e9; side = rnd() < 0.75 ? -side : side;
      for (const shift of [0, 9, -9, 18, -18, 27, -27]) for (const off of [wish, wish / 2, 0, -wish / 2, -wish]) {
        const at = goal + shift; if (at < line + 25 || at > last + 7 || at < from + 32) continue;
        const p = c.at(at), x = p.x + p.dz * off, z = p.z - p.dx * off;
        // jamais en plein virage
        const k = bend(at) * 6 + Math.abs(shift) / 18 + Math.abs(off - wish) / 5 + (reach(at, off) ? 0 : 3); if (k >= cost) continue;
        if (clear(x, z, p.dx, p.dz, r)) { hoop = { s: at, x, y: ground(x, z), z, dx: p.dx, dz: p.dz, r, up: r * 0.72, air: false }; cost = k; }
      }
    }
    if (hoop) { flown = jumped ? 0 : flown + 1; from = hoop.s; was = aside(hoop.x, hoop.z, hoop.s); out.push(hoop); } else from = goal;
  }
  return out;
}

/** Cerceaux dressés sur la neige : on ne voit que les prochains, le premier est voilé de lumière. */
export class Hoops {
  readonly group = new THREE.Group();
  private rings: THREE.InstancedMesh; private veil: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private list: Hoop[] = []; private next = 0; private burst = 1; private t = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private e = new THREE.Vector3();

  constructor() {
    this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(RADIUS, 0.2, 10, 56), new THREE.MeshBasicMaterial({ toneMapped: false }), SHOWN + 1);
    this.veil = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 48), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uColor: { value: NEXT } },
      vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vP;
        void main() { float r = length(vP), w = 0.5 + 0.5 * sin(r * 14.0 - uTime * 6.0); gl_FragColor = vec4(uColor, r * r * (0.26 + 0.16 * w));
#include <colorspace_fragment>
        }`,
    }));
    this.rings.frustumCulled = false; this.group.add(this.rings, this.veil); this.group.visible = false;
    for (let i = 0; i <= SHOWN; i++) this.rings.setColorAt(i, LATER);
  }

  show(list: Hoop[]) { this.list = list; this.next = 0; this.burst = 1; this.group.visible = true; }
  hide() { this.group.visible = false; }
  /** Cerceau franchi : il éclate en vert et le suivant s'allume. Manqué, il s'éteint. */
  pass(next: number, made = true) { this.next = next; this.burst = made ? 0 : 1; }

  private put(slot: number, h: Hoop | undefined, scale: number, color: THREE.Color) {
    if (h && scale > 0) {
      this.q.setFromAxisAngle(this.e.set(0, 1, 0), Math.atan2(h.dx, h.dz));
      this.m.compose(this.p.set(h.x, h.y + h.up, h.z), this.q, this.e.setScalar(scale * h.r / RADIUS)); this.rings.setColorAt(slot, color);
    } else this.m.makeScale(0, 0, 0);
    this.rings.setMatrixAt(slot, this.m);
  }

  update(dt: number) {
    if (!this.group.visible) return;
    this.t += dt; this.burst = Math.min(1, this.burst + dt * 2.6);
    const { list, next } = this, first = list[next];
    for (let i = 0; i < SHOWN; i++) this.put(i, list[next + i], i ? 0.94 : 1 + 0.025 * Math.sin(this.t * 6), i ? LATER : NEXT);
    this.put(SHOWN, this.burst < 1 ? list[next - 1] : undefined, 1 + this.burst * 0.7, DONE);
    this.rings.instanceMatrix.needsUpdate = true; this.rings.instanceColor!.needsUpdate = true;
    this.veil.visible = !!first; if (!first) return;
    this.veil.position.set(first.x, first.y + first.up, first.z); this.veil.scale.setScalar(first.r / RADIUS); this.veil.rotation.y = Math.atan2(first.dx, first.dz); this.veil.material.uniforms.uTime.value = this.t;
  }
}
