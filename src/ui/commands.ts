import { keyLabel, settings, type Action } from '../settings';

/** Ligne du panneau : une touche du jeu, ou `run` pour ouvrir un écran. */
export interface Command { label: string; key?: Action | 'Escape'; run?: () => void; }
/** Rappel des touches à tenir : elles ne se cliquent pas. */
export type Reminder = [string, string];

const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const label = (key?: Action | 'Escape') => !key ? '' : keyLabel(key === 'Escape' ? key : settings.bindings[key][0]);
export const keys = (...all: Action[]) => all.map(a => label(a)).join(' ');

/** Sur ordinateur : « I · Commandes », et le panneau d'actions qui s'ouvre sans arrêter la glisse. */
export class Commands {
  readonly el = document.getElementById('cmd')!;
  open = false;
  private shown = '';
  private button = this.el.querySelector<HTMLButtonElement>('.cmd-open')!; private panel = this.el.querySelector<HTMLElement>('.cmd-panel')!;

  constructor(private list: () => { actions: Command[]; held: Reminder[] }, private press: (a: Action | 'Escape') => void) {
    this.button.onclick = () => this.toggle();
    // un bouton cliqué ne garde pas le clavier : Espace doit continuer à sauter
    this.el.onpointerdown = e => e.stopPropagation(); this.el.onmousedown = e => e.preventDefault();
    this.label();
  }
  label() { this.button.replaceChildren(el('kbd', '', label('help')), 'Commandes'); this.shown = ''; }

  toggle(on = !this.open) { this.open = on; this.button.setAttribute('aria-expanded', String(on)); this.panel.classList.toggle('hidden', !on); this.shown = ''; this.update(); }

  /** Suit ce que fait le skieur : à ski, à pied, sur une remontée, avec le drone. */
  update() {
    if (!this.open) return;
    const { actions, held } = this.list(), now = JSON.stringify([actions, held]); if (now === this.shown) return;
    this.shown = now;
    const list = el('div', 'cmd-list'), rest = el('dl', 'cmd-keys');
    for (const a of actions) {
      const b = el('button', '', a.label) as HTMLButtonElement; b.type = 'button'; b.tabIndex = -1; if (a.key) b.append(el('kbd', '', label(a.key)));
      b.onclick = () => { if (a.run) a.run(); else this.press(a.key!); }; list.append(b);
    }
    for (const [name, key] of held) { const row = el('div'); row.append(el('dt', '', name), el('dd', '', key)); rest.append(row); }
    this.panel.replaceChildren(list, rest);
  }
}
