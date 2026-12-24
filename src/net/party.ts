import type { DataConnection, Peer } from 'peerjs';
import { cleanLook } from '../player/look';

const PREFIX = 'orcieres-ski-', VERSION = 5, LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';
export const MAX_TEXT = 140;
export const MAX_PLAYERS = 10;
const SILENCE = 45000;             // sans nouvelles, un joueur est considéré comme parti (ms)

/** `look` : tenue choisie, vide pour la tenue d'origine à sa couleur. */
export interface Player { uid: string; id: number; name: string; color: number; look: string; }
export type Status = 'off' | 'connecting' | 'on' | 'failed';
/** Message échangé ; `at` : heure locale (ms). */
export interface Line { uid: string; name: string; color: number; text: string; at: number; }
type Outcome = 'ok' | 'absent' | 'taken' | 'refused' | 'failed';
interface Hello { t: 'hi'; v: number; uid: string; name: string; color: number; look: string; }
interface Link { conn: DataConnection; player: Player | null; seen: number; words: number; spoke: number; }

const pause = (ms: number) => new Promise<void>(next => setTimeout(next, ms));
const random = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), v => LETTERS[v % LETTERS.length]).join('');
export const cleanName = (v: unknown) => String(v ?? '').replace(/[\p{C}\s]+/gu, ' ').trim().slice(0, 16) || 'Skieur';
export const cleanText = (v: unknown) => String(v ?? '').replace(/[\p{Cc}\p{Cf}\s]+/gu, c => c.includes('\u200d') ? '\u200d' : ' ').slice(0, MAX_TEXT);
export const validCode = (v: string) => /^[a-z0-9]{6,12}$/.test(v);

/**
 * Partie entre amis, de navigateur à navigateur (WebRTC). Un joueur relaie les autres ;
 * s'il s'en va, le premier à revenir sur le même lien prend sa place.
 */
export class Party {
  status: Status = 'off';
  code = '';
  error = '';
  host = false;
  /** Partie visible dans la liste des parties ouvertes ; décidé par celui qui relaie. */
  listed = false;
  /** Partie ouverte d'office, pour qu'on puisse nous rejoindre ; `quiet` : personne n'est encore venu, rien ne l'affiche. */
  auto = false; quiet = false;
  /** État à montrer : une partie où l'on est seul sans l'avoir demandée n'existe pas pour le joueur. */
  get shown(): Status { return this.quiet ? 'off' : this.status; }
  me: Player = { uid: random(10), id: 0, name: 'Skieur', color: -1, look: '' };
  readonly players = new Map<string, Player>();
  onChange: () => void = () => { };
  onArrival: (p: Player) => void = () => { };
  onLeave: (p: Player) => void = () => { };
  onFrame: (p: Player, data: DataView) => void = () => { };
  /** Nom ou tenue changés. */
  onLook: (p: Player) => void = () => { };
  /** Message en cours d'écriture, puis terminé. */
  onSay: (p: Player, text: string, done: boolean) => void = () => { };
  onLifts: (s: number[]) => void = () => { };
  /** Messages échangés avant notre arrivée. */
  onLog: (lines: Line[]) => void = () => { };
  /** Derniers messages, transmis aux nouveaux venus par celui qui relaie. */
  log: () => Line[] = () => [];
  /** Course : invitation, départ, points, arrivée. */
  onRace: (p: Player, m: Record<string, unknown>) => void = () => { };
  /** Fiche d'un joueur, et la nôtre. */
  onCard: (p: Player, m: Record<string, unknown>) => void = () => { };
  card: () => object = () => ({});
  /** Un joueur nous a heurtés : élan reçu (m/s). */
  onBump: (p: Player, x: number, z: number) => void = () => { };
  /** Position des remontées, envoyée par celui qui relaie. */
  lifts: () => number[] = () => [];

