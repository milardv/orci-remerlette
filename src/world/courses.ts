import type { Loaded, Piste } from './data';
import type { Kickers } from './kickers';
import { halfW } from './pistes';

const STEP = 4, JOIN = 32, SHORT = 380;       // pas du tracé, écart toléré entre deux tronçons, longueur minimale (m)
export const LINE = 14, RUNOUT = 14;          // ligne de départ et dégagement après l'arrivée (m)

type Point = [number, number];
const gap = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const along = (pts: Point[]) => pts.reduce((sum, p, i) => i ? sum + gap(p, pts[i - 1]) : 0, 0);

/** Parcours de course : une piste nommée d'un bout à l'autre, du haut vers le bas. */
export class Course {
  readonly length: number;
  /** Arrivée, mesurée le long du tracé (m). */
  readonly finish: number;
  constructor(readonly name: string, readonly difficulty: number, readonly half: number, readonly pts: Point[], readonly drop: number, public jumps = 0) {
    this.length = (pts.length - 1) * STEP;
    this.finish = this.length - RUNOUT;
  }

  /** Point du tracé et direction de descente. */
  at(s: number) {
    const f = Math.max(0, Math.min(this.pts.length - 1.001, s / STEP)), i = Math.floor(f), t = f - i, [a, b] = [this.pts[i], this.pts[i + 1]];
    const l = gap(a, b) || 1;
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, dx: (b[0] - a[0]) / l, dz: (b[1] - a[1]) / l };
  }

  /** Point du tracé le plus proche, entre deux distances. */
  project(x: number, z: number, from: number, to: number) {
    let s = from, d = Infinity;
    for (let i = Math.max(0, Math.floor(from / STEP)); i < this.pts.length - 1 && i * STEP <= to; i++) {
      const [ax, az] = this.pts[i], dx = this.pts[i + 1][0] - ax, dz = this.pts[i + 1][1] - az;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1))), e = Math.hypot(x - ax - dx * t, z - az - dz * t);
      if (e < d) { d = e; s = (i + t) * STEP; }
    }
    return { s, d };
  }
}

/** Avancement d'un skieur : il ne progresse qu'en suivant le tracé, un raccourci ne compte pas. */
export class Progress {
  s = LINE; off = 0;
  constructor(private course: Course) { }
  update(x: number, z: number) {
    const near = this.course.project(x, z, this.s - 40, this.s + 60);
    this.off = near.d;
    if (near.d < this.course.half + 25) this.s = near.s;
  }
}

/** Enchaîne les tronçons d'une même piste, la fin de l'un au départ du suivant : le plus long l'emporte. */
function chain(parts: Point[][]) {
  let best: Point[] = [], longest = 0;
  const walk = (pts: Point[], left: Point[][], length: number) => {
    if (length > longest) { longest = length; best = pts; }
    for (const next of left) if (gap(pts[pts.length - 1], next[0]) < JOIN) walk([...pts, ...next], left.filter(p => p !== next), length + along(next));
  };
  for (const p of parts) walk(p, parts.filter(q => q !== p), along(p));
  return best;
}

/** Points réguliers, angles adoucis. */
function smooth(pts: Point[]) {
  let line = pts.filter((p, i) => !i || gap(p, pts[i - 1]) > 0.5);
  for (let k = 0; k < 2; k++) line = line.flatMap((p, i) => {
    const q = line[i + 1]; if (!q) return [p];
    const cut = (t: number): Point => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
    return [...(i ? [] : [p]), cut(0.25), cut(0.75)];
  });
  const out: Point[] = [line[0]]; let left = STEP;
  for (let i = 1; i < line.length; i++) {
    let [x, z] = line[i - 1], d = gap(line[i - 1], line[i]);
    while (d >= left) { const t = left / d; x += (line[i][0] - x) * t; z += (line[i][1] - z) * t; out.push([x, z]); d -= left; left = STEP; }
    left -= d;
  }
  return out;
}

/** Descente d'une piste nommée. Une piste en plusieurs morceaux éloignés en a plusieurs. */
export interface Run { name: string; difficulty: number; half: number; pts: Point[]; length: number; }
export function buildRuns(L: Loaded): Run[] {
  const hf = L.near, high = ([x, z]: Point) => hf.smooth(x, z), named = new Map<string, Piste[]>(), out: Run[] = [];
  for (const p of L.world.pistes) if (p.name && p.kind === 'downhill' && !p.area) named.set(p.name, [...named.get(p.name) ?? [], p]);
  for (const [name, parts] of named) {
    let left = parts.map(p => high(p.pts[0]) < high(p.pts[p.pts.length - 1]) ? p.pts.slice().reverse() : p.pts);
    for (let first = true; left.length; first = false) {
      const line = chain(left), used = new Set(line); left = left.filter(p => !p.every(q => used.has(q)));
      // un bout de raccord ne fait pas une descente
      if (!first && along(line) < 220) continue;
      const pts = smooth(line); out.push({ name, difficulty: parts[0].difficulty, half: halfW(parts[0]), pts, length: (pts.length - 1) * STEP });
    }
  }
  return out;
}

export function buildCourses(L: Loaded, kickers: Kickers) {
  const hf = L.near, named = new Map<string, Piste[]>(), high = ([x, z]: Point) => hf.smooth(x, z);
  for (const p of L.world.pistes) if (p.name && p.kind === 'downhill' && !p.area) named.set(p.name, [...named.get(p.name) ?? [], p]);
  const out: Course[] = [];
  for (const [name, parts] of named) {
    const line = smooth(chain(parts.map(p => high(p.pts[0]) < high(p.pts[p.pts.length - 1]) ? p.pts.slice().reverse() : p.pts)));
    if (line.length * STEP < SHORT) continue;
    const c = new Course(name, parts[0].difficulty, halfW(parts[0]), line, Math.round(high(line[0]) - high(line[line.length - 1])));
    c.jumps = kickers.list.filter(k => { const { s, d } = c.project(k.x, k.z, 0, c.length), t = c.at(s); return d < c.half && s > 40 && s < c.finish - 30 && t.dx * k.dx + t.dz * k.dz > 0.7; }).length;
    out.push(c);
  }
  return out.sort((a, b) => a.difficulty - b.difficulty || a.name.localeCompare(b.name, 'fr'));
}
