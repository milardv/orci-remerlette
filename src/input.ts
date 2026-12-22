import { settings, type Action } from './settings';

/** Clavier (touches configurables), souris (orbite caméra) et manette. */
export class Input {
  private keys = new Set<string>();
  private pressed = new Set<string>();
  private padPrev: boolean[] = [];
  steer = 0; tuck = false; brake = false; push = false; jumpHeld = false; fast = false;
  /** déplacement de caméra demandé depuis la dernière trame (radians) */
  orbitX = 0; orbitY = 0; zoom = 0;
  orbiting = false;
  /** une touche est en cours de réaffectation : ne rien déclencher */
  capture: ((code: string) => void) | null = null;

  constructor(canvas: HTMLElement) {
    addEventListener('keydown', e => {
      if (e.target instanceof HTMLInputElement && e.target.type === 'text' && e.code !== 'Escape') return;
      if (this.capture) { e.preventDefault(); const f = this.capture; this.capture = null; f(e.code); return; }
      if (e.repeat) return;
      this.keys.add(e.code); this.pressed.add(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    addEventListener('keyup', e => this.keys.delete(e.code));
    addEventListener('blur', () => { this.keys.clear(); this.pressed.clear(); });
    // orbite : glisser avec le bouton gauche ou droit, molette pour la distance
    let drag = false;
    canvas.addEventListener('pointerdown', e => { drag = true; this.orbiting = true; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointerup', e => { drag = false; this.orbiting = false; canvas.releasePointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => {
      if (!drag) return;
      const k = 0.005 * settings.mouseSens;
      this.orbitX -= e.movementX * k;
      this.orbitY += e.movementY * k * (settings.invertY ? -1 : 1);
    });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    canvas.addEventListener('wheel', e => { this.zoom += Math.sign(e.deltaY); e.preventDefault(); }, { passive: false });
  }

  private padHeld = new Set<string>();
  private codes(a: Action) { return settings.bindings[a].filter(Boolean); }
  down(a: Action) { return this.codes(a).some(c => this.keys.has(c)); }
  hit(a: Action) { return this.codes(a).some(c => this.pressed.has(c)); }
  /** Touche ou bouton de manette tenu. */
  held(a: Action) { return this.codes(a).some(c => this.keys.has(c) || this.padHeld.has(c)); }
  hitCode(code: string) { return this.pressed.has(code); }

  update(dt: number) {
    let target = (this.down('right') ? 1 : 0) - (this.down('left') ? 1 : 0);
    this.tuck = this.down('tuck');
    this.brake = this.down('brake');
    this.push = this.down('forward');
    this.jumpHeld = this.down('jump');
    this.fast = this.down('fast');
    const pad = navigator.getGamepads?.()[0];
    if (pad) {
      const dz = (v: number) => Math.abs(v) < 0.14 ? 0 : Math.sign(v) * (Math.abs(v) - 0.14) / 0.86;
      const ax = dz(pad.axes[0] ?? 0), ay = dz(pad.axes[1] ?? 0);
      if (ax) target = ax;
      const b = (i: number) => !!pad.buttons[i]?.pressed;
      this.tuck ||= b(7) || b(5);
      this.brake ||= b(6) || ay > 0.6;
      this.push ||= ay < -0.6 || b(2);
      this.fast ||= b(3);
      // stick droit : caméra
      const rx = dz(pad.axes[2] ?? 0), ry = dz(pad.axes[3] ?? 0);
      if (rx || ry) { this.orbitX -= rx * 2.4 * dt; this.orbitY += ry * 1.6 * dt * (settings.invertY ? -1 : 1); }
      const map: [number, string][] = [[1, settings.bindings.lift[0]], [9, 'Escape'], [4, settings.bindings.camera[0]], [8, settings.bindings.map[0]], [10, settings.bindings.camReset[0]], [12, settings.bindings.respawn[0]]];
      map.push([2, settings.bindings.spin[0]], [1, settings.bindings.flip[0]], [3, settings.bindings.front[0]], [11, settings.bindings.cork[0]],
        [0, settings.bindings.grab[0]], [0, settings.bindings.jump[0]], [14, settings.bindings.eagle[0]], [15, settings.bindings.daffy[0]],
        [13, settings.bindings.superman[0]], [13, settings.bindings.skis[0]]);
      this.padHeld.clear();
      for (const [i, code] of map) { if (b(i) && code) { this.padHeld.add(code); if (!this.padPrev[i]) this.pressed.add(code); } }
      for (const [index] of map) this.padPrev[index] = b(index);
      this.jumpHeld ||= b(0);
    }
    // la commande clavier monte progressivement : virages dosables
    const rate = (target === 0 ? 7 : 4.2) * settings.steerSens;
    this.steer += Math.max(-rate * dt, Math.min(rate * dt, target - this.steer));
  }

  /** Bouton tactile : agit comme la touche de l'action. */
  touch(a: Action | 'Escape', on: boolean) {
    const code = a === 'Escape' ? a : this.codes(a)[0];
    if (!code) return;
    if (on) { this.keys.add(code); this.pressed.add(code); } else this.keys.delete(code);
  }

  endFrame() { this.pressed.clear(); this.orbitX = 0; this.orbitY = 0; this.zoom = 0; }
}
