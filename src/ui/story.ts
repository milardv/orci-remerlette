import { chrono, CLEAN, CONDITIONS, DARES, DOWN, FAST, SPOTS, STEPS, TOTAL, type Award, type SpotId, type Step, type Story } from '../player/story';
import type { LiftRuntime } from '../world/lifts';
import { put } from './dom';
import { gem } from './trial';
import { settings } from '../settings';
const ARROW = '<svg class="way" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l8 19-8-5-8 5z"/></svg>';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const fmt = (n: number) => Math.round(n).toLocaleString('fr-FR');
const many = (n: number, word: string) => `${n} ${word}${n > 1 ? 's' : ''}`;
const STAR = 'M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5L7 14.3l-5.3-5 7.2-.9z';
const star = (on: boolean, fresh = false) => `<svg class="star${on ? ' on' : ''}${fresh ? ' fresh' : ''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${STAR}"/></svg>`;
/** Les trois étoiles d'une piste : descendue, sans chute, référence battue. */
export const starRow = (mask: number, won = 0) => [DOWN, CLEAN, FAST].map(b => star(!!(mask & b), !!(won & b))).join('');
const CABIN = '<svg class="cabin" viewBox="0 0 24 24" aria-hidden="true"><path d="M1 5.5l22-3.5M12 4v4M6 8h12a2 2 0 0 1 2 2v8a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3v-8a2 2 0 0 1 2-2zM4 14.5h16M12 8v6.5"/></svg>';
const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"/></svg>';

export interface Live { name: string | null; share: number; falls: number; points: number; ended: boolean; lead: { name: string; far: number; turn: number } | null; }

/** Tout ce qui montre le mode histoire : volet du menu, page des progrès, suivi pendant la descente, annonces. */
export class StoryBoard {
  onClick: () => void = () => { };
  onContinue: () => void = () => { };
  onLift: (name: string) => void = () => { };
  /** Météo de la station, en tête du menu. */
  sky: () => HTMLElement | null = () => null;
  onRun: (name: string) => void = () => { };
  onRace: (name: string) => void = () => { };
  /** Un contre-la-montre occupe l'écran : les annonces attendent. */
  hold: () => boolean = () => false;
  onSpot: (id: SpotId | 'restaurant') => void = () => { };
  onMap: () => void = () => { };
  onShow: (big: boolean) => void = () => { };
  mapKey = '';
  private lifts: Map<string, LiftRuntime>;

  constructor(private story: Story, lifts: LiftRuntime[], private tint: (run: string) => string) {
    this.lifts = new Map(lifts.map(l => [l.data.name, l]));
    $('won').onclick = e => { if ((e.target as HTMLElement).closest('button')) { this.onClick(); this.hide(); this.onMap(); } };
  }

  private about(name: string) { const l = this.lifts.get(name)!; return `${l.label}, sommet à ${fmt(l.exit.y)} m`; }
  private rest(n: number) { return `Encore ${many(n, 'piste')} à descendre`; }
  /** Un jalon par piste à descendre d'un palier à l'autre. */
  private pips(from: number, to: number, now: number) { const box = el('span', 'pips'); for (let i = from; i < to; i++) box.append(el('i', i < now ? 'on' : '')); return box; }

