import { LINE, Progress, type Course } from '../world/courses';
import type { Party, Player } from './party';

export type RaceMode = 'time' | 'tricks';
export type Phase = 'idle' | 'lobby' | 'count' | 'run';
export interface Racer { uid: string; name: string; color: number; slot: number; progress: Progress; points: number; time: number; done: boolean; out: boolean; lost: number; }
export interface Invite { id: string; from: Player; course: Course; mode: RaceMode; until: number; }
export interface Spot { x: number; z: number; }

const WAIT = 20000, COUNT = 3600;             // attente des réponses, compte à rebours (ms)
const FREE = 2.5, AFTER = 45;                 // hors piste toléré, délai après le premier arrivé (s)
const AHEAD = 8;                              // une figure ne compte que si on a avancé depuis la précédente (m)

/**
 * Course entre joueurs d'une même partie. Chacun mesure son temps ou ses points et les annonce ;
 * le classement se déduit partout des mêmes résultats.
 */
export class Race {
  phase: Phase = 'idle';
  course: Course | null = null;
  mode: RaceMode = 'time';
  racers: Racer[] = [];
  invite: Invite | null = null;
  /** Joueurs invités qui n'ont pas répondu. */
  readonly pending = new Set<string>();
  /** Temps passé hors piste, au-delà de la tolérance on est freiné (s). */
  strayed = 0;
  now = () => performance.now();
  /** Prend place sur la ligne de départ. */
  onPlace: (c: Course, slot: number) => void = () => { };
  onCount: (left: number) => void = () => { };
  onFinish: (r: Racer) => void = () => { };
  onEnd: () => void = () => { };
  notify: (title: string, sub: string) => void = () => { };

  private id = ''; private owner = '';
  private from = 0; private told = 0; private zero = 0; private shown = 0; private scored = 0;

  constructor(private party: Party, private courses: Course[], private where: (uid: string) => Spot | null) {
    party.onRace = (p, m) => this.hear(p, m);
  }

  name(uid: string) { return this.party.players.get(uid)?.name ?? ''; }

  get active() { return this.phase !== 'idle'; }
  /** Sur la ligne, avant le départ. */
  get held() { return this.phase === 'lobby' || this.phase === 'count'; }
  get racing() { return this.phase === 'run' && !!this.me && !this.me.done; }
  get me() { return this.racers.find(r => r.uid === this.party.me.uid); }
  get elapsed() { return (this.now() - this.zero) / 1000; }
  /** Durée maximale (s) : en figures, elle borne le temps pour marquer. */
  get limit() {
    const c = this.course!; if (this.mode === 'tricks') return Math.round(25 + c.length / 7);
    const first = Math.min(...this.racers.filter(r => r.done && !r.out).map(r => r.time));
    return Math.min(60 + c.length / 3.5, first + AFTER);
  }
  get brake() { return this.racing ? 1.4 * Math.min(1, Math.max(0, this.strayed - FREE)) : 0; }
  get tolerance() { return Math.max(0, 1 - this.strayed / FREE); }
  /** Trop loin du tracé : l'avancement ne compte plus. */
  get astray() { const p = this.me?.progress; return this.racing && !!p && p.off > this.course!.half + 25; }

  /** Du premier au dernier. */
  get ranking() {
    const tricks = this.mode === 'tricks';
    return [...this.racers].sort((a, b) => Number(a.out) - Number(b.out) || (tricks ? b.points - a.points || (a.done && b.done ? a.time - b.time : 0)
      : Number(b.done) - Number(a.done) || (a.done ? a.time - b.time : b.progress.s - a.progress.s)));
  }
  /** Vainqueurs, une fois que plus personne ne peut les rattraper ; vide si aucun n'est arrivé, `null` tant que rien n'est joué. */
  get winners(): Racer[] | null {
    const left = this.racers.filter(r => !r.done && !r.out), [best] = this.ranking.filter(r => r.done && !r.out);
    if (left.length && (this.mode === 'tricks' || !best || this.elapsed < best.time + 0.8)) return null;
    if (!best) return [];
    const score = (r: Racer) => this.mode === 'tricks' ? r.points : Math.round(r.time * 100);
    return this.racers.filter(r => r.done && !r.out && score(r) === score(best));
  }

