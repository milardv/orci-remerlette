import type { Run } from '../world/courses';
import type { Career, Save } from './career';

export interface Step { need: number; title: string; lifts: string[]; runs: string[]; }
/** Le domaine s'ouvre dans cet ordre : `need` pistes descendues au total, la première remontée citée est celle qu'on annonce. */
export const STEPS: Step[] = [
  { need: 0, title: 'Les premières pistes', lifts: ['Drouvet 1'], runs: ['Marmotte', 'Charpenet', 'Py-Marty', 'Rocher', 'Lutins', 'Rochebrune'] },
  { need: 1, title: 'Le vallon de Botte Croze', lifts: ['Botte Croze', 'Charpenet', 'Rocher', 'Lutins', 'Trait d\'Union', 'Étoile', 'ESF', 'Clot', 'Jardin des Neiges'], runs: ['Botte Croze', 'Mézelle', 'Baniols', 'Blanchon', 'Le Goulet', 'La Combe', 'La Draille'] },
  { need: 3, title: 'Le plateau de Rocherousse', lifts: ['Rocherousse', 'Torrent', 'Fontainon', 'Snowpark'], runs: ['Chardonnets', 'Galleron', 'Le Gourou', 'Fontainon', 'Torrent', 'Boardercross XS'] },
  { need: 6, title: 'Les pentes du Méollion', lifts: ['Méollion 1', 'Méollion 2', 'Schusseis 1', 'Schusseis 2'], runs: ['Méollion', 'Les Gendarmes', 'Stade de slalom', 'Sirac', 'Rocher blanc', 'Pierre noire', 'Schusseis 1', 'Schusseis 2'] },
  { need: 10, title: 'Le vallon des Estaris', lifts: ['Estaris'], runs: ['Rochasson', 'Sirènes', 'Prelles', 'Boardercross Alizée Baron'] },
  { need: 14, title: 'Le versant de la Muande', lifts: ['Muande', 'Soleil', 'Les Marches'], runs: ['Les Vallons', 'Camile Ricou', 'Les Lauzières', 'Les Provençaux', 'Jartoux', 'Les Marches', 'Favue'] },
  { need: 19, title: 'Le mur de la Manrouse', lifts: ['Manrouse'], runs: ['Bêche', 'Chamois', 'Manrouse'] },
  { need: 24, title: 'Le sommet du Drouvet', lifts: ['Drouvet 2'], runs: ['Les Pépés', 'Les Bouquetins', 'Les Hommes', 'Les Portettes', 'Les Clots', 'Les Crêtes', 'Bartavelle'] },
  { need: 29, title: 'La crête des Hommes', lifts: ['Croze des Hommes'], runs: [] },
  { need: 34, title: 'Le toit du domaine', lifts: ['Gnourou'], runs: ['Freissinières', 'Les Jalabres', 'Gnourou', 'Chemin des Lacs'] },
  { need: 40, title: 'La vallée de Serre-Eyraud', lifts: ['La Croix du Louret', 'Louret'], runs: ['La Croix du Louret', 'La Tranquilité', 'La Recula', 'Les Bois', 'La Tetras', 'Les Champs Longs', 'Les Trois Soleils', 'Le Chamois'] },
];
export const RUNS = STEPS.flatMap(s => s.runs), TOTAL = RUNS.length;

/** Lieux ouverts par les étoiles. */
export const SPOTS = [
  { id: 'park', stars: 6, name: 'Snowpark', note: 'Trois tremplins pour travailler tes figures' },
  { id: 'slalom', stars: 12, name: 'Slalom du Goulet', note: 'Les portes, contre le chrono' },
  { id: 'jump', stars: 20, name: 'Le Grand Saut', note: 'Quatre secondes en l\'air' },
  { id: 'line', stars: 35, name: 'La Grande Ligne', note: 'Une avalanche aux trousses, huit passages' },
] as const;
export type SpotId = typeof SPOTS[number]['id'];