  // ------------------------------------------------------------ menu
  menu() {
    const { story } = this, { next, dare } = story, box = $('story-body'), goal = el('section', 'aim'), words = el('div'), fresh = !story.down;
    $('story-count').innerHTML = `${story.down} / ${TOTAL} pistes ${star(true)}${story.stars}`;
    words.append(el('small', '', next ? 'Prochaine remontée' : 'Tout est ouvert'), el('b', '', next ? next.lifts[0] : 'Le domaine est à toi'), el('span', '', next ? `${this.about(next.lifts[0])}` : `${TOTAL - story.down ? `Encore ${many(TOTAL - story.down, 'piste')} et ` : ''}${TOTAL * 3 - Math.min(TOTAL * 3, story.stars)} étoiles à gagner`));
    if (next) { const row = el('p'); row.append(this.pips(STEPS[story.step].need, next.need, story.down), this.rest(story.left)); words.append(row); }
    goal.innerHTML = next ? CABIN : star(true); goal.append(words);
    const go = el('button', 'go') as HTMLButtonElement; go.type = 'button'; go.append(el('b', '', fresh ? 'Commencer' : 'Continuer'), el('small', '', `Au pied de ${story.tale.from}`)); go.onclick = () => { this.onClick(); this.onContinue(); };
    const out: HTMLElement[] = [goal, go], sky = this.sky(); if (sky) out.unshift(sky);
    if (fresh) out.push(el('p', 'brief', 'Ton forfait n\'ouvre qu\'une remontée. Descends une piste jusqu\'en bas : elle s\'ajoute à ton plan et ton forfait s\'étend.'));
    if (dare) {
      const day = el('button', `dare${dare.won ? ' won' : ''}`) as HTMLButtonElement, text = el('div'), { streak } = story; day.type = 'button'; day.innerHTML = star(dare.won);
      text.append(el('small', '', `Défi du jour${streak > 1 ? `, ${streak} jours de suite` : ''}`), el('b', '', DARES[dare.kind](dare.run)), el('span', '', dare.won ? 'Réussi. Le prochain arrive demain.' : 'Une étoile de plus, aujourd\'hui seulement')); day.append(text);
      day.onclick = () => { this.onClick(); if (dare.kind === 'fast') this.onRace(dare.run); else this.onRun(dare.run); }; day.disabled = dare.won; out.push(day);
    }
    const { wild } = story;
    if (wild.length && settings.wild) {
      const rough = el('div', 'starts');
      for (const w of wild) { const b = el('button', 'start') as HTMLButtonElement, words = el('div'), end = el('span'); b.type = 'button'; words.append(el('b', '', w.run), el('small', '', CONDITIONS[w.kind].name)); end.innerHTML = w.won ? `Réussi ${star(true)}` : `Sans chute ${star(false)}`; b.append(words, end); b.onclick = () => { this.onClick(); this.onRun(w.run); }; rough.append(b); }
      out.push(el('h3', '', 'Conditions du jour'), rough);
    }
    const list = el('div', 'starts');
    for (const [i, s] of STEPS.slice(0, story.step + 1).entries()) list.prepend(this.row(s, i === story.step && i > 0));
    out.push(el('h3', '', 'Partir d\'une remontée'), list, el('h3', '', 'Les spots'), this.spots());
    box.replaceChildren(...out);
  }

  private row(s: Step, last: boolean) {
    const { story } = this, name = s.lifts[0], b = el('button', 'start') as HTMLButtonElement, words = el('div'), done = s.runs.filter(r => story.mask(r)).length; b.type = 'button';
    words.append(el('b', '', name), el('small', '', s.runs.length ? done === s.runs.length ? `${many(done, 'piste')}, toutes descendues` : `${done} / ${s.runs.length} pistes descendues` : 'Un autre accès au sommet')); if (last) words.querySelector('b')!.append(el('em', '', 'Nouveau'));
    b.append(words, el('span', '', `${fmt(this.lifts.get(name)!.exit.y)} m`)); b.onclick = () => { this.onClick(); this.onLift(name); }; return b;
  }

  private spots() {
    const { story } = this, list = el('div', 'starts');
    const add = (name: string, note: string, open: boolean, right: string, go: () => void) => { const b = el('button', open ? 'start' : 'start locked') as HTMLButtonElement, words = el('div'), end = el('span'); b.type = 'button'; words.append(el('b', '', name), el('small', '', note)); end.innerHTML = right; b.append(words, end); b.disabled = !open; b.onclick = () => { this.onClick(); go(); }; list.append(b); };
    if (story.opens('Rocherousse')) add('Restaurant de Rocherousse', 'Bière, frites et panini en terrasse', true, '2 280 m', () => this.onSpot('restaurant'));
    for (const s of SPOTS) { const open = story.spot(s.id); add(s.name, open ? s.note : `Encore ${many(s.stars - story.stars, 'étoile')}`, open, open ? 'Y aller' : `${s.stars} ${star(false)}`, () => this.onSpot(s.id)); }
    return list;
  }

