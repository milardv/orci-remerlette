import * as THREE from 'three';
import type { Marmot, Marmots } from '../world/marmots';
import { keyLabel, settings, type Action } from '../settings';
import { TOUCH } from '../ui/touch';

type Cue = 'hello' | 'idea' | 'walk' | 'skis' | 'lift' | 'ride' | 'top' | 'end';
const ORDER: Cue[] = ['hello', 'idea', 'walk', 'skis', 'lift', 'ride', 'top', 'end'];
type Keys = [Action[], string][];
const TURN: Keys = [[['left', 'right'], 'tourner'], [['brake'], 'freiner'], [['tuck'], 'schuss']];
/** Ce qu'elle dit, les touches utiles, et la même chose au pouce. `hold` : durée d'affichage (s). */
const LINES: Record<Cue, { say: string; keys?: Keys; touch?: string; hold?: number }> = {
  hello: { say: 'Salut ! Marcelle, marmotte. Je devrais dormir jusqu\'en avril, mais il fallait quelqu\'un à l\'accueil.', hold: 6.5 },
  idea: { say: 'Le principe : une piste descendue jusqu\'en bas entre sur ton plan, et de nouvelles remontées ouvrent.', hold: 7.5 },
  walk: { say: 'Suis-moi ! Les skis sur l\'épaule, ça donne déjà un genre.', keys: [[['forward'], 'avancer'], [['left', 'right'], 'tourner']], touch: 'Pouce gauche vers le haut pour avancer' },
  skis: { say: 'Maintenant, aux pieds. Moi, personne n\'a jamais trouvé ma pointure.', keys: [[['skis'], 'chausser']], touch: 'Appuie sur « Chausser les skis »' },
  lift: { say: 'Drouvet 1, c\'est la gare en bois, tout droit. Installe-toi, moi je coupe par le terrier.', keys: [[['forward'], 'pousser sur les bâtons'], [['lift'], 'embarquer']], touch: 'Pouce gauche vers le haut, puis le bouton orange' },
  ride: { say: 'Là-haut, trois choses à savoir : tourner, freiner, et les sapins ont toujours la priorité.', keys: TURN, touch: 'Pouce gauche pour tourner, boutons Frein et Schuss à droite', hold: 14 },
  top: { say: 'Choisis une piste et descends-la jusqu\'en bas. Même sur les fesses, ça compte.', keys: TURN, touch: 'Pouce gauche pour tourner, boutons Frein et Schuss à droite', hold: 14 },
  end: { say: '', hold: 9 },
};
/** Où en est le joueur. */
export interface Now { walk: boolean; ride: boolean; wait: boolean; pos: THREE.Vector3; vel: THREE.Vector3; eye: THREE.Vector3; down: number; busy: boolean; opened: string; left: number; }
const PACE = 4.4, { clamp, damp } = THREE.MathUtils;

/** Premier jour : une marmotte explique le principe et les gestes. Elle avance au rythme de ce que fait le joueur. */
export class Welcome {
  on = false;
  onEnd: () => void = () => { };
  private cue: Cue = 'hello'; private since = 0; private quiet = false; private wait = 0;
  private x = 0; private z = 0; private h = 0; private exit = new THREE.Vector3(); private away = new THREE.Vector3();
  private to = new THREE.Vector3(); private out = false; private sink = 1; private placed = false; private dive = false;
  private box = document.getElementById('host')!;

  constructor(private marmots: Marmots) {
    this.box.onclick = e => { const go = (e.target as HTMLElement).closest('button')?.dataset.go; if (go === 'skip') this.finish(); else if (this.cue === 'hello') this.say('idea'); else if (this.cue === 'idea') this.say('walk'); };
  }

  start(x: number, z: number, h: number, exit: THREE.Vector3, dir: THREE.Vector3) {
    this.on = true; this.x = x; this.z = z; this.h = h; this.exit.copy(exit); this.away.copy(dir).setY(0).normalize(); this.placed = false; this.say('hello');
  }
  stop() { this.on = false; this.show(false); const { host } = this.marmots; if (host) host.root.visible = false; }
  private finish() { this.stop(); this.onEnd(); }
  private show(on: boolean) { this.box.classList.toggle('show', on); document.getElementById('hud')!.classList.toggle('greeting', on && ORDER.indexOf(this.cue) < 3); }

