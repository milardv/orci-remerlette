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

/** Échelons du contre-la-montre, du plus facile au plus dur. */
export const TIERS = ['Référence', 'Bronze', 'Argent', 'Or', 'Diamant'] as const;
/** Temps (s) d'une descente tranquille et d'une descente à fond, cerceaux compris : les échelons s'en déduisent. */
const PACE: Record<string, [number, number]> = {
  'Les Vallons': [191.6, 155.4], 'Les Pépés': [124.1, 99], Sirènes: [205.4, 141.1], 'Py-Marty': [63.7, 52.3], Chardonnets: [157.8, 135.7], Méollion: [111.9, 101], 'Chemin des Lacs': [36.4, 31.5], 'Les Crêtes': [47.8, 38.3],
  'Le Goulet': [69.4, 52.7], 'Les Bouquetins': [143.3, 101.3], 'Les Clots': [53.7, 44.3], 'Les Portettes': [37.4, 32.9], 'Les Provençaux': [51.5, 44.3], 'Schusseis 2': [13.5, 12.8], 'Les Gendarmes': [97.9, 77.1],
  'Rocher blanc': [32.5, 29.2], 'Camile Ricou': [87.5, 81], 'Les Lauzières': [105.6, 94.5], 'Botte Croze': [69.1, 59.4], Manrouse: [40.1, 35.8], Bêche: [38.7, 34.8], 'Les Hommes': [73, 56], Jartoux: [39.5, 33.4],
  Freissinières: [178.6, 149.7], 'Les Jalabres': [110.9, 96.6], Gnourou: [72.5, 57], 'Schusseis 1': [16.6, 15.3], Marmotte: [103.6, 76.2], Lutins: [14.5, 13.8], Rocher: [18, 16.4], 'La Tranquilité': [141.6, 110.7],
  Torrent: [15.3, 13.7], Charpenet: [62.9, 48.2], 'La Draille': [18, 16.8], 'La Tetras': [18.1, 17.2], 'La Croix du Louret': [79.4, 64.4], 'La Recula': [43.3, 35.7], 'Le Chamois': [38.5, 34.6], 'Les Champs Longs': [54.6, 49.4],
  'Les Bois': [53.8, 45.1], Blanchon: [33, 28], 'Le Gourou': [224.1, 167.9], Favue: [21, 19.9], 'Pierre noire': [17.2, 15], 'Les Marches': [16.7, 15.6], Rochasson: [96.2, 70], Prelles: [30.6, 27.5], Baniols: [32.7, 28.1],
  Mézelle: [71.4, 56.2], Chamois: [32, 29.9], Bartavelle: [32.4, 27.4], Sirac: [30, 27.5], 'Stade de slalom': [30.8, 25.6], 'Boardercross Alizée Baron': [40.9, 36], 'Boardercross XS': [46.7, 40.6],
  'Les Trois Soleils': [37.1, 34.2], 'La Combe': [10.8, 10.3], Rochebrune: [9.1, 8.6], Fontainon: [60.5, 56.7], Galleron: [105.2, 94],
};
const round = (s: number) => s < 60 ? Math.round(s * 2) / 2 : Math.round(s), made = new Map<string, number[]>();
/** Les cinq temps à battre d'une piste. */
export function ladder(run: string) {
  let l = made.get(run); if (l) return l;
  const [calm, fast] = PACE[run] ?? [60, 50], at = (k: number) => calm + (fast - calm) * k; made.set(run, l = [calm * 1.5, calm * 1.2, at(0.15), at(0.7), at(1) * 0.98].map(round));
  for (let i = 3; i >= 0; i--) l[i] = Math.max(l[i], l[i + 1] + (l[i + 1] < 60 ? 0.5 : 1));
  return l;
}
/** Échelon atteint par un temps, -1 sous la référence. */
export const tierOf = (run: string, time: number) => time > 0 ? ladder(run).filter(t => time <= t).length - 1 : -1;
/** Temps à battre : « 12,5 s » ou « 1:32 ». */
export const clock = (s: number) => s < 60 ? `${String(Math.round(s * 10) / 10).replace('.', ',')} s` : `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Chrono au centième. */
export const chrono = (s: number) => { const c = Math.floor(s * 100 + 1e-6); return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, '0')},${String(c % 100).padStart(2, '0')}`; };

/** Étoiles d'une piste : descendue, sans chute, temps de référence battu. */
export const DOWN = 1, CLEAN = 2, FAST = 4;
const bits = (m: number) => (m & 1) + (m >> 1 & 1) + (m >> 2 & 1);

