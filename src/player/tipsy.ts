import * as THREE from 'three';

const { smoothstep: ss } = THREE.MathUtils;
/** Durée de l'ivresse, montée et retour au calme (s). */
const LAST = 180, RISE = 8, FADE = 40, LURCH = 1.7;

/** Une bière de trop : réflexes lents, cap qui flotte, embardées à rattraper, tête lourde. */
export class Tipsy {
  /** Force du moment, 0..1. */
  k = 0;
  left = 0;
  /** Horloge propre, qui fait tanguer l'image et le corps. */
  t = 0;
  /** Embardée en cours, -1..1 (> 0 vers la droite). */
  lurch = 0;
  /** Moment du hoquet. */
  hic = false;
  /** L'embardée n'a pas été contrée : on tombe. */
  over = false;
  private since = 0; private next = 14; private hiccup = 9; private at = -1; private side = 1; private saved = 0; private felt = 0;

  drink() { if (this.left <= 0) { this.since = 0; this.next = 16; this.hiccup = 7; } this.left = LAST; }
  sober() { this.left = this.k = this.lurch = 0; this.at = -1; }

  /** `loose` : libre de ses mouvements, donc exposé aux embardées. Rend vrai quand l'effet vient de passer. */
  update(dt: number, loose: boolean, steer: number) {
    this.hic = this.over = false;
    if (this.left <= 0) return false;
    this.t += dt; this.since += dt; this.left -= dt;
    this.k = ss(this.since, 0, RISE) * ss(this.left, 0, FADE);
    if ((this.hiccup -= dt) < 0) { this.hic = this.k > 0.25; this.hiccup = 9 + Math.random() * 14; }
    if (this.at < 0) { if (loose && this.k > 0.3 && (this.next -= dt) < 0) { this.at = this.saved = 0; this.side = Math.random() < 0.5 ? -1 : 1; } }
    else {
      this.at += dt; if (steer * this.side < -0.3) this.saved += dt;
      if (this.at >= LURCH || !loose) { this.over = loose && this.saved < 0.35; this.at = -1; this.next = 9 + Math.random() * 12; }
    }
    this.lurch = this.at < 0 ? 0 : this.side * Math.sin(Math.PI * Math.min(1, this.at / LURCH)) * this.k;
    if (this.left > 0) return false;
    this.sober(); return true;
  }

  /** Dérive lente du cap, -1..1. */
  get wander() { const { t } = this; return 0.55 * Math.sin(t * 0.83) + 0.3 * Math.sin(t * 1.47 + 2) + 0.15 * Math.sin(t * 2.9 + 1); }
  /** Roulis du corps (rad). */
  get roll() { return this.k * (0.075 * Math.sin(this.t * 1.15) + 0.03 * Math.sin(this.t * 2.3 + 1)) + 0.2 * this.lurch; }
  get pitch() { return this.k * 0.05 * Math.sin(this.t * 0.87 + 1); }
  /** Tête lourde qui retombe. */
  get nod() { return this.k * (0.1 + 0.13 * Math.max(0, Math.sin(this.t * 0.62))); }

  /** Ce que les jambes comprennent de la commande : en retard, et jamais tout à fait droit. */
  steer(want: number, dt: number) {
    if (!this.k) return this.felt = want;
    this.felt += (want - this.felt) * (1 - Math.exp(-dt / (0.02 + 0.26 * this.k)));
    return THREE.MathUtils.clamp(this.felt + 0.3 * this.k * this.wander + 0.75 * this.lurch, -1, 1);
  }

  /** Le regard flotte après le mouvement de la tête. */
  sway(cam: THREE.Camera) {
    const { t, k } = this; if (!k) return;
    cam.rotateZ(k * (0.05 * Math.sin(t * 0.71) + 0.02 * Math.sin(t * 1.9)) - 0.1 * this.lurch); cam.rotateY(k * 0.028 * Math.sin(t * 0.53 + 2)); cam.rotateX(k * 0.018 * Math.sin(t * 0.97));
  }
}