  // ------------------------------------------------------------ page des progrès
  /** Le câble du domaine : un pylône par palier, ses pistes accrochées dessous. */
  page(): HTMLElement[] {
    const { story } = this, head = el('div', 'tale-head'), line = el('ol', 'tale');
    const big = (n: string, of: string, label: string) => { const d = el('div'), v = el('strong', '', n); v.append(el('u', '', of)); d.append(v, el('small', '', label)); return d; };
    const lifts = STEPS.slice(0, story.step + 1).reduce((n, s) => n + s.lifts.length, 0);
    head.append(big(`${story.down}`, `/ ${TOTAL}`, 'pistes descendues'), big(`${lifts}`, `/ ${this.lifts.size}`, 'remontées ouvertes'), big(`${story.stars}`, `/ ${TOTAL * 3}`, 'étoiles'));
    const key = el('p', 'tale-key'); key.innerHTML = `<span>${star(true)}descendue</span><span>${star(true)}sans chute</span><span>${star(true)}référence battue au chrono</span>`;
    STEPS.forEach((s, i) => {
      const open = i <= story.step, near = i === story.step + 1, li = el('li', open ? 'open' : near ? 'near' : 'far'), knob = el('i', 'knob'), body = el('div', 'tale-body'), title = el('header');
      knob.innerHTML = open ? CABIN : LOCK; title.append(el('h3', '', s.lifts[0]), el('small', '', open || near ? `${s.title}. ${this.about(s.lifts[0])}` : s.title));
      if (!open) { const need = el('p', 'need'); if (near) need.append(this.pips(STEPS[i - 1].need, s.need, story.down)); need.append(near ? this.rest(story.left) : `À ${s.need} pistes descendues`); title.append(need); }
      body.append(title);
      if (open && s.lifts.length > 1) body.append(el('p', 'with', `Avec ${s.lifts.slice(1).join(', ')}`));
      if (open && s.runs.length) {
        const runs = el('div', 'runs');
        for (const r of s.runs) {
          const mask = story.mask(r), best = story.best(r), tier = story.tier(r), b = el('button', mask ? 'run down' : 'run') as HTMLButtonElement, sub = mask ? `${best ? chrono(best) : 'Pas encore de chrono'}` : 'À descendre'; b.type = 'button';
          b.style.setProperty('--c', this.tint(r)); b.innerHTML = `<span class="stars">${starRow(mask)}</span>`; b.prepend(el('b', '', r)); const foot = el('small', '', sub); if (tier >= 0) foot.innerHTML = `${gem(tier)}${sub}`; b.append(foot); b.setAttribute('aria-label', `${r}, ${mask ? 'descendue, repartir du sommet' : `à descendre, partir de ${s.lifts[0]}`}. ${sub}`);
          b.onclick = () => { this.onClick(); this.onRun(r); }; runs.append(b);
        }
        body.append(runs);
      } else if (!open && s.runs.length) body.append(el('p', 'with', `${many(s.runs.length, 'piste')} à découvrir`));
      li.append(knob, body); line.append(li);
    });
    return [head, key, line];
  }

  // ------------------------------------------------------------ pendant la descente
  /** Sous le nom de la piste : ce qui reste à faire ici, ou la prochaine remontée. */
  live(on: boolean, now: Live) {
    const { story } = this, box = $('quest'), { next } = story, run = now.name && story.stepOf(now.name, 'runs') >= 0 ? now.name : null, lead = now.lead, idle = !run && !next && !lead; box.classList.toggle('hidden', !on || idle); if (!on || idle) return;
    let text = '', sub = '', part = 0, mask = -1;
    if (run) {
      mask = story.mask(run); const d = story.dare, dared = d && !d.won && d.run === run;
      if (!mask) { part = Math.min(1, now.share); text = part < 1 ? 'À descendre' : 'Va jusqu\'en bas'; sub = next ? `Ouvre ${next.lifts[0]} dans ${many(story.left, 'piste')}` : 'Il ne manque que des pistes'; }
      else { text = mask & CLEAN ? 'Chrono' : 'À refaire sans chute'; sub = mask & CLEAN ? `Prochain : ${story.goal(run)}` : now.falls ? 'Une chute' : 'Sans chute jusqu\'ici'; part = mask & CLEAN ? (story.tier(run) + 1) / 5 : Math.min(1, now.share); }
      const wild = settings.wild ? story.wildOn(run) : null; if (wild && !wild.won) { text = now.falls ? 'Une chute, à retenter' : 'Une étoile de plus'; sub = 'Du haut en bas, sans chute'; part = Math.min(1, now.share); }
      if (dared) sub = d.kind === 'tricks' ? `Défi du jour : ${fmt(now.points)} / 600 points` : `Défi du jour : ${d.kind === 'clean' ? 'sans tomber' : 'bats la référence'}`;
    } else if (lead) { text = lead.name; sub = `À descendre, départ à ${Math.max(10, Math.round(lead.far / 10) * 10)} m`; mask = -2; }
    else { text = next!.lifts[0]; sub = `S'ouvre dans ${many(story.left, 'piste')}`; const from = STEPS[story.step].need; part = (story.down - from) / (next!.need - from); }
    const key = `${mask}`; if (box.dataset.mask !== key) { box.dataset.mask = key; $('quest-stars').innerHTML = mask === -2 ? ARROW : mask < 0 ? CABIN : starRow(mask); }
    if (mask === -2) ($('quest-stars').firstElementChild as SVGElement).style.transform = `rotate(${(lead!.turn * 57.3).toFixed(0)}deg)`;
    put($('quest-text'), text); put($('quest-sub'), sub); $('quest-fill').style.width = `${(part * 100).toFixed(1)}%`; 
  }