/** Temps à battre du haut en bas (s) : celui d'une descente propre sans schuss, avec 15 % de marge. */
const PAR: Record<string, number> = {
  'Les Vallons': 220, 'Les Pépés': 135, Sirènes: 235, 'Py-Marty': 75, Chardonnets: 180, Méollion: 135, 'Chemin des Lacs': 45, 'Les Crêtes': 60, 'Le Goulet': 80, 'Les Bouquetins': 165,
  'Les Clots': 75, 'Les Portettes': 45, 'Les Provençaux': 55, 'Schusseis 2': 20, 'Les Gendarmes': 75, 'Rocher blanc': 40, 'Camile Ricou': 100, 'Les Lauzières': 125, 'Botte Croze': 80, Manrouse: 50,
  Bêche: 40, 'Les Hommes': 85, Jartoux: 50, Freissinières: 210, 'Les Jalabres': 120, Gnourou: 85, 'Schusseis 1': 20, Marmotte: 120, Lutins: 20, Rocher: 25, 'La Tranquilité': 165, Torrent: 20,
  Charpenet: 75, 'La Draille': 25, 'La Tetras': 25, 'La Croix du Louret': 85, 'La Recula': 50, 'Le Chamois': 50, 'Les Champs Longs': 60, 'Les Bois': 60, Blanchon: 35, 'Le Gourou': 260, Favue: 30,
  'Pierre noire': 25, 'Les Marches': 25, Rochasson: 110, Prelles: 40, Baniols: 40, Mézelle: 85, Chamois: 40, Bartavelle: 40, Sirac: 40, 'Stade de slalom': 40, 'Boardercross Alizée Baron': 50,
  'Boardercross XS': 55, 'Les Trois Soleils': 45, 'La Combe': 15, Rochebrune: 15, Fontainon: 70, Galleron: 120,
};
export const parOf = (run: string) => PAR[run] ?? 0;

/** Étoiles d'une piste : descendue, sans chute, sous le temps. */
export const DOWN = 1, CLEAN = 2, FAST = 4;
const bits = (m: number) => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1);

// ------------------------------------------------------------ sauvegarde
export type DareKind = 'clean' | 'fast' | 'tricks';
export interface Dare { day: number; run: string; kind: DareKind; won: boolean; }
export interface Tale { on: boolean; runs: Record<string, number>; times: Record<string, number>; from: string; shown: number; dare: Dare | null; streak: number; last: number; days: number; }
const int = (v: unknown, most: number) => { const n = Math.floor(Number(v)); return n > 0 ? Math.min(n, most) : 0; };
const table = (v: unknown, most: number) => Object.fromEntries(RUNS.map(r => [r, int((v as Record<string, unknown> | null)?.[r], most)]).filter(([, n]) => n)) as Record<string, number>;
export function cleanTale(v: unknown): Tale {
  const t = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, d = t.dare as Dare | null | undefined, kind = (['clean', 'fast', 'tricks'] as const).find(k => k === d?.kind), from = STEPS.flatMap(s => s.lifts).find(l => l === t.from) ?? STEPS[0].lifts[0];
  return { on: t.on !== false, runs: table(t.runs, 7), times: table(t.times, 9999), from, shown: int(t.shown, STEPS.length - 1), dare: d && kind && RUNS.includes(d.run) ? { day: int(d.day, 1e6), run: d.run, kind, won: !!d.won } : null, streak: int(t.streak, 9999), last: int(t.last, 1e6), days: int(t.days, 9999) };
}
/** `b`, la plus récente, décide du mode ; tout ce qui a été gagné s'additionne. */
export function mergeTales(a: Tale, b: Tale): Tale {
  const runs = { ...a.runs }, times = { ...a.times }, late = a.last > b.last ? a : b, dare = (a.dare?.day ?? 0) > (b.dare?.day ?? 0) || (a.dare?.won && a.dare.day === b.dare?.day) ? a.dare : b.dare;
  for (const k in b.runs) runs[k] = (runs[k] ?? 0) | b.runs[k];
  for (const k in b.times) times[k] = Math.min(times[k] ?? Infinity, b.times[k]);
  return { ...b, runs, times, shown: Math.max(a.shown, b.shown), dare, streak: late.streak, last: late.last, days: Math.max(a.days, b.days) };
}
/** Version courte pour un lien : une valeur par piste, dans l'ordre des paliers. */
export const packTale = (t: Tale) => [t.on ? 1 : 0, RUNS.map(r => t.runs[r] ?? 0).join(''), RUNS.map(r => t.times[r] || '').join(), t.from, t.shown, t.streak, t.last, t.days];
export function openTale(v: unknown) {
  if (!Array.isArray(v)) return undefined;
  const [on, runs, times, from, shown, streak, last, days] = v, list = String(times).split(',');
  return { on: on !== 0, runs: Object.fromEntries(RUNS.map((r, i) => [r, String(runs)[i]])), times: Object.fromEntries(RUNS.map((r, i) => [r, list[i]])), from, shown, streak, last, days };
}
export const starsIn = (s: Save) => Object.values(s.story.runs).reduce((n, m) => n + bits(m), s.story.days);
export const downIn = (s: Save) => Object.keys(s.story.runs).length;
const stepAt = (n: number) => { let i = 0; while (STEPS[i + 1] && n >= STEPS[i + 1].need) i++; return i; };
export const stepIn = (s: Save) => stepAt(downIn(s));

