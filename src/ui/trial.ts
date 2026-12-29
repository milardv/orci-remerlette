import { chrono, clock, ladder, tierOf, TIERS, type Result, type Story } from '../player/story';
import { AWAY, FINE, type Miss, type Trial } from '../player/trial';
import { put } from './dom';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
/** Une matière et une forme par échelon. */
export const HUES = ['#8fb3d1', '#d98a4e', '#dfe8ef', '#ffc814', '#5fe0ff'];
const FACES = [
  // Référence : le chronomètre
  '<path d="M43 4h14v9H43z" fill="C"/><circle cx="50" cy="55" r="41" fill="C"/><circle cx="50" cy="55" r="30" fill="D"/><path d="M50 55V33M50 55l13 9" stroke="C" stroke-width="7" stroke-linecap="round"/>',
  // Bronze : l'écu
  '<path d="M50 4l40 13v32c0 25-18 39-40 47-22-8-40-22-40-47V17z" fill="C"/><path d="M26 58l24-19 24 19M26 39l24-19 24 19" fill="none" stroke="D" stroke-width="9"/>',
  // Argent : l'hexagone aux deux skis
  '<path d="M50 3l41 23.500v47L50 97 9 73.500v-47z" fill="C"/><path d="M34 74V34c0-6 8-6 8 0v40M58 74V34c0-6 8-6 8 0v40" fill="none" stroke="D" stroke-width="7" stroke-linecap="round"/>',
  // Or : la coupe
  '<path d="M27 6h46v30c0 16-10 26-23 26S27 52 27 36zM43 60h14v18H43zM29 78h42v16H29z" fill="C"/><path d="M27 14H9c0 20 7 28 20 28M73 14h18c0 20-7 28-20 28" fill="none" stroke="C" stroke-width="8"/><path d="M50 15l5 10 11 1-8 8 2 11-10-5-10 5 2-11-8-8 11-1z" fill="D"/>',
  // Diamant : la pierre taillée
  '<path d="M24 12h52l22 27-48 54L2 39z" fill="C"/><path d="M2 39h96M24 12l12 27 14 54 14-54 12-27M36 39l14-27 14 27" fill="none" stroke="D" stroke-width="4.500" stroke-linejoin="round"/>',
].map(f => f.replace(/\.500/g, '.5'));
export const gem = (tier: number, on = true) => `<svg class="gem${on ? ' on' : ''}" viewBox="0 0 100 100" aria-hidden="true">${FACES[tier].replaceAll('"C"', `"${on ? HUES[tier] : '#46566a'}"`).replaceAll('"D"', on ? '"#0c1520"' : '"#223042"')}</svg>`;
export const gemRow = (tier: number) => TIERS.map((_, i) => gem(i, i <= tier)).join('');
const signed = (d: number) => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2).replace('.', ',')}`;

/** Écran du contre-la-montre : chrono, échelon encore possible, écart avec le fantôme, félicitations. */
export class TrialBoard {
  onAgain: () => void = () => { };
  onClose: () => void = () => { };
  onRanks: () => void = () => { };
  private name = ''; private held = 0; private live0 = -2;

  constructor() {
    $('trial').onclick = e => { if ((e.target as HTMLElement).closest('button')) this.onAgain(); };
    $('trial-end').onclick = e => { const b = (e.target as HTMLElement).closest('button'); const go = b?.dataset.go; if (go) (go === 'again' ? this.onAgain : go === 'ranks' ? this.onRanks : this.onClose)(); };
  }

  start(name: string, best: number) {
    this.hide(); this.name = name; this.live0 = -2; $('trial').classList.remove('hidden', 'lost'); put($('trial-note'), best ? `Ton record : ${chrono(best)}` : `${TIERS[0]} : ${clock(ladder(name)[0])}`);
  }
  versus(ghost: boolean) { if (ghost) put($('trial-note'), `${$('trial-note').textContent}, ton fantôme t'attend`); }

  live(t: Trial) {
    if (t.phase === 'done') return;
    put($('trial-time'), chrono(t.time)); put($('trial-hoops'), `${t.next} / ${t.list.length}`);
    if (t.phase === 'run') {
      const now = tierOf(this.name, Math.max(0.01, t.time)), l = ladder(this.name);
      if (now !== this.live0) { this.live0 = now; $('trial-gem').innerHTML = now >= 0 ? gem(now) : gem(0, false); put($('trial-note'), now >= 0 ? `${TIERS[now]} jusqu'à ${clock(l[now])}` : 'Référence dépassée, finis quand même'); }
      const from = l[now + 1] ?? 0, to = l[Math.max(0, now)]; $('trial-fill').style.width = `${now < 0 ? 100 : Math.min(100, (t.time - from) / (to - from) * 100).toFixed(1)}%`;
    } else if (this.live0 === -2) { $('trial-gem').innerHTML = gem(4); $('trial-fill').style.width = '0'; }
    const warn = $('trial-away'), out = t.phase === 'run' && t.away > 0.35; warn.classList.toggle('show', out); if (out) put(warn.lastElementChild!, String(Math.ceil(AWAY - t.away)));
  }

  /** Passage d'un cerceau : écart avec le meilleur temps. */
  split(n: number, of: number, gap: number | null) { this.flash(gap === null ? `${n} / ${of}` : signed(gap), gap === null ? '' : gap <= 0 ? 'ahead' : 'behind'); }
  /** Cerceau manqué : la pénalité, et pourquoi. */
  miss(why: Miss) { this.flash(`+${FINE} s`, 'behind', why === 'low' ? 'Trop bas, saute la bosse' : 'Cerceau manqué'); }
  private flash(text: string, kind: string, why = '') {
    const box = $('trial-split'); box.className = `trial-split show ${kind}`; box.textContent = text; if (why) box.append(el('small', '', why));
    box.style.animation = 'none'; void box.offsetWidth; box.style.animation = ''; clearTimeout(this.held); this.held = window.setTimeout(() => box.classList.remove('show'), 1500);
  }

  lost() {
    const box = $('trial'); box.classList.add('lost'); $('trial-away').classList.remove('show'); put($('trial-note'), 'Trop longtemps hors de la piste');
  }

  /** `ranks` : podium et classement de la piste, à côté du résultat. */
  done(name: string, r: Result, ranks?: HTMLElement, missed = 0) {
    $('trial').classList.add('hidden'); $('trial-away').classList.remove('show');
    const box = $('trial-end'), l = ladder(name), up = r.won.length > 0, next = r.tier + 1, top = r.won[r.won.length - 1], row = el('ol', 'rungs'), acts = el('div', 'acts'), left = next < TIERS.length ? r.time - l[next] : 0, reach = tierOf(name, r.was);
    const head = up ? top === 4 ? 'Diamant ! Tu maîtrises la piste' : top === 0 ? 'Référence battue' : `Échelon ${TIERS[top].toLowerCase()}` : r.record ? r.was ? 'Nouveau record' : 'Premier chrono' : 'Descente bouclée';
    TIERS.forEach((t, i) => { const got = i <= Math.max(r.tier, reach), li = el('li', `${got ? 'got' : ''}${r.won.includes(i) ? ' new' : ''}`); li.style.setProperty('--h', HUES[i]); if (r.won.includes(i)) li.style.animationDelay = `${350 + r.won.indexOf(i) * 380}ms`; li.innerHTML = gem(i, got); li.append(el('b', '', t), el('small', '', clock(l[i]))); row.append(li); });
    const big = el('strong', '', chrono(r.time)), say = el('p', '', r.was ? r.time < r.was ? `${signed(r.time - r.was)} s sur ton record` : `Ton record tient : ${chrono(r.was)}` : 'Ton fantôme t\'attend au départ');
    const aim = el('p', 'aim-next', next < TIERS.length && r.tier >= reach ? `Encore ${(Math.ceil(left * 10) / 10).toFixed(1).replace('.', ',')} s pour ${next === 0 ? 'la référence' : `l'échelon ${TIERS[next].toLowerCase()}`}` : r.tier === 4 ? 'Rien au-dessus, à part toi' : '');
    acts.innerHTML = '<button type="button" class="go" data-go="again">Recommencer <kbd class="by-mouse"></kbd></button><button type="button" data-go="close">Continuer</button>'; acts.querySelector('kbd')!.textContent = this.key;
    const mine = el('div', 'mine'); if (missed) say.textContent = `${missed} cerceau${missed > 1 ? 'x' : ''} manqué${missed > 1 ? 's' : ''}, ${missed * FINE} s de pénalité`; mine.append(el('small', 'over', name), el('h2', '', head), big, say, row, aim, acts); box.replaceChildren(mine); box.classList.toggle('ranked', !!ranks);
    if (ranks) { const side = el('div', 'rest'), all = el('button', '', 'Tous les classements'), top = el('header'); all.dataset.go = 'ranks'; (all as HTMLButtonElement).type = 'button'; top.append(el('h3', '', 'Classement de la piste'), all); side.append(top, ranks); box.append(side); }
     box.style.setProperty('--h', up ? HUES[top] : 'transparent');
    if (up) { const fall = el('div', 'confetti'); for (let i = 0; i < 34; i++) { const c = el('i'); c.style.cssText = `--x:${Math.round((Math.random() - 0.5) * 620)}px;--y:${Math.round(-120 - Math.random() * 240)}px;--r:${Math.round(Math.random() * 900 - 450)}deg;--c:${[HUES[top], '#ff5a1f', '#fff'][i % 3]};animation-delay:${Math.round(Math.random() * 160)}ms`; fall.append(c); } box.append(fall); }
    box.classList.remove('hidden');
  }
  key = 'R';
  get open() { return !$('trial-end').classList.contains('hidden'); }
  hide() { for (const id of ['trial', 'trial-end']) $(id).classList.add('hidden'); $('trial-away').classList.remove('show'); $('trial-split').classList.remove('show'); }
}