  // ------------------------------------------------------------ départ
  /** Propose une course à toute la partie. */
  open(course: Course, mode: RaceMode) {
    this.quit(); this.invite = null;
    this.id = Array.from(crypto.getRandomValues(new Uint8Array(6)), v => (v % 36).toString(36)).join('');
    this.pending.clear(); for (const p of this.party.players.keys()) this.pending.add(p);
    this.enter(course, mode, this.party.me.uid);
    this.send('open', { c: course.name, m: mode });
  }

  accept() {
    const i = this.invite; if (!i) return;
    this.invite = null; this.quit(); this.pending.clear(); this.id = i.id;
    this.enter(i.course, i.mode, i.from.uid);
    this.add(i.from.uid); this.send('in');
  }
  decline(why: 'no' | 'busy' = 'no') { const i = this.invite; if (!i) return; this.invite = null; this.party.race({ k: 'out', id: i.id, why }); }

  private enter(course: Course, mode: RaceMode, owner: string) {
    this.course = course; this.mode = mode; this.owner = owner; this.racers = [];
    this.phase = 'lobby'; this.from = this.now(); this.strayed = this.scored = 0;
    this.add(this.party.me.uid);
    this.onPlace(course, this.me!.slot);
  }

  private add(uid: string) {
    if (this.racers.some(r => r.uid === uid)) return;
    const p = uid === this.party.me.uid ? this.party.me : this.party.players.get(uid); if (!p) return;
    this.racers.push({ uid, name: p.name, color: Math.max(0, p.color), slot: p.id, progress: new Progress(this.course!), points: 0, time: 0, done: false, out: false, lost: 0 });
  }

  get organizer() { return this.owner === this.party.me.uid; }
  /** Départ avec ceux qui ont répondu. */
  go() {
    if (this.phase !== 'lobby' || !this.organizer) return;
    if (this.racers.length < 2) { this.stop('Course annulée', 'Personne n\'a rejoint la ligne de départ'); return; }
    this.send('go', { r: this.racers.map(r => r.uid) }); this.count();
  }
  private count() { this.phase = 'count'; this.zero = this.now() + COUNT; this.shown = 9; this.pending.clear(); }

  /** Abandon, ou retrait avant le départ. */
  quit() {
    if (this.phase === 'lobby') this.send(this.organizer ? 'cancel' : 'out');
    else if (this.active && this.me && !this.me.done) this.send('end', { s: 0, p: this.me.points, o: true });
    if (this.active) this.stop();
  }
  private stop(title = '', sub = '') { this.phase = 'idle'; this.racers = []; this.course = null; this.strayed = 0; this.onEnd(); if (title) this.notify(title, sub); }

  private send(k: string, more: object = {}) { this.party.race({ k, id: this.id, ...more }); }

  // ------------------------------------------------------------ messages
  private hear(p: Player, m: Record<string, unknown>) {
    const id = String(m.id).slice(0, 12), mine = id === this.id && this.active;
    if (m.k === 'open') {
      const course = this.courses.find(c => c.name === m.c); if (!course) return;
      const invite: Invite = { id, from: p, course, mode: m.m === 'tricks' ? 'tricks' : 'time', until: this.now() + WAIT - 2000 };
      // deux propositions en même temps : une seule reste
      const yields = this.phase === 'lobby' && this.organizer && this.racers.length === 1 && p.uid < this.party.me.uid;
      if (yields) this.stop();
      if (this.active && !this.me?.done || this.invite) { this.party.race({ k: 'out', id, why: 'busy' }); return; }
      this.invite = invite; return;
    }
    if (m.k === 'cancel' && this.invite?.id === id) { this.invite = null; return; }
    if (!mine) return;
    const r = this.racers.find(q => q.uid === p.uid);
    if (m.k === 'in' && this.phase === 'lobby') { this.add(p.uid); this.answered(p.uid); }
    else if (m.k === 'out' && this.phase === 'lobby') {
      this.racers = this.racers.filter(q => q !== r);
      if (this.organizer) this.notify(p.name, m.why === 'busy' ? 'est déjà en course' : 'ne court pas cette fois');
      this.answered(p.uid);
    } else if (m.k === 'go' && this.phase === 'lobby' && p.uid === this.owner && Array.isArray(m.r)) {
      const list = m.r.map(String);
      if (!list.includes(this.party.me.uid)) { this.stop('Course partie sans toi', ''); return; }
      for (const uid of list) this.add(uid);
      this.racers = this.racers.filter(q => list.includes(q.uid));
      this.count();
    } else if (m.k === 'cancel' && this.phase === 'lobby' && p.uid === this.owner) this.stop('Course annulée', `${p.name} a changé d'avis`);
    else if (m.k === 'pts' && r && !r.done) r.points = this.number(m.p);
    else if (m.k === 'end' && r && !r.done) {
      r.points = this.number(m.p); r.time = this.number(m.s); r.out = m.o === true || (this.mode === 'time' && r.time < 5); r.done = true;
      this.onFinish(r);
    }
  }
  private number(v: unknown) { const n = Number(v); return Number.isFinite(n) ? Math.min(1e7, Math.max(0, n)) : 0; }
  private answered(uid: string) { this.pending.delete(uid); if (this.organizer && !this.pending.size) this.go(); }

