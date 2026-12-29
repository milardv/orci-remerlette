import qrcode from 'qrcode-generator';
import { FIGURES, FIGURE_IDS, LEVELS, levelOf, SPIN_SLOTS, STYLE_SLOTS, type FigureId, type Slot } from '../player/figures';
import { GRADES, GROUPS, gradeOf, type Feat } from '../player/feats';
import { seal, unseal, type Card, type Career, type News, type Save, type Stats } from '../player/career';
import { cleanName } from '../net/party';
import * as cloud from '../net/cloud';
import { account, badge, connect, mine, orphan } from './account';
import { PRIZES, gradeName, needOf, type Prize } from '../player/prizes';
import { crest, hueOf, medal } from './medals';
import { climb, figureMap, freshSince, legend, POSES, ROTATIONS } from './tree';
import { TOUCH } from './touch';
import { lessonOf, type Phase } from '../player/lessons';
import { keyLabel, settings, type Action } from '../settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const fmt = (n: number, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const lasting = (s: number) => s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}`;
const metres = (m: number) => m < 1000 ? `${fmt(Math.round(m))} m` : `${fmt(m / 1000, 1)} km`;
const since = (t: number) => { const d = Math.floor((Date.now() - t) / 86400000); return d < 1 ? 'aujourd\'hui' : d < 2 ? 'hier' : `il y a ${d} jours`; };

/** Lignes du tableau ; `less` : le plus petit gagne, rien : pas de vainqueur. */
const ROWS: [string, (c: Card) => number, (n: number, c: Card) => string, 'top' | ''][] = [
  ['Succès', c => c.done, n => fmt(n), 'top'],
  ['Vitesse max', c => c.stats.speed, n => `${fmt(n)} km/h`, 'top'],
  ['Meilleur saut', c => c.stats.best, (n, c) => n ? `${fmt(n)} pts|${c.bestName}` : '–', 'top'],
  ['Points de figures', c => c.stats.points, n => fmt(n), 'top'],
  ['Figures réussies', c => c.stats.tricks, n => fmt(n), 'top'],
  ['Plus long vol', c => c.stats.air, n => `${fmt(n, 1)} s`, 'top'],
  ['Plus haut saut', c => c.stats.height, n => `${fmt(n, 1)} m`, 'top'],
  ['Plus long saut', c => c.stats.far, n => `${fmt(n, 1)} m`, 'top'],
  ['Distance skiée', c => c.stats.distance, n => metres(n), 'top'],
  ['Dénivelé descendu', c => c.stats.drop, n => `${fmt(Math.round(n))} m`, 'top'],
  ['Temps sur les skis', c => c.stats.time, n => lasting(n), 'top'],
  ['Pistes skiées', c => c.runs, n => fmt(n), 'top'],
  ['Remontées prises', c => c.stats.rides, n => fmt(n), 'top'],
  ['Courses gagnées', c => c.stats.wins, (n, c) => `${fmt(n)} / ${fmt(c.stats.races)}`, 'top'],
  ['Chutes', c => c.stats.falls, n => fmt(n), ''],
  ['Chute la plus rapide', c => c.stats.tumble, n => n ? `${fmt(n)} km/h` : '–', ''],
  ['Réceptions ratées', c => c.stats.botched, n => fmt(n), ''],
  ['Sapins heurtés', c => c.stats.trees, n => fmt(n), ''],
  ['Skieurs percutés', c => c.stats.crashes, n => fmt(n), ''],
  ['Bières finies', c => c.stats.beers, n => fmt(n), ''],
];
const PLACES: Record<Slot, [string, string]> = {
  front: ['Vers le haut', 'rotation'], flip: ['Vers le bas', 'rotation'], spin: ['Sur les côtés', 'rotation'], cork: ['En diagonale', 'rotation'],
  superman: ['Appui, puis vers le haut', 'pose'], eagle: ['Appui, puis vers le bas', 'pose'], daffy: ['Appui, puis sur les côtés', 'pose'], grab: ['Appui tenu', 'pose'],
};
/** Familles à collectionner : un tampon par remontée, par piste. */
const STAMPS = ['Remontées', 'Pistes'];
/** Dernière visite de la page des succès : ceux gagnés depuis sont mis en avant. */
const store = (v?: string) => { try { if (v === undefined) return localStorage.getItem('om.vus') ?? ''; localStorage.setItem('om.vus', v); } catch { /* stockage refusé */ } return ''; };
/** Geste d'une direction : flèche, avec un point quand il faut appuyer d'abord. */
const way = (slot: Slot) => {
  const turn: Partial<Record<Slot, number[]>> = { front: [0], superman: [0], flip: [180], eagle: [180], spin: [-90, 90], daffy: [-90, 90], cork: [45] };
  const press = STYLE_SLOTS.includes(slot as typeof STYLE_SLOTS[number]);
  return `<svg viewBox="0 0 40 40" aria-hidden="true">${press ? '<circle cx="20" cy="20" r="4.5" fill="currentColor"/>' : ''}${(turn[slot] ?? []).map(a => `<path d="M20 ${press ? 12 : 26}V5M14 11l6-6 6 6" transform="rotate(${a} 20 20)"/>`).join('')}</svg>`;
};
const ARROWS: Record<Slot, Action[]> = { front: ['forward'], flip: ['brake'], spin: ['left'], cork: ['forward', 'right'], superman: ['forward'], eagle: ['brake'], daffy: ['right'], grab: [] };
const SWIPE: Record<Slot, string> = { front: '↑', flip: '↓', spin: '←', cork: '↗', superman: '↑', eagle: '↓', daffy: '→', grab: '' };
const cap = (a: Action) => keyLabel(settings.bindings[a][0]);
const NAMED: Record<string, Action> = { up: 'forward', down: 'brake' };
/** Texte où `{jump}`, `{up}`… deviennent des touches. */
const rich = (text: string) => text.split(/\{(\w+)\}/).map((part, i) => i % 2 ? el('span', 'cap', cap(NAMED[part] ?? part as Action)) : document.createTextNode(part));
type Tab = 'story' | 'laps' | 'ranks' | 'prizes' | 'stats' | 'feats' | 'figures' | 'heroes';
const TABS: [Tab, string][] = [['story', 'Histoire'], ['laps', 'Chronos'], ['ranks', 'Classements'], ['prizes', 'À débloquer'], ['feats', 'Succès'], ['stats', 'Stats'], ['figures', 'Figures'], ['heroes', 'Persos']];
export interface Rival { name: string; color: string; card: Card | null; }