/** Page des chronos : chaque piste, ses échelons, son record, ce qu'il reste à battre. */
export function chronoPage(story: Story, tint: (run: string) => string, race: (run: string) => void): HTMLElement[] {
  const head = el('div', 'tier-head'), list = el('div', 'laps'), names = [...new Set(story.lines.map(l => l.name))], hard = (n: string) => story.lines.find(l => l.name === n)!.difficulty;
  TIERS.forEach((t, i) => { const d = el('div'), n = names.filter(r => story.tier(r) >= i).length; d.innerHTML = gem(i, n > 0); d.append(el('strong', '', String(n)), el('small', '', t)); head.append(d); });
  for (const r of names.sort((a, b) => Number(!story.on || story.state(b) > 0) - Number(!story.on || story.state(a) > 0) || hard(a) - hard(b) || a.localeCompare(b, 'fr'))) {
    const open = !story.on || story.state(r) > 0, b = el('button', 'lap') as HTMLButtonElement, best = story.best(r), gems = el('span', 'gems'); b.type = 'button'; b.disabled = !open; b.style.setProperty('--c', tint(r)); gems.innerHTML = gemRow(story.tier(r));
    b.append(el('b', '', r), el('strong', '', best ? chrono(best) : ''), gems, el('small', '', open ? story.tier(r) === 4 ? 'Tout est décroché' : `Prochain : ${story.goal(r)}` : 'Pas encore à ton plan')); b.onclick = () => race(r); list.append(b);
  }
  return [head, el('p', 'tale-key', `Traverse les cerceaux et reste sur la piste. Un cerceau manqué coûte ${FINE} s. Les cerceaux suspendus se prennent en sautant la bosse juste avant. Ton meilleur temps devient ton fantôme.`), list];
}