// ------------------------------------------------------------ sauvegarde
export type DareKind = 'clean' | 'fast' | 'tricks';
export interface Dare { day: number; run: string; kind: DareKind; won: boolean; }
export type Condition = 'ice' | 'mist' | 'gale';
export interface Wild { run: string; kind: Condition; won: boolean; }
/** Conditions du jour : nom, conseil, et ce qu'on lit quand c'est réussi. */
export const CONDITIONS: Record<Condition, { name: string; tip: string; done: string }> = {
  ice: { name: 'Verglas', tip: 'Plaques bleues : contourne-les, ou passe skis à plat', done: 'Verglas dompté' },
  mist: { name: 'Jour blanc', tip: 'On n\'y voit rien : suis les piquets et la carte', done: 'Sorti du jour blanc' },
  gale: { name: 'Vent de travers', tip: 'Quand la flèche clignote, prépare-toi à contrer', done: 'Vent maîtrisé' },
};
export interface Tale { on: boolean; runs: Record<string, number>; best: Record<string, number>; from: string; shown: number; dare: Dare | null; streak: number; last: number; days: number; met: boolean; wild: { day: number; runs: Wild[] } | null; }
const int = (v: unknown, most: number) => { const n = Math.floor(Number(v)); return n > 0 ? Math.min(n, most) : 0; };
const table = (v: unknown, most: number) => Object.fromEntries(RUNS.map(r => [r, int((v as Record<string, unknown> | null)?.[r], most)]).filter(([, n]) => n)) as Record<string, number>;
export function cleanTale(v: unknown): Tale {
  const t = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, d = t.dare as Dare | null | undefined, kind = (['clean', 'fast', 'tricks'] as const).find(k => k === d?.kind), from = STEPS.flatMap(s => s.lifts).find(l => l === t.from) ?? STEPS[0].lifts[0];
  return { on: t.on !== false, runs: table(t.runs, 7), best: table(t.best, 99999), from, shown: int(t.shown, STEPS.length - 1), dare: d && kind && RUNS.includes(d.run) ? { day: int(d.day, 1e6), run: d.run, kind, won: !!d.won } : null, streak: int(t.streak, 9999), last: int(t.last, 1e6), days: int(t.days, 9999), met: !!t.met, wild: cleanWild(t.wild) };
}
function cleanWild(v: unknown): Tale['wild'] {
  const w = v as Tale['wild'] | undefined; if (!w || !Array.isArray(w.runs)) return null;
  return { day: int(w.day, 1e6), runs: w.runs.filter(r => r && RUNS.includes(r.run) && r.kind in CONDITIONS).slice(0, 3).map(r => ({ run: r.run, kind: r.kind, won: !!r.won })) };
}
/** `b`, la plus récente, décide du mode ; tout ce qui a été gagné s'additionne. */
export function mergeTales(a: Tale, b: Tale): Tale {
  const runs = { ...a.runs }, best = { ...a.best }, late = a.last > b.last ? a : b, dare = (a.dare?.day ?? 0) > (b.dare?.day ?? 0) || (a.dare?.won && a.dare.day === b.dare?.day) ? a.dare : b.dare;
  for (const k in b.runs) runs[k] = (runs[k] ?? 0) | b.runs[k];
  for (const k in b.best) best[k] = Math.min(best[k] ?? Infinity, b.best[k]);
  return { ...b, runs, best, shown: Math.max(a.shown, b.shown), dare, streak: late.streak, last: late.last, days: Math.max(a.days, b.days), met: a.met || b.met, wild: (a.wild?.day ?? 0) > (b.wild?.day ?? 0) ? a.wild : b.wild && a.wild?.day === b.wild.day ? { day: b.wild.day, runs: b.wild.runs.map(r => ({ ...r, won: r.won || !!a.wild!.runs.find(o => o.run === r.run)?.won })) } : b.wild };
}
/** Version courte pour un lien : une valeur par piste, dans l'ordre des paliers. La troisième case, laissée vide, portait d'anciens temps sans cerceaux. */
export const packTale = (t: Tale) => [t.on ? 1 : 0, RUNS.map(r => t.runs[r] ?? 0).join(''), '', t.from, t.shown, t.streak, t.last, t.days, RUNS.map(r => t.best[r] || '').join(), t.met ? 1 : 0];
export function openTale(v: unknown) {
  if (!Array.isArray(v)) return undefined;
  const [on, runs, , from, shown, streak, last, days, best, met] = v, list = String(best ?? '').split(',');
  return { on: on !== 0, runs: Object.fromEntries(RUNS.map((r, i) => [r, String(runs)[i]])), best: Object.fromEntries(RUNS.map((r, i) => [r, list[i]])), from, shown, streak, last, days, met: !!met };
}
export const starsIn = (s: Save) => Object.values(s.story.runs).reduce((n, m) => n + bits(m), s.story.days);
/** Pistes dont le meilleur temps atteint cet échelon. */
export const tiersIn = (s: Save, tier: number) => Object.entries(s.story.best).filter(([r, t]) => tierOf(r, t / 100) >= tier).length;
export const downIn = (s: Save) => Object.keys(s.story.runs).length;
const stepAt = (n: number) => { let i = 0; while (STEPS[i + 1] && n >= STEPS[i + 1].need) i++; return i; };
export const stepIn = (s: Save) => stepAt(downIn(s));

