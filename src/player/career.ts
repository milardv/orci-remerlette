import { cleanName } from '../net/party';
import { BASIC, FIGURES, FIGURE_IDS, nextOf, type FigureId, type Kit, type Slot } from './figures';
import { feats, gradeOf, type Feat } from './feats';
import { cleanLook } from './look';
import { cleanTale, mergeTales, openTale, packTale, type Tale } from './story';
import { PRIZES, SERRE, SERRE_LIFTS, needOf } from './prizes';

const KEY = 'om.persos', SPARE = 'om.persos.copie', MAX = 12;

/** Chiffres d'un skieur ; tous ne font que monter. Ordre fixe pour le réseau : ajouter à la fin. */
const ZERO = {
  time: 0, distance: 0, drop: 0, speed: 0, air: 0, height: 0, tricks: 0, combo: 0, best: 0, points: 0, falls: 0, botched: 0, shaky: 0, trees: 0, crashes: 0, tumble: 0,
  rides: 0, perfect: 0, lost: 0, powder: 0, beers: 0, flights: 0, mates: 0, shared: 0, races: 0, wins: 0, passes: 0, lines: 0, rescues: 0, clean: 0, stunts: 0, loops: 0, far: 0, soar: 0, rolls: 0,
};
export type Stats = typeof ZERO;
export const STAT_KEYS = Object.keys(ZERO) as (keyof Stats)[];
type Tally = Record<string, number>;

export interface Save {
  id: string; name: string; look: string; born: number; seen: number; stats: Stats; bestName: string;
  figures: Tally; lifts: Tally; runs: Tally; done: Tally; kit: Kit; story: Tale;
  /** Code du compte en ligne, vide si le perso reste sur cet appareil. */
  code: string;
}
/** Ce que les autres joueurs voient d'un skieur. */
export interface Card { stats: Stats; bestName: string; lifts: number; runs: number; done: number; figures: number; }

const store = (key: string, value?: string) => { try { if (value === undefined) return localStorage.getItem(key) ?? ''; localStorage.setItem(key, value); } catch { /* stockage refusé */ } return ''; };
const num = (v: unknown, most = 1e9) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.min(n, most) : 0; };
const tally = (v: unknown): Tally => v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).slice(0, 300).map(([k, n]) => [k.slice(0, 40), num(n, 1e13)]).filter(([, n]) => n)) : {};
const text = (v: unknown, most: number) => String(v ?? '').replace(/[\p{C}<>]+/gu, ' ').trim().slice(0, most);
const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), v => v.toString(16).padStart(2, '0')).join('');
const statsOf = (v: unknown) => { const s = (v ?? {}) as Record<string, unknown>; return Object.fromEntries(STAT_KEYS.map(k => [k, num(s[k])])) as Stats; };
/** Même nom à la casse et aux accents près. */
export const slug = (name: string) => cleanName(name).normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Relit une sauvegarde venue d'ailleurs : rien n'y est tenu pour acquis. */
export function cleanSave(v: unknown): Save | null {
  if (!v || typeof v !== 'object') return null;
  const s = v as Record<string, unknown>, kit = { ...BASIC }, given = (s.kit ?? {}) as Record<string, unknown>, figures = tally(s.figures);
  for (const slot of Object.keys(BASIC) as Slot[]) { const id = String(given[slot]) as FigureId; if (FIGURES[id]?.slot === slot && !FIGURES[id].drunk) kit[slot] = id; }
  return {
    id: /^[0-9a-f]{12}$/.test(String(s.id)) ? String(s.id) : newId(), name: cleanName(s.name), look: cleanLook(s.look), born: num(s.born, 1e13) || Date.now(), seen: num(s.seen, 1e13), stats: statsOf(s.stats), bestName: text(s.bestName, 80),
    figures, lifts: tally(s.lifts), runs: tally(s.runs), done: tally(s.done), kit, story: cleanTale(s.story), code: text(s.code, 24),
  };
}

const fresh = (name: string, look = ''): Save => cleanSave({ name, look, born: Date.now(), seen: Date.now() })!;