// ------------------------------------------------------------ descentes
const NEED = 0.6, MARGIN = 8, CELL = 24, GONE = 3.5;   // part du tracé à skier, écart toléré au bord (m), case de recherche (m), délai hors de la piste (s)
interface Trip { run: Run; main: boolean; seen: Set<number>; at: number; from: number; idle: number; time: number; timed: boolean; falls: number; points: number; ended: boolean; }
/** Une descente vient de finir. */
export interface Descent { run: string; share: number; whole: number; falls: number; points: number; time: number; }
export interface Mover { x: number; z: number; vx: number; vz: number; fallen: boolean; }

/** Suit les pistes sous les skis : ce qui en a été descendu, en combien de temps, avec combien de chutes. */
export class Descents {
  private grid = new Map<number, number[]>();
  private trips = new Map<number, Trip>(); private kept = new Map<number, Set<number>>(); private down = false;
  onEnd: (d: Descent) => void = () => { };

  constructor(private runs: Run[]) {
    runs.forEach((r, n) => r.pts.forEach(([x, z], i) => {
      if (i % 2) return;
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const k = this.cell(x + a * CELL, z + b * CELL); let list = this.grid.get(k); if (!list) this.grid.set(k, list = []); list.push(n * 4096 + i); }
    }));
  }
  private cell(x: number, z: number) { return (Math.floor(x / CELL) + 2048) * 4096 + Math.floor(z / CELL) + 2048; }

  /** Descente en cours sur cette piste. */
  on(name: string) {
    let best: Trip | null = null; for (const t of this.trips.values()) if (t.run.name === name && t.idle < 1 && (!best || t.main)) best = t;
    return best && { share: this.part(best) / NEED, time: best.time, timed: best.timed && best.main, falls: best.falls, points: best.points, ended: best.ended, done: best.at / (best.run.pts.length - 1) };
  }
  private part(t: Trip) { const n = this.runs.indexOf(t.run), old = this.kept.get(n); let all = t.seen.size; old?.forEach(b => { if (!t.seen.has(b)) all++; }); return all / Math.ceil(t.run.pts.length / 4); }

  /** Points marqués pendant la descente. */
  score(points: number) { for (const t of this.trips.values()) if (!t.ended) t.points += points; }

  update(dt: number, s: Mover) {
    const near = new Map<number, [number, number]>(), fell = s.fallen && !this.down; this.down = s.fallen;
    for (const code of this.grid.get(this.cell(s.x, s.z)) ?? []) {
      const n = Math.floor(code / 4096), i = code % 4096, [x, z] = this.runs[n].pts[i], d = (x - s.x) ** 2 + (z - s.z) ** 2, old = near.get(n);
      if (!old || d < old[0]) near.set(n, [d, i]);
    }
    for (const [n, [d, i]] of near) {
      const run = this.runs[n]; if (d > (run.half + MARGIN) ** 2) continue;
      let t = this.trips.get(n);
      if (!t) this.trips.set(n, t = { run, main: this.runs.findIndex(r => r.name === run.name) === n, seen: new Set(), at: i, from: i, idle: 0, time: 0, timed: i * 4 < Math.max(60, run.length * 0.1), falls: 0, points: 0, ended: false });
      t.idle = 0;
      const [ax, az] = run.pts[Math.max(0, i - 1)], [bx, bz] = run.pts[Math.min(run.pts.length - 1, i + 1)], along = (bx - ax) * s.vx + (bz - az) * s.vz;
      // remis plus haut sur la piste : nouvelle descente
      if (t.at - i > 30) { this.close(n, t); continue; }
      if (along > 0 && i >= t.at) { if (i - t.at < 12) for (let b = t.at >> 2; b <= i >> 2; b++) t.seen.add(b); t.at = i; }
      if (!t.ended && (run.pts.length - 1 - i) * 4 < Math.min(28, run.length * 0.12)) { t.ended = true; this.end(n, t); }
    }
    for (const [n, t] of this.trips) {
      if (fell && !t.ended) t.falls++;
      if (!t.ended && (t.at - t.from) * 4 > 8) t.time += dt;
      if ((t.idle += dt) > GONE) this.close(n, t);
    }
  }

  private close(n: number, t: Trip) { this.trips.delete(n); if (!t.ended) this.end(n, t); }
  private end(n: number, t: Trip) {
    const share = t.seen.size / Math.ceil(t.run.pts.length / 4), whole = this.part(t), old = this.kept.get(n) ?? new Set<number>();
    t.seen.forEach(b => old.add(b)); this.kept.set(n, old);
    if (whole >= NEED) this.onEnd({ run: t.run.name, share, whole, falls: t.falls, points: t.points, time: t.ended && t.timed && t.main && share > 0.8 ? t.time : 0 });
  }
  /** On quitte les pistes, pour une remontée par exemple : les descentes en cours s'arrêtent là. */
  settle() { for (const [n, t] of this.trips) this.close(n, t); }
  /** Départ ailleurs : ce qui a été descendu reste acquis, sans rien valider. */
  drop() { for (const [n, t] of this.trips) { const old = this.kept.get(n) ?? new Set<number>(); t.seen.forEach(b => old.add(b)); this.kept.set(n, old); } this.trips.clear(); this.down = false; }
  /** Autre skieur : on oublie tout. */
  clear() { this.trips.clear(); this.kept.clear(); this.down = false; }
}

