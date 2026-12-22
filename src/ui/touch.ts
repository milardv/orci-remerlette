import type { Input } from '../input';
import type { Action } from '../settings';

const BUTTONS: [Action | 'Escape', string, string][] = [
  ['left', '◀', 'left'], ['right', '▶', 'left'],
  ['brake', 'Frein', 'right'], ['forward', 'Pousser', 'right'], ['tuck', 'Schuss', 'right'], ['jump', 'Saut', 'right big'],
  ['lift', 'Action', 'mid'], ['skis', 'Skis', 'mid'], ['flip', 'Salto', 'mid'], ['spin', 'Vrille', 'mid'], ['fast', 'Accélérer', 'mid'], ['Escape', 'Pause', 'mid'],
];

/** Boutons à l'écran pour téléphone et tablette. */
export function touchPad(input: Input, root: HTMLElement) {
  if (!matchMedia('(pointer: coarse)').matches) return;
  document.body.classList.add('touch');
  const zones = new Map(['left', 'mid', 'right'].map(z => { const d = document.createElement('div'); d.className = `pad ${z}`; root.append(d); return [z, d] as const; }));
  for (const [action, text, place] of BUTTONS) {
    const [zone, size] = place.split(' '), b = document.createElement('button');
    b.textContent = text; if (size) b.className = size;
    const set = (on: boolean) => { b.classList.toggle('on', on); input.touch(action, on); };
    b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); set(true); });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(end, () => set(false));
    b.addEventListener('contextmenu', e => e.preventDefault());
    zones.get(zone)!.append(b);
  }
}
