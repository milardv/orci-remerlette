import type { Input } from '../input';
import type { SkiInput, Skier } from './skier';
import { airFor, type Tricks } from './tricks';
import type { SpinSlot as Spin, StyleSlot as Style } from './figures';

/** Directions dans le sens horaire depuis le haut ; la figure lancée est celle que le joueur y a mise. */
export const SPIN_DIRS: Spin[] = ['front', 'cork', 'spin', 'cork', 'flip', 'cork', 'spin', 'cork'];
export const STYLE_DIRS: Style[] = ['superman', 'superman', 'daffy', 'daffy', 'eagle', 'daffy', 'daffy', 'superman'];

const LIFTED = 1.1;       // idem quand c'est le relief qui fait décoller : en virant, on ne pense pas à une figure
const LONG = 0.75;        // vol assez long pour une figure (s) ; en dessous, les flèches continuent de diriger
const HOLD = 0.16;        // au-delà, un appui devient une pose
const EARLY = 0.25;       // une direction donnée juste avant le décollage compte quand même
const LATE = 0.32;        // trop près de la neige pour lancer quoi que ce soit (s)
const SWIPE = 30;         // glissé du pouce (px)

const dirOf = (x: number, y: number) => (Math.round(Math.atan2(x, -y) / (Math.PI / 4)) + 8) % 8;

/** Figures au geste : une direction lance une rotation, un appui tenu une pose, un appui bref la figure qui a le temps de tourner. */
export class Gesture {
  /** Le vol en cours est assez long : les directions choisissent la figure. */
  open = false;
  /** Rotation demandée à cette image. */
  spin: Spin | null = null;
  /** Côté où elle part : 1 vers la gauche, -1 vers la droite. */
  side = 1;
  /** Pose tenue. */
  style: Style | null = null;
  private hold: { t: number; thumb: boolean; swiped: boolean; steady: boolean } | null = null;
  private early: Spin | null = null; private earlyFor = 0;
  private thumbs = 0;
  /** Pendant un chrono, les flèches ne font que diriger : la figure se demande avec le saut. */
  plain = false;
  private adrift = false;     // décollage subi, aucune figure en cours : les flèches dirigent encore
  private spent = false;      // Espace a servi en vol : il ne prépare un saut qu'une fois relâché
  private out: SkiInput = { steer: 0, aim: 0, tuck: false, brake: false, jumpHeld: false, push: false };

  reset() { this.open = this.spent = this.adrift = false; this.spin = this.style = this.hold = this.early = null; this.earlyFor = 0; }

  /** Commandes du skieur : pendant un grand saut, les flèches ne le dirigent plus. */
  steer(inp: Input): SkiInput {
    const { out } = this, open = this.open && !this.adrift;
    if (!inp.down('jump')) this.spent = false;
    out.steer = open ? 0 : inp.steer; out.aim = open ? 0 : inp.aim; out.brake = !open && inp.brake; out.push = !open && inp.push;
    out.tuck = inp.tuck; out.jumpHeld = inp.jumpHeld && !this.spent;
    return out;
  }

  /** La rotation tient-elle dans le temps de vol restant, après celle en cours ? */
  fits(id: Spin, sk: Skier, tricks: Tricks) { return sk.airLeft >= tricks.spinLeft + airFor(id); }

  update(dt: number, sk: Skier, inp: Input, tricks: Tricks) {
    this.spin = null;
    const { thumb } = inp, touched = thumb.count !== this.thumbs; this.thumbs = thumb.count;
    const fresh = inp.tap('left') || inp.tap('right') || inp.tap('forward') || inp.tap('brake');
    const x = (inp.down('right') || inp.tap('right') ? 1 : 0) - (inp.down('left') || inp.tap('left') ? 1 : 0);
    const y = (inp.down('brake') || inp.tap('brake') ? 1 : 0) - (inp.down('forward') || inp.tap('forward') ? 1 : 0);
    const dir = fresh && (x || y) ? dirOf(x, y) : -1;

    if (!sk.airborne) {
      this.open = this.adrift = false; this.style = this.hold = null;
      if (dir >= 0) { this.early = SPIN_DIRS[dir]; this.earlyFor = EARLY; this.turn(dir); }
      else if ((this.earlyFor -= dt) <= 0) this.early = null;
      return;
    }
    this.open ||= sk.airTime + sk.airLeft >= (sk.lifted ? LIFTED : LONG);
    if (!this.open) { this.early = null; return; }
    this.adrift = (sk.lifted || this.plain) && tricks.spin === null && !inp.down('jump');
    // donnée en virant au bord d'une bosse, elle n'est peut-être pas voulue : seulement si elle passe
    if (this.early) { if (!sk.lifted && !this.plain && this.fits(this.early, sk, tricks)) this.spin = this.early; this.early = null; }

    if (inp.tap('jump')) { this.hold = { t: 0, thumb: false, swiped: false, steady: true }; this.spent = true; }
    else if (touched) this.hold = { t: 0, thumb: true, swiped: false, steady: thumb.steady };
    const h = this.hold;
    if (dir >= 0) {
      if (h && !h.thumb) { this.style = STYLE_DIRS[dir]; h.t = HOLD; }
      else { this.turn(dir); this.ask(SPIN_DIRS[dir], sk, tricks, sk.lifted || this.plain); }
    }
    if (!h) return;
    if (h.thumb && !h.swiped && Math.hypot(thumb.x, thumb.y) > SWIPE) {
      const d = dirOf(thumb.x, thumb.y);
      if (this.style) this.style = STYLE_DIRS[d];
      else { h.swiped = h.steady = true; h.t = -HOLD; this.turn(d); this.ask(SPIN_DIRS[d], sk, tricks); }
    }
    if (h.thumb ? thumb.on : inp.down('jump')) {
      h.t += dt;
      if (h.steady && h.t >= HOLD) this.style ??= 'grab';
    } else {
      if (h.steady && !h.swiped && !this.style && h.t < HOLD) {
        const best = (['cork', 'flip', 'spin'] as const).find(id => this.fits(id, sk, tricks));
        if (best) this.ask(best, sk, tricks);
      }
      this.hold = this.style = null;
    }
  }

  /** La figure part du côté où on la demande ; vers le haut ou le bas, elle garde le dernier. */
  private turn(dir: number) { if (dir % 4) this.side = dir < 4 ? -1 : 1; }

  /** Un appui déjà utilisé ne prépare pas de saut avant d'être relâché. */
  swallow() { this.spent = true; }

  /** Trop gourmand, le skieur touche la neige avant la fin ; seul le ras du sol empêche de partir en rotation. Sur une bosse subie, une flèche ne lance que ce qui passe. */
  private ask(id: Spin, sk: Skier, tricks: Tricks, mild = false) {
    if (mild && (this.plain || !this.fits(id, sk, tricks))) return;
    // deux flèches presque ensemble : la rotation à peine entamée devient un cork
    if (sk.airLeft > LATE || this.fits(id, sk, tricks)) this.spin = id;
  }
}