  private peer: Peer | null = null;
  private links = new Set<Link>();
  private run = 0;
  private hushed = 0;
  private beats = 0;
  private alone = 0;

  constructor() {
    setInterval(() => this.beat(), 4000);
    addEventListener('pagehide', () => this.close());
  }

  create(name: string, listed = false) {
    // déjà ouverte en silence : on la montre
    if (this.quiet && this.status === 'on') { this.auto = this.quiet = false; this.listed = listed; this.me.name = cleanName(name); this.onChange(); return; }
    this.auto = this.quiet = false; this.listed = listed; return this.enter(random(8), name, true);
  }
  /** Skie seul, mais joignable depuis la liste des joueurs connectés. */
  welcomeAll(name: string) { this.auto = this.quiet = this.listed = true; return this.enter(random(8), name, true); }
  /** `listed` : choisie dans la liste des parties ouvertes. */
  join(code: string, name: string, listed = false) { this.auto = this.quiet = false; this.listed = listed; return this.enter(code, name, false); }

  leave() { this.run++; this.close(); this.players.clear(); this.code = ''; this.host = this.auto = this.quiet = false; this.set('off'); }

  /** Dernière trame du joueur local. */
  send(data: Uint8Array<ArrayBuffer>) {
    if (this.status !== 'on') return;
    data[0] = this.me.id;
    for (const l of this.links) if (l.player) this.push(l, data.buffer.slice(0, data.byteLength));
  }

  /** Ce qu'on est en train d'écrire, lettre après lettre. */
  say(text: string, done: boolean) {
    if (this.status !== 'on') return;
    this.tell({ t: 'say', uid: this.me.uid, x: cleanText(text), d: done });
  }
  private heard(p: Player | undefined, m: Record<string, unknown>) { if (p) this.onSay(p, cleanText(m.x), m.d === true); }

  /** Nouveau nom ou nouvelle tenue, en cours de partie ou non. */
  present(name: string, look: string) {
    this.me.name = cleanName(name); this.me.look = look;
    if (this.status === 'on') { this.tell({ t: 'look', uid: this.me.uid, name: this.me.name, look }); this.onChange(); }
  }
  private dressed(p: Player | undefined, m: Record<string, unknown>) { if (p) { p.name = cleanName(m.name); p.look = cleanLook(m.look); this.onLook(p); this.onChange(); } }

  /** Envoie nos progrès aux autres. */
  shareCard() { if (this.status === 'on' && this.players.size) this.tell({ ...this.card(), t: 'card', uid: this.me.uid }); }

  /** Montre ou cache la partie dans la liste. */
  list(on: boolean) { this.listed = on; if (this.status === 'on' && this.host) this.tell({ t: 'open', o: on }); this.onChange(); }

  /** Prévient un joueur qu'on vient de le heurter. */
  bump(to: string, x: number, z: number) { if (this.status === 'on') this.tell({ t: 'bump', uid: this.me.uid, to, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 }); }
  private bumped(p: Player | undefined, m: Record<string, unknown>) {
    const x = Number(m.x), z = Number(m.z), l = Math.hypot(x, z); if (!p || m.to !== this.me.uid || !Number.isFinite(l)) return;
    const k = Math.min(1, 9 / (l || 1)); this.onBump(p, x * k, z * k);
  }

  race(m: object) { if (this.status === 'on') this.tell({ ...m, t: 'race', uid: this.me.uid }); }

  private set(s: Status, error = '') { this.status = s; this.error = error; this.onChange(); }