  /** Un point devant le départ, du côté dégagé. */
  private ahead(d: number, side: number) {
    const s = Math.sin(this.h), c = Math.cos(this.h);
    for (const k of [side, -side, side * 2, 0]) { this.to.set(this.x + s * d + c * k, 0, this.z + c * d - s * k); if (this.marmots.free(this.to.x, this.to.z)) break; }
  }
  private say(cue: Cue, now?: Now) {
    const line = LINES[cue], keys = this.box.querySelector('.host-keys')!; this.cue = cue; this.since = 0; this.quiet = false; this.box.dataset.cue = cue;
    this.box.querySelector('p')!.textContent = cue === 'end' ? `Et une de faite ! ${now!.opened} vient d'ouvrir. Plus que ${now!.left}, je préviens la famille.` : line.say;
    keys.innerHTML = TOUCH ? line.touch ?? '' : (line.keys ?? []).map(([k, what]) => `<span>${k.map(a => `<kbd>${keyLabel(settings.bindings[a][0])}</kbd>`).join('')} ${what}</span>`).join('');
    this.box.classList.remove('show'); void this.box.offsetWidth; this.show(true); this.dive = false;
    if (cue === 'hello') this.ahead(4.2, 1.3); else if (cue === 'walk') this.ahead(9.5, 1.5); else if (cue === 'lift') { this.ahead(15, 2.6); this.dive = true; }
    else if (cue === 'top') { const { exit: e, away: a } = this; for (const k of [2.6, -2.6, 4, -4]) { this.to.set(e.x + a.x * 11 + a.z * k, 0, e.z + a.z * 11 - a.x * k); if (this.marmots.free(this.to.x, this.to.z)) break; } this.placed = false; }
    else if (cue === 'end') { const v = Math.hypot(now!.vel.x, now!.vel.z), s = v > 1 ? now!.vel.x / v : Math.sin(this.h), c = v > 1 ? now!.vel.z / v : Math.cos(this.h), d = 8 + v * 1.2; for (const k of [2.4, -2.4, 4, -4]) { this.to.set(now!.pos.x + s * d + c * k, 0, now!.pos.z + c * d - s * k); if (this.marmots.free(this.to.x, this.to.z)) break; } this.placed = false; }
  }

  update(dt: number, now: Now) {
    const { cue } = this, at = ORDER.indexOf(cue), line = LINES[cue]; this.since += dt;
    if (now.down && cue !== 'end') {
      // les félicitations du jeu d'abord, son mot ensuite
      if (!this.quiet) { this.quiet = true; this.show(false); this.wait = 1; }
      this.wait = now.busy ? 0.6 : this.wait - dt; if (this.wait <= 0) this.say('end', now);
    } else if (cue === 'end') { if (this.since > line.hold!) { this.finish(); return; } }
    else if (now.ride) { if (at < 5) this.say('ride'); }
    else if (now.walk) {
      if (cue === 'hello') { if (this.since > line.hold!) this.say('idea'); }
      else if (cue === 'idea') { if (this.since > line.hold!) this.say('walk'); }
      else if (cue === 'walk') { if (Math.hypot(this.to.x - now.pos.x, this.to.z - now.pos.z) < 3.6) this.say('skis'); }
      else if (at > 3) this.say('skis');
    } else if (!now.wait) { if (at < 4) this.say('lift'); else if (cue === 'ride') this.say('top'); }
    if (!this.quiet && line === LINES[this.cue] && line.hold && at > 4 && this.since > line.hold) { this.quiet = true; this.show(false); }
    const { host } = this.marmots; if (host) this.move(host, dt, now);
  }

  private move(o: Marmot, dt: number, now: Now) {
    const cue = this.cue;
    if (cue === 'ride') { o.root.visible = false; return; }
    if (!this.placed) { this.placed = true; this.out = false; this.sink = 1; o.size = 2; o.pos.copy(this.to); o.speed = 0; o.hop.set(0, 0, 0); o.heading = Math.atan2(now.pos.x - o.pos.x, now.pos.z - o.pos.z); o.turn('emerge'); o.play('Sifflet', 0); this.marmots.whistle(); }
    o.since += dt; const dx = this.to.x - o.pos.x, dz = this.to.z - o.pos.z, rest = Math.hypot(dx, dz), face = (t: number, k: number) => { o.heading += Math.atan2(Math.sin(t - o.heading), Math.cos(t - o.heading)) * (1 - Math.exp(-dt * k)); };
    if (rest > 0.3 && !this.out) {
      if (o.act !== 'run') { o.turn('run'); o.play('Course'); } o.speed = damp(o.speed, PACE, 5, dt); face(Math.atan2(dx, dz), 9);
      const go = Math.min(rest, o.speed * dt); o.pos.x += Math.sin(o.heading) * go; o.pos.z += Math.cos(o.heading) * go; if (rest < 0.7) { o.pos.x += dx * 0.2; o.pos.z += dz * 0.2; }
    } else {
      if (this.dive && !this.out) { this.out = true; o.turn('dive'); this.marmots.puff(o.pos); }
      else if (o.act === 'run') { o.turn('watch'); o.play('Guet', 0.25); o.hop.x = 2.6; }
      else if (o.act === 'emerge' && o.since > 1.5) { o.turn('watch'); o.play('Guet', 0.3); }
      o.speed = 0; if (!this.out) face(Math.atan2(now.pos.x - o.pos.x, now.pos.z - o.pos.z), 4);
    }
    this.sink = clamp(this.sink + (this.out ? dt / 0.4 : -dt / 0.7), 0, 1); this.marmots.present(o, dt, now.eye, this.sink);
  }
}
