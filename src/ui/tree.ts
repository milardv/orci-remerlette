import { BASIC, FIGURES, LEVELS, levelOf, nextOf, SOURCES, SPIN_SLOTS, STYLE_SLOTS, type FigureId, type Slot } from '../player/figures';
import type { Career } from '../player/career';
import { PRIZES, needOf, type Prize } from '../player/prizes';
import { crest, icon } from './medals';

const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const fmt = (n: number) => n.toLocaleString('fr-FR');
const LOCK = '<svg class="lock" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5z"/></svg>';
/** Vert, bleu, rouge, noir : les couleurs des pistes, le noir rendu en clair sur fond sombre. */
const TINTS = ['#35d07f', '#29b6ff', '#ff4d6d', '#dfe7ee'];
type State = 'got' | 'next' | 'far';

/** Trace une piste : pointillés tant qu'elle est fermée, pleine sur la part déjà faite. */
const trail = (d: string, state: State, part: number, tint: string, fresh = false) =>
  `<path class="bed ${state}" d="${d}"/>${part > 0 ? `<path class="run${fresh ? ' new' : ''}" d="${d}" pathLength="100" stroke="${tint}" stroke-dasharray="${(part * 100).toFixed(1)} 200"/>` : ''}`;

/** Redessine à chaque changement de taille, tant que l'élément est affiché. */
function fitted(box: HTMLElement, draw: () => void) {
  const eye = new ResizeObserver(() => { if (box.isConnected) draw(); else eye.disconnect(); }); eye.observe(box);
}

/** Ce qui était déjà ouvert à la dernière visite, par perso : le reste s'ouvre sous les yeux du joueur. */
export function freshSince(who: string, open: string[]) {
  let all: Record<string, string[]> = {}; try { all = JSON.parse(localStorage.getItem('om.arbre') ?? '{}') ?? {}; } catch { /* illisible : on repart de zéro */ }
  const old = Array.isArray(all[who]) ? all[who] : null; all[who] = open; try { localStorage.setItem('om.arbre', JSON.stringify(all)); } catch { /* stockage refusé */ }
  return new Set(old ? open.filter(id => !old.includes(id)) : []);
}

// ------------------------------------------------------------ figures
interface Spot { id: string; col: number; row: number; from?: Spot; }

/** Une feuille par ligne, chaque départ au milieu de ce qu'il ouvre. */
function lay(roots: string[]) {
  const spots: Spot[] = []; let rows = 0;
  const put = (id: string, col: number, from?: Spot): Spot => {
    const s: Spot = { id, col, row: 0, from }; spots.push(s);
    const kids = nextOf(id).map(k => put(k, col + 1, s)); s.row = kids.length ? (kids[0].row + kids[kids.length - 1].row) / 2 : rows++; return s;
  };
  roots.forEach(r => put(r, 0)); return { spots, rows, cols: Math.max(...spots.map(s => s.col)) + 1 };
}

