import type { Feat } from '../player/feats';

/** Dessins des succès sans chiffre, sur une grille de 24. */
const ICONS: Record<string, string> = {
  star: 'M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2-5.6-3-5.6 3 1.3-6.2L3 9.500l6.300-.7z',
  fall: 'M12 2v10M8 8l4 4 4-4M2 19c2-3 4-3 5 0 1-4 5-4 6 0 1-3 3-3 5 0 1-2 3-2 4 0',
  crossed: 'M4 4l14 16M20 4L6 20M4 4l-1 2M20 4l1 2',
  wave: 'M2 9c2-5 4-5 6.500 0s4.500 5 7 0 4-5 6.500 0M5 18h14',
  tree: 'M12 2l5 7h-2.500l4 6H13v6h-2v-6H5.500l4-6H7z',
  bump: 'M2 12h7M6 8.500L9.500 12 6 15.500M22 12h-7M18 8.500L14.500 12l3.500 3.500M12 3v3M12 18v3',
  tow: 'M15 2l-3 11M4 11l15.500 4M7 21h10',
  clock: 'M12 3a9 9 0 1 0 .01 0M12 7.500V12l3.500 2.500',
  beer: 'M6 8h9v12H6zM15 11h4v6h-4M6 8c-1.500-3 1.500-5 3-3.500C10.500 2 14.500 3 15 8M9 12v4M12 12v4',
  drone: 'M8 8l8 8M16 8l-8 8M5.500 3a2.500 2.500 0 1 0 .01 0M18.500 3a2.500 2.500 0 1 0 .01 0M5.500 16a2.500 2.500 0 1 0 .01 0M18.500 16a2.500 2.500 0 1 0 .01 0',
  cross: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6z',
  pair: 'M8 4a3 3 0 1 0 .01 0M2.500 20c0-7 11-7 11 0M16.500 6a2.500 2.500 0 1 0 .01 0M16 13.500c3.500-.5 5.500 2 5.500 5.500',
  chair: 'M12 2v5M4 7h16M5 7v7h14V7M5 14v4M19 14v4M3 18h18',
  flag: 'M6 22V3h13l-3.500 4.500L19 12H6',
  cup: 'M8 3h8v6a4 4 0 0 1-8 0zM8 5H4c0 4 1.500 5.500 4.500 5.500M16 5h4c0 4-1.500 5.500-4.500 5.500M12 13v5M8 21h8',
  cabin: 'M2 6l20-3M12 4.500V9M6 9h12v10H6zM6 14h12',
  runs: 'M9 2c8 3-7 6 1 10s-3 6 5 10M4 20l2 2M19 4l2-2',
  crepe: 'M9.500 4a6 6 0 1 0 .01 0M14 14.500L21 21.500M7 10c1-2 4-2 5 0',
  broche: 'M1.500 12h21M7 9c0-3 10-3 10 0v6c0 3-10 3-10 0zM11 8.500v7M14 8.500v7',
  helico: 'M3 4h18M12 4v4M5 8h8a7 7 0 0 1 7 7H9c-3 0-4-3-4-7zM7 20h12M11 15v5M16 15v5',
  tournee: 'M7 10h8v10H7zM15 12.500h3.500v5H15M7 10c-1-2.500 1.500-4 3-2.500C11.500 6 14.500 7 15 10M3.500 8A9.500 9.500 0 0 1 19 4.500M19 1.500v3.500h-3.500',
  toupie: 'M12 2v5M4.500 7h15L12 21zM7 12h10',
  sieste: 'M3 9h7l-7 9h7M14 3h6l-6 7.500h6',
  poulet: 'M4 11c0 8 13 8 13-1 0-3 1.500-3 1.500-5a2.500 2.500 0 0 0-5 0c0 4-9.500 2-9.500 6zM18.500 5l3 1-3 1.500M9 17.500V21M13 17.500V21',
  velo: 'M6 12.500a4 4 0 1 0 .01 0M18 12.500a4 4 0 1 0 .01 0M6 16.500L9.500 8H15l3 8.500M9.500 8l3 8.500H6M14 5h3',
  crawl: 'M2 18c2-2.500 4.500-2.500 6.500 0s4.500 2.500 6.500 0 4.500-2.500 7 0M4 13l6-5 5 5M18 6.500a2 2 0 1 0 .01 0',
};
export const icon = (name: string) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[name] ?? ICONS.star}"/></svg>`;
const PICK: Record<string, string> = { f1: 'star', tout: 'star', g1: 'fall', r1: 'crossed', j1: 'wave', s1: 'tree', k1: 'bump', p1: 'tow', q1: 'clock', z1: 'beer', w1: 'drone', se1: 'cross', y1: 'pair', u1: 'chair', i1: 'flag', i2: 'cup', lifts: 'cabin', runs: 'runs', h1: 'cabin', hp: 'runs', tr1: 'clock', to1: 'cup', td1: 'star' };
const HUE: Record<string, string> = { Histoire: '#ffd021', Chrono: '#6fe3ff', Vitesse: '#29b6ff', Figures: '#ff7a2e', Gamelles: '#ff5277', Domaine: '#35d07f', Secours: '#ff4b3e', 'Avec des potes': '#b58cff', Remontées: '#29b6ff', Pistes: '#35d07f' };
export const hueOf = (group: string) => HUE[group] ?? '#ffd021';

