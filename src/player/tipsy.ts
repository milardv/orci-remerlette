import * as THREE from 'three';

const { smoothstep: ss } = THREE.MathUtils;
/** Durée de l'ivresse et du défi, montée et retour au calme (s). */
const LAST = 180, RISE = 4, FADE = 12, LURCH = 1.7, WHOOP = 1.5;
/** Le serveur s'arrête là. */
export const ENOUGH = 5;
/** Force des effets selon le nombre de verres. */
const FORCE = [0, 0.38, 0.58, 0.76, 0.9, 1];

/** Une bière de trop : joyeux et courageux, mais plus très droit. La vue reste nette. */
export class Tipsy {
  /** Force du moment, 0..1. */
  k = 0;
  left = 0;
  /** Verres bus depuis qu'on est ivre. */
  glasses = 0;
  /** La figure ivre a été réussie depuis le dernier verre. */
  won = false;
  /** Horloge propre, qui fait tanguer le corps. */
  t = 0;
  /** Embardée en cours, -1..1 (> 0 vers la droite). */
  lurch = 0;
  /** Moment du hoquet, et de l'éclat de joie. */
  hic = false; whoop = false;
  /** L'embardée n'a pas été contrée : on tombe. */
  over = false;
  private since = 0; private next = 14; private hiccup = 9; private at = -1; private side = 1; private saved = 0; private felt = 0; private from = 0; private cheer = 6; private glee = 9;

  drink() {
    this.from = this.k; this.since = 0; this.next = 12; this.hiccup = 7; this.cheer = 2.5;
    this.glasses = Math.min(ENOUGH, this.glasses + 1); this.left = LAST; this.won = false;
  }
  sober() { this.left = this.k = this.lurch = this.glasses = 0; this.at = -1; this.glee = 9; }

  /** `loose` : libre de ses mouvements, donc exposé aux embardées. Rend vrai quand l'effet vient de passer. */
  update(dt: number, loose: boolean, steer: number) {
    this.hic = this.over = this.whoop = false;
    if (this.left <= 0) return false;
    const { glasses: n } = this;
    this.t += dt; this.since += dt; this.left -= dt; this.glee += dt;
    this.k = THREE.MathUtils.lerp(this.from, FORCE[n], ss(this.since, 0, RISE)) * ss(this.left, 0, FADE);
    if ((this.hiccup -= dt) < 0) { this.hic = this.k > 0.2; this.hiccup = (10 + Math.random() * 14) / (0.7 + 0.3 * n); }
    if ((this.cheer -= dt) < 0) { this.whoop = true; this.glee = 0; this.cheer = 14 + Math.random() * 14; }
    if (this.at < 0) { if (loose && this.k > 0.25 && (this.next -= dt) < 0) { this.at = this.saved = 0; this.side = Math.random() < 0.5 ? -1 : 1; } }
    else {
      this.at += dt; if (steer * this.side < -0.3) this.saved += dt;
      // plus on a bu, plus il faut contrer longtemps
      if (this.at >= LURCH || !loose) { this.over = loose && this.saved < 0.2 + 0.1 * n; this.at = -1; this.next = (10 + Math.random() * 12) / (0.7 + 0.3 * n); }
    }
    this.lurch = this.at < 0 ? 0 : this.side * Math.sin(Math.PI * Math.min(1, this.at / LURCH)) * this.k;
    if (this.left > 0) return false;
    this.sober(); return true;
  }

  /** Dérive lente du cap, -1..1. */
  get wander() { const { t } = this; return 0.55 * Math.sin(t * 0.83) + 0.3 * Math.sin(t * 1.47 + 2) + 0.15 * Math.sin(t * 2.9 + 1); }
  /** Roulis du corps (rad). */
  get roll() { return this.k * (0.11 * Math.sin(this.t * 1.15) + 0.045 * Math.sin(this.t * 2.3 + 1)) + 0.26 * this.lurch; }
  get pitch() { return this.k * 0.06 * Math.sin(this.t * 0.87 + 1); }
  /** Tête qui dodeline en rythme. */
  get nod() { return this.k * 0.11 * Math.sin(this.t * 4.6); }
  /** Bras écartés pour garder l'équilibre, 0..1. */
  get arms() { return Math.min(0.85, 0.5 * this.k + 0.8 * Math.abs(this.lurch)); }
  /** Bras levés de joie, 0..1. */
  get joy() { return ss(this.glee, 0, 0.22) * (1 - ss(this.glee, WHOOP - 0.35, WHOOP)); }
  /** La figure rapporte plus à mesure qu'on a bu. */
  get stake() { return 1 + 0.5 * Math.max(0, this.glasses - 1); }

  /** Ce que les jambes comprennent de la commande : en retard, et jamais tout à fait droit. */
  steer(want: number, dt: number) {
    if (!this.k) return this.felt = want;
    this.felt += (want - this.felt) * (1 - Math.exp(-dt / (0.02 + 0.22 * this.k)));
    return THREE.MathUtils.clamp(this.felt + 0.34 * this.k * this.wander + 0.8 * this.lurch, -1, 1);
  }
}
