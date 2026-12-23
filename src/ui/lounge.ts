import { MAX_PLAYERS } from '../net/party';
import { Lobby, type Room } from '../net/lobby';
import type { Crew } from './crew';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };

/** Qui est là en ce moment : joueurs connectés et parties ouvertes, au menu et dans la fenêtre d'invitation. */
export class Lounge {
  readonly lobby: Lobby;
  onClick: () => void = () => { };
  /** Une partie est choisie, ou on veut en créer une. */
  onEnter: (code?: string) => void = () => { };
  private drawn = '';

  constructor(private crew: Crew) {
    const { party } = crew;
    this.lobby = new Lobby(
      () => party.status === 'on' && party.host && party.listed ? { code: party.code, name: party.me.name, count: party.players.size + 1 } : null,
      () => !$('menu').classList.contains('hidden') || !$('party').classList.contains('hidden'));
    this.lobby.onChange = () => this.render();
    let told = '';
    crew.onRoom = () => { const now = [party.status === 'on', party.code, party.host, party.listed, party.players.size, party.me.name].join(); if (now !== told) { told = now; this.lobby.refresh(); } this.render(); };
    this.render();
  }

  private get others() { return (this.lobby.online ?? 1) - 1; }
  /** Résumé court pour le menu pause. */
  get summary() { const { online } = this.lobby; return online === null ? '' : online > 1 ? `${online} en ligne` : ''; }

  private render() {
    const { online } = this.lobby, { party } = this.crew, inside = party.status === 'on' || party.status === 'connecting', key = JSON.stringify([online, this.lobby.rooms, inside && party.code, party.players.size]);
    if (key === this.drawn) return; this.drawn = key;
    $('live').hidden = online === null; $('party-rooms').hidden = online === null || !this.lobby.rooms.length;
    if (online === null) return;
    const mine = inside ? party.code : '', rooms = [...this.lobby.rooms].sort((a, b) => Number(b.code === mine) - Number(a.code === mine));
    $('live-count').textContent = this.others ? `${online} skieurs en ligne` : 'Tu es seul en ligne'; $('live').classList.toggle('busy', this.others > 0);
    $('live-list').replaceChildren(...rooms.slice(0, 5).map(r => this.card(r, mine)));
    $('live-none').hidden = rooms.length > 0; $('live-new').hidden = inside;
    $('party-rooms-list').replaceChildren(...rooms.map(r => this.card(r, mine)));
  }

  private card(r: Room, mine: string) {
    const here = r.code === mine, full = r.count >= MAX_PLAYERS && !here, count = here ? this.crew.party.players.size + 1 : r.count, b = el('button', here ? 'room here' : 'room') as HTMLButtonElement; b.type = 'button'; b.disabled = full;
    const seats = el('i'); for (let i = 0; i < MAX_PLAYERS; i++) seats.append(el('u', i < count ? 'on' : ''));
    b.append(el('b', '', here ? 'Ta partie' : `Chez ${r.name}`), el('small', '', `${count} skieur${count > 1 ? 's' : ''} sur ${MAX_PLAYERS}`), seats, el('span', '', here ? 'Ouvrir' : full ? 'Complet' : 'Rejoindre'));
    b.onclick = () => { this.onClick(); this.onEnter(r.code); };
    return b;
  }
}