  private async enter(code: string, name: string, fresh: boolean) {
    const run = ++this.run;
    this.close(); this.players.clear();
    this.code = code; this.me.name = cleanName(name);
    this.set('connecting');
    for (let tries = 0; tries < 9; tries++) {
      let r: Outcome = fresh ? 'absent' : await this.tryJoin(code, run);
      if (run !== this.run) return;
      if (r === 'refused') return;
      // personne sur ce lien : on ouvre la partie soi-même
      if (r === 'absent') r = await this.tryHost(code, run);
      if (run !== this.run) return;
      if (r === 'ok') { this.set('on'); return; }
      await pause(500 + Math.random() * 1200);
      if (run !== this.run) return;
    }
    if (this.quiet) { this.leave(); return; }
    this.close();
    this.set('failed', 'Connexion impossible. Le réseau bloque peut-être les échanges directs entre joueurs.');
  }

  private async open(id: string | null) {
    const { Peer } = await import('peerjs');
    this.close();
    const peer = this.peer = id ? new Peer(id, { debug: 0 }) : new Peer({ debug: 0 });
    // l'annuaire ne sert qu'aux nouveaux venus : on y revient sans couper la partie
    peer.on('disconnected', () => setTimeout(() => { if (this.peer === peer && !peer.destroyed) peer.reconnect(); }, 2500));
    return peer;
  }

  private async tryHost(code: string, run: number): Promise<Outcome> {
    const peer = await this.open(PREFIX + code);
    return new Promise<Outcome>(done => {
      const late = setTimeout(() => done('failed'), 10000);
      peer.on('open', () => {
        clearTimeout(late);
        if (run !== this.run) return;
        this.host = true; this.me.id = 0;
        if (this.me.color < 0) this.me.color = 0;
        for (const p of this.players.values()) this.onLeave(p);
        this.players.clear();
        done('ok');
      });
      peer.on('error', e => { clearTimeout(late); done(e.type === 'unavailable-id' ? 'taken' : 'failed'); });
      peer.on('connection', conn => this.welcome(conn));
    });
  }

  private async tryJoin(code: string, run: number): Promise<Outcome> {
    const peer = await this.open(null);
    return new Promise<Outcome>(done => {
      const late = setTimeout(() => done('failed'), 12000);
      const end = (r: Outcome) => { clearTimeout(late); done(r); };
      peer.on('error', e => end(e.type === 'peer-unavailable' ? 'absent' : 'failed'));
      peer.on('open', () => {
        if (this.links.size) return;
        const conn = peer.connect(PREFIX + code, { serialization: 'raw', reliable: true });
        const link: Link = { conn, player: { uid: '', id: 0, name: '', color: 0, look: '' }, seen: performance.now(), words: 0, spoke: 0 };
        this.links.add(link);
        conn.on('open', () => this.push(link, JSON.stringify({ t: 'hi', v: VERSION, uid: this.me.uid, name: this.me.name, color: this.me.color, look: this.me.look } satisfies Hello)));
        conn.on('data', raw => {
          if (run !== this.run) return;
          link.seen = performance.now();
          if (typeof raw !== 'string') { this.frame(raw); return; }
          const m = this.parse(raw); if (!m) return;
          if (m.t === 'no') { this.run++; this.close(); this.set('failed', m.why === 'full' ? `La partie est complète (${MAX_PLAYERS} joueurs).` : 'Versions du jeu différentes : rechargez tous la page.'); end('refused'); }
          else if (m.t === 'in') {
            this.host = false; this.me.id = Number(m.id); this.me.color = Number(m.color); this.listed = m.o === true; this.auto = m.a === true;
            const list = this.roster(m.players);
            for (const p of [...this.players.values()]) if (!list.some(q => q.uid === p.uid)) this.remove(p);
            for (const p of list) this.players.set(p.uid, p);
            this.hushed = performance.now() + 4000;
            end('ok');
          } else if (m.t === 'join') this.roster([m.p]).forEach(p => this.add(p));
          else if (m.t === 'bye') { const p = this.players.get(String(m.uid)); if (p) this.remove(p); }
          else if (m.t === 'say') this.heard(this.players.get(String(m.uid)), m);
          else if (m.t === 'look') this.dressed(this.players.get(String(m.uid)), m);
          else if (m.t === 'race') { const p = this.players.get(String(m.uid)); if (p) this.onRace(p, m); }
          else if (m.t === 'bump') this.bumped(this.players.get(String(m.uid)), m);
          else if (m.t === 'card') { const p = this.players.get(String(m.uid)); if (p) this.onCard(p, m); }
          else if (m.t === 'open') { this.listed = m.o === true; this.onChange(); }
          else if (m.t === 'lifts' && Array.isArray(m.s)) this.onLifts(m.s.map(Number));
          else if (m.t === 'log' && Array.isArray(m.m)) this.onLog(this.lines(m.m));
        });
        const lost = () => { if (this.peer === peer && this.status === 'on') void this.recover(); };
        conn.on('close', lost); conn.on('error', lost);
      });
    });
  }

