import type { Input } from '../input';
import { settings, onSettings, type Action } from '../settings';

export const TOUCH = matchMedia('(pointer: coarse)').matches;
export type PadMode = 'ski' | 'air' | 'wait' | 'chair' | 'tow' | 'drone' | 'walk' | 'sled' | 'outing' | 'wing';

const svg = (d: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICON: Record<string, string> = {
  jump: svg('<path d="M12 16V4M6.5 9.5 12 4l5.5 5.5M4 20h16"/>'),
  brake: svg('<path d="m4 17 13-9M7 20l13-9M4 8l2 1M8 4l1 2M3 12.5h1.5"/>'),
  tuck: svg('<path d="m6 5 6 6 6-6M6 12l6 6 6-6"/>'),
  fast: svg('<path d="m4 6 7 6-7 6zM12 6l7 6-7 6z"/>'),
  skip: svg('<path d="m4 19 6-9 4 5 3-4 4 8zM12 7V2l5 2-5 2"/>'),
  drop: svg('<path d="M8 3v9M8 12l-3 3M8 12l4 2M15 8l5 5M20 8v5h-5"/>'),
  up: svg('<path d="m6 13 6-6 6 6M6 19l6-6 6 6"/>'),
  drone: svg('<path d="M8 10h8v4H8zM8 10 5 7M16 10l3-3M8 14l-3 3M16 14l3 3"/><circle cx="4.5" cy="6.5" r="2"/><circle cx="19.5" cy="6.5" r="2"/><circle cx="4.5" cy="17.5" r="2"/><circle cx="19.5" cy="17.5" r="2"/>'),
  camera: svg('<path d="M3 8h4l2-3h6l2 3h4v11H3z"/><circle cx="12" cy="13" r="3.5"/>'),
  horn: svg('<path d="M4 10v5h4l8 4V6l-8 4zM19 9.500a4 4 0 0 1 0 6"/>'),
  pause: svg('<path d="M8 5v14M16 5v14"/>'),
  chat: svg('<path d="M4 5h16v11H11l-5 4v-4H4z"/>'),
  meal: svg('<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 3v18M17 21v-8h-2V7c0-2 1-4 3-4v18z"/>'),
  beer: svg('<path d="M6 8h9v12H6zM15 10h4v7h-4M6 8c-2-3 2-5 4-3 2-2 6 0 5 3"/>'),
};

interface Spec { action: Action | 'Escape'; icon: string; label: string; modes: PadMode[]; x: number; y: number; size?: number; }
// centres mesurés depuis le coin bas de la main droite : le pouce tourne autour du grand bouton
const BUTTONS: Spec[] = [
  { action: 'jump', icon: 'jump', label: 'Saut', modes: ['ski', 'tow'], x: 72, y: 76, size: 96 },
  { action: 'brake', icon: 'brake', label: 'Frein', modes: ['ski', 'tow'], x: 170, y: 58, size: 72 },
  { action: 'tuck', icon: 'tuck', label: 'Schuss', modes: ['ski'], x: 136, y: 146, size: 72 },
  { action: 'skip', icon: 'skip', label: 'Passer devant', modes: ['wait'], x: 170, y: 58, size: 72 },
  { action: 'lift', icon: 'drop', label: 'Annuler', modes: ['wait'], x: 72, y: 76, size: 84 },
  { action: 'lift', icon: 'drop', label: 'Lâcher', modes: ['tow'], x: 136, y: 146, size: 72 },
  { action: 'fast', icon: 'fast', label: 'Accélérer', modes: ['chair'], x: 72, y: 76, size: 96 },
  { action: 'skip', icon: 'skip', label: 'En haut', modes: ['chair'], x: 170, y: 58, size: 72 },
  { action: 'fast', icon: 'fast', label: 'Accélérer', modes: ['tow'], x: 48, y: 170 },
  { action: 'skip', icon: 'skip', label: 'En haut', modes: ['tow'], x: 214, y: 132 },
  { action: 'jump', icon: 'up', label: 'Monter', modes: ['drone'], x: 62, y: 156, size: 78 },
  { action: 'tuck', icon: 'tuck', label: 'Descendre', modes: ['drone'], x: 62, y: 62, size: 78 },
  { action: 'fast', icon: 'fast', label: 'Vite', modes: ['drone'], x: 154, y: 62, size: 72 },
  { action: 'drone', icon: 'drone', label: 'Ranger', modes: ['drone'], x: 154, y: 148, size: 66 },
  { action: 'forward', icon: 'fast', label: 'Gaz', modes: ['sled'], x: 72, y: 76, size: 100 },
  { action: 'brake', icon: 'brake', label: 'Frein', modes: ['sled'], x: 176, y: 58, size: 78 },
  { action: 'jump', icon: 'horn', label: 'Klaxon', modes: ['sled'], x: 158, y: 146 },
  { action: 'forward', icon: 'fast', label: 'Élan', modes: ['outing'], x: 72, y: 76, size: 96 },
  { action: 'brake', icon: 'brake', label: 'Frein', modes: ['outing'], x: 172, y: 58, size: 76 },
  { action: 'jump', icon: 'up', label: 'Monter', modes: ['wing'], x: 72, y: 76, size: 100 },
  { action: 'brake', icon: 'brake', label: 'Frein', modes: ['wing'], x: 174, y: 58, size: 76 },
  { action: 'tuck', icon: 'tuck', label: 'Piquer', modes: ['wing'], x: 138, y: 150, size: 74 },
  { action: 'jump', icon: 'beer', label: 'Boire', modes: ['walk'], x: 72, y: 76, size: 90 },
];
const TOOLS: Omit<Spec, 'x' | 'y'>[] = [
  { action: 'chat', icon: 'chat', label: 'Discuter', modes: ['ski', 'air', 'wait', 'chair', 'tow', 'drone', 'walk', 'sled', 'outing', 'wing'] },
  { action: 'drone', icon: 'drone', label: 'Drone', modes: ['ski'] },
  { action: 'camera', icon: 'camera', label: 'Caméra', modes: ['ski', 'air', 'wait', 'chair', 'tow', 'drone', 'walk', 'sled', 'outing', 'wing'] },
  { action: 'Escape', icon: 'pause', label: 'Pause', modes: ['ski', 'air', 'wait', 'chair', 'tow', 'drone', 'walk', 'sled', 'outing', 'wing'] },
];

/** Commandes au pouce : manche flottant à gauche, boutons selon la situation à droite, regard en glissant. */
/** Téléphone tenu droit. */
export const UPRIGHT = matchMedia('(orientation: portrait)');

/** Plein écran, à l'horizontale. Les navigateurs ne l'accordent qu'en réponse à un appui. */
async function full() {
  try { if (!document.fullscreenElement && !matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }); } catch { /* refusé */ }
  try { await (screen.orientation as unknown as { lock?(o: string): Promise<void> }).lock?.('landscape'); } catch { /* iOS */ }
}
/** Dès le premier appui, et à nouveau si on en est sorti. */
export function stayFull() {
  document.body.classList.add('touch');
  addEventListener('pointerup', e => { if ((!document.fullscreenElement || UPRIGHT.matches) && !(e.target instanceof HTMLInputElement)) void full(); }, true);
}