// ------------------------------------------------------------ descentes
const NEED = 0.6, MARGIN = 8, CELL = 24, GONE = 3.5;   // part du tracé à skier, écart toléré au bord (m), case de recherche (m), délai hors de la piste (s)
interface Trip { run: Run; main: boolean; seen: Set<number>; at: number; from: number; idle: number; falls: number; points: number; ended: boolean; }
/** Une descente vient de finir. */
export interface Descent { run: string; share: number; whole: number; falls: number; points: number; }
export interface Mover { x: number; z: number; vx: number; vz: number; fallen: boolean; }

/** Suit les pistes sous les skis : ce qui en a été descendu, avec combien de chutes. */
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
    return best && { share: this.part(best) / NEED, falls: best.falls, points: best.points, ended: best.ended };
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
      if (!t) this.trips.set(n, t = { run, main: this.runs.findIndex(r => r.name === run.name) === n, seen: new Set(), at: i, from: i, idle: 0, falls: 0, points: 0, ended: false });
      t.idle = 0;
      const [ax, az] = run.pts[Math.max(0, i - 1)], [bx, bz] = run.pts[Math.min(run.pts.length - 1, i + 1)], along = (bx - ax) * s.vx + (bz - az) * s.vz;
      // remis plus haut sur la piste : nouvelle descente
      if (t.at - i > 30) { this.close(n, t); continue; }
      if (along > 0 && i >= t.at) { if (i - t.at < 12) for (let b = t.at >> 2; b <= i >> 2; b++) t.seen.add(b); t.at = i; }
      if (!t.ended && (run.pts.length - 1 - i) * 4 < Math.min(28, run.length * 0.12)) { t.ended = true; this.end(n, t); }
    }
    for (const [n, t] of this.trips) {
      if (fell && !t.ended) t.falls++;
      if ((t.idle += dt) > GONE) this.close(n, t);
    }
  }

  private close(n: number, t: Trip) { this.trips.delete(n); if (!t.ended) this.end(n, t); }
  private end(n: number, t: Trip) {
    const share = t.seen.size / Math.ceil(t.run.pts.length / 4), whole = this.part(t), old = this.kept.get(n) ?? new Set<number>();
    t.seen.forEach(b => old.add(b)); this.kept.set(n, old);
    if (whole >= NEED) this.onEnd({ run: t.run.name, share, whole, falls: t.falls, points: t.points });
  }
  /** On quitte les pistes, pour une remontée par exemple : les descentes en cours s'arrêtent là. */
  settle() { for (const [n, t] of this.trips) this.close(n, t); }
  /** Départ ailleurs : ce qui a été descendu reste acquis, sans rien valider. */
  drop() { for (const [n, t] of this.trips) { const old = this.kept.get(n) ?? new Set<number>(); t.seen.forEach(b => old.add(b)); this.kept.set(n, old); } this.trips.clear(); this.down = false; }
  /** Autre skieur : on oublie tout. */
  clear() { this.trips.clear(); this.kept.clear(); this.down = false; }
}