// ------------------------------------------------------------ histoire
export interface Award { run: string; first: boolean; won: number; mask: number; time: number; record: boolean; dare: boolean; opened: Step[]; spots: (typeof SPOTS[number])[]; complete: boolean; }
const today = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); };
export const TRICKS = 600;
export const DARES: Record<DareKind, (run: string) => string> = {
  clean: run => `Descends ${run} sans tomber`,
  fast: run => `Descends ${run} en moins de ${clock(parOf(run))}`,
  tricks: run => `Marque ${TRICKS} points de figures dans ${run}`,
};
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** Mode histoire : les pistes descendues ouvrent les remontées, les étoiles ouvrent les spots. */
export class Story {
  readonly descents: Descents;
  onAward: (a: Award) => void = () => { };
  constructor(private career: Career, readonly lines: Run[]) { this.descents = new Descents(lines); this.descents.onEnd = d => this.award(d); }

  get tale() { return this.career.me.story; }
  get on() { return this.tale.on; }
  set on(v: boolean) { if (v !== this.tale.on) { this.tale.on = v; this.career.touch(); } }
  get down() { return downIn(this.career.me); }
  get stars() { return starsIn(this.career.me); }
  get step() { return stepAt(this.down); }
  get next(): Step | null { return STEPS[this.step + 1] ?? null; }
  /** Pistes qui manquent pour la prochaine remontée. */
  get left() { return this.next ? this.next.need - this.down : 0; }

