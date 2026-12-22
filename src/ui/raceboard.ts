import type { Race, RaceMode, Racer } from '../net/race';
import type { Course } from '../world/courses';
import { DIFF_COLOR, DIFF_NAME } from '../world/pistes';
import { COLORS } from '../net/friends';
import type { PisteMap } from './map';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const put = (e: HTMLElement, text: string) => { if (e.textContent !== text) e.textContent = text; };
const num = (n: number) => Math.round(n).toLocaleString('fr-FR');
const place = (n: number) => n === 1 ? '1er' : `${n}e`;
export const clock = (t: number, digits = 1) => { const u = 10 ** digits, v = Math.floor(t * u + 1e-6); return `${Math.floor(v / 60 / u)}:${String(Math.floor(v / u) % 60).padStart(2, '0')},${String(v % u).padStart(digits, '0')}`; };

const MODES: { id: RaceMode; title: string; sub: string }[] = [
  { id: 'time', title: 'Contre la montre', sub: 'Le premier en bas gagne' },
  { id: 'tricks', title: 'Score de figures', sub: 'Le plus de points en bas gagne' },
];

/** Écrans de la course : choix de la piste, invitation, attente, compte à rebours, tableau de bord, résultats. */
export class RaceBoard {
  onStart: (c: Course, mode: RaceMode) => void = () => { };
  onClose: () => void = () => { };
  onSetup: () => void = () => { };
  onClick: () => void = () => { };
  onWinner: (title: string, sub: string, mine: boolean) => void = () => { };
  private picked: Course; private mode: RaceMode = 'time';
  private dots = new Map<string, HTMLElement>(); private chips = new Map<string, HTMLElement>();
  private closed = false; private announced = false; private shownInvite = ''; private table = ''; private countT = 0; private waiting = '';

  constructor(private race: Race, private courses: Course[], private map: PisteMap) {
    let last: { piste?: string; mode?: string } = {};
    try { last = JSON.parse(localStorage.getItem('om.race') ?? '{}'); } catch { /* stockage refusé */ }
    this.picked = courses.find(c => c.name === last.piste) ?? courses.find(c => c.name === 'Rochasson') ?? courses[0];
    if (last.mode === 'tricks') this.mode = 'tricks';
    const press = (id: string, run: () => void) => { $(id).onclick = () => { this.onClick(); run(); }; };
    for (const m of MODES) {
      const b = el('button') as HTMLButtonElement; b.type = 'button'; b.setAttribute('role', 'radio'); b.append(el('b', '', m.title), el('small', '', m.sub));
      b.onclick = () => { this.onClick(); this.mode = m.id; this.pick(); }; $('race-modes').append(b);
    }
    for (const c of courses) {
      const b = el('button') as HTMLButtonElement; b.type = 'button'; b.setAttribute('role', 'radio'); b.style.setProperty('--c', DIFF_COLOR[c.difficulty]);
      b.append(el('i'), el('b', '', c.name), el('small', '', `${num(c.length / 10) + '0'} m`)); b.title = `Piste ${DIFF_NAME[c.difficulty].toLowerCase()}`;
      b.onclick = () => { this.onClick(); this.picked = c; this.pick(); }; $('race-courses').append(b);
    }
    press('race-close', () => this.onClose());
    press('race-go', () => {
      try { localStorage.setItem('om.race', JSON.stringify({ piste: this.picked.name, mode: this.mode })); } catch { /* stockage refusé */ }
      this.onStart(this.picked, this.mode);
    });
    press('race-yes', () => race.accept()); press('race-no', () => race.decline());
    press('race-now', () => race.go()); press('race-cancel', () => race.quit());
    press('race-again', () => this.onStart(race.course ?? this.picked, race.course ? race.mode : this.mode));
    press('race-other', () => this.onSetup()); press('race-skip', () => this.dismiss());
  }

