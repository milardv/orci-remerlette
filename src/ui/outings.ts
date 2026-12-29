import type { Outing, OutingId, Result } from '../player/outings/outing';
import { keyLabel, settings } from '../settings';
import { put } from './dom';
import { TOUCH } from './touch';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const star = (on: boolean) => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z"/></svg>`;

export interface Card { id: OutingId; name: string; place: string; line: string; when: string; options?: string[]; tag: string; how: [string, string][]; pads?: [string, string]; }
/** Les activités de la station, dans l'ordre de la journée. */
export const OUTINGS: Card[] = [
  { id: 'patrol', name: 'Pisteur d\'un jour', place: 'Sommet du Drouvet', line: 'Ouvre Les Bouquetins avant les premiers clients : jalons, filet, panneau.', when: '8 h 15', tag: 'Ouvre une piste avant 9 h', how: [['Travailler', 'E']] },
  { id: 'zip', name: 'Roll\'Air Câble', place: 'Du Drouvet au lac Long', line: 'La tyrolienne, tête la première, 1,8 km de câble à plus de 120 km/h.', when: '', tag: 'Tyrolienne à 120 km/h', how: [['Bras serrés', '↑'], ['Bras en croix', '↓'], ['Se stabiliser', '← →']], pads: ['Serré', 'En croix'] },
  { id: 'tubes', name: 'Bouées du Winterparc', place: 'Plateau de Rocherousse', line: 'Virages relevés et bosses, seul ou accroché aux potes.', when: '', options: ['Seul', 'À 4', 'À 8'], tag: 'Seul ou en convoi', how: [['Se pencher', '← →'], ['Prendre de l\'élan', '↑'], ['Freiner', '↓']], pads: ['Élan', 'Frein'] },
  { id: 'dogs', name: 'Chiens de traîneau', place: 'Plateau de Rocherousse', line: 'Huit huskies devant, toi debout sur les patins.', when: '', tag: 'Mène huit huskies', how: [['Encourager, pousser', '↑'], ['Frein à griffes', '↓'], ['Se pencher', '← →']], pads: ['Allez !', 'Frein'] },
  { id: 'groomer', name: 'Dameuse', place: 'Front de neige des Drapeaux', line: 'Dix tonnes, une lame, une fraise : refais le velours du front de neige.', when: '17 h 30', tag: 'Refais le velours', how: [['Avancer, reculer', '↑ ↓'], ['Tourner', '← →']], pads: ['Avance', 'Recule'] },
  { id: 'snake', name: 'Snake Gliss', place: 'De Mézelle au front de neige', line: 'Dix luges accrochées, une piste vide, le soleil qui se couche.', when: 'Coucher du soleil', options: ['En tête', 'En queue'], tag: 'Train de luges au couchant', how: [['Diriger, se pencher', '← →'], ['Freiner avec les pieds', '↓'], ['Pousser', '↑']], pads: ['Pousse', 'Frein'] },
  { id: 'torches', name: 'Descente aux flambeaux', place: 'Front de neige des Drapeaux', line: 'Le 31 décembre, toute une file de lumières dans la nuit.', when: 'Nuit', tag: 'Skie dans la nuit du 31', how: [['Suivre la file', '← →'], ['Accélérer', '↑'], ['Ralentir', '↓']] },
];
export const cardOf = (id: OutingId) => OUTINGS.find(c => c.id === id)!;

interface Best { mark: number; shown: string; stars: number; }
const KEY = 'om.activites';
const read = (): Record<string, Best> => { try { return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, Best>; } catch { return {}; } };

/** Volet du menu, consignes, jauge et résultat des activités. */
export class OutingBoard {
  private told: Result | null = null; private end = el('div', 'fun-end hidden'); private keys = el('div', 'fun-keys hidden'); private quiet = 0;
  onClick: () => void = () => { }; onAgain: () => void = () => { }; onLeave: () => void = () => { }; onOther: () => void = () => { };
  constructor() { this.end.setAttribute('role', 'dialog'); this.end.setAttribute('aria-label', 'Résultat de l\'activité'); $('hud').append(this.keys, this.end); }