  mask(run: string) { return this.tale.runs[run] ?? 0; }
  /** Palier qui ouvre une remontée ou une piste. */
  stepOf(name: string, what: 'lifts' | 'runs') { return STEPS.findIndex(s => s[what].includes(name)); }
  opens(lift: string) { return !this.on || this.stepOf(lift, 'lifts') <= this.step; }
  /** 0 pas encore au plan, 1 à descendre, 2 descendue. */
  state(run: string): 0 | 1 | 2 { return this.mask(run) ? 2 : this.stepOf(run, 'runs') <= this.step ? 1 : 0; }
  /** Pistes au plan qu'il reste à descendre, les plus faciles d'abord. */
  get todo() { return STEPS.slice(0, this.step + 1).flatMap(s => s.runs).filter(r => !this.mask(r)).sort((a, b) => this.hard(a) - this.hard(b)); }
  private hard(run: string) { return this.lines.find(l => l.name === run)?.difficulty ?? 9; }
  spot(id: SpotId) { return !this.on || this.stars >= SPOTS.find(s => s.id === id)!.stars; }
  /** La grande remontée qui mène à une piste. */
  liftFor(run: string) { const i = this.stepOf(run, 'runs'); return STEPS[Math.max(0, i)].lifts[0]; }

  /** Défi du jour, tiré parmi les pistes ouvertes ; rien avant la première descente. */
  get dare(): Dare | null {
    const { tale } = this, day = today(); if (tale.dare?.day === day) return tale.dare;
    if (!this.down) return null;
    const pool = STEPS.slice(0, this.step + 1).flatMap(s => s.runs).filter(r => parOf(r) >= 40); let h = day * 2654435761 >>> 0; h = (h ^ h >>> 15) * 2246822519 >>> 0; h = (h ^ h >>> 13) >>> 0;
    tale.dare = { day, run: pool[(h >>> 4) % pool.length], kind: (['clean', 'fast', 'tricks'] as const)[h % 3], won: false }; this.career.touch(); return tale.dare;
  }
  /** Jours d'affilée avec un défi réussi. */
  get streak() { return this.tale.last >= today() - 1 ? this.tale.streak : 0; }

  private award(d: Descent) {
    if (!this.on) return;
    const { tale } = this, before = this.step, had = this.stars, old = this.mask(d.run), par = parOf(d.run), { dare } = this, clean = d.share >= NEED && !d.falls, fast = d.time > 0 && d.time <= par;
    const mask = old | DOWN | (clean ? CLEAN : 0) | (fast ? FAST : 0), best = tale.times[d.run] ?? 0, time = d.time && Math.round(d.time * 10) / 10, record = time > 0 && (!best || time < best);
    tale.runs[d.run] = mask; if (record) tale.times[d.run] = Math.max(1, Math.floor(time));
    const met = !!dare && !dare.won && dare.run === d.run && d.share >= NEED && (dare.kind === 'clean' ? clean : dare.kind === 'fast' ? fast : d.points >= TRICKS);
    if (met) { dare.won = true; tale.streak = this.streak + 1; tale.last = dare.day; tale.days++; }
    this.career.touch();
    const now = this.stars;
    this.onAward({ run: d.run, first: !old, won: mask & ~old, mask, time, record: record && best > 0, dare: met, opened: STEPS.slice(before + 1, this.step + 1), spots: SPOTS.filter(s => s.stars > had && s.stars <= now), complete: !old && this.down === TOTAL });
  }
}
