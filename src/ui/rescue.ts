import type { Action } from '../settings';
import { keyLabel, settings } from '../settings';
import type { Base, Rescue } from '../player/rescue';
import { STUNTS } from '../player/stunts';
import { TOUCH } from './touch';
import { put } from './dom';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const STAR = '<path d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z"/>';
const star = (on: boolean) => `<svg class="star${on ? ' on' : ''}" viewBox="0 0 24 24" aria-hidden="true">${STAR}</svg>`;
const far = (m: number) => m > 950 ? `${(m / 1000).toFixed(1).replace('.', ',')} km` : `${Math.round(m / 10) * 10} m`;
const DIGIT = /^\d$/;

/** Radio, tâche en cours et compte rendu du mode secours. */
export class RescueBoard {
  private shown: unknown = null; private pick = -1; private edge = 0; private told: unknown = null;
  onClick: () => void = () => { };
  constructor(private r: Rescue) { }

  /** Volet du menu : d'où l'on part, et si la radio appelle. */
  menu(box: HTMLElement, start: (base: number, calls: boolean) => void, best: { rescues: number; clean: number }) {
    let calls = this.r.calls; const out: HTMLElement[] = [], modes = el('div', 'sos-modes');
    const mode = (on: boolean, title: string, sub: string) => { const b = el('button', 'sos-mode') as HTMLButtonElement; b.type = 'button'; b.append(el('b', '', title), el('small', '', sub)); b.onclick = () => { this.onClick(); calls = on; draw(); }; modes.append(b); return b; };
    const duty = mode(true, 'De service', 'La radio propose des interventions, à accepter ou non'), free = mode(false, 'Balade libre', 'La motoneige pour toi, sans appel ni traîneau');
    const draw = () => { for (const [b, on] of [[duty, calls], [free, !calls]] as const) { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); } }; draw();
    out.push(modes, el('h3', 'sos-from', 'Départ'));
    const list = el('div', 'starts'); this.r.bases.forEach((b: Base, i) => {
      const s = el('button', 'start') as HTMLButtonElement, d = el('div'); s.type = 'button'; d.append(el('b', '', b.name), el('small', '', b.sub)); s.append(d, el('span', '', `${Math.round(b.y).toLocaleString('fr-FR')} m`)); s.onclick = () => { this.onClick(); start(i, calls); }; list.append(s);
    }); out.push(list);
    const air = el('div', 'sos-air'); for (const id of ['whip', 'nohander', 'superman', 'cancan', 'tsunami', 'backflip'] as const) { const { name, way, note, points } = STUNTS[id], row = el('div'), keys = el('span'); if (!TOUCH) keys.append(el('kbd', '', keyLabel(settings.bindings.jump[0]))); if (TOUCH || way) keys.append(el(TOUCH ? 'em' : 'kbd', '', TOUCH ? `Pouce ${way || 'posé'}` : way)); row.append(keys, el('b', '', name), el('small', '', `${note}. ${points.toLocaleString('fr-FR')} pts`)); air.append(row); }
    out.push(el('h3', 'sos-from', 'Figures en l\'air'), el('p', 'hint', TOUCH ? 'Sans traîneau, sur un saut assez long. Relâche avant de toucher la neige. Manche vers le haut : le nez monte. Vers le bas : il plonge.' : 'Sans traîneau, sur un saut assez long. Relâche avant de toucher la neige. En l\'air, les gaz lèvent le nez et le frein le fait plonger.'), air);
    if (best.rescues) out.push(el('p', 'sos-tally', `${best.rescues} personne${best.rescues > 1 ? 's' : ''} secourue${best.rescues > 1 ? 's' : ''}, dont ${best.clean} sans faute`));
    out.push(el('p', 'hint', 'Un jeu, pas une formation aux premiers secours. En vrai : protège la zone, préviens un pisteur avec le nom de la piste et le numéro de la balise, reste avec la personne.'));
    box.replaceChildren(...out);
  }

  hide() { for (const id of ['sos', 'sos-task', 'sos-end']) $(id).classList.add('hidden'); this.shown = this.told = null; }

  /** Réponses au clavier, à la manette ou au doigt. */
  keys(hit: (a: Action) => boolean, code: (c: string) => boolean, aim: number) {
    const p = this.r.panel; if (!p?.choices.length) { this.pick = -1; return; }
    const digits = DIGIT.test(p.choices[0].key), side = digits && Math.abs(aim) > 0.6 ? Math.sign(aim) : 0;
    if (side && side !== this.edge) { this.pick = (this.pick + side + p.choices.length + (this.pick < 0 && side < 0 ? 1 : 0)) % p.choices.length; [...$('sos-acts').children].forEach((b, i) => b.classList.toggle('on', i === this.pick)); } this.edge = side;
    const i = digits ? p.choices.findIndex(c => code(`Digit${c.key}`) || code(`Numpad${c.key}`)) : p.choices.findIndex(c => hit(c.key as Action)), at = i >= 0 ? i : digits && this.pick >= 0 && hit('lift') ? this.pick : -1;
    if (at >= 0) { this.onClick(); p.choices[at].run(); }
  }

  /** `turn` : direction du but par rapport au regard. */
  update(turn: number, here: { x: number; z: number }, way: number) {
    const { r } = this, { panel: p, mission: m, report: end } = r, box = $('sos');
    if (p !== this.shown) {
      this.shown = p; this.pick = -1; box.classList.toggle('hidden', !p);
      if (p) {
        box.dataset.tone = p.tone; box.dataset.radio = String(p.from.startsWith('PC')); put($('sos-from'), p.from); put($('sos-text'), p.text); $('sos-left').hidden = p.left === undefined;
        $('sos-acts').replaceChildren(...p.choices.map((c, i) => { const b = el('button', i || DIGIT.test(c.key) ? '' : 'go', c.label) as HTMLButtonElement; b.type = 'button'; if (!TOUCH) b.prepend(el('kbd', '', DIGIT.test(c.key) ? c.key : keyLabel(settings.bindings[c.key as Action][0]))); b.onmousedown = e => e.preventDefault(); b.onclick = () => { this.onClick(); c.run(); }; return b; }));
      }
    }
    if (p?.left !== undefined) $('sos-left').firstElementChild!.setAttribute('style', `transform: scaleX(${Math.max(0, p.left).toFixed(3)})`);
    const t = r.target, task = $('sos-task'), on = !!t && !!m && r.driving; task.classList.toggle('hidden', !on);
    if (on) {
      const back = r.phase === 'back', near = Math.hypot(t.x - here.x, t.z - here.z), d = Math.max(near, way), lost = m.case.search && !m.heard; (task.querySelector('.way') as SVGElement).style.transform = `rotate(${turn.toFixed(2)}rad)`;
      put($('sos-title'), back ? r.post.name : m.case.title); put($('sos-sub'), back ? `${far(d)}${r.comfort < 0.6 ? ' · trop de secousses' : ''}` : lost && near < 70 ? 'Fouille la zone et tends l\'oreille' : `${far(d)} · ${m.run.name}, balise ${m.n}`);
      const k = back ? r.comfort : Math.max(0, 1 - m.time / m.par); put($('sos-gauge'), back ? 'Confort' : k > 0 ? 'Temps' : 'En retard'); $('sos-fill').style.width = `${k * 100}%`; task.classList.toggle('low', back ? k < 0.6 : k < 0.2);
    }
    if (end !== this.told) {
      this.told = end; const e = $('sos-end'); e.classList.toggle('hidden', !end);
      if (end) { e.innerHTML = '<small>Personne prise en charge</small><b></b><span></span><ul></ul>'; e.querySelector('b')!.textContent = end.title; e.querySelector('span')!.textContent = end.note; e.querySelector('ul')!.append(...end.stars.map(s => { const li = el('li', s.on ? 'on' : ''); li.innerHTML = star(s.on); li.append(s.label); return li; })); }
    }
  }
}
