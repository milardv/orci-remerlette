import { MathUtils } from 'three';

const { smoothstep: ss, clamp } = MathUtils, turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * Cap général de la descente, pour la caméra : comme un skieur, elle regarde la vallée
 * et laisse les virages passer dessous. Elle ne tourne franchement que si l'écart dure ou devient grand.
 */
export class Bearing {
  yaw = 0; private rate = 0; private lean = 0; private fresh = true;

  reset() { this.fresh = true; }
  /** Écart entre ce cap et une direction, positif vers la gauche. */
  from(heading: number) { return this.fresh ? 0 : turn(this.yaw - heading); }

  /** `heading` : sens de la marche ; `speed` en m/s ; `hold` : en vol, on garde le cap. */
  update(dt: number, heading: number, speed: number, hold: boolean) {
    if (this.fresh) { this.yaw = heading; this.rate = this.lean = 0; this.fresh = false; return this.yaw; }
    if (dt <= 0) return this.yaw;
    const gap = turn(heading - this.yaw), glide = ss(speed, 2, 7);
    // écart moyen des dernières secondes : faible quand les virages alternent, il grandit si le cap change vraiment
    this.lean += (gap - this.lean) * (1 - Math.exp(-dt / 1.6));
    const calm = 0.3 + 1.5 * ss(Math.abs(this.lean), 0.38, 1.05) + 1.2 * ss(Math.abs(gap), 1.35, 2.2), want = hold ? 0 : clamp(gap * (2.6 + (calm - 2.6) * glide), -1.7, 1.7);
    this.rate += (want - this.rate) * (1 - Math.exp(-dt * 5));
    this.yaw = turn(this.yaw + this.rate * dt); return this.yaw;
  }
}