  /** Celui qui relayait est parti : tout le monde revient sur le lien, l'un après l'autre. */
  private async recover() {
    const run = ++this.run, { code, me } = this;
    this.close(); this.set('connecting');
    await pause(me.id * 700);
    if (run === this.run) await this.enter(code, me.name, false);
  }

  /** Nouveau venu, côté relais. */
  private welcome(conn: DataConnection) {
    const link: Link = { conn, player: null, seen: performance.now(), words: 0, spoke: 0 };
    this.links.add(link);
    const gone = () => {
      if (!this.links.delete(link) || !link.player) return;
      const p = link.player;
      this.tell({ t: 'bye', uid: p.uid }); this.remove(p);
    };
    conn.on('close', gone); conn.on('error', gone);
    conn.on('data', raw => {
      link.seen = performance.now();
      if (typeof raw !== 'string') {
        if (!link.player || !(raw instanceof ArrayBuffer) || raw.byteLength > 400) return;
        new Uint8Array(raw)[0] = link.player.id;      // chacun ne parle que pour soi
        for (const l of this.links) if (l !== link && l.player) this.push(l, raw);
        this.frame(raw);
        return;
      }
      const m = this.parse(raw);
      if ((m?.t === 'say' || m?.t === 'race' || m?.t === 'look' || m?.t === 'card' || m?.t === 'bump') && link.player) {
        // au plus une dizaine d'envois par seconde et par joueur
        const now = performance.now(); link.words = Math.max(0, link.words - (now - link.spoke) / 100); link.spoke = now;
        if (link.words > 12) return;
        link.words++;
        const uid = link.player.uid, s = JSON.stringify(m.t === 'race' || m.t === 'card' || m.t === 'bump' ? { ...m, uid } : m.t === 'look' ? { t: 'look', uid, name: cleanName(m.name), look: cleanLook(m.look) } : { t: 'say', uid, x: cleanText(m.x), d: m.d === true });
        for (const l of this.links) if (l !== link && l.player) this.push(l, s);
        if (m.t === 'race') this.onRace(link.player, m); else if (m.t === 'bump') this.bumped(link.player, m); else if (m.t === 'card') this.onCard(link.player, m); else if (m.t === 'look') this.dressed(link.player, m); else this.heard(link.player, m);
        return;
      }
      if (m?.t !== 'hi' || link.player) return;
      const refuse = (why: string) => { this.push(link, JSON.stringify({ t: 'no', why })); setTimeout(() => conn.close(), 600); };
      if (m.v !== VERSION) { refuse('version'); return; }
      const uid = String(m.uid).slice(0, 16);
      // retour après une coupure : l'ancienne liaison laisse la place
      for (const l of this.links) if (l.player?.uid === uid) { this.links.delete(l); this.players.delete(uid); l.conn.close(); }
      if (uid === this.me.uid || this.players.size + 1 >= MAX_PLAYERS) { refuse('full'); return; }
      const others = [this.me, ...this.players.values()], free = (key: 'id' | 'color', from: number) => { let n = from; while (others.some(p => p[key] === n)) n++; return n; };
      const wish = Number(m.color), color = Number.isInteger(wish) && wish >= 0 && wish < MAX_PLAYERS && !others.some(p => p.color === wish) ? wish : free('color', 0);
      const p: Player = { uid, id: free('id', 1), name: cleanName(m.name), color, look: cleanLook(m.look) };
      this.push(link, JSON.stringify({ t: 'in', id: p.id, color, players: others, o: this.listed, a: this.auto }));
      this.push(link, JSON.stringify({ t: 'lifts', s: this.lifts() }));
      // en ancienneté plutôt qu'en heure : les horloges diffèrent d'un appareil à l'autre
      const past = this.log().slice(-48).map(l => ({ u: l.uid, n: l.name, c: l.color, x: l.text, a: Math.round(Date.now() - l.at) }));
      for (let i = 0; i < past.length; i += 12) this.push(link, JSON.stringify({ t: 'log', m: past.slice(i, i + 12) }));
      this.tell({ t: 'join', p });
      link.player = p;
      this.add(p);
    });
  }

