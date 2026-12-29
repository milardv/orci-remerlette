import { STUNTS, WAYS, type Stunt } from '../player/stunts';
import { TOUCH } from './touch';
import { BASIC, shortOf, type FigureId, type Kit, type SpinSlot as Spin, type StyleSlot as Style } from '../player/figures';

const SPINS: [number, Spin][] = [[0, 'front'], [1, 'cork'], [2, 'spin'], [4, 'flip'], [6, 'spin']];
const STYLES: [number, Style][] = [[0, 'superman'], [2, 'daffy'], [4, 'eagle'], [6, 'daffy']];
const R = 98, r = 40;

const text = (x: number, y: number, words: string[]) => words.map((w, i) => `<text x="${x.toFixed(1)}" y="${(y + (i - (words.length - 1) / 2) * 15).toFixed(1)}">${w}</text>`).join('');
const words = (id: FigureId) => shortOf(id).split(' ');
const sector = ([dir, id]: [number, Spin | Style], half: number, kit: Kit) => {
  const a = dir * Math.PI / 4, p = (d: number, k: number) => `${(Math.sin(a + d) * k).toFixed(1)} ${(-Math.cos(a + d) * k).toFixed(1)}`;
  return `<g data-id="${id}"><path d="M${p(-half, r)}L${p(-half, R)}A${R} ${R} 0 0 1 ${p(half, R)}L${p(half, r)}A${r} ${r} 0 0 0 ${p(-half, r)}Z"/>${text(Math.sin(a) * 71, -Math.cos(a) * 71, words(kit[id]))}</g>`;
};

/** Boussole des figures de motoneige. */
export class StuntRing {
  readonly el = document.createElement('div'); private parts: SVGGElement[]; private last: string | null = '';
  constructor(press: string) {
    this.el.className = 'compass stunts'; this.el.setAttribute('aria-hidden', 'true'); this.el.hidden = true;
    const wedge = (dir: number, id: Stunt) => { const a = dir * Math.PI / 4, h = Math.PI / 8, p = (d: number, k: number) => `${(Math.sin(a + d) * k).toFixed(1)} ${(-Math.cos(a + d) * k).toFixed(1)}`; return `<g data-id="${id}"><path d="M${p(-h, r)}L${p(-h, R)}A${R} ${R} 0 0 1 ${p(h, R)}L${p(h, r)}A${r} ${r} 0 0 0 ${p(-h, r)}Z"/>${text(Math.sin(a) * 72, -Math.cos(a) * 72, STUNTS[id].short.split(' '))}</g>`; };
    this.el.innerHTML = `<svg viewBox="${TOUCH ? '-100 -100 200 200' : '-118 -118 236 236'}"><circle r="${R}"/>${WAYS.map((id, i) => wedge(i, id)).join('')}<g data-id="nohander"><circle class="hub" r="${r - 3}"/><g class="mid">${text(0, 0, [press, 'No-', 'hander'])}</g></g></svg>`;
    this.parts = [...this.el.querySelectorAll<SVGGElement>('[data-id]')];
  }
  update(now: Stunt | null) { if (now === this.last) return; this.last = now; for (const g of this.parts) g.classList.toggle('on', g.dataset.id === now); }
}

/** Boussole des figures : ce que lance chaque direction, et ce qui a encore le temps de tourner. */
export class Compass {
  readonly el = document.createElement('div');
  private ring: SVGCircleElement | null = null; private told: SVGTextElement[] = [];
  private spins: SVGGElement[] = []; private styles: SVGGElement[] = []; private name = '';

  constructor() { this.el.className = 'compass'; this.el.setAttribute('aria-hidden', 'true'); this.show(BASIC); }

  /** Affiche les figures choisies. */
  show(kit: Kit, drunk = false) {
    this.el.classList.toggle('drunk', drunk);
    this.el.innerHTML = `<svg viewBox="${TOUCH ? '-100 -100 200 200' : '-118 -118 236 236'}"><circle r="${R}"/>${TOUCH ? '' : '<circle class="rail" r="108"/><circle class="load" r="108" pathLength="100" transform="rotate(-90)"/>'}
      <g class="spins">${SPINS.map(s => sector(s, Math.PI / 8, kit)).join('')}<circle class="hub" r="${r - 3}"/><g class="mid">${text(0, 0, ['', 'bref : auto', 'tenu : pose'])}</g></g>
      <g class="styles">${STYLES.map(s => sector(s, Math.PI / 4, kit)).join('')}<g data-id="grab"><circle class="hub" r="${r - 3}"/><g class="mid">${text(0, 0, words(kit.grab))}</g></g></g>${TOUCH ? '' : `<g class="wait"><circle class="hub" r="${r - 3}"/><g class="mid">${text(0, 0, ['', ''])}</g></g>`}</svg>`;
    this.ring = this.el.querySelector('.load'); this.told = [...this.el.querySelectorAll<SVGTextElement>('.wait text')];
    this.spins = [...this.el.querySelectorAll<SVGGElement>('.spins [data-id]')]; this.styles = [...this.el.querySelectorAll<SVGGElement>('.styles [data-id]')];
    this.press = this.name;
  }

  /** Nom de la touche ou du geste d'appui, au centre. */
  set press(name: string) { this.name = name; this.el.querySelector('.spins .mid text')!.textContent = name; }

  /** Charge du saut, 0..1 : l'anneau se remplit et le centre dit quand relâcher. */
  load(charge: number, airborne: boolean) {
    const full = charge >= 1, [a, b] = full ? ['Relâche', this.name] : charge > 0 ? ['Charge', `${Math.round(charge * 100)} %`] : ['Tiens', this.name];
    this.el.classList.toggle('ground', !airborne); this.el.classList.toggle('charging', charge > 0); this.el.classList.toggle('full', full);
    this.ring?.setAttribute('stroke-dasharray', `${(charge * 100).toFixed(1)} 200`);
    for (const [i, t] of [a, b].entries()) if (this.told[i] && this.told[i].textContent !== t) this.told[i].textContent = t;
  }

  update(spin: Spin | null, style: Style | null, posing: boolean, fits: (id: Spin) => boolean) {
    this.el.classList.toggle('posing', posing);
    for (const g of this.spins) { const id = g.dataset.id as Spin; g.classList.toggle('on', id === spin); g.classList.toggle('late', id !== spin && !fits(id)); }
    for (const g of this.styles) g.classList.toggle('on', g.dataset.id === style);
  }
}
