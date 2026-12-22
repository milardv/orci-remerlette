import * as THREE from 'three';
import qrcode from 'qrcode-generator';
import { Party, cleanName, cleanText, validCode, MAX_PLAYERS, type Player } from '../net/party';
import { ACTIVITY, COLORS, Friend, pack, type Local } from '../net/friends';
import type { LiftRuntime, LiftSystem } from '../world/lifts';
import type { SnowTracks } from '../player/tracks';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const PERIOD = 1 / 14;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const away = (d: number) => d < 15 ? 'tout près' : d < 1000 ? `${Math.round(d / 10) * 10} m` : `${(d / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`;

const QUICK = ['On se rejoint ?', 'Télésiège !', 'Attends-moi', 'Regarde ça !', 'On va boire une bière ?', 'Par ici', 'Trop bien', 'Bien joué !'];
interface Bubble { root: HTMLElement; left: number; typing: boolean; }
const bubble = (): Bubble => ({ root: el('p', 'bubble'), left: 0, typing: false });

export interface Mark { x: number; z: number; heading: number; color: string; name: string; state: string; }

/** Jeu entre amis : invitation, liste des joueurs, repères au-dessus des skieurs. */
export class Crew {
  readonly party = new Party();
  readonly friends = new Map<string, Friend>();
  /** Demande de rejoindre un ami sur le domaine. */
  onVisit: (f: Friend) => void = () => { };
  onClose: () => void = () => { };
  /** On commence à écrire : les touches de jeu sont relâchées. */
  focus: () => void = () => { };
  notify: (title: string, sub: string) => void = () => { };
  private invited = '';
  private clock = 0; private listClock = 0;
  private tags = new Map<Friend, { root: HTMLElement; far: HTMLElement; bubble: Bubble }>();
  private mine = { root: el('div', 'mate me off'), bubble: bubble() };
  private log: { row: HTMLElement; left: number }[] = [];
  private typed = ''; private typeTimer = 0;
  private v = new THREE.Vector3();
  private rows = new Map<string, HTMLElement>();

  constructor(private scene: THREE.Scene, private lifts: LiftSystem) {
    const { party } = this, name = $<HTMLInputElement>('party-name');
    party.lifts = () => lifts.marks;
    party.onLifts = s => lifts.follow(s);
    party.onChange = () => this.render();
    party.onArrival = p => this.notify(p.name, 'a rejoint la partie');
    party.onLeave = p => this.notify(p.name, 'a quitté la partie');
    party.onFrame = (p, d) => {
      let f = this.friends.get(p.uid);
      // même joueur revenu avec une autre couleur : on refait son skieur
      if (f && f.player.color !== p.color) { this.drop(p.uid); f = undefined; }
      if (!f) this.friends.set(p.uid, f = new Friend(p, this.scene));
      // revenu après une coupure avec une autre tenue
      const changed = f.player.look !== p.look; f.player = p; if (changed) f.dress();
      f.receive(d);
    };
    party.onLook = p => {
      const f = this.friends.get(p.uid); if (!f) return;
      f.player = p; f.dress();
      const t = this.tags.get(f); if (t) t.root.children[1].textContent = p.name;
    };
    party.onSay = (p, text, done) => this.hear(p, text, done);
    this.bindChat();
    try { name.value = localStorage.getItem('om.name') ?? ''; } catch { /* stockage refusé */ }
    this.invited = Crew.codeFrom(location.hash);
    $('party-form').onsubmit = e => {
      e.preventDefault();
      const n = cleanName(name.value); name.value = n; party.me.name = n;
      try { localStorage.setItem('om.name', n); } catch { /* stockage refusé */ }
      if (this.invited) void party.join(this.invited, n); else void party.create(n);
    };
    $('party-new').onclick = () => { this.invited = ''; this.address(''); this.render(); };
    $('party-copy').onclick = async () => {
      const b = $('party-copy'), field = $<HTMLInputElement>('party-link');
      try { await navigator.clipboard.writeText(field.value); } catch { field.select(); document.execCommand('copy'); }
      b.textContent = 'Copié'; setTimeout(() => { b.textContent = 'Copier le lien'; }, 1600);
    };
    $('party-share').hidden = !navigator.share;
    $('party-share').onclick = () => { navigator.share({ title: 'Orcières Merlette', text: 'Viens skier avec moi à Orcières', url: this.link }).catch(() => { }); };
    $('party-leave').onclick = () => { party.leave(); this.invited = ''; this.address(''); };
    $('party-done').onclick = $('party-close').onclick = () => this.onClose();
    addEventListener('hashchange', () => { const c = Crew.codeFrom(location.hash); if (c && c !== party.code) location.reload(); });
    this.render();
  }