// ------------------------------------------------------------ histoire
export interface Award { run: string; first: boolean; won: number; mask: number; dare: boolean; tamed?: Condition; opened: Step[]; spots: (typeof SPOTS[number])[]; complete: boolean; }
const today = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000); };
export const TRICKS = 600;
export const DARES: Record<DareKind, (run: string) => string> = {
  clean: run => `Descends ${run} sans tomber`,
  fast: run => `Bats la référence de ${run} : ${clock(ladder(run)[0])}`,
  tricks: run => `Marque ${TRICKS} points de figures dans ${run}`,
};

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
    const pool = STEPS.slice(0, this.step + 1).flatMap(s => s.runs).filter(r => ladder(r)[0] >= 45); let h = day * 2654435761 >>> 0; h = (h ^ h >>> 15) * 2246822519 >>> 0; h = (h ^ h >>> 13) >>> 0;
    tale.dare = { day, run: pool[(h >>> 4) % pool.length], kind: (['clean', 'fast', 'tricks'] as const)[h % 3], won: false }; this.career.touch(); return tale.dare;
  }
  /** Conditions du jour : jusqu'à trois pistes déjà descendues, jamais une découverte. Une étoile de plus pour chacune, sans chute. */
  get wild(): Wild[] {
    const { tale } = this, day = today(); if (!this.on) return []; if (tale.wild?.day === day) return tale.wild.runs;
    if (this.down < 3) return [];
    const mix = (n: number) => { n = Math.imul(n ^ n >>> 15, 2246822519); n = Math.imul(n ^ n >>> 13, 3266489917); return (n ^ n >>> 16) >>> 0; };
    const pool = RUNS.map((run, i) => ({ run, rank: mix(day * 131 + i) })).filter(({ run }) => this.mask(run) && ladder(run)[0] >= 40 && run !== this.dare?.run).sort((a, b) => a.rank - b.rank), kinds: Condition[] = ['ice', 'mist', 'gale'], from = mix(day) % 3;
    const runs: Wild[] = []; for (let i = 0; i < 3; i++) { const kind = kinds[(from + i) % 3], n = pool.findIndex(({ run }) => kind !== 'ice' || this.hard(run) > 0); if (n >= 0) runs.push({ run: pool.splice(n, 1)[0].run, kind, won: false }); }
    tale.wild = { day, runs }; this.career.touch(); return runs;
  }
  wildOn(run: string) { return this.wild.find(w => w.run === run) ?? null; }
  /** Piste dont le joueur subit les conditions en ce moment. */
  exposed = '';
  /** Jours d'affilée avec un défi réussi. */
  get streak() { return this.tale.last >= today() - 1 ? this.tale.streak : 0; }

  /** Meilleur temps (s), 0 si la piste n'a jamais été chronométrée. */
  best(run: string) { return (this.tale.best[run] ?? 0) / 100; }
  tier(run: string) { return tierOf(run, this.best(run)); }
  /** Ce qu'il reste à battre au chrono. */
  goal(run: string) { const t = this.tier(run) + 1; return t < TIERS.length ? `${TIERS[t].toLowerCase()} à ${clock(ladder(run)[t])}` : `diamant, record ${chrono(this.best(run))}`; }

  private award(d: Descent) {
    if (!this.on) return;
    const { tale } = this, before = this.step, had = this.stars, old = this.mask(d.run), { dare } = this, clean = d.share >= NEED && !d.falls, mask = old | DOWN | (clean ? CLEAN : 0) | (this.tier(d.run) >= 0 ? FAST : 0); tale.runs[d.run] = mask;
    const met = !!dare && !dare.won && dare.run === d.run && d.share >= NEED && (dare.kind === 'clean' ? clean : dare.kind === 'tricks' && d.points >= TRICKS); if (met) this.meet(dare);
    const wild = clean && this.exposed === d.run ? this.wildOn(d.run) : null, tamed = wild && !wild.won ? wild.kind : undefined; if (wild && tamed) { wild.won = true; tale.days++; }
    this.career.touch();
    this.onAward({ tamed, run: d.run, first: !old, won: mask & ~old, mask, dare: met, opened: STEPS.slice(before + 1, this.step + 1), spots: this.gained(had), complete: !old && this.down === TOTAL });
  }
  private meet(dare: Dare) { const { tale } = this; dare.won = true; tale.streak = this.streak + 1; tale.last = dare.day; tale.days++; }
  private gained(had: number) { const now = this.stars; return SPOTS.filter(s => s.stars > had && s.stars <= now); }

  /** Contre-la-montre terminé : échelons franchis, record, et ce que l'histoire y gagne. */
  timed(run: string, time: number): Result {
    const { tale } = this, old = tale.best[run] ?? 0, now = Math.max(1, Math.floor(time * 100 + 1e-6)), was = tierOf(run, old / 100), tier = tierOf(run, now / 100), record = !old || now < old, had = this.stars; if (record) tale.best[run] = now;
    if (this.on && this.mask(run) && tier >= 0) tale.runs[run] |= FAST;
    const dare = this.on ? this.dare : null, met = !!dare && !dare.won && dare.run === run && dare.kind === 'fast' && tier >= 0; if (met) this.meet(dare);
    this.career.touch(); const spots = this.on ? this.gained(had) : [];
    if (met || spots.length) this.onAward({ run, first: false, won: 0, mask: this.mask(run), dare: met, opened: [], spots, complete: false });
    return { time: now / 100, was: old / 100, tier, won: Array.from({ length: Math.max(0, tier - was) }, (_, i) => was + 1 + i), record };
  }
}
export interface Result { time: number; was: number; tier: number; won: number[]; record: boolean; }
