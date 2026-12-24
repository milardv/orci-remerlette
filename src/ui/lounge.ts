import { MAX_PLAYERS } from '../net/party';
import { Lobby, type Room } from '../net/lobby';
import { Crew } from './crew';
import { ready } from '../net/cloud';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

const OPEN = 'om.open', RETRY = 60000;

/** Qui est là en ce moment : chaque joueur connecté, seul ou en groupe, au menu et dans la fenêtre d'invitation. */
export class Lounge {
  readonly lobby: Lobby;
  onClick: () => void = () => { };
  /** On veut rejoindre quelqu'un. */
  onEnter: (code: string) => void = () => { };
  private drawn = ''; private wait = 0; private known: Set<string> | null = null; private left = new Set<string>();

  constructor(private crew: Crew) {
    const { party } = crew, open = $<HTMLInputElement>('live-open'), listed = $<HTMLInputElement>('party-listed');
    this.lobby = new Lobby(
      () => party.status === 'on' && party.host && party.listed ? { code: party.code, name: party.me.name, count: party.players.size + 1, with: [...party.players.values()].map(p => p.name) } : null,
      () => !$('menu').classList.contains('hidden') || !$('party').classList.contains('hidden'));
    this.lobby.onChange = () => this.render();
    let told = '';
    crew.onRoom = () => {
      const now = [party.status === 'on', party.code, party.host, party.listed, party.me.name, ...[...party.players.values()].map(p => p.name)].join();
      if (now !== told) { told = now; this.lobby.refresh(); }
      open.checked = party.shown === 'on' && party.host ? party.listed : Crew.open; this.render();
    };
    open.checked = Crew.open;
    open.onchange = () => { try { localStorage.setItem(OPEN, open.checked ? '1' : '0'); } catch { /* stockage refusé */ } if (party.status === 'on' && party.host && !party.quiet) { listed.checked = open.checked; party.list(open.checked); } this.wait = 0; this.stand(); };
    if (ready) { this.stand(); setInterval(() => this.stand(), 1500); }
    this.render();
  }

  /** Seul sur les pistes, on reste joignable : une partie est ouverte en silence, sauf choix contraire. */
  private stand() {
    const { crew, crew: { party } } = this, now = performance.now();
    if (!Crew.open) { if (party.quiet) party.leave(); return; }
    const busy = !$('party').classList.contains('hidden') && (crew.asked || party.status === 'failed');
    if (busy || (party.status !== 'off' && party.status !== 'failed') || now < this.wait) return;
    this.wait = now + RETRY; void party.welcomeAll(crew.name)?.then(() => { if (party.status === 'on') this.wait = 0; });
  }

  private get others() { return (this.lobby.online ?? 1) - 1; }
  /** Résumé court pour le menu pause. */
  get summary() { const { online } = this.lobby; return online === null ? '' : online > 1 ? `${online} en ligne` : ''; }

  private render() {
    const { online } = this.lobby, { party } = this.crew, inside = party.shown === 'on' || party.shown === 'connecting', mine = inside ? party.code : '';
    // une partie ouverte en silence, c'est nous ; celle qu'on vient d'abandonner reste annoncée quelques secondes
    if (party.quiet) this.left.add(party.code);
    const rooms = this.lobby.rooms.filter(r => r.code === party.code ? inside : !this.left.has(r.code)).sort((a, b) => Number(b.code === mine) - Number(a.code === mine));
    const key = JSON.stringify([online, rooms, mine, [...party.players.values()].map(p => p.name)]);
    if (key === this.drawn) return; this.drawn = key;
    $('live').hidden = online === null; $('party-rooms').hidden = online === null || !rooms.length;
    if (online === null) return;
    const rest = this.others - rooms.reduce((n, r) => n + r.count, 0) + (rooms.some(r => r.code === mine) ? 1 : 0);
    $('live-count').textContent = this.others ? `${online} skieurs en ligne` : 'Personne d\'autre en ligne'; $('live').classList.toggle('busy', this.others > 0);
    const { known } = this; this.known = new Set(rooms.map(r => r.code));
    $('live-list').replaceChildren(...rooms.map(r => this.card(r, mine, !!known && !known.has(r.code))));
    $('live-none').hidden = rooms.length > 0 || rest > 0; $('live-new').hidden = inside;
    $('live-rest').hidden = rest < 1; $('live-rest').textContent = `${rooms.length ? 'Et ' : ''}${rest} ${rooms.length ? 'autre' : 'skieur'}${rest > 1 ? 's' : ''} qu'on ne peut pas rejoindre`;
    $('party-rooms-list').replaceChildren(...rooms.map(r => this.card(r, mine)));
  }

  private card(r: Room, mine: string, fresh = false) {
    const here = r.code === mine, { players } = this.crew.party, count = here ? players.size + 1 : r.count, full = count >= MAX_PLAYERS && !here;
    const b = el('button', `room${here ? ' here' : ''}${fresh ? ' fresh' : ''}`) as HTMLButtonElement; b.type = 'button'; b.disabled = full;
    const names = here ? [...players.values()].map(p => p.name) : [r.name, ...r.with], more = count - names.length - (here ? 1 : 0); if (more > 0) names.push(`${more} autre${more > 1 ? 's' : ''}`);
    const who = names.length > 1 ? `${names.slice(0, -1).join(', ')} et ${names[names.length - 1]}` : names[0] ?? '';
    b.append(el('b', '', here ? who ? `Avec ${who}` : 'Ta partie' : who), el('small', '', here ? who ? 'Dans ta partie' : 'En attente de tes potes' : count > 1 ? `${count} skieurs ensemble` : 'Skie en solo'), el('span', '', here ? 'Ouvrir' : full ? 'Complet' : 'Rejoindre'));
    b.onclick = () => { this.onClick(); this.onEnter(r.code); };
    return b;
  }
}