  /** À l'ouverture du choix : la piste retenue est visible. */
  open() { this.pick(); $('race-courses').children[this.courses.indexOf(this.picked)]?.scrollIntoView({ block: 'center' }); }

  private pick() {
    const c = this.picked;
    [...$('race-modes').children].forEach((b, i) => b.setAttribute('aria-checked', String(MODES[i].id === this.mode)));
    [...$('race-courses').children].forEach((b, i) => b.setAttribute('aria-checked', String(this.courses[i] === c)));
    put($('race-name'), c.name);
    put($('race-info'), `Piste ${DIFF_NAME[c.difficulty].toLowerCase()} · ${num(c.length)} m · ${num(c.drop)} m de dénivelé · ${c.jumps} bosse${c.jumps > 1 ? 's' : ''}`);
    const xs = c.pts.map(p => p[0]), zs = c.pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
    this.map.outline($<HTMLCanvasElement>('race-map'), c.pts, (x0 + x1) / 2, (z0 + z1) / 2, Math.hypot(x1 - x0, z1 - z0) * 1.18, DIFF_COLOR[c.difficulty]);
  }

  /** Nouvelle course : tout repart à zéro. */
  reset() {
    this.closed = this.announced = false; this.table = this.waiting = ''; this.countT = 0;
    for (const m of [this.dots, this.chips]) { for (const e of m.values()) e.remove(); m.clear(); }
    $('race-count').textContent = '';
  }
  /** Ferme les résultats ; le vainqueur sera quand même annoncé. */
  dismiss() { this.closed = true; if (this.announced) this.race.quit(); }

  count(left: number) {
    const e = $('race-count'); e.textContent = left ? String(left) : 'Go !';
    e.classList.remove('pop'); void e.offsetWidth; e.classList.add('pop'); this.countT = left ? 1.1 : 0.9;
  }

  /** `turn` : direction du tracé par rapport au regard (rad, > 0 à droite). `playing` : le skieur est à l'écran. */
  update(dt: number, turn: number, playing: boolean) {
    const { race } = this, { phase, me } = race, i = race.invite;
    if (this.countT > 0 && (this.countT -= dt) <= 0) $('race-count').textContent = '';
    const invite = $('race-invite'); invite.classList.toggle('hidden', !i);
    if (i && i.id !== this.shownInvite) {
      this.shownInvite = i.id;
      $('race-from').style.setProperty('--c', COLORS[Math.max(0, i.from.color)]); $('race-from').textContent = i.from.name;
      $('race-what').textContent = i.mode === 'time' ? 'te défie à la course' : 'te défie aux figures';
      $('race-where').textContent = `${i.course.name} · piste ${DIFF_NAME[i.course.difficulty].toLowerCase()} · ${num(i.course.length)} m`;
    }
    if (i) $('race-delay').style.width = `${Math.max(0, (i.until - race.now()) / 180)}%`;

    $('race-wait').classList.toggle('hidden', phase !== 'lobby');
    if (phase === 'lobby') {
      const names = [...race.pending].map(u => race.name(u)).filter(Boolean), ready = race.racers.length - 1;
      const text = !race.organizer ? 'En attente du départ…' : names.length ? `On attend ${names.join(', ')}…` : 'Prêt';
      if (text !== this.waiting) { this.waiting = text; $('race-who').textContent = text; }
      $('race-now').hidden = !race.organizer || !ready;
      put($('race-cancel'), race.organizer ? 'Annuler' : 'Me retirer');
    }

    const on = race.active && phase !== 'lobby' && !!me && !me.done;
    $('race').classList.toggle('hidden', !on);
    $('race-off').classList.toggle('hidden', !(on && race.strayed > 0.35));
    if (on) this.board(me!, turn);
    const over = phase === 'run' && !!me?.done;
    if (over) this.results(me!);
    $('race-result').classList.toggle('hidden', !over || this.closed || !playing);
  }