export class TouchPad {
  private buttons: { el: HTMLButtonElement; spec: Omit<Spec, 'x' | 'y'>; held: boolean }[] = [];
  private lock: { release(): Promise<void> } | null = null;

  constructor(private input: Input, private root: HTMLElement) {
    document.body.classList.add('touch');
    this.thumb();
    this.stick();
    const tools = document.createElement('div'); tools.className = 'tools'; root.append(tools);
    for (const s of TOOLS) tools.append(this.button(s));
    for (const s of BUTTONS) {
      const b = this.button(s);
      b.style.setProperty('--x', String(s.x)); b.style.setProperty('--y', String(s.y)); b.style.setProperty('--d', String(s.size ?? 62));
      root.append(b);
    }
    const apply = () => {
      root.style.setProperty('--touch', String(settings.touchSize)); root.style.setProperty('--fade', String(settings.touchOpacity));
      document.body.classList.toggle('lefty', settings.touchSwap);
    };
    onSettings(apply); apply();
    // téléphone verrouillé ou autre appli : on relâche tout
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.release(); });
    document.addEventListener('contextmenu', e => { if (!(e.target instanceof HTMLInputElement)) e.preventDefault(); });
  }

  private button(spec: Omit<Spec, 'x' | 'y'>) {
    const el = document.createElement('button'); el.type = 'button'; el.innerHTML = ICON[spec.icon];
    el.setAttribute('aria-label', spec.label);
    const small = document.createElement('small'); small.textContent = spec.label; el.append(small);
    const b = { el, spec, held: false }; this.buttons.push(b);
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); try { el.setPointerCapture(e.pointerId); } catch { /* pointeur déjà levé */ }
      navigator.vibrate?.(8); b.held = true; el.classList.add('on'); this.input.touch(spec.action, true);
    });
    for (const end of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) el.addEventListener(end, () => this.free(b));
    return el;
  }

  private free(b: { el: HTMLElement; spec: Omit<Spec, 'x' | 'y'>; held: boolean }) {
    if (!b.held) return;
    b.held = false; b.el.classList.remove('on'); this.input.touch(b.spec.action, false);
  }

  /** Renomme les gros boutons d'un mode : avancer, puis freiner. */
  name(mode: PadMode, [go, stop]: [string, string]) { for (const b of this.buttons) if (b.spec.modes.length === 1 && b.spec.modes[0] === mode) { const label = b.spec.action === 'forward' ? go : stop; b.el.setAttribute('aria-label', label); b.el.querySelector('small')!.textContent = label; } }
  /** Manche : sa base se pose sous le pouce et le suit s'il s'éloigne. */
  private stick() {
    const zone = document.createElement('div'), base = document.createElement('div'), knob = document.createElement('i');
    zone.className = 'stick-zone'; base.className = 'stick'; base.append(knob); zone.append(base); this.root.append(zone);
    const s = this.input.stick; let id = -1, cx = 0, cy = 0;
    const move = (x: number, y: number) => {
      const R = base.offsetWidth / 2 || 60; let dx = x - cx, dy = y - cy; const d = Math.hypot(dx, dy);
      if (d > R * 1.25) { const k = 1 - R * 1.25 / d; cx += dx * k; cy += dy * k; dx = x - cx; dy = y - cy; }
      const k = Math.min(1, R / (Math.hypot(dx, dy) || 1));
      s.x = dx * k / R; s.y = dy * k / R;
      const r = zone.getBoundingClientRect();
      base.style.left = `${cx - r.left}px`; base.style.top = `${cy - r.top}px`;
      knob.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
      base.classList.toggle('full', s.y < -0.8);
    };
    const end = () => { id = -1; s.on = false; s.x = s.y = 0; base.classList.remove('on', 'full'); base.style.left = base.style.top = knob.style.transform = ''; };
    zone.addEventListener('pointerdown', e => {
      if (id >= 0) return;
      e.preventDefault(); id = e.pointerId; try { zone.setPointerCapture(id); } catch { /* pointeur déjà levé */ }
      cx = e.clientX; cy = e.clientY; s.on = true; base.classList.add('on'); move(cx, cy);
    });
    zone.addEventListener('pointermove', e => { if (e.pointerId === id) move(e.clientX, e.clientY); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(t, e => { if (e.pointerId === id) end(); });
    this.dropStick = end;
  }
  private dropStick = () => { };

  /** En vol, tout l'écran hors du manche reçoit le geste des figures. */
  private thumb() {
    const zone = document.createElement('div'); zone.className = 'swipe-zone'; this.root.append(zone);
    const s = this.input.thumb; let id = -1, cx = 0, cy = 0;
    const start = (e: PointerEvent, steady: boolean) => {
      id = e.pointerId; try { zone.setPointerCapture(id); } catch { /* pointeur déjà levé */ }
      cx = e.clientX; cy = e.clientY; s.x = s.y = 0; s.on = true; s.steady = steady; s.count++;
    };
    zone.addEventListener('pointerdown', e => { if (id < 0) { e.preventDefault(); start(e, true); } });
    zone.addEventListener('pointermove', e => {
      // pouce resté sur un bouton de ski au décollage : il peut glisser sans se relever
      if (id < 0 && e.buttons) start(e, false);
      if (e.pointerId === id) { s.x = e.clientX - cx; s.y = e.clientY - cy; }
    });
    const end = () => { id = -1; s.on = false; };
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) zone.addEventListener(t, e => { if (e.pointerId === id) end(); });
    this.dropThumb = end;
  }
  private dropThumb = () => { };

  release() { this.dropStick(); this.dropThumb(); for (const b of this.buttons) this.free(b); }

  /** Montre les commandes utiles à la situation. */
  update(mode: PadMode, o: { drink: boolean; eat: boolean; chat: boolean }) {
    this.input.flying = mode === 'drone';
    const key = `${mode}${o.drink}${o.eat}${o.chat}`; if (key === this.key) return;
    this.key = key; this.root.dataset.mode = mode;
    for (const b of this.buttons) {
      const on = b.spec.modes.includes(mode) && (b.spec.icon !== 'beer' || o.drink) && (b.spec.action !== 'chat' || o.chat);
      if (!on) this.free(b);
      if (b.spec.icon === 'beer') { const text = b.el.querySelector('small'); const label = o.eat ? 'Manger' : 'Boire'; if (text && text.textContent !== label) { text.textContent = label; b.el.setAttribute('aria-label', label); b.el.firstElementChild!.outerHTML = ICON[o.eat ? 'meal' : 'beer']; } }
      b.el.hidden = !on;
    }
  }
  private key = '';

  /** Plein écran, à l'horizontale, sans mise en veille. */
  async immerse() { await full(); await this.awake(); }
  async awake() {
    try { if (!document.hidden) this.lock = await (navigator as unknown as { wakeLock?: { request(k: string): Promise<{ release(): Promise<void> }> } }).wakeLock?.request('screen') ?? this.lock; } catch { /* batterie faible */ }
  }
}
