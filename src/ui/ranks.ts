import type { Board, BoardId, Place, Ranks } from '../net/ranks';
import { settings } from '../settings';
import { chrono } from '../player/story';

const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const fmt = (n: number, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const nth = (n: number) => n === 1 ? '1er' : `${fmt(n)}e`;
const day = (t: number) => t ? new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', ...(new Date(t).getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }) : '';
/** Valeur écrite comme on la lit : temps, mètres ou points. */
export const amount = (id: BoardId, v: number) => id.startsWith('piste:') ? chrono(v) : id === 'saut:haut' || id === 'saut:long' ? `${fmt(v, 1)} m` : `${fmt(v)} pts`;

export const JUMPS: [BoardId, string, string][] = [['saut:haut', 'Plus haut saut', 'Hauteur au-dessus de la neige, réception debout.'], ['saut:long', 'Plus long saut', 'Distance à plat entre le décollage et la réception, debout.'], ['saut:points', 'Saut à points', 'Le plus de points de figures en un seul saut.']];
const TOTAL = 'Chaque piste et chaque classement de sauts rapporte des points selon ta place : 100 au premier, 80 au deuxième, 60 au troisième, jusqu\'à 1 au trentième, comme en Coupe du monde.';

/** Photo du podium, faite par le jeu. */
export type Snap = (codes: (string | null)[], img: HTMLImageElement) => void;

function podium(id: BoardId, b: Board, snap: Snap) {
  const box = el('div', 'podium'), img = el('img') as HTMLImageElement, top = b.lignes.slice(0, 3), names = el('ol'); img.alt = ''; snap([0, 1, 2].map(i => top[i] ? top[i].tenue ?? '' : null), img);
  for (const i of [1, 0, 2]) {
    const p = top[i], li = el('li', p?.moi ? 'mien' : ''); li.style.setProperty('--h', ['#ffc814', '#dfe8ef', '#d98a4e'][i]);
    li.append(el('b', '', p ? p.nom : 'À prendre'), el('span', '', p ? amount(id, p.v) : '')); names.append(li);
  }
  box.append(img, names); return box;
}

function row(id: BoardId, p: Place) {
  const li = el('li', `${p.moi ? 'mien' : ''}${p.rang <= 3 ? ` m${p.rang}` : ''}`);
  li.append(el('i', '', String(p.rang)), el('b', '', p.nom), el('span', '', amount(id, p.v)), el('small', '', id === 'total' ? `${p.epreuves} ${p.epreuves === 1 ? 'épreuve' : 'épreuves'}` : day(p.le))); return li;
}

/** Podium, place du joueur et liste complète, chargée par cinquantaines. */
export function boardView(ranks: Ranks, id: BoardId, snap: Snap, ready: (b: Board | null) => void = () => { }): HTMLElement {
  const box = el('div', 'board'); box.append(el('p', 'board-wait', 'Classement en cours de chargement'));
  void ranks.see(id).then(b => {
    if (!b) {
      const again = el('button', '', 'Réessayer') as HTMLButtonElement; again.type = 'button'; again.onclick = () => box.replaceWith(boardView(ranks, id, snap, ready));
      box.replaceChildren(el('p', 'board-wait', 'Classement injoignable. Ton résultat est gardé et partira dès que la connexion revient.'), again); ready(null); return;
    }
    const you = el('p', 'board-you'), up = b.moi && b.avant ? b.avant - b.moi : 0;
    if (b.moi) { you.append(el('b', '', nth(b.moi)), ` sur ${fmt(b.total)}`); if (up > 0) you.append(el('em', '', `+${up} ${up > 1 ? 'places' : 'place'}`)); }
    else you.textContent = !settings.ranks ? 'Tu as choisi de ne pas apparaître dans les classements.' : b.total ? `${fmt(b.total)} ${b.total > 1 ? 'classés' : 'classé'}, pas encore toi` : 'Personne pour l\'instant : la première place est à prendre';
    const list = el('ol', 'board-list'); let next = 0; const more = el('button', 'board-more', 'Voir la suite') as HTMLButtonElement; more.type = 'button';
    const fill = (lines: Place[]) => { for (const p of lines) list.append(row(id, p)); next += lines.length; if (next < b.total && lines.length) { const li = el('li', 'far gap'); li.append(more); list.append(li); } };
    fill(b.lignes);
    more.onclick = async () => { more.disabled = true; const n = await ranks.see(id, next); more.disabled = false; if (n) { list.querySelectorAll('.far').forEach(e => e.remove()); fill(n.lignes); } };
    // loin dans la liste : ses voisins, sans attendre la suite
    if (b.autour?.length) { for (const p of b.autour) { const li = row(id, p); li.classList.add('far'); list.append(li); } }
    box.replaceChildren(podium(id, b, snap), you, list); ready(b);
    // défile dans la liste seulement, sans bouger la page
    const mine = list.querySelector<HTMLElement>('.mien'); if (mine && list.scrollHeight > list.clientHeight) list.scrollTop = mine.offsetTop - list.offsetTop - list.clientHeight / 2 + mine.offsetHeight / 2;
  });
  return box;
}

/** Page des classements : total, sauts, puis chaque piste. */
export class RankPage {
  id: BoardId = 'total';
  constructor(private ranks: Ranks, private runs: () => string[], private snap: Snap, private race: (run: string) => void, private name: () => string, private rename: () => void) { }

  view(): HTMLElement[] {
    if (!this.ranks.ready) return [el('p', 'hint', 'Les classements ont besoin du service en ligne du jeu.')];
    const bar = el('div', 'board-tabs'), pick = el('select') as HTMLSelectElement, main = el('div', 'board-main'); pick.setAttribute('aria-label', 'Classement d\'une piste');
    const first = el('option', '', 'Chrono d\'une piste') as HTMLOptionElement; first.value = ''; pick.append(first, ...this.runs().map(r => { const o = el('option', '', r) as HTMLOptionElement; o.value = r; return o; }));
    const show = (id: BoardId) => {
      this.id = id; const run = id.startsWith('piste:') ? id.slice(6) : ''; pick.value = run; pick.classList.toggle('on', !!run);
      bar.querySelectorAll<HTMLElement>('button').forEach(b => { b.classList.toggle('on', b.dataset.id === id); b.setAttribute('aria-pressed', String(b.dataset.id === id)); });
      const note = el('p', 'hint', id === 'total' ? TOTAL : JUMPS.find(j => j[0] === id)?.[2] ?? 'Meilleur contre-la-montre de chacun, 3 s ajoutées par cerceau manqué.'), acts = el('div', 'board-acts');
      if (run) { const go = el('button', 'go', 'Tenter un chrono') as HTMLButtonElement; go.type = 'button'; go.onclick = () => this.race(run); acts.append(go); }
      if (this.name() === 'Skieur' && settings.ranks) { const b = el('button', '', 'Choisir mon pseudo') as HTMLButtonElement; b.type = 'button'; b.onclick = this.rename; acts.append(b); }
      const side = el('div', 'board-side'); side.append(el('h3', '', id === 'total' ? 'Classement général' : run || JUMPS.find(j => j[0] === id)![1]), note, acts);
      main.replaceChildren(side, boardView(this.ranks, id, this.snap));
    };
    for (const [id, label] of [['total', 'Général'], ...JUMPS] as [BoardId, string][]) { const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; b.dataset.id = id; b.onclick = () => show(id); bar.append(b); }
    pick.onchange = () => { if (pick.value) show(`piste:${pick.value}`); }; bar.append(pick); show(this.id); return [bar, main];
  }
}

/** Carte après un saut : la place obtenue, entre le joueur juste devant et celui juste derrière. */
export function leapCard(id: BoardId, b: Board): HTMLElement[] | null {
  const all = b.autour?.length ? b.autour : b.lignes, i = all.findIndex(p => p.moi); if (i < 0) return null;
  const head = el('span', 'leap-head'), list = el('ol', 'board-list'); head.append(el('small', '', JUMPS.find(j => j[0] === id)![1]), el('b', '', nth(all[i].rang)), el('small', '', `sur ${fmt(b.total)}`));
  const from = Math.max(0, Math.min(i - 1, all.length - 3)); list.append(...all.slice(from, from + 3).map(p => row(id, p))); return [head, list];
}