  // ------------------------------------------------------------ course
  /** À chaque image, même en pause : le chrono ne s'arrête pas. */
  update(dt: number, airborne: boolean) {
    const now = this.now(), { party } = this;
    if (this.invite && (now > this.invite.until || !party.players.has(this.invite.from.uid))) this.decline();
    if (!this.active) return;
    if (party.status === 'off') { this.stop(); return; }
    for (const r of this.racers) if (r.uid !== party.me.uid) r.lost = party.players.has(r.uid) ? 0 : r.lost + dt;
    if (this.phase === 'lobby') {
      for (const uid of [...this.pending]) if (!party.players.has(uid)) this.answered(uid);
      if (!this.active || this.phase !== 'lobby') return;
      if (this.organizer) { if (now - this.from > WAIT) this.go(); }
      else if (now - this.from > WAIT + 8000 || (this.racers.find(r => r.uid === this.owner)?.lost ?? 9) > 6) this.stop('Course annulée', 'Plus de nouvelles de l\'organisateur');
      return;
    }
    if (this.phase === 'count') {
      const left = Math.ceil((this.zero - now) / 1000);
      if (left < this.shown) { this.shown = left; this.onCount(Math.max(0, left)); }
      if (now < this.zero) return;
      this.phase = 'run';
    }
    const c = this.course!, me = this.me!, limit = this.limit, t = this.elapsed;
    for (const r of this.racers) {
      if (r.done) continue;
      const at = this.where(r.uid), before = r.progress.s;
      if (at) r.progress.update(at.x, at.z);
      if (r === me) {
        const over = r.progress.s - c.finish;
        if (over >= 0) this.end(Math.max(0.01, t - dt * Math.min(1, over / Math.max(0.01, r.progress.s - before))), false);
        else if (t > limit) this.end(limit, this.mode === 'time');
      } else if (r.lost > 12 || t > limit + 8) { r.done = r.out = true; }
    }
    if (me.done) {
      // répétée tant que d'autres courent : elle a pu se perdre pendant un changement de relais
      this.strayed = 0; this.told += dt;
      if (this.told > 3 && this.racers.some(r => !r.done)) { this.told = 0; this.report(); }
      return;
    }
    const off = me.progress.off > c.half + 2;
    if (off ? !airborne : true) this.strayed = Math.max(0, Math.min(FREE + 1, this.strayed + (off ? dt : -2 * dt)));
  }

  private end(time: number, out: boolean) {
    const me = this.me!; me.time = time; me.out = out; me.done = true;
    this.told = 0; this.report(); this.onFinish(me);
  }
  private report() { const me = this.me!; this.send('end', { s: me.time, p: me.points, o: me.out }); }

  /** Figure réussie. Renvoie faux si elle ne compte pas. */
  trick(score: number) {
    const me = this.me; if (!this.racing || this.mode !== 'tricks' || !me) return true;
    if (this.scored && me.progress.s < this.scored + AHEAD) return false;
    this.scored = Math.max(LINE, me.progress.s); me.points += score; this.send('pts', { p: me.points });
    return true;
  }
}