  private lines(list: unknown[]): Line[] {
    return list.slice(0, 12).map(v => { const l = v as Record<string, unknown> | null; return { uid: String(l?.u).slice(0, 16), name: cleanName(l?.n), color: Math.abs(Number(l?.c) || 0) % MAX_PLAYERS | 0, text: cleanText(l?.x).trim(), at: Date.now() - Math.max(0, Math.min(864e5, Number(l?.a) || 0)) }; }).filter(l => l.text);
  }

  private roster(list: unknown): Player[] {
    if (!Array.isArray(list)) return [];
    return list.slice(0, MAX_PLAYERS).map(p => ({ uid: String(p?.uid).slice(0, 16), id: Number(p?.id) & 255, name: cleanName(p?.name), color: (Number(p?.color) || 0) % MAX_PLAYERS, look: cleanLook(p?.look) })).filter(p => p.uid !== this.me.uid);
  }

  private add(p: Player) {
    const known = this.players.has(p.uid);
    this.players.set(p.uid, p); this.quiet = false;
    this.onChange();
    if (!known && performance.now() > this.hushed) this.onArrival(p);
  }
  private remove(p: Player) { if (this.players.delete(p.uid)) { this.onLeave(p); this.onChange(); } }

  private frame(raw: unknown) {
    if (!(raw instanceof ArrayBuffer) || raw.byteLength < 26) return;
    const id = new Uint8Array(raw)[0];
    for (const p of this.players.values()) if (p.id === id) { this.onFrame(p, new DataView(raw)); return; }
  }

  private parse(raw: string): Record<string, unknown> | null {
    if (raw.length > 4000) return null;
    try { const m = JSON.parse(raw); return m && typeof m === 'object' ? m : null; } catch { return null; }
  }

  private push(l: Link, data: string | ArrayBuffer) {
    if (!l.conn.open) return;
    // liaison saturée : une position périmée ne vaut pas la peine d'attendre
    if (typeof data !== 'string' && (l.conn.dataChannel?.bufferedAmount ?? 0) > 16000) return;
    try { l.conn.send(data); } catch { /* fermeture en cours */ }
  }
  private tell(m: object) { const s = JSON.stringify(m); for (const l of this.links) if (l.player) this.push(l, s); }

  private beat() {
    if (this.status !== 'on') return;
    // les autres sont partis pour de bon : on redevient un skieur seul, toujours joignable
    this.alone = this.players.size ? 0 : this.alone + 1;
    if (this.auto && !this.quiet && this.alone > 1) { this.quiet = true; this.onChange(); }
    this.tell(this.host && this.beats++ % 2 ? { t: 'lifts', s: this.lifts() } : { t: 'p' });
    for (const l of [...this.links]) if (performance.now() - l.seen > SILENCE) l.conn.close();
  }

  private close() { const p = this.peer; this.peer = null; this.links.clear(); p?.destroy(); }
}