/** Écran des progrès : chiffres comparés aux potes, succès, figures à choisir, persos gardés. */
export class CareerBoard {
  onClose: () => void = () => { };
  onClick: () => void = () => { };
  rivals: () => Rival[] = () => [];
  /** Couleur d'une piste, vide si inconnue. */
  tint: (run: string) => string = () => '';
  /** Image d'une récompense. */
  picture: (p: Prize, img: HTMLImageElement) => void = () => { };
  /** Photo du skieur en pleine figure. */
  snap: (id: FigureId, img: HTMLImageElement) => void = () => { };
  /** Porter la tenue, partir à la station, changer la neige. */
  onPrize: (p: Prize) => void = () => { };
  using: (p: Prize) => boolean = () => false;
  /** Page du mode histoire. */
  tale: () => HTMLElement[] = () => [];
  /** Page des contre-la-montre. */
  laps: () => HTMLElement[] = () => [];
  /** Classements entre tous les joueurs. */
  ranks: () => HTMLElement[] = () => [];
  /** Joue la figure dans la fiche. */
  demo: (id: FigureId, canvas: HTMLCanvasElement) => void = () => { };
  private shownFigure: FigureId = 'flip'; private sheet: HTMLElement | null = null;
  private seen = Number(store()) || Date.now();
  private tab: Tab = 'story'; private picked: Prize | null = null; private places: Partial<Record<Tab, number>> = {}; private queue: News[] = []; private busy = false; private note = '';

  constructor(private career: Career) {
    for (const [id, label] of TABS) {
      const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; b.dataset.tab = id;
      b.onclick = () => { this.onClick(); this.show(id); }; $('career-tabs').append(b);
    }
    $('career-account').onclick = () => { this.onClick(); this.show('heroes'); };
    $('career-close').onclick = () => { this.onClick(); this.onClose(); };
  }

  /** Le compte a répondu : on le dit partout où il est affiché. */
  linked() {
    const { me } = this.career; badge($('me'), me, true); badge($('career-account'), me);
    const card = document.querySelector<HTMLElement>('.account-card'); if (card) this.mine(card);
  }
  private mine(box = el('div', 'account-card')) {
    const { me } = this.career, a = account(me), on = a.tone === 'ok', head = el('small', '', on ? 'Tu es connecté à ton compte' : a.tone === 'wait' ? 'Ton compte' : a.tone === 'warn' ? a.sub.startsWith('Non') ? 'Tu n\'es pas connecté' : 'Tu joues hors ligne' : 'Tu joues sans compte en ligne'), who = el('b', '', me.name === 'Skieur' ? 'Perso sans nom' : me.name);
    box.dataset.tone = a.tone; box.replaceChildren(head, who, el('p', '', on ? `${a.sub.split(', ')[1].replace(/^s/, 'S')}. Ton nom et ton code secret ont été vérifiés.` : a.tone === 'local' ? me.name === 'Skieur' ? 'Donne-lui un nom puis un code secret : tu retrouveras tes progrès sur tous tes appareils.' : 'Choisis un code secret plus bas : tu retrouveras tes progrès sur tous tes appareils.' : a.tone === 'warn' && a.sub.startsWith('Non') ? 'Ce nom est pris en ligne avec un autre code. Reprends-le avec le bon code, ou change de nom. Tes progrès restent sur cet appareil.' : `${a.sub}.`)); return box;
  }