const plain = (n: number) => n.toLocaleString('fr-FR').replace(/\s/g, '\u202f');
/** Chiffre de la médaille et son unité, s'il y en a un. */
function figure(f: Feat): [string, string] | null {
  if (PICK[f.id] || f.goal === 1) return null;
  if (f.id === 'm60') return ['1', 'heure'];
  if (f.unit === 'm' && f.goal >= 2000 && !/^n/.test(f.id)) return [plain(Math.floor(f.goal / 1000)), 'km'];
  return [f.id[0] === 'c' ? `×${f.goal}` : plain(f.goal), f.unit ?? ''];
}

const LOBES = (() => { let d = ''; for (let i = 0; i <= 96; i++) { const a = i / 96 * Math.PI * 2, r = 45 + 2.6 * Math.cos(a * 14); d += `${i ? 'L' : 'M'}${(50 + r * Math.sin(a)).toFixed(1)} ${(50 - r * Math.cos(a)).toFixed(1)}`; } return d + 'z'; })();
const ROUND = 2 * Math.PI * 43;

/** Médaille d'un succès : gagnée, pleine et festonnée ; à gagner, un anneau qui se remplit. */
export function medal(f: Feat, part: number, got: boolean, hue = hueOf(f.group)) {
  const text = figure(f), icon = ICONS[PICK[f.id] ?? (f.id.startsWith('x-') ? f.id.slice(2) : f.id.startsWith('l-') ? 'cabin' : 'runs')] ?? ICONS.star, ink = got ? '#0c1520' : 'rgba(244,247,250,0.86)', long = text?.[0].length ?? 0;
  const face = text
    ? `<text x="50" y="${text[1] ? 57 : 63}" font-size="${long > 5 ? 23 : long > 3 ? 29 : 38}">${text[0]}</text>${text[1] ? `<text x="50" y="74" font-size="14.5">${text[1]}</text>` : ''}`
    : `<path transform="translate(26 26) scale(2)" d="${icon}" fill="none" stroke="${ink}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`;
  const back = got ? `<path d="${LOBES}" fill="${hue}"/><circle cx="50" cy="50" r="37.5" fill="none" stroke="#fff" stroke-opacity="0.55" stroke-width="2"/>`
    : `<circle cx="50" cy="50" r="43" fill="rgba(255,255,255,0.05)" stroke="rgba(255,255,255,0.13)" stroke-width="6"/>${part > 0 ? `<circle cx="50" cy="50" r="43" fill="none" stroke="${hue}" stroke-width="6" stroke-linecap="round" stroke-dasharray="${(ROUND * Math.max(0.03, part)).toFixed(1)} 999" transform="rotate(-90 50 50)"/>` : ''}`;
  return `<svg class="medal" viewBox="0 0 100 100" aria-hidden="true" fill="${ink}">${back}${face}</svg>`;
}

/** Étoile à cinq branches ; `side` ne garde que les facettes à l'ombre. */
const star = (x: number, y: number, r: number, side = false) => {
  const at = (k: number) => { const a = k * Math.PI / 5, d = k % 2 ? r * 0.46 : r; return `${(x + d * Math.sin(a)).toFixed(1)} ${(y - d * Math.cos(a)).toFixed(1)}`; };
  return side ? [0, 2, 4, 6, 8].map(k => `M${x} ${y}L${at(k)}L${at(k + 1)}z`).join('') : `M${Array.from({ length: 10 }, (_, k) => at(k)).join('L')}z`;
};
const turned = (count: number, d: string) => Array.from({ length: count }, (_, k) => `<path d="${d}" transform="rotate(${k * 360 / count} 50 50)"/>`).join('');
const twice = (body: string) => body + `<g transform="matrix(-1 0 0 1 100 0)">${body}</g>`;