/** Plan des figures : chaque figure réussie assez de fois en ouvre d'autres, plus loin sur la ligne. */
export function figureMap(title: string, career: Career, slots: Slot[], sources: string[], fresh: Set<string>, snap: (id: FigureId, img: HTMLImageElement) => void, onPick: (id: FigureId) => void) {
  const { spots, rows, cols } = lay([...slots.map(s => BASIC[s]), ...sources]), box = el('section', 'plan'), view = el('div', 'plan-view'), map = el('div', 'plan-map'), figures = spots.filter(s => s.id in FIGURES);
  const has = (id: string) => !(id in FIGURES) || career.has(id as FigureId), state = (s: Spot): State => has(s.id) ? 'got' : !s.from || has(s.from.id) ? 'next' : 'far';
  const part = (s: Spot) => { const { how } = FIGURES[s.id as FigureId] ?? {}; return !how || has(s.id) ? 1 : Math.min(1, how.value(career.me) / how.goal); }, tint = (s: Spot) => TINTS[s.id in FIGURES ? levelOf(s.id as FigureId) : 0];
  const head = el('h4', '', title); head.append(el('span', '', `${figures.filter(s => has(s.id)).length} / ${figures.length}`));
  map.style.setProperty('--rows', `${rows}`); map.style.setProperty('--cols', `${cols}`);
  const lines = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); lines.setAttribute('aria-hidden', 'true'); map.append(lines);
  for (const s of spots) {
    const st = state(s), figure = s.id in FIGURES ? FIGURES[s.id as FigureId] : null, node = el(figure ? 'button' : 'div', `spot ${figure ? st : 'source'}`), disc = el('span', 'disc'), face = el('span', 'face');
    node.style.setProperty('--col', `${s.col}`); node.style.setProperty('--row', `${s.row}`); node.style.setProperty('--c', tint(s)); node.style.setProperty('--part', `${part(s) * 100}%`); disc.append(face);
    if (!figure) { const [name, hint, art] = SOURCES[s.id]; face.innerHTML = icon(art); node.append(disc, el('b', '', name), el('small', '', hint)); map.append(node); continue; }
    const id = s.id as FigureId, img = el('img') as HTMLImageElement; img.alt = ''; snap(id, img); face.append(img);
    if (st === 'far') face.insertAdjacentHTML('beforeend', LOCK);
    if (st !== 'got') disc.append(el('em', '', `${Math.min(figure.how!.goal, Math.floor(figure.how!.value(career.me)))} / ${figure.how!.goal}`));
    if (fresh.has(id)) node.classList.add('new');
    node.append(disc, el('b', '', figure.short ?? figure.name), el('small', '', st === 'got' ? `${fmt(figure.points)} pts` : figure.how!.text));
    (node as HTMLButtonElement).type = 'button'; node.setAttribute('aria-label', `${figure.name}, ${LEVELS[levelOf(id)].toLowerCase()}, ${st === 'got' ? 'débloquée' : `à débloquer : ${figure.how!.text}`}. Voir la fiche`); node.onclick = () => onPick(id); map.append(node);
  }
  const rank: State[] = ['far', 'next', 'got'], links = spots.filter(s => s.from).sort((a, b) => rank.indexOf(state(a)) - rank.indexOf(state(b)));
  fitted(map, () => {
    const w = map.clientWidth / cols, h = map.clientHeight / rows, disc = map.querySelector<HTMLElement>('.disc')!.offsetWidth; lines.setAttribute('viewBox', `0 0 ${map.clientWidth} ${map.clientHeight}`);
    lines.innerHTML = links.map(s => {
      const x = s.from!.col * w + disc + 4, y = (s.from!.row + 0.5) * h, X = s.col * w - 4, Y = (s.row + 0.5) * h, bend = Math.min(38, w * 0.18);
      return trail(`M${x} ${y}H${X - bend}C${X - bend * 0.4} ${y} ${X - bend * 0.6} ${Y} ${X} ${Y}`, state(s), state(s) === 'far' ? 0 : part(s), tint(s), fresh.has(s.id));
    }).join('');
  });
  view.append(map); box.append(head, view); return box;
}
export const ROTATIONS: [string, Slot[], string[]] = ['Rotations', SPIN_SLOTS, ['ligne', 'rates', 'resto']], POSES: [string, Slot[], string[]] = ['Poses', STYLE_SLOTS, ['sapins', 'reseau']];
export const legend = () => { const l = el('p', 'plan-key'); LEVELS.forEach((name, i) => { const s = el('span', '', name); s.style.setProperty('--c', TINTS[i]); l.append(s); }); return l; };

// ------------------------------------------------------------ récompenses
/** Hauteur des étapes sur la montagne, 0 en haut. */
const CLIMB = [0.7, 0.61, 0.645, 0.53, 0.44, 0.48, 0.35, 0.27, 0.15];
/** Crêtes en fractions du cadre : lointaine, principale, puis ses faces éclairées. */
const FAR = [[0, 0.52], [0.07, 0.4], [0.13, 0.47], [0.22, 0.27], [0.3, 0.41], [0.38, 0.3], [0.47, 0.4], [0.55, 0.22], [0.64, 0.33], [0.72, 0.16], [0.85, 0.3], [1, 0.2]];
const RIDGE = [[0, 0.66], [0.08, 0.56], [0.15, 0.6], [0.25, 0.44], [0.31, 0.49], [0.41, 0.36], [0.47, 0.41], [0.59, 0.27], [0.65, 0.31], [0.77, 0.13], [0.82, 0.16], [0.93, -0.03], [1, 0.08]];
const PEAKS = [1, 3, 5, 7, 9, 11];