  // ------------------------------------------------------------ messages
  private bindChat() {
    const form = $<HTMLFormElement>('chat'), field = $<HTMLInputElement>('chat-text');
    this.mine.root.style.setProperty('--c', COLORS[0]); this.mine.root.append(this.mine.bubble.root); $('mates').append(this.mine.root);
    // les potes voient le texte s'écrire
    field.oninput = () => {
      this.show(this.mine.bubble, field.value, false);
      if (!this.typeTimer) this.typeTimer = window.setTimeout(() => { this.typeTimer = 0; if (!form.hidden && field.value !== this.typed) this.party.say(this.typed = field.value, false); }, 110);
    };
    field.onkeydown = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); this.hush(); } };
    form.onsubmit = e => { e.preventDefault(); const text = cleanText(field.value).trim(); if (text) this.tell(text); else this.hush(); };
    $('chat-close').onclick = () => this.hush();
    for (const text of QUICK) { const b = el('button', '', text) as HTMLButtonElement; b.type = 'button'; b.onclick = () => this.tell(text); $('chat-quick').append(b); }
  }

  /** Ouvre la ligne de message. */
  write() {
    if (this.party.status !== 'on') { this.notify('Personne à qui parler', 'Crée une partie avec des potes'); return; }
    this.focus();
    const field = $<HTMLInputElement>('chat-text'); field.value = this.typed = '';
    $('chat').hidden = false; field.focus();
  }

  private tell(text: string) {
    this.party.say(text, true); this.show(this.mine.bubble, text, true); this.note(this.party.me, text);
    this.typed = ''; $<HTMLInputElement>('chat-text').value = ''; this.hush();
  }

  /** Ferme la ligne ; un message abandonné disparaît chez les autres. */
  hush() {
    const form = $('chat'); if (form.hidden) return;
    form.hidden = true; $('chat-text').blur();
    if (this.typed) { this.party.say('', false); this.typed = ''; }
    if (this.mine.bubble.typing) this.show(this.mine.bubble, '', false);
  }

  private hear(p: Player, text: string, done: boolean) {
    const f = this.friends.get(p.uid);
    if (f) this.show(this.tag(f).bubble, text, done);
    if (done && text.trim()) this.note(p, text);
  }

  private show(b: Bubble, text: string, done: boolean) {
    b.root.textContent = text; b.typing = !done && !!text;
    b.root.classList.toggle('typing', b.typing);
    b.left = !text ? 0 : done ? 4 + text.length * 0.07 : 12;
    b.root.classList.toggle('show', !!text);
  }

  private note(p: Player, text: string) {
    const row = el('div'); row.style.setProperty('--c', COLORS[Math.max(0, p.color)]); row.append(el('b', '', p.name), ` ${text}`);
    $('chat-log').append(row); this.log.push({ row, left: 14 });
    if (this.log.length > 5) this.log.shift()!.row.remove();
  }

  /** Efface les bulles et les lignes anciennes. */
  talk(dt: number) {
    for (const b of [this.mine.bubble, ...[...this.tags.values()].map(t => t.bubble)]) if (b.left > 0 && (b.left -= dt) <= 0) this.show(b, '', false);
    for (const l of this.log) l.left -= dt;
    while (this.log.length && this.log[0].left <= 0) this.log.shift()!.row.remove();
  }

  /** Arrivée par un lien d'invitation. */
  get asked() { return !!this.invited && this.party.status === 'off'; }
  private static codeFrom(hash: string) { const c = new URLSearchParams(hash.slice(1)).get('partie') ?? ''; return validCode(c) ? c : ''; }
  private get link() { return `${location.origin}${location.pathname}#partie=${this.party.code}`; }
  private address(code: string) { history.replaceState(null, '', code ? `#partie=${code}` : location.pathname + location.search); }

  private render() {
    const { party } = this, s = party.status, on = s === 'on' || (s === 'connecting' && this.friends.size > 0);
    $('party-form').hidden = on || s === 'connecting';
    $('party-wait').hidden = on || s !== 'connecting';
    $('party-room').hidden = !on;
    $('party-error').textContent = s === 'failed' ? party.error : '';
    $('party-go').textContent = this.invited ? 'Rejoindre la partie' : 'Créer une partie';
    $('party-new').hidden = !this.invited;
    $('party-intro').textContent = this.invited ? 'On t\'attend sur les pistes. Choisis un nom, puis rejoins la partie.' : 'Crée une partie, puis envoie le lien ou fais scanner le QR code à tes potes.';
    if (on) {
      const field = $<HTMLInputElement>('party-link');
      if (field.value !== this.link) { field.value = this.link; this.address(party.code); this.draw(this.link); }
      $('party-local').hidden = !/^(localhost|127\.|\[::1\])/.test(location.hostname);
    }
    this.listClock = 0;
    this.list();
  }

  private draw(text: string) {
    const qr = qrcode(0, 'M'); qr.addData(text); qr.make();
    const n = qr.getModuleCount(), size = n + 8, c = $<HTMLCanvasElement>('party-qr'), px = Math.floor(480 / size), g = c.getContext('2d')!;
    c.width = c.height = size * px;
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#0c1520';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) g.fillRect((x + 4) * px, (y + 4) * px, px, px);
  }

  private state(f: Friend | undefined) {
    if (!f?.present) return 'Au menu';
    if (f.paused) return 'En pause';
    return f.lift ? `${f.lift.label} ${f.lift.data.name}` : ACTIVITY[f.activity];
  }

  /** Joueurs dans la fenêtre d'invitation et sous la mini-carte. */
  private list(focus?: THREE.Vector3) {
    const { party } = this, box = $('party-list'), hud = $('crew'), players = [...party.players.values()];
    hud.classList.toggle('hidden', party.status === 'off' || party.status === 'failed');
    hud.replaceChildren();
    if (!players.length) hud.append(el('small', '', party.status === 'connecting' ? 'Connexion…' : 'Partie ouverte · en attente des potes'));
    document.querySelectorAll<HTMLElement>('.race-open').forEach(b => { b.hidden = !players.length; });
    $('party-count').textContent = `Dans la partie · ${players.length + 1} / ${MAX_PLAYERS}`;
    const keep = new Set<string>();
    const row = (uid: string, name: string, color: number, sub: string, go?: () => void) => {
      keep.add(uid);
      let r = this.rows.get(uid);
      if (!r) {
        this.rows.set(uid, r = el('li')); r.append(el('i'), el('b'), el('small'));
        if (go) { const b = el('button', 'link', 'Rejoindre'); r.append(b); }
        box.append(r);
      }
      r.style.setProperty('--c', COLORS[color]);
      r.children[1].textContent = name; r.children[2].textContent = sub;
      const b = r.children[3] as HTMLButtonElement | undefined;
      if (b) { b.onclick = go!; b.hidden = !this.friends.get(uid)?.present; }
    };
    if (party.status !== 'off') row(party.me.uid, `${party.me.name} (toi)`, Math.max(0, party.me.color), '');
    for (const p of players) {
      const f = this.friends.get(p.uid);
      row(p.uid, p.name, p.color, this.state(f), () => { const g = this.friends.get(p.uid); if (g?.present) this.onVisit(g); });
      const line = el('div'); line.style.setProperty('--c', COLORS[p.color]);
      line.append(el('i'), el('b', '', p.name), el('span', '', f?.present && focus ? away(f.pos.distanceTo(focus)) : ''), el('small', '', this.state(f)));
      hud.append(line);
    }
    for (const [uid, r] of this.rows) if (!keep.has(uid)) { r.remove(); this.rows.delete(uid); }
  }

  /** Repères des amis présents sur le domaine, pour les deux cartes. */
  get marks(): (Mark & { id: string; friend: Friend })[] {
    return [...this.friends.values()].filter(f => f.present).map(f => ({ id: f.player.uid, friend: f, x: f.pos.x, z: f.pos.z, heading: f.heading, color: COLORS[f.player.color], name: f.player.name, state: this.state(f) }));
  }

  /** Amis sur le même siège ou la même perche. */
  aboard(l: LiftRuntime, s: number, reach = 3) { return [...this.friends.values()].filter(f => f.guest?.lift === l && this.lifts.gap(l, f.guest.s, s) < reach); }

  send(dt: number, local: () => Local) {
    if (this.party.status !== 'on' || !this.party.players.size) return;
    this.clock += dt;
    if (this.clock < PERIOD) return;
    this.clock = Math.min(this.clock - PERIOD, PERIOD);
    this.party.send(pack(local()));
  }

  update(dt: number, focus: THREE.Vector3, tracks: SnowTracks) {
    for (const [uid, f] of this.friends) {
      f.gone = this.party.players.has(uid) ? 0 : f.gone + dt;
      if (f.gone > (this.party.status === 'connecting' ? 20 : 0.2)) { this.drop(uid); continue; }
      f.update(focus, this.lifts, tracks);
    }
    this.lifts.guests = [...this.friends.values()].flatMap(f => f.guest ?? []);
    if ((this.listClock -= dt) <= 0) { this.listClock = 0.5; if (this.party.status !== 'off') this.list(focus); }
  }

  private tag(f: Friend) {
    let t = this.tags.get(f);
    if (!t) {
      const root = el('div', 'mate off'), far = el('small'), b = bubble(); root.style.setProperty('--c', COLORS[f.player.color]);
      root.append(b.root, el('b', '', f.player.name), far); $('mates').append(root);
      this.tags.set(f, t = { root, far, bubble: b });
    }
    return t;
  }

  /** Noms et bulles au-dessus des skieurs ; `me` : le sien, tant qu'il est visible. */
  label(camera: THREE.PerspectiveCamera, focus: THREE.Vector3, me: THREE.Vector3 | null = null) {
    const own = this.mine.root, talking = this.mine.bubble.left > 0 && me;
    own.classList.toggle('off', !talking);
    if (talking) {
      const v = this.v.copy(me); v.y += 2.05; v.project(camera);
      // en vue casque, la bulle reste en haut de l'écran
      const seen = v.z >= 0 && v.z <= 1 && Math.abs(v.x) < 0.9 && Math.abs(v.y) < 0.8;
      own.style.setProperty('--c', COLORS[Math.max(0, this.party.me.color)]);
      own.style.transform = `translate(${((seen ? v.x + 1 : 1) / 2 * innerWidth).toFixed(1)}px, ${((seen ? 1 - v.y : 0.6) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
    }
    for (const f of this.friends.values()) {
      const t = this.tag(f);
      const d = f.pos.distanceTo(focus), v = this.v.copy(f.pos); v.y += 2.15 + Math.min(6, d * 0.004);
      v.project(camera);
      const show = f.present && Math.abs(v.x) < 1.05 && Math.abs(v.y) < 1.05 && v.z >= 0 && v.z <= 1;
      t.root.classList.toggle('off', !show);
      if (!show) continue;
      const text = d > 25 ? away(d) : ''; if (t.far.textContent !== text) t.far.textContent = text;
      t.root.style.transform = `translate(${((v.x + 1) / 2 * innerWidth).toFixed(1)}px, ${((1 - v.y) / 2 * innerHeight).toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  private drop(uid: string) {
    const f = this.friends.get(uid); if (!f) return;
    this.tags.get(f)?.root.remove(); this.tags.delete(f); f.dispose(); this.friends.delete(uid);
  }
}