/** Un emblème par grade : teinte, puis dessin à trois tons (`c` couleur, `d` sombre, `l` clair). */
const EMBLEMS: [string, (c: string, d: string, l: string) => string][] = [
  // Débutant : les skis en chasse-neige
  ['#9fb2c4', (c, d, l) => `<circle cx="50" cy="50" r="45" fill="${c}"/>${twice(`<path d="M45 20L25 76" stroke="${d}" stroke-width="11" stroke-linecap="round"/><path d="M38.500 38.500l-6 17" stroke="${l}" stroke-width="4.500" stroke-linecap="round"/>`)}`],
  // Ourson
  ['#c98f5f', (c, d, l) => `${twice(`<circle cx="22" cy="25" r="17" fill="${c}"/><circle cx="23" cy="26" r="8" fill="${d}"/>`)}<ellipse cx="50" cy="55" rx="42" ry="39" fill="${c}"/><ellipse cx="50" cy="70" rx="21" ry="17" fill="${l}"/>${twice(`<circle cx="33" cy="47" r="5.500" fill="${d}"/>`)}<path d="M41 61h18l-9 10z" fill="${d}" stroke="${d}" stroke-width="4" stroke-linejoin="round"/>`],
  // Flocon : le cristal seul
  ['#7fd4ff', (c, _, l) => `<g fill="none" stroke-linecap="round" stroke-linejoin="round"><g stroke="${c}" stroke-width="11">${turned(6, 'M50 50V8M50 27L37 14M50 27L63 14')}</g><g stroke="${l}" stroke-width="3.500">${turned(6, 'M50 50V10')}</g></g>`],
  // Première, deuxième, troisième étoile : autant d'étoiles, trois formes
  ['#35d07f', (c, d) => `<path d="M50 3l41 12v36c0 25-19 39-41 46C28 90 9 76 9 51V15z" fill="${c}"/><path d="${star(50, 50, 31)}" fill="${d}"/>`],
  ['#2f8dff', (c, d) => `<path d="M50 2l48 48-48 48L2 50z" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/><path d="${star(30, 51, 19)}${star(70, 51, 19)}" fill="${d}"/>`],
  ['#ff4d6d', (c, d) => `<path d="M50 9L95 89H5z" fill="${c}" stroke="${c}" stroke-width="9" stroke-linejoin="round"/><path d="${star(50, 41, 16)}${star(29, 74, 16)}${star(71, 74, 16)}" fill="${d}"/>`],
  // Étoile de bronze : médaille au ruban
  ['#d08a54', (c, d, l) => `<path d="M24 2h20l8 26H34zM76 2H56l-8 26h18z" fill="${l}"/><circle cx="50" cy="62" r="36" fill="${c}"/><circle cx="50" cy="62" r="30" fill="none" stroke="${d}" stroke-width="2.500"/><path d="${star(50, 63, 24)}" fill="${d}"/>`],
  // Étoile d'or : l'étoile à facettes, entourée d'éclats
  ['#ffd021', (c, d, l) => `<g stroke="${l}" stroke-width="6" stroke-linecap="round">${turned(5, 'M50 95V84')}</g><path d="${star(50, 50, 49)}" fill="${c}" stroke="${c}" stroke-width="3" stroke-linejoin="round"/><path d="${star(50, 50, 47, true)}" fill="${d}" fill-opacity="0.32"/>`],
  // Chamois d'or : cornes crochues et bandeau sombre
  ['#ffb31a', (c, d, l) => `${twice(`<path d="M42 40C43 22 40 6 29 6c-7 0-9 7-5 11" fill="none" stroke="${c}" stroke-width="8" stroke-linecap="round"/><path d="M34 45C22 32 10 33 5 37c5 11 16 17 29 16z" fill="${c}"/>`)}<path d="M29 43q21-14 42 0L65 72q-3 25-15 25T35 72z" fill="${l}"/>${twice(`<path d="M36 41l7 34" stroke="${d}" stroke-width="9" stroke-linecap="round"/>`)}<path d="M43 85h14l-7 8z" fill="${d}" stroke="${d}" stroke-width="3" stroke-linejoin="round"/>`],
  // Légende : le soleil derrière le Drouvet
  ['#ff6a2b', (c, d, l) => `<g stroke="${c}" stroke-width="7" stroke-linecap="round"><path d="M50 4v8M22 12l5 7M78 12l-5 7M5 36l8 3M95 36l-8 3"/></g><circle cx="50" cy="48" r="29" fill="${c}"/><path d="M2 92L36 40l14 20 12-14 36 46z" fill="${d}" stroke="${l}" stroke-width="3" stroke-linejoin="round"/><path d="M36 40L22 62l8-3 6 7 7-8 5 1zM62 46L51 60l9-1 5 6 7-6z" fill="${l}"/>`],
];

/** Écusson d'un grade ; à gagner, le même dessin en filigrane dans sa teinte. */
export function crest(i: number, on: boolean) {
  const [hue, draw] = EMBLEMS[i] ?? EMBLEMS[EMBLEMS.length - 1], mix = (k: number) => `color-mix(in srgb, ${hue} ${k}%, #152231)`;
  return `<svg class="crest" viewBox="0 0 100 100" aria-hidden="true">${on ? draw(hue, '#0c1520', '#fff6e6') : draw(mix(34), mix(74), mix(56))}</svg>`;
}