  /** Ouvre la fiche d'une figure. */
  lesson(id: FigureId) { this.shownFigure = id; this.open('figures'); }
  open(tab: Tab = this.tab) { this.note = ''; this.picked = null; this.places = {}; this.show(tab); }
  /** Nouveaux chiffres d'un pote pendant qu'on regarde. */
  refresh() { if (this.tab === 'stats' && !$('career').classList.contains('hidden')) this.show('stats'); }

  private show(tab: Tab) {
    const body = $('career-body'), { career } = this, n = career.done, i = gradeOf(n), next = GRADES[i + 1];
    this.places[this.tab] = body.scrollTop; this.tab = tab;
    document.querySelectorAll<HTMLElement>('#career-tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); });
    $('career-name').textContent = career.me.name; $('career-grade').textContent = GRADES[i][1]; $('career-crest').innerHTML = crest(i, true);
    const left = next ? next[0] - n : 0;
    const gift = PRIZES.find(p => p.grade === i + 1);
    $('career-next').textContent = next ? `Encore ${left} succès pour ${next[1]}` : 'Tu es au sommet'; if (gift) $('career-next').append(el('em', '', `À gagner : ${gift.name}`));
    badge($('career-account'), career.me); $('career-fill').style.width = `${next ? (n - GRADES[i][0]) / (next[0] - GRADES[i][0]) * 100 : 100}%`;
    $('career-ladder').replaceChildren(...GRADES.map(([need, name], k) => {
      const li = el('li', k === i ? 'now' : k < i ? 'past' : ''); li.innerHTML = crest(k, k <= i); li.append(el('b', '', name), el('small', '', k <= i ? '' : `${need}`)); return li;
    }).reverse());
    body.className = `career-body in-${tab}`;
    body.replaceChildren(...{ story: () => this.tale(), laps: () => this.laps(), ranks: () => this.ranks(), prizes: () => this.prizes(), stats: () => this.stats(), feats: () => this.list(), figures: () => this.figures(), heroes: () => this.heroes() }[tab]());
    body.scrollTop = this.places[tab] ?? 0;
  }

  // ------------------------------------------------------------ chiffres
  private stats() {
    const rivals = this.rivals(), cards = [{ name: 'Toi', color: '#ff7a2e', card: this.career.card as Card | null }, ...rivals];
    const tile = ([label, value, show, rule]: typeof ROWS[number], big: boolean) => {
      const box = el('div', big ? 'stat big' : 'stat'), mine = value(this.career.card), [text, note] = show(mine, this.career.card).split('|'), at = text.search(/ (?=[^\d ])/), all = cards.map(c => c.card ? value(c.card) : 0), top = Math.max(...all);
      const figure = el('strong', '', at < 0 ? text : text.slice(0, at)); if (at >= 0) figure.append(el('u', '', text.slice(at + 1)));
      box.append(el('small', '', label), figure); if (note) box.append(el('em', '', note));
      if (rivals.length) {
        const duel = el('ul');
        cards.map((c, i) => ({ c, v: all[i] })).sort((a, b) => b.v - a.v).forEach(({ c, v }) => {
          const li = el('li', rule && v > 0 && v === top ? 'best' : ''), bar = el('i'), fill = el('u'); fill.style.width = `${top ? v / top * 100 : 0}%`; li.style.setProperty('--c', c.color); bar.append(fill);
          li.append(el('b', '', c.name), bar, el('span', '', c.card ? show(v, c.card).split('|')[0] : '…')); duel.append(li);
        });
        box.append(duel);
      }
      return box;
    };
    const grid = (rows: typeof ROWS, big: boolean) => { const g = el('div', big ? 'stats big' : 'stats'); g.append(...rows.map(r => tile(r, big))); return g; };
    return [grid(ROWS.slice(0, 4), true), grid(ROWS.slice(4), false), ...(rivals.length ? [] : [el('p', 'hint', 'Skie avec des potes pour comparer vos chiffres ici.')])];
  }

  // ------------------------------------------------------------ récompenses
  /** La récompense choisie en grand, la montée qui y mène, puis l'arbre des figures. */
  private prizes() {
    const { career } = this, next = PRIZES.find(p => career.missing(p.id)), picked = this.picked ?? next ?? PRIZES[PRIZES.length - 1];
    const fresh = freshSince(career.me.id, [...PRIZES.filter(p => !career.missing(p.id)).map(p => p.id), ...FIGURE_IDS.filter(id => career.has(id))]);
    const road = el('section', 'road'), tricks = el('section', 'plans'), head = el('h3', '', 'Les figures'), maps = el('div', 'plan-row'), open = (id: FigureId) => { this.onClick(); this.shownFigure = id; this.show('figures'); };
    road.append(this.prize(picked, picked === next), climb(career, picked, fresh, this.picture, p => { this.onClick(); this.picked = p; this.show('prizes'); if (TOUCH) $('career-body').scrollTo({ top: 0, behavior: 'smooth' }); }));
    head.append(el('span', '', `${FIGURE_IDS.filter(id => career.has(id)).length} / ${FIGURE_IDS.length}`), legend());
    maps.append(...[ROTATIONS, POSES].map(([title, slots, sources]) => figureMap(title, career, slots, sources, fresh, this.snap, open))); tricks.append(head, maps);
    return [road, tricks];
  }

  /** Une récompense : ce qui manque et comment l'obtenir, ou le bouton pour s'en servir. */
  private prize(p: Prize, next: boolean) {
    const { career } = this, { me, done } = career, left = career.missing(p.id), box = el('div', 'next-prize'), text = el('div'), img = el('img') as HTMLImageElement; img.alt = ''; this.picture(p, img);
    text.append(el('small', '', left ? next ? 'Prochaine récompense' : `Au grade ${gradeName(p)}` : 'Récompense gagnée'), el('h3', '', p.name), el('p', '', p.note));
    if (left) {
      const from = next ? GRADES[p.grade - 1][0] : 0, bar = el('i'), fill = el('u'), how = el('ul'); fill.style.width = `${(done - from) / (needOf(p) - from) * 100}%`; bar.append(fill);
      text.append(bar, el('strong', '', `${done} / ${needOf(p)} succès, encore ${left}`));
      for (const f of this.nearest()) { const li = el('li'); li.innerHTML = medal(f, Math.min(1, f.value(me) / f.goal), false); const words = el('div'); words.append(el('b', '', f.title), el('small', '', f.note)); li.append(words); how.append(li); }
      text.append(el('h4', '', 'Les succès les plus proches'), how);
    } else {
      const on = this.using(p), go = el('button', on ? 'on' : '', p.kind === 'place' ? 'Y aller' : p.kind === 'snow' ? on ? 'Remettre la neige' : 'Activer' : on ? 'Portée' : 'Porter') as HTMLButtonElement; go.type = 'button';
      go.onclick = () => { this.onClick(); this.onPrize(p); if (p.kind !== 'place') this.show('prizes'); }; text.append(go);
    }
    box.append(img, text); return box;
  }

  /** Les trois succès les plus proches, chacun dans sa famille. */
  private nearest() {
    const { career } = this, { me } = career, part = (f: Feat) => Math.min(1, f.value(me) / f.goal), near: Feat[] = [];
    for (const f of career.feats.filter(f => !me.done[f.id] && !STAMPS.includes(f.group)).sort((a, b) => part(b) - part(a))) if (near.length < 3 && !near.some(n => n.group === f.group)) near.push(f);
    return near;
  }

  // ------------------------------------------------------------ succès
  private list() {
    const { career } = this, { me } = career, part = (f: Feat) => Math.min(1, f.value(me) / f.goal), fresh = this.seen; this.seen = Date.now(); store(String(this.seen));
    const left = (f: Feat) => {
      const now = Math.min(f.goal, f.value(me));
      return f.unit === 'm' && f.goal >= 2000 ? `${metres(now)} / ${metres(f.goal)}` : f.unit === 's' && f.goal > 60 ? `${lasting(now)} / ${lasting(f.goal)}` : `${fmt(now, f.goal % 1 ? 1 : 0)} / ${fmt(f.goal, f.goal % 1 ? 1 : 0)}${f.unit ? ` ${f.unit}` : ''}`;
    };
    const near = this.nearest();
    const goals = el('section', 'goals'); goals.append(el('h3', '', 'À ta portée'));
    const row = el('div', 'goal-row');
    for (const f of near) {
      const card = el('div', 'goal'), text = el('div'), bar = el('i'), fill = el('u'); card.style.setProperty('--c', hueOf(f.group)); card.innerHTML = medal(f, part(f), false);
      fill.style.width = `${part(f) * 100}%`; bar.append(fill); text.append(el('b', '', f.title), el('small', '', f.note), bar, el('em', '', f.goal > 1 ? left(f) : 'À faire une fois')); card.append(text); row.append(card);
    }
    goals.append(row);
    return [...(near.length ? [goals] : []), ...GROUPS.map(group => {
      const all = career.feats.filter(f => f.group === group), box = el('section', 'feats'), head = el('h3', '', group), stamps = STAMPS.includes(group), won = all.filter(f => me.done[f.id]).length;
      head.append(el('span', won === all.length ? 'full' : '', `${won} / ${all.length}`)); box.append(head);
      const grid = el('div', stamps ? 'stamps' : 'medals');
      // les succès à paliers se suivent sur une même ligne
      const flights = new Map<string, HTMLElement>(), before = new Map<string, Feat>();
      const rank = (f: Feat) => f.line ? all.findIndex(o => o.line === f.line) : all.length;
      for (const f of stamps ? all : [...all].sort((a, b) => rank(a) - rank(b) || (a.line ? a.goal - b.goal : 0))) {
        const got = !!me.done[f.id], item = el('div', got ? 'feat got' : 'feat'), hue = this.tint(f.title) && group === 'Pistes' ? this.tint(f.title) : hueOf(group); item.style.setProperty('--c', hue);
        if (got && me.done[f.id] > fresh) item.classList.add('new');
        if (stamps) { item.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/>${got ? '<path d="M7.5 12.500l3 3 6-6.500"/>' : ''}</svg>`; item.append(el('b', '', f.title)); if (group === 'Remontées') item.append(el('small', '', f.note)); }
        else { item.innerHTML = medal(f, part(f), got); item.append(el('b', '', f.title), el('small', '', f.note)); if (!got && f.goal > 1 && part(f) > 0) item.append(el('em', '', left(f))); }
        item.setAttribute('aria-label', `${f.title}, ${got ? 'gagné' : 'à gagner'}`);
        if (!f.line || all.filter(o => o.line === f.line).length < 2) { grid.append(item); continue; }
        const last = before.get(f.line); let flight = flights.get(f.line); before.set(f.line, f);
        if (!flight) { flight = el('div', 'flight'); flights.set(f.line, flight); grid.append(flight); }
        if (last) { const rope = el('i'), done = el('u'), from = last.goal < f.goal ? last.goal : 0; done.style.width = `${got ? 100 : me.done[last.id] ? Math.max(0, (f.value(me) - from) / (f.goal - from) * 100) : 0}%`; rope.append(done); item.prepend(rope); }
        flight.append(item);
      }
      box.append(grid); return box;
    })];
  }

  // ------------------------------------------------------------ figures
  private figures() {
    const { me } = this.career;
    const board = (title: string, slots: Slot[]) => {
      const box = el('section', 'kit'), cols = el('div', 'kit-cols'); box.append(el('h3', '', title));
      for (const slot of slots) {
        const col = el('div', 'kit-col'), head = el('h4'), set = el('div', 'move-set'); set.setAttribute('role', 'radiogroup'); set.setAttribute('aria-label', PLACES[slot][0]);
        head.innerHTML = way(slot); head.append(PLACES[slot][0]);
        for (const id of FIGURE_IDS.filter(f => FIGURES[f].slot === slot)) set.append(this.figure(id, me.kit[slot] === id));
        col.append(head, set); cols.append(col);
      }
      box.append(cols); return box;
    };
    const page = el('div', 'school'), cards = el('div', 'school-cards'); this.sheet = el('aside', 'lesson'); this.sheet.setAttribute('aria-live', 'polite');
    cards.append(board('Rotations', SPIN_SLOTS), board('Poses', STYLE_SLOTS)); page.append(this.sheet, cards); this.teach();
    return [page];
  }

  /** Fiche de la figure choisie : démonstration, touches et étapes. */
  private teach() {
    const id = this.shownFigure, f = FIGURES[id], { body, steps } = lessonOf(id, TOUCH), sheet = this.sheet!, open = this.career.has(id);
    const stage = el('div', 'lesson-stage'), canvas = el('canvas') as HTMLCanvasElement, keys = el('div', 'lesson-keys'), words = el('div', 'lesson-words'), list = el('ol'), level = levelOf(id), pips = el('span', 'pips', LEVELS[level]);
    canvas.width = 560; canvas.height = 400; canvas.setAttribute('role', 'img'); canvas.setAttribute('aria-label', `Démonstration : ${f.name}`);
    const jump = el('span', 'cap jump', TOUCH ? 'Saut' : cap('jump')); jump.append(el('i')); keys.append(jump, ...(TOUCH ? [el('span', 'cap way', `Pouce ${SWIPE[f.slot]}`.trim())] : ARROWS[f.slot].map(a => el('span', 'cap way', cap(a)))));
    keys.classList.toggle('pose', STYLE_SLOTS.includes(f.slot as typeof STYLE_SLOTS[number]));
    stage.append(canvas, keys);
    pips.style.setProperty('--n', `${level + 1}`); pips.prepend(el('s'));
    for (const s of steps) { const li = el('li'), p = el('p'); li.dataset.phase = s.phase; p.append(...rich(s.text)); li.append(el('b', '', s.title), p); list.append(li); }
    const head = el('div', 'lesson-head'); head.append(el('h3', '', f.name), pips, el('span', 'worth', `${fmt(f.points)} pts`));
    words.append(head);
    if (!open) words.append(el('p', 'lesson-lock', `À débloquer : ${f.how!.text.charAt(0).toLowerCase()}${f.how!.text.slice(1)} (${Math.min(f.how!.goal, Math.floor(f.how!.value(this.career.me)))} / ${f.how!.goal})`));
    words.append(el('p', 'lesson-body', body), list);
    const tip = el('p', 'lesson-tip'); tip.append(...rich(TOUCH ? 'Deux figures dans le même saut doublent les points, trois les triplent.' : `Touche directe${f.drunk ? ', ivre seulement' : ''} : {${f.slot}}${STYLE_SLOTS.includes(f.slot as typeof STYLE_SLOTS[number]) ? ', à tenir en l\'air' : ', en l\'air'}. Deux figures dans le même saut doublent les points, trois les triplent.`)); words.append(tip);
    sheet.replaceChildren(stage, words);
    // la fiche entre dans la page juste après : on dessine alors à ses vraies dimensions
    queueMicrotask(() => { const k = Math.min(2, devicePixelRatio); if (canvas.clientWidth) { canvas.width = canvas.clientWidth * k; canvas.height = canvas.clientHeight * k; } });
    this.demo(id, canvas);
  }
  /** Étape en cours de la démonstration, et remplissage de la touche de saut. */
  beat(phase: Phase, charge: number) {
    const sheet = this.sheet; if (!sheet) return;
    if (sheet.dataset.phase !== phase) { sheet.dataset.phase = phase; sheet.querySelectorAll<HTMLElement>('li').forEach(li => li.classList.toggle('on', li.dataset.phase === phase)); }
    sheet.querySelector<HTMLElement>('.cap.jump i')!.style.transform = `scaleX(${charge.toFixed(2)})`;
  }

  private figure(id: FigureId, on: boolean) {
    const f = FIGURES[id], open = this.career.has(id), n = this.career.me.figures[id] ?? 0, b = el('button', open ? 'move' : 'move locked') as HTMLButtonElement; b.type = 'button';
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(on)); b.classList.toggle('shown', this.shownFigure === id);
    const level = levelOf(id), pips = el('span', 'pips', LEVELS[level]); pips.style.setProperty('--n', `${level + 1}`); pips.prepend(el('s'));
    b.append(el('b', '', f.name), pips, el('small', '', open ? f.note : f.how!.text));
    if (open) b.append(el('em', '', `${fmt(f.points)} pts${n ? ` · réussie ${n} fois` : ''}`));
    else { const now = Math.min(f.how!.goal, Math.floor(f.how!.value(this.career.me))), bar = el('i'), fill = el('u'); fill.style.width = `${now / f.how!.goal * 100}%`; bar.append(fill); b.append(bar, el('em', '', `${now} / ${f.how!.goal} · ${fmt(f.points)} pts à la clé`)); }
    b.onclick = () => {
      this.onClick(); this.shownFigure = id; if (open) this.career.equip(id); this.show('figures');
      // fiche au-dessus des cartes sur petit écran : on y remonte
      if (this.sheet && getComputedStyle(this.sheet).position !== 'sticky') this.sheet.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    return b;
  }

  // ------------------------------------------------------------ persos
  private heroes() {
    const { career } = this, list = el('div', 'heroes'); career.save(true);
    for (const s of [...career.all].sort((a, b) => Number(b === career.me) - Number(a === career.me) || b.seen - a.seen)) list.append(this.hero(s));
    const say = el('p', 'career-note', this.note); say.setAttribute('role', 'status');

    const find = el('form', 'career-form') as HTMLFormElement, name = el('input') as HTMLInputElement, code = el('input') as HTMLInputElement, go = el('button', 'go', 'Reprendre') as HTMLButtonElement, add = el('button', 'link', 'Créer un nouveau perso') as HTMLButtonElement;
    name.maxLength = 16; name.placeholder = 'Nom du perso'; name.setAttribute('aria-label', 'Nom du perso'); code.maxLength = 24; code.placeholder = 'Code secret'; code.setAttribute('aria-label', 'Code secret'); code.autocomplete = name.autocomplete = 'off'; code.autocapitalize = 'none'; name.spellcheck = code.spellcheck = false;
    for (const i of [name, code]) i.onkeydown = e => e.stopPropagation();
    add.type = 'button'; go.type = 'submit'; find.append(name); if (cloud.ready) find.append(code); find.append(go, add);
    find.onsubmit = async e => {
      e.preventDefault(); const wanted = cleanName(name.value), here = name.value.trim() ? career.find(wanted) : undefined;
      if (!name.value.trim()) { this.tell('Écris le nom du perso à reprendre.'); return; }
      if (here && !code.value) { career.swap(here); this.tell(`${here.name} est de retour.`); return; }
      if (!cloud.ready) { this.tell(`Aucun perso nommé « ${wanted} » dans ce navigateur. S'il est sur un autre appareil, ouvre ici son lien de sauvegarde.`); return; }
      if (!code.value) { this.tell('Ce perso n\'est pas dans ce navigateur : ajoute son code secret pour le chercher en ligne.'); return; }
      const lone = orphan(career, wanted);
      go.disabled = true; const r = await connect(career, wanted, code.value, lone && mine(lone, wanted) ? lone : null); go.disabled = false;
      this.tell(r.error || r.text!);
    };
    add.onclick = () => {
      this.onClick(); const n = cleanName(name.value);
      if (career.full) this.tell('Il y a déjà 12 persos ici : supprimes-en un d\'abord.');
      else if (!name.value.trim()) this.tell('Écris d\'abord le nom du nouveau perso.');
      else if (career.find(n)) this.tell(`Il y a déjà un perso nommé ${n} ici.`);
      else { career.create(n); this.tell(`${n} commence sa carrière. Habille-le dans « Mon skieur ».`); }
    };
    const named: HTMLElement[] = [];
    if (career.me.name === 'Skieur') {
      const form = el('form', 'career-form') as HTMLFormElement, field = el('input') as HTMLInputElement, ok = el('button', 'go', 'Enregistrer') as HTMLButtonElement; ok.type = 'submit';
      field.maxLength = 16; field.placeholder = 'Nom de ton perso'; field.setAttribute('aria-label', 'Nom de ton perso'); field.autocomplete = 'off'; field.onkeydown = e => e.stopPropagation(); form.append(field, ok);
      form.onsubmit = e => {
        e.preventDefault(); const n = cleanName(field.value);
        if (!field.value.trim() || n === 'Skieur') return;
        if (career.find(n)) this.tell(`Il y a déjà un perso nommé ${n} ici : reprends-le ou choisis un autre nom.`); else { career.rename(n); this.tell(`${n} est enregistré.`); }
      };
      named.push(el('h3', '', 'Donne un nom à ton perso'), form);
    }
    const left = el('div', 'half'), right = el('div', 'half');
    left.append(this.mine(), say, el('h3', '', career.all.length > 1 ? 'Persos sur cet appareil' : 'Perso sur cet appareil'), list, el('p', 'hint', 'Tout s\'enregistre au fur et à mesure dans ce navigateur.')); right.append(...named, el('h3', '', 'Reprendre ou créer un perso'), find, el('h3', '', `Emporter ${career.me.name} ailleurs`), ...this.carry());
    return [left, right];
  }
  private tell(text: string) { this.note = text; this.show('heroes'); $('career-body').scrollTop = 0; }

  private hero(s: Save) {
    const { career } = this, now = s === career.me, row = el('div', now ? 'hero now' : 'hero'), n = career.feats.filter(f => s.done[f.id]).length;
    row.append(el('b', '', s.name), el('small', '', `${GRADES[gradeOf(n)][1]}, ${n} succès, ${metres(s.stats.distance)} · ${now ? 'en piste' : `vu ${since(s.seen)}`}`));
    if (now) return row;
    const go = el('button', '', 'Jouer avec') as HTMLButtonElement, drop = el('button', 'link', 'Supprimer') as HTMLButtonElement; go.type = drop.type = 'button';
    go.onclick = () => { this.onClick(); career.swap(s); this.tell(`${s.name} est sur les pistes.`); };
    // second appui pour confirmer
    drop.onclick = () => { if (drop.dataset.sure) { career.remove(s); this.tell(`${s.name} est supprimé.`); } else { drop.dataset.sure = '1'; drop.textContent = 'Vraiment supprimer ?'; setTimeout(() => { delete drop.dataset.sure; drop.textContent = 'Supprimer'; }, 4000); } };
    row.append(go, drop); return row;
  }

  /** Lien qui contient toute la sauvegarde, et compte en ligne s'il est disponible. */
  private carry() {
    const { career } = this, out: HTMLElement[] = [];
    if (cloud.ready) {
      const form = el('form', 'career-form') as HTMLFormElement, code = el('input') as HTMLInputElement, go = el('button', 'go', career.me.code ? 'Changer le code' : 'Enregistrer en ligne') as HTMLButtonElement;
      code.maxLength = 24; code.minLength = 4; code.placeholder = 'Code secret, 4 caractères ou plus'; code.setAttribute('aria-label', 'Code secret'); code.autocomplete = 'off'; code.onkeydown = e => e.stopPropagation(); go.type = 'submit'; form.append(code, go);
      form.onsubmit = async e => {
        e.preventDefault(); const next = code.value.trim();
        if (career.me.name === 'Skieur') { this.tell('Donne d\'abord un nom à ton perso dans « Mon skieur ».'); return; }
        if (next.length < 4) { this.tell('Le code doit avoir au moins 4 caractères.'); return; }
        go.disabled = true; career.save(true); const r = await cloud.keep(career.me, next); go.disabled = false;
        if (r) this.tell(r); else { career.me.code = next; career.save(true); this.tell(`${career.me.name} est enregistré en ligne. Son nom et ce code suffisent pour le reprendre partout.`); }
      };
      out.push(el('p', 'hint', career.me.code ? 'Enregistré en ligne, mis à jour tout seul. Sur un autre appareil, reprends-le avec son nom et son code.' : 'Choisis un code : le nom et ce code suffiront pour le reprendre sur n\'importe quel appareil.'), form);
    }
    const box = el('div', 'carry'), qr = el('canvas') as HTMLCanvasElement, side = el('div'), copy = el('button', '', 'Copier le lien') as HTMLButtonElement, send = el('button', '', 'Partager') as HTMLButtonElement; copy.type = send.type = 'button';
    side.append(el('p', '', 'Ouvre ce lien sur l\'autre appareil : ton perso y arrive avec tous ses progrès. Il contient ce que tu as gagné jusqu\'ici, refais-en un plus tard pour la suite.'), copy); if ('share' in navigator) side.append(send);
    box.append(qr, side); out.push(box);
    void seal(career.me).then(line => {
      const link = `${location.origin}${location.pathname}#perso=${line}`;
      copy.onclick = async () => { this.onClick(); try { await navigator.clipboard.writeText(link); copy.textContent = 'Copié'; } catch { copy.textContent = 'Copie refusée'; } setTimeout(() => { copy.textContent = 'Copier le lien'; }, 1800); };
      send.onclick = () => { navigator.share({ title: `${career.me.name} à Orcières`, url: link }).catch(() => { }); };
      try {
        const q = qrcode(0, 'L'); q.addData(link); q.make(); const k = q.getModuleCount(); if (k > 101) throw 0; const px = Math.max(3, Math.floor(620 / (k + 8))), g = qr.getContext('2d')!; qr.width = qr.height = (k + 8) * px;
        g.fillStyle = '#fff'; g.fillRect(0, 0, qr.width, qr.height); g.fillStyle = '#0c1520'; for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * px, (y + 4) * px, px, px);
      } catch { qr.remove(); }
    });
    return out;
  }

  /** Perso reçu par un lien. */
  async receive(hash: string) {
    if (!/^#perso=/.test(hash)) return false;
    const s = await unseal(hash); history.replaceState(null, '', location.pathname + location.search);
    if (s) this.career.adopt(s); this.note = s ? `${s.name} est arrivé avec ses progrès.` : 'Ce lien de sauvegarde est incomplet : copie-le à nouveau en entier.';
    this.show('heroes'); return true;
  }

  // ------------------------------------------------------------ annonces
  /** Annonce un succès, l'une après l'autre ; une rafale est résumée. */
  announce(n: News) { this.queue.push(n); if (!this.busy) this.next(); }
  private next() {
    // rien par-dessus un ralenti
    if ($('hud').classList.contains('staged') || $('won').classList.contains('show') || this.hold()) { this.busy = true; setTimeout(() => this.next(), 500); return; }
    const box = $('feat'), all = this.queue.filter(n => n.kind === 'feat'); let n: News | undefined;
    if (all.length > 3) { this.queue = this.queue.filter(q => q.kind !== 'feat'); n = { title: `${all.length} succès`, sub: all.map(a => a.title).slice(0, 3).join(', ') + '…', kind: 'feat' }; } else n = this.queue.shift();
    this.busy = !!n; if (!n) return;
    if (n.kind === 'grade') { const i = gradeOf(this.career.done); n = { ...n, title: GRADES[i][1], sub: `Tu gagnes : ${PRIZES.find(p => p.grade === i)?.name ?? 'le respect'}` }; }
    box.dataset.kind = n.kind; const won = n.kind === 'feat' ? this.career.feats.find(f => f.title === n!.title) : undefined; box.innerHTML = won ? medal(won, 1, true) : n.kind === 'grade' ? crest(gradeOf(this.career.done), true) : '';
    const words = el('div'); words.append(el('b', '', n.title), el('small', '', n.sub)); box.append(words); box.classList.add('show'); this.onShow(n);
    setTimeout(() => { box.classList.remove('show'); setTimeout(() => this.next(), 350); }, n.kind === 'feat' ? 2800 : 3600);
  }
  /** Un chrono en cours : les succès attendent l'arrivée. */
  hold: () => boolean = () => false;
  onShow: (n: News) => void = () => { };
}
export type { Stats };
