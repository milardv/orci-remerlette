import { clock, detail, NOON, SKY_NAMES, wording, type Sky, type SkyName } from '../world/meteo';
import { saveSettings, settings } from '../settings';

const sun = '<circle cx="12" cy="12" r="4.4" fill="currentColor"/><path d="M12 2.6v2.6M12 18.8v2.6M2.6 12h2.6M18.8 12h2.6M5.4 5.4l1.8 1.8M16.8 16.8l1.8 1.8M18.6 5.4l-1.8 1.8M7.2 16.8l-1.8 1.8"/>';
const cloud = (y = 0) => `<path d="M7.2 ${17 + y}a3.7 3.7 0 0 1-.3-7.4 5 5 0 0 1 9.6-.9 4.2 4.2 0 0 1 .4 8.300z" fill="currentColor" fill-opacity=".22"/>`;
const ICONS: Record<SkyName | 'real', string> = {
  real: '<path d="M12 21s-6.5-6-6.5-11a6.5 6.5 0 0 1 13 0c0 5-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3" fill="currentColor"/>',
  sun, cloudy: '<g transform="translate(7.5 -1.5) scale(.62)">' + sun + '</g>' + cloud(2), grey: cloud(),
  mist: '<path d="M3 9h11M17 9h4M3 13h4M10 13h11M5 17h12"/>', sea: '<path d="M8 13l5-8 5 8"/><path d="M2 16c2-2 4-2 6 0s4 2 6 0 4-2 8 0M4 20c2-1.5 4-1.5 6 0s4 1.5 8 0"/>',
  fog: '<path d="M3 7h18M3 11h18M3 15h18M3 19h18"/>', snow: cloud(-3) + '<path d="M8 18v.01M12 20v.01M16 18v.01M10 22v.01M14 22v.01" stroke-width="2.2"/>',
  storm: cloud(-3) + '<path d="M9 17l-2 4M13 17l-2 4M17 17l-2 4"/>',
};
const icon = (n: SkyName | 'real') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[n]}</svg>`;
const pick = (s: Sky): SkyName => { const w = wording(s); return w === 'Pluie' || w === 'Tempête de neige' ? 'storm' : w === 'Il neige' || w === 'Quelques flocons' ? 'snow' : w === 'Brouillard' ? 'fog' : w === 'Mer de nuages' ? 'sea' : w === 'Bancs de brume' ? 'mist' : w === 'Couvert' ? 'grey' : w === 'Grand soleil' ? 'sun' : 'cloudy'; };

/** Moment de la journée, pour lire l'heure d'un coup d'œil. */
const moment = (h: number) => h < 7.5 ? 'avant l\'aube' : h < 9 ? 'lever du soleil' : h < 11 ? 'matin' : h < 14 ? 'midi' : h < 16.5 ? 'après-midi' : h < 18.25 ? 'coucher du soleil' : h < 19 ? 'crépuscule' : 'nuit claire';

/** Épaisseur de neige, à l'échelle d'un skieur. */
const reach = (cm: number) => cm < 5 ? 'neige dure' : cm < 20 ? 'fine couche' : cm < 45 ? 'mi-mollet' : cm < 65 ? 'genoux' : cm < 100 ? 'cuisses' : 'taille';

/** Réglages du ciel en mode libre : le temps, l'heure, la poudreuse. */
export function skyControls(real: () => Sky | null, click: () => void, folded = false) {
  const box = document.createElement(folded ? 'details' : 'div'), grid = document.createElement('div'), time = document.createElement('label'), words = document.createElement('span'), out = document.createElement('output'), range = document.createElement('input'), snow = document.createElement('label'), deep = document.createElement('output'), depth = document.createElement('input'), powder = document.createElement('button');
  const title = document.createElement('summary'); box.className = 'sky-box'; grid.className = 'sky-grid'; grid.setAttribute('role', 'radiogroup'); grid.setAttribute('aria-label', 'Météo');
  const all = (Object.keys(SKY_NAMES) as (SkyName | 'real')[]).map(n => {
    const b = document.createElement('button'), live = n === 'real' ? real() : null; b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.sky = n; b.innerHTML = icon(n);
    const name = document.createElement('span'); name.textContent = SKY_NAMES[n]; b.append(name); if (n === 'real') { const s = document.createElement('small'); s.textContent = live ? wording(live) : 'Hors connexion'; name.append(s); b.disabled = !live; }
    b.onclick = () => { click(); settings.sky = n; saveSettings(); sync(); }; grid.append(b); return b;
  });
  time.className = 'sky-time'; words.textContent = 'Heure'; range.type = 'range'; range.min = '6'; range.max = '22'; range.step = '0.25'; range.setAttribute('aria-label', 'Heure de la journée');
  range.oninput = () => { settings.hour = Math.abs(+range.value - NOON) < 0.01 ? NOON : +range.value; saveSettings(); sync(); };
  const head = document.createElement('div'); head.append(words, out); time.append(head, range);
  const top = document.createElement('div'), what = document.createElement('span'); what.textContent = 'Poudreuse hors piste'; top.append(what, deep); snow.className = 'sky-time'; snow.append(top, depth);
  depth.type = 'range'; depth.min = '0'; depth.max = '150'; depth.step = '5'; depth.setAttribute('aria-label', 'Épaisseur de la poudreuse, en centimètres');
  depth.oninput = () => { settings.depth = +depth.value; saveSettings(); sync(); };
  powder.type = 'button'; powder.className = 'sky-powder'; powder.setAttribute('role', 'switch'); powder.innerHTML = '<span>Poudreuse aussi sur les pistes<small>Pistes non damées, neige plus lente</small></span><i></i>';
  powder.onclick = () => { click(); settings.powder = !settings.powder; saveSettings(); sync(); };
  const sync = () => {
    for (const b of all) b.setAttribute('aria-checked', String(b.dataset.sky === settings.sky));
    if (folded) title.innerHTML = `${icon(settings.sky)}<span><small>Ciel</small><b>${SKY_NAMES[settings.sky]}${settings.sky === 'real' && real() ? ` : ${wording(real()!).toLowerCase()}` : ''}</b>${clock(settings.hour)}, poudreuse ${settings.depth} cm${settings.powder ? ' partout' : ''}</span><em></em>`;
    depth.value = String(settings.depth); deep.textContent = `${settings.depth} cm, ${reach(settings.depth)}`; depth.setAttribute('aria-valuetext', deep.textContent);
    range.value = String(settings.hour); out.textContent = `${clock(settings.hour)}, ${moment(settings.hour)}`; powder.setAttribute('aria-checked', String(settings.powder));
  };
  if (folded) { title.className = 'sky-title'; title.onclick = click; box.append(title); }
  const inner = document.createElement('div'); inner.className = 'sky-set'; inner.append(grid, time, snow, powder); sync(); box.append(inner); return box;
}

/** Relevé du moment, en mode histoire. */
export function skyCard(sky: Sky | null, hour: number) {
  const box = document.createElement('div'), words = document.createElement('div'), small = document.createElement('small'), b = document.createElement('b'), more = document.createElement('span'); box.className = 'sky-card';
  small.textContent = sky ? 'En ce moment à Orcières' : 'Météo de la station'; b.textContent = sky ? wording(sky) : 'Grand soleil'; more.textContent = sky ? detail(sky) : 'Pas de connexion : beau temps en attendant le relevé';
  box.innerHTML = icon(sky ? pick(sky) : 'sun'); words.append(small, b, more); box.append(words); box.title = `Lumière de ${clock(hour)}`; return box;
}