/** La montée : une étape par grade, le joueur à sa place sur la trace. */
export function climb(career: Career, picked: Prize, fresh: Set<string>, picture: (p: Prize, img: HTMLImageElement) => void, onPick: (p: Prize) => void) {
  const view = el('div', 'climb'), face = el('div', 'climb-face'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), here = el('span', 'here'), { done } = career, next = PRIZES.find(p => career.missing(p.id)), nodes: HTMLElement[] = [];
  svg.setAttribute('aria-hidden', 'true'); face.append(svg);
  for (const p of PRIZES) {
    const won = !career.missing(p.id), node = el('button', `peak ${won ? 'got' : p === next ? 'next' : 'far'}`) as HTMLButtonElement, disc = el('span', 'disc'), round = el('span', 'face'), img = el('img') as HTMLImageElement, mark = el('span', 'mark');
    img.alt = ''; picture(p, img); round.append(img); mark.innerHTML = crest(p.grade, won); disc.append(round, mark); node.type = 'button'; node.classList.toggle('new', fresh.has(p.id));
    node.append(disc, el('b', '', p.name), el('small', '', won ? 'Gagné' : `${needOf(p)} succès`)); node.setAttribute('aria-pressed', String(p === picked)); node.onclick = () => onPick(p); face.append(node); nodes.push(node);
  }
  if (next) { here.append(el('b', '', `${done} succès`)); face.append(here); }
  let placed = false;
  fitted(face, () => {
    const w = face.clientWidth, h = face.clientHeight, r = nodes[0].querySelector<HTMLElement>('.disc')!.offsetWidth / 2, at = PRIZES.map((_, i) => [(i + 0.95) / (PRIZES.length + 0.5) * w, CLIMB[i] * h]), pts = [[-w * 0.05, h * 0.76], ...at, [w * 1.05, 0]];
    nodes.forEach((n, i) => { n.style.left = `${at[i][0]}px`; n.style.top = `${at[i][1]}px`; });
    face.style.setProperty('--wide', `${Math.min(112, w / (PRIZES.length + 0.5) - 6)}px`);
    const line = (c: number[][]) => c.map(([x, y]) => `${(x * w).toFixed(1)} ${(y * h).toFixed(1)}`).join('L'), land = (c: number[][]) => `M${line(c)}L${w} ${h}L0 ${h}z`;
    // face à l'ombre sous chaque sommet, puis névé
    const shade = PEAKS.map(k => { const [x, y] = RIDGE[k], [X, Y] = RIDGE[k + 1] ?? [1, 0.2]; return `M${line([[x, y], [X, Y], [X + 0.03, 1], [x - 0.02, 1], [x + 0.012, y + 0.42], [x - 0.004, y + 0.26], [x + 0.012, y + 0.12]])}z`; }).join('');
    const snow = PEAKS.map(k => { const [x, y] = RIDGE[k], [a, b] = RIDGE[k - 1], u = 0.62; return `M${line([[x, y], [x + (a - x) * u, y + (b - y) * u], [x - 0.022, y + 0.1], [x - 0.014, y + 0.085], [x - 0.006, y + 0.17], [x + 0.001, y + 0.1], [x + 0.012, y + 0.12]])}z`; }).join('');
    let out = `<path fill="#365672" d="${land(FAR)}"/><path fill="#28455f" d="${land(RIDGE)}"/><path fill="#1f384f" d="${shade}"/><path fill="#c4d9ea" d="${snow}"/>`, tip = '';
    PRIZES.forEach((p, i) => {
      const [a, b, c, d] = [pts[Math.max(0, i - 1)], pts[i], pts[i + 1], pts[i + 2]], won = !career.missing(p.id), before = needOf(p) - (i ? needOf(PRIZES[i - 1]) : 0), part = won ? 1 : p === next ? Math.max(0, 1 - career.missing(p.id) / before) : 0;
      const curve = `M${b[0]} ${b[1]}C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (d[0] - b[0]) / 6} ${c[1] - (d[1] - b[1]) / 6} ${c[0]} ${c[1]}`;
      // la part visible va d'un médaillon à l'autre
      const edge = Math.min(0.4, (r + 6) / Math.hypot(c[0] - b[0], c[1] - b[1])), start = i ? edge : 0.6, shown = p === next ? start + (1 - start - edge) * part : part;
      out += trail(curve, won ? 'got' : p === next ? 'next' : 'far', shown, '#ffd021', fresh.has(p.id)); if (p === next) tip = `${curve}|${shown}`;
    });
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`); svg.innerHTML = out;
    if (tip) { const [d, k] = tip.split('|'), path = document.createElementNS('http://www.w3.org/2000/svg', 'path'); path.setAttribute('d', d); const q = path.getPointAtLength(path.getTotalLength() * Number(k)); here.style.left = `${q.x}px`; here.style.top = `${q.y}px`; }
    if (!placed) { placed = true; view.scrollLeft = at[PRIZES.indexOf(picked)][0] - view.clientWidth / 2; }
  });
  view.append(face); return view;
}