  private board(me: Racer, turn: number) {
    const { race } = this, c = race.course!, t = Math.max(0, race.elapsed), tricks = race.mode === 'tricks', order = race.ranking;
    put($('race-main'), tricks ? `${num(me.points)} pts` : clock(t));
    put($('race-rank'), t > 3 || me.points ? `${place(order.indexOf(me) + 1)} / ${order.length}` : `${order.length} skieurs`);
    const left = Math.max(0, Math.ceil(race.limit - t)), far = Math.max(0, c.finish - me.progress.s);
    put($('race-left'), `${c.name} · arrivée ${far > 995 ? `${(far / 1000).toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km` : `${num(far / 10)}0 m`}${tricks || left < 60 ? ` · reste ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}` : ''}`);
    $('race-left').classList.toggle('late', left <= 15);
    for (const r of race.racers) {
      let d = this.dots.get(r.uid);
      if (!d) { this.dots.set(r.uid, d = el('i', r === me ? 'me' : '')); d.style.setProperty('--c', COLORS[r.color]); d.title = r.name; $('race-line').append(d); }
      d.style.left = `${Math.max(0, Math.min(1, (r.progress.s - 14) / (c.finish - 14))) * 100}%`; d.classList.toggle('out', r.out);
      if (!tricks || r === me) continue;
      let chip = this.chips.get(r.uid);
      if (!chip) { this.chips.set(r.uid, chip = el('span')); chip.style.setProperty('--c', COLORS[r.color]); $('race-chips').append(chip); }
      put(chip, `${r.name} ${r.out ? 'abandon' : num(r.points)}`);
    }
    const braked = race.brake > 0; $('race-off').classList.toggle('braked', braked);
    put($('race-off-text'), race.astray ? 'Trop loin : rejoins le tracé' : braked ? 'Hors piste : tu ralentis' : 'Reviens sur la piste');
    $('race-off-fill').style.width = `${race.tolerance * 100}%`;
    $('race-arrow').style.transform = `rotate(${turn.toFixed(2)}rad)`;
  }

  private results(me: Racer) {
    const { race } = this, won = race.winners, list = race.ranking, tricks = race.mode === 'tricks';
    const score = (r: Racer) => r.out ? 'Abandon' : !r.done ? 'En piste…' : tricks ? `${num(r.points)} pts` : clock(r.time, 2);
    let title: string, sub = race.course!.name;
    if (!won) {
      title = me.out ? 'Temps écoulé' : 'Ligne franchie !';
      sub = `On attend ${list.filter(r => !r.done).map(r => r.name).join(', ')}`;
    } else if (!won.length) title = 'Personne n\'est arrivé';
    else if (won.length > 1) title = 'Égalité !';
    else if (won[0] === me) title = 'Tu gagnes !';
    else title = `${won[0].name} gagne !`;
    if (won && won.length === 1) {
      const next = list.find(r => r !== won[0] && r.done && !r.out);
      if (next) sub = `${race.course!.name} · ${tricks ? `${num(won[0].points - next.points)} pts d'avance` : `${(next.time - won[0].time).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} s d'avance`}`;
    }
    const key = `${title}|${sub}|${list.map(r => r.uid + score(r)).join()}`;
    if (key !== this.table) {
      this.table = key;
      $('race-title').textContent = title; $('race-title').classList.toggle('won', !!won?.includes(me)); $('race-sub').textContent = sub;
      $('race-table').replaceChildren(...list.map((r, i) => {
        const row = el('li', r === me ? 'me' : ''); row.style.setProperty('--c', COLORS[r.color]);
        row.append(el('span', '', r.done && !r.out ? String(won?.includes(r) ? 1 : i + 1) : '–'), el('i'), el('b', '', r === me ? `${r.name} (toi)` : r.name), el('em', '', score(r)));
        return row;
      }));
    }
    for (const id of ['race-again', 'race-other']) $<HTMLButtonElement>(id).hidden = !won;
    if (won && !this.announced) { this.announced = true; this.onWinner(title, sub, won.includes(me)); if (this.closed) race.quit(); }
  }
}