  menu(box: HTMLElement, start: (id: OutingId, option: number) => void, rescue: () => void) {
    const best = read(), list = el('div', 'fun-list');
    const card = (id: string, name: string, place: string, line: string, when: string, go: (o: number) => void, options?: string[]) => {
      const c = el('article', 'fun-card'), main = el('button', 'fun-go') as HTMLButtonElement, words = el('span', 'fun-words'), b = best[id]; main.type = 'button'; main.style.setProperty('--shot', `url(${new URL(`img/activites/${id}.webp`, document.baseURI).href})`);
      words.append(el('small', '', when ? `${place} · ${when}` : place), el('b', '', name), el('span', '', line)); main.append(words); main.onclick = () => { this.onClick(); go(0); }; c.append(main);
      if (b) { const m = el('span', 'fun-best'); m.innerHTML = [0, 1, 2].map(i => star(i < b.stars)).join(''); m.append(b.shown); main.append(m); }
      if (options) { const row = el('div', 'fun-options'); options.forEach((o, i) => { const x = el('button', '', o) as HTMLButtonElement; x.type = 'button'; x.onclick = () => { this.onClick(); go(i); }; row.append(x); }); c.append(row); }
      list.append(c);
    };
    for (const c of OUTINGS) card(c.id, c.name, c.place, c.line, c.when, o => start(c.id, o), c.options);
    card('rescue', 'Secours en motoneige', 'Tout le domaine', 'Rejoins les blessés et les égarés, soigne-les, ramène-les au poste.', 'De service', rescue); box.replaceChildren(list);
  }

  /** Commandes de l'activité, le temps de les lire. */
  open(o: Outing) {
    this.hide(); this.quiet = 9; this.keys.classList.remove('hidden');
    this.keys.replaceChildren(...cardOf(o.id).how.map(([what, key]) => { const d = el('span'); d.append(...(TOUCH ? [] : key.split(' ').map(k => k.length < 3 ? el('kbd', '', k === 'E' ? keyLabel(settings.bindings.lift[0]) : k) : el('em', '', k))), what); return d; }));
  }
  hide() { this.told = null; this.end.classList.add('hidden'); this.keys.classList.add('hidden'); $('sos-task').classList.add('hidden'); (document.querySelector('#sos-task .way') as SVGElement).style.display = ''; }
  get shown() { return !!this.told; }

  /** `turn` : direction du but par rapport au regard. */
  update(dt: number, o: Outing, turn: number) {
    const s = o.status, task = $('sos-task'), way = task.querySelector('.way') as SVGElement; task.classList.toggle('hidden', !s);
    if (this.quiet > 0 && (this.quiet -= dt) <= 0) this.keys.classList.add('hidden');
    if (s) { way.style.display = s.to ? '' : 'none'; way.style.transform = `rotate(${turn.toFixed(2)}rad)`; put($('sos-title'), s.title); put($('sos-sub'), s.sub); put($('sos-gauge'), s.gauge); $('sos-fill').style.width = `${(Math.max(0, Math.min(1, s.k)) * 100).toFixed(1)}%`; task.classList.toggle('low', !!s.low); }
    if (o.result && o.result !== this.told) this.finish(o, o.result);
  }

  private finish(o: Outing, r: Result) {
    this.told = r; this.keys.classList.add('hidden'); const all = read(), old = all[o.id], stars = r.stars.filter(s => s.on).length, won = !old || (r.less ? r.mark < old.mark : r.mark > old.mark);
    all[o.id] = { mark: won ? r.mark : old.mark, shown: won ? r.shown : old.shown, stars: Math.max(stars, old?.stars ?? 0) }; try { localStorage.setItem(KEY, JSON.stringify(all)); } catch { /* stockage plein */ }
    const list = el('ul'), acts = el('div', 'sos-acts'), act = (text: string, cls: string, run: () => void, key = '') => { const b = el('button', cls, text) as HTMLButtonElement; b.type = 'button'; if (key && !TOUCH) b.prepend(el('kbd', '', key)); b.onmousedown = e => e.preventDefault(); b.onclick = () => { this.onClick(); run(); }; acts.append(b); };
    for (const s of r.stars) { const li = el('li', s.on ? 'on' : ''); li.innerHTML = star(s.on); li.append(s.label); list.append(li); }
    act('Recommencer', 'go', this.onAgain, keyLabel(settings.bindings.respawn[0])); act('Repartir à skis', '', this.onLeave, keyLabel(settings.bindings.skis[0])); act('Autre activité', '', this.onOther);
    this.end.replaceChildren(el('small', '', cardOf(o.id).name), el('b', '', r.title), el('span', '', r.note), list, el('p', won && old ? 'won' : '', won ? old ? `Nouveau record, l'ancien était ${old.shown}` : 'Premier résultat enregistré' : `Ton record : ${old.shown}`), acts); this.end.classList.remove('hidden');
  }
}