/** Réunit deux versions du même skieur : on garde le meilleur de chacune, et la tenue de la plus récente. */
export function merge(a: Save, b: Save): Save {
  const [old, last] = a.seen > b.seen ? [b, a] : [a, b], most = (x: Tally, y: Tally) => { const out = { ...x }; for (const k in y) out[k] = Math.max(out[k] ?? 0, y[k]); return out; };
  return {
    ...last, code: last.code || old.code, born: Math.min(a.born, b.born), stats: most(a.stats, b.stats) as Stats, bestName: a.stats.best > b.stats.best ? a.bestName : b.bestName,
    figures: most(a.figures, b.figures), lifts: most(a.lifts, b.lifts), runs: most(a.runs, b.runs), done: most(a.done, b.done), story: mergeTales(old.story, last.story),
  };
}

/** Les progrès de `from` rejoignent le compte `to`, qui garde son identité et sa tenue. */
export function blend(to: Save, from: Save): Save {
  const { id, name, look, kit, code, seen } = to; return { ...merge(from, to), id, name, look, kit, code, seen };
}
/** Une carrière commencée : quelque chose à perdre. */
export const begun = (s: Save) => s.stats.distance > 50 || s.stats.rides > 0 || Object.keys(s.story.runs).length > 0;

const squeeze = async (data: BlobPart, stream: GenericTransformStream) => new Uint8Array(await new Response(new Blob([data]).stream().pipeThrough(stream as unknown as ReadableWritablePair<Uint8Array, Uint8Array>)).arrayBuffer());
/** Sauvegarde complète en une chaîne, à mettre dans un lien. */
export async function seal(save: Save) {
  // succès et figures débloquées se recalculent : le lien ne porte que ce qui compte
  const { id, name, look, born, seen, stats, bestName, figures, lifts, runs, kit, story } = save, mine = Object.fromEntries(Object.entries(kit).filter(([slot, f]) => BASIC[slot as Slot] !== f));
  const bytes = await squeeze(JSON.stringify([id, name, look, Math.round(born / 1000), Math.round(seen / 1000), STAT_KEYS.map(k => Math.round(stats[k] * 10) / 10), bestName, figures, Object.keys(lifts).join('|'), Object.keys(runs).join('|'), mine, packTale(story)]), new CompressionStream('deflate-raw'));
  return btoa(Array.from(bytes, b => String.fromCharCode(b)).join('')).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}
export async function unseal(line: string): Promise<Save | null> {
  try {
    const raw = atob((line.match(/(?:perso=)?([\w-]{40,20000})\s*$/)?.[1] ?? '').replaceAll('-', '+').replaceAll('_', '/')); if (!raw) return null;
    const out = await squeeze(Uint8Array.from(raw, c => c.charCodeAt(0)), new DecompressionStream('deflate-raw'));
    const v = out.length > 60000 ? null : JSON.parse(new TextDecoder().decode(out)); if (!Array.isArray(v)) return null;
    const [id, name, look, born, seen, n, bestName, figures, lifts, runs, kit, story] = v, once = (names: unknown) => Object.fromEntries(String(names ?? '').split('|').filter(Boolean).map(k => [k, 1]));
    return cleanSave({ id, name, look, born: born * 1000, seen: seen * 1000, stats: Object.fromEntries(STAT_KEYS.map((k, i) => [k, n?.[i]])), bestName, figures, lifts: once(lifts), runs: once(runs), kit, story: openTale(story) });
  } catch { return null; }
}

export interface News { title: string; sub: string; kind: 'feat' | 'figure' | 'grade' | 'lock'; }

/** Progrès du skieur choisi, et les autres skieurs gardés sur cet appareil. */
export class Career {
  readonly all: Save[] = [];
  me: Save;
  readonly feats: Feat[];
  onNews: (n: News) => void = () => { };
  /** Le skieur a changé : nom, tenue et figures à reprendre. */
  onSwap: () => void = () => { };
  onKit: () => void = () => { };
  /** Dernier progrès enregistré avant cette visite. */
  readonly since: number;
  private last = ''; private gone = new Set<string>(); private alien: { name?: string; look?: string } = {};
  private dirty = false; private wait = 0; private grade = 0; private known = new Set<FigureId>();