  // ------------------------------------------------------------ annonces
  private queue: (() => void)[] = []; private timer = 0;
  get busy() { return this.timer > 0; }
  /** Ce que la descente vient de rapporter, puis ce qu'elle ouvre. */
  celebrate(a: Award) {
    if (a.first || a.won) this.queue.push(() => {
      const say = a.first ? 'Piste descendue' : a.won & CLEAN ? 'Sans chute' : 'Référence battue';
      this.show('run', `<span class="stars">${starRow(a.mask, a.won)}</span>`, say, a.run, a.first ? `${this.story.down} / ${TOTAL} pistes au plan` : `${this.story.stars} étoiles`, 3000);
    });
    if (a.tamed) { const { done } = CONDITIONS[a.tamed]; this.queue.push(() => this.show('dare', star(true, true), done, a.run, 'Une étoile de plus', 3000)); }
    if (a.dare) this.queue.push(() => this.show('dare', star(true, true), 'Défi du jour réussi', DARES[this.story.dare!.kind](a.run), this.story.streak > 1 ? `${this.story.streak} jours de suite, reviens demain` : 'Reviens demain pour enchaîner', 3400));
    for (const s of a.opened) this.queue.push(() => this.show('lift', CABIN, 'Nouvelle remontée', s.lifts[0], s.runs.length ? `${many(s.runs.length, 'piste')} de plus au plan` : this.about(s.lifts[0]), 6500, 'Voir sur le plan'));
    for (const s of a.spots) this.queue.push(() => this.show('spot', star(true, true), 'Nouveau spot', s.name, s.note, 4200, 'Voir sur le plan'));
    if (a.complete) this.queue.push(() => this.show('lift', star(true, true), 'Plan complet', 'Tout le domaine est à toi', `${TOTAL} pistes descendues`, 7000));
    if (!this.timer) this.turn();
  }
  private show(kind: string, art: string, over: string, title: string, sub: string, time: number, button = '') {
    const box = $('won'), words = el('div'); box.dataset.kind = kind; box.innerHTML = art; words.append(el('small', '', over), el('b', '', title), el('span', '', sub)); box.append(words);
    if (button) { const b = el('button', '', button) as HTMLButtonElement; b.type = 'button'; if (this.mapKey) b.append(el('kbd', 'by-mouse', this.mapKey)); box.append(b); }
    box.classList.add('show'); this.onShow(kind !== 'run'); this.timer = window.setTimeout(() => { box.classList.remove('show'); this.timer = window.setTimeout(() => this.turn(), 320); }, time);
  }
  private turn() {
    this.timer = 0; if (!this.queue.length) return;
    // rien par-dessus un ralenti ou un autre écran
    if (this.hold() || $('hud').classList.contains('staged') || $('hud').classList.contains('hidden')) { this.timer = window.setTimeout(() => this.turn(), 600); return; }
    this.queue.shift()!();
  }
  /** Le plan montre déjà ce qui vient d'ouvrir. */
  hide() { this.queue.length = 0; clearTimeout(this.timer); this.timer = 0; $('won').classList.remove('show'); }
}