  constructor(readonly lifts: { name: string; label: string }[], readonly runs: string[]) {
    this.feats = feats(lifts, runs);
    let raw: { now?: string; all?: unknown[] } = {}; const read = (line: string) => { try { const v = JSON.parse(line || '{}'); if (Array.isArray(v?.all)) { raw = v; return true; } } catch { /* sauvegarde abîmée */ } return false; };
    this.last = store(KEY); if (read(this.last)) store(SPARE, this.last); else read(store(SPARE));
    if (Array.isArray(raw.all)) for (const v of raw.all.slice(0, 60)) { const s = cleanSave(v); if (s) this.all.push(s); }
    if (!this.all.length) this.all.push(fresh(store('om.name'), store('om.look')));
    this.me = this.all.find(s => s.id === raw.now) ?? this.all[0]; this.since = this.me.seen;
    // nom et tenue choisis dans un autre onglet : ils ne concernent pas ce skieur
    addEventListener('storage', e => { if (e.key === 'om.name') this.alien.name = e.newValue ?? ''; if (e.key === 'om.look') this.alien.look = e.newValue ?? ''; });
    this.wear(); this.save(true);
    addEventListener('pagehide', () => this.save(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) this.save(true); });
  }

  // ------------------------------------------------------------ progrès
  /** Quelque chose a changé ailleurs que dans les chiffres. */
  touch() { this.dirty = true; }
  /** Succès de piste et de remontée déjà annoncés par le mode histoire. */
  hushed = (_: Feat) => false;
  add(key: keyof Stats, n = 1) { this.me.stats[key] += n; this.dirty = true; }
  most(key: keyof Stats, v: number) { if (v > this.me.stats[key]) { this.me.stats[key] = v; this.dirty = true; } }
  count(what: 'lifts' | 'runs' | 'figures', name: string) { this.me[what][name] = (this.me[what][name] ?? 0) + 1; this.dirty = true; }

  has(id: FigureId) { const { how } = FIGURES[id]; return !how || how.value(this.me) >= how.goal || !!this.me.figures[id]; }
  /** Met une figure sur sa direction. */
  equip(id: FigureId) { if (!this.has(id) || FIGURES[id].drunk) return; this.me.kit[FIGURES[id].slot] = id; this.dirty = true; this.onKit(); }
  /** Succès qui manquent pour une récompense, 0 si elle est gagnée. */
  missing(id: string) {
    const p = PRIZES.find(p => p.id === id)!; if (p === SERRE && SERRE_LIFTS.some(l => this.me.lifts[l])) return 0;
    return Math.max(0, needOf(p) - this.done);
  }
  get done() { return this.feats.filter(f => this.me.done[f.id]).length; }

  /** Toutes les secondes : succès et figures gagnés, puis enregistrement. */
  tick(dt: number) {
    if ((this.wait += dt) < 1) return;
    this.wait = 0; if (!this.dirty) return;
    this.check(true); this.save();
  }

  private check(tell: boolean) {
    const { me } = this;
    for (const f of this.feats) if (!me.done[f.id] && f.value(me) >= f.goal) { me.done[f.id] = Date.now(); if (tell && !this.hushed(f)) this.onNews({ title: f.title, sub: f.group === 'Remontées' ? `${f.note} prise pour la première fois` : f.group === 'Pistes' ? 'Piste ajoutée à ton palmarès' : f.note, kind: 'feat' }); }
    for (const id of FIGURE_IDS) if (!this.known.has(id) && this.has(id)) {
      this.known.add(id); if (!tell) continue;
      const then = nextOf(id).filter(n => !this.has(n)).map(n => FIGURES[n].name);
      this.equip(id); this.onNews({ title: FIGURES[id].name, sub: then.length ? `Nouvelle figure. Elle mène à : ${then.join(', ')}` : FIGURES[id].drunk ? 'Figure ivre réussie. Elle revient à chaque bière' : 'Nouvelle figure, prête à servir', kind: 'figure' });
    }
    const grade = gradeOf(this.done); if (tell && grade > this.grade) this.onNews({ title: '', sub: '', kind: 'grade' });
    this.grade = grade;
  }

  // ------------------------------------------------------------ skieurs
  /** Reprend nom, tenue et figures du skieur choisi. */
  private wear() {
    this.known.clear(); this.grade = 0; this.check(false); this.known = new Set(FIGURE_IDS.filter(id => this.has(id)));
    for (const slot of Object.keys(BASIC) as Slot[]) if (!this.has(this.me.kit[slot])) this.me.kit[slot] = BASIC[slot];
    store('om.name', this.me.name === 'Skieur' ? '' : this.me.name); store('om.look', this.me.look); this.alien = {};
  }

  save(now = false) {
    if (!this.dirty && !now) return;
    const { me, alien } = this, n = store('om.name'), l = store('om.look'), name = n === alien.name ? me.name : cleanName(n), look = l === alien.look ? me.look : cleanLook(l);
    // ouvrir le jeu ne rajeunit pas la sauvegarde : une plus récente, faite ailleurs, doit rester reconnaissable
    if (this.dirty || name !== me.name || look !== me.look) me.seen = Date.now();
    this.dirty = false; me.name = name; me.look = look; this.heed();
    store(KEY, this.last = JSON.stringify({ now: me.id, all: this.all }));
  }
  /** Un autre onglet a enregistré entre-temps : on réunit au lieu d'écraser. */
  private heed() {
    const line = store(KEY); if (!line || line === this.last) return;
    let all: unknown; try { all = JSON.parse(line).all; } catch { return; }
    if (Array.isArray(all)) for (const v of all.slice(0, 60)) { const s = cleanSave(v); if (!s || this.gone.has(s.id)) continue; const mine = this.all.find(p => p.id === s.id); if (mine) this.gather(s, mine); else this.all.push(s); }
  }
  /** Ajoute sur place les progrès d'une autre version du même skieur, sans toucher à la partie en cours. */
  gather(s: Save, mine = this.me) {
    const one = merge(mine, s), { on, from } = mine.story;
    for (const k of ['stats', 'figures', 'lifts', 'runs', 'done'] as const) Object.assign(mine[k], one[k]);
    Object.assign(mine.story, one.story, { on, from }); mine.bestName = one.bestName; mine.born = one.born; mine.code ||= s.code;
    if (mine === this.me) this.check(false);
    for (const id of FIGURE_IDS) if (mine === this.me && this.has(id)) this.known.add(id);
  }

  find(name: string) { const s = slug(name); return this.all.find(p => slug(p.name) === s && s !== 'skieur'); }
  rename(name: string) { store('om.name', cleanName(name)); this.save(true); this.onSwap(); }
  swap(to: Save) { this.save(true); this.me = to; this.wear(); this.save(true); this.onSwap(); this.onKit(); }
  get full() { return this.all.length >= MAX; }
  create(name: string) { if (this.full) return; const s = fresh(name, ''); this.all.push(s); this.swap(s); }
  draft(name: string) { return fresh(name); }
  /** Skieur reçu d'un autre appareil. */
  adopt(s: Save) {
    this.save(true);
    this.gone.delete(s.id); const i = this.all.findIndex(p => p.id === s.id), one = i < 0 ? s : { ...merge(this.all[i], s), code: s.code || this.all[i].code };
    if (i < 0) this.all.push(one); else this.all[i] = one;
    // le skieur sans nom ni progrès qui attendait ici ne sert plus
    for (let k = this.all.length; k--;) { const p = this.all[k]; if (p !== one && p.name === 'Skieur' && !begun(p)) { this.gone.add(p.id); this.all.splice(k, 1); } }
    this.me = one; this.wear(); this.save(true); this.onSwap(); this.onKit();
  }
  remove(s: Save) {
    if (this.all.length < 2) return;
    this.gone.add(s.id); this.all.splice(this.all.indexOf(s), 1); if (s === this.me) { this.me = this.all[0]; this.wear(); this.onSwap(); this.onKit(); } this.save(true);
  }

  // ------------------------------------------------------------ regard des autres
  get card(): Card { const { me } = this; return { stats: me.stats, bestName: me.bestName, lifts: Object.keys(me.lifts).length, runs: Object.keys(me.runs).length, done: this.done, figures: FIGURE_IDS.filter(id => this.has(id)).length }; }
}

/** Fiche en quelques nombres pour le réseau. */
export const packCard = (c: Card) => ({ n: STAT_KEYS.map(k => Math.round(c.stats[k] * 10) / 10), b: c.bestName, l: c.lifts, r: c.runs, d: c.done, f: c.figures });
export function readCard(m: Record<string, unknown>): Card {
  const n = Array.isArray(m.n) ? m.n : [];
  return { stats: Object.fromEntries(STAT_KEYS.map((k, i) => [k, num(n[i])])) as Stats, bestName: text(m.b, 80), lifts: num(m.l, 99), runs: num(m.r, 999), done: num(m.d, 999), figures: num(m.f, 99) };
}
