import * as THREE from 'three';

const { clamp, smoothstep } = THREE.MathUtils;
/** Ce que le cou et les yeux atteignent de part et d'autre du corps (rad), et le regard au repos. */
const REACH = 1.15, AHEAD = new THREE.Vector3(0, -0.1, 1).normalize();
/** Au-delà de cette vitesse de rotation (rad/s), on ne raccroche plus le sol à chaque tour. */
const BLUR = 15;
const STEP = Math.PI / 12;

/** Ce que le corps transmet à la tête. */
export interface Ground { speed: number; felt: number; airborne: boolean; powder: number; skid: number; slick: number; }

/** Tête du skieur : amortie par le cou et les jambes, secouée par la neige, regard qui cherche la réception en l'air. */
export class Helm {
  /** Décalage de l'œil le long du corps (m) et rotations ajoutées (rad). */
  y = 0; nod = 0; yaw = 0; roll = 0;
  /** Part du regard tenue par la recherche de la réception, 0..1. */
  free = 0;
  /** Éloignement du regard par rapport à l'axe du corps, 0..1. */
  reach = 0;
  /** Part de cet éloignement par-dessus l'épaule. */
  across = 0;
  private turn = 0; private vy = 0; private vn = 0; private phase = 0; private t = 0; private spin = 0; private locked = true;
  private look = AHEAD.clone(); private want = new THREE.Vector3(); private seek = new THREE.Vector3(); private axis = new THREE.Vector3();
  private last = new THREE.Quaternion(); private inv = new THREE.Quaternion(); private q = new THREE.Quaternion(); private view = new THREE.Quaternion();

  reset() { this.y = this.nod = this.yaw = this.roll = this.vy = this.vn = this.free = this.spin = 0; }

  /** Impulsion : le corps s'allonge, la tête suit avec un temps de retard. */
  leap(force: number) { this.vy += 0.15 + 0.35 * force; this.vn -= 0.5 * force; }
  /** Réception : la tête s'enfonce, le menton part en avant, puis tout remonte. */
  land(force: number) { this.vy -= 0.2 + 1.8 * force; this.vn += 0.35 + 2.6 * force; }

  /** `fx` : intensité choisie par le joueur. */
  update(dt: number, g: Ground, fx: number) {
    if (dt <= 0) return;
    dt = Math.min(dt, 0.05); this.t += dt;
    // le poids ressenti tasse le corps ; en l'air il s'allège
    const rest = clamp(-0.035 * (g.felt - 1), -0.07, 0.035);
    for (let i = 0; i < 2; i++) {
      const h = dt / 2;
      this.vy += (130 * (rest - this.y) - 11 * this.vy) * h; this.y = clamp(this.y + this.vy * h, -0.16, 0.08);
      this.vn += (-150 * this.nod - 13 * this.vn) * h; this.nod = clamp(this.nod + this.vn * h, -0.12, 0.22);
    }
    // grain de la neige sous les carres : il accélère avec la vitesse, la poudreuse le remplace par une houle
    const firm = 1 - g.powder, fast = smoothstep(g.speed, 5, 30), on = g.airborne ? 0 : 1;
    this.phase += dt * (7 + 9 * fast) * Math.PI * 2;
    const grain = on * smoothstep(g.speed, 2, 8) * (firm * (0.0008 + 0.0042 * fast) + g.skid * firm * 0.005 * smoothstep(g.speed, 4, 14) + g.slick * 0.002);
    const p = this.phase, rough = Math.sin(p) + 0.6 * Math.sin(p * 1.61 + 1) + 0.35 * Math.sin(p * 2.43 + 2);
    const swell = on * g.powder * smoothstep(g.speed, 3, 14) * (0.02 * Math.sin(this.t * 5.1) + 0.012 * Math.sin(this.t * 8.3 + 1));
    // l'air pousse sur le casque, davantage en vol
    const wind = smoothstep(g.speed, 9, 32) * (g.airborne ? 1.5 : 1), t = this.t;
    this.shakeY = (grain * rough + swell) * fx;
    this.shakeN = (grain * 0.55 * (Math.sin(p * 1.13 + 2) + 0.5 * Math.sin(p * 1.9)) + swell * 0.25 + wind * 0.0035 * Math.sin(t * 13.7)) * fx;
    this.yaw = wind * (0.005 * Math.sin(t * 7.1) + 0.003 * Math.sin(t * 17.3 + 1)) * fx;
    this.roll = (wind * (0.006 * Math.sin(t * 5.3 + 2) + 0.003 * Math.sin(t * 14.9)) + grain * 0.5 * Math.sin(p * 0.83)) * fx;
  }
  private shakeY = 0; private shakeN = 0;
  height(fx: number) { return this.y * fx + this.shakeY; }
  pitch(fx: number) { return this.nod * fx + this.shakeN; }

  /**
   * Regard en l'air. `body` : attitude du corps ; `aim` : direction de la réception ; `view` : orientation de la tête au sol,
   * remplacée par celle du regard ; `down` : part du regard donnée à la main qui saisit le ski.
   */
  gaze(dt: number, body: THREE.Quaternion, aim: THREE.Vector3, view: THREE.Quaternion, flying: boolean, down: number, side: number) {
    this.inv.copy(body).invert();
    if (this.free < 0.002 && !flying) { this.free = this.reach = this.across = this.turn = 0; this.last.copy(body); return; }
    if (this.free <= 0) { this.look.set(0, 0, 1).applyQuaternion(view).applyQuaternion(this.inv); this.locked = true; this.last.copy(body); this.spin = 0; }
    dt = Math.max(1e-4, Math.min(dt, 0.05));
    this.free += ((flying ? 1 : 0) - this.free) * (1 - Math.exp(-dt * (flying ? 9 : 11)));

    // rotation du corps depuis l'image précédente, dans son propre repère
    const d = this.q.copy(this.last).invert().multiply(body); if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const angle = 2 * Math.acos(Math.min(1, d.w)), s = Math.hypot(d.x, d.y, d.z);
    this.axis.set(d.x, d.y, d.z); if (s > 1e-6) this.axis.divideScalar(s);
    this.spin += (angle / dt - this.spin) * (1 - Math.exp(-dt * 25));

    const target = this.seek.copy(aim).applyQuaternion(this.inv), off = target.angleTo(AHEAD);
    if (down > 0) target.lerp(this.want.set(0.28 * side, -0.72, 0.62), down).normalize();
    this.locked = this.spin < BLUR && off < REACH + (this.locked ? 0 : -0.06);
    if (this.locked) {
      // les yeux tiennent la réception pendant que le corps tourne dessous
      if (down <= 0) this.look.applyQuaternion(this.last).applyQuaternion(this.inv).normalize();
      this.want.copy(target);
    } else if (this.spin < BLUR) {
      // hors de portée : la tête part devant la rotation, là où le sol va reparaître
      let found = false;
      if (this.spin > 1) for (let i = 1; i < 24 && !found; i++) { target.applyAxisAngle(this.axis, -STEP); found = target.angleTo(AHEAD) < REACH; }
      if (!found) { target.copy(aim).applyQuaternion(this.inv); this.toward(this.want.copy(AHEAD), target, REACH); } else this.want.copy(target);
    }
    const gap = this.look.angleTo(this.want);
    // le cou se lance et se retient : jamais de saut d'une image à l'autre
    this.turn += (Math.min(gap * 11, 8.5) - this.turn) * (1 - Math.exp(-dt * 22));
    this.toward(this.look, this.want, Math.min(gap, this.turn * dt));
    this.reach = this.free * smoothstep(this.look.angleTo(AHEAD), 0.35, 1.1);
    this.across = this.free * smoothstep(Math.abs(this.look.x), 0.15, 0.7);
    // le cou ne va pas plus loin
    const far = this.look.angleTo(AHEAD); if (far > REACH + 0.15) this.toward(this.look, AHEAD, far - REACH - 0.15);
    this.last.copy(body);

    this.view.setFromUnitVectors(FRONT, this.look).premultiply(body);
    view.slerp(this.view, this.free);
  }

  /** Rapproche une direction d'une autre, d'un angle donné. */
  private toward(from: THREE.Vector3, to: THREE.Vector3, by: number) {
    const gap = from.angleTo(to); if (gap < 1e-4 || by <= 0) return;
    if (by >= gap) { from.copy(to); return; }
    const n = this.pivot.crossVectors(from, to); if (n.lengthSq() < 1e-8) n.set(1, 0, 0);
    from.applyAxisAngle(n.normalize(), by).normalize();
  }
  private pivot = new THREE.Vector3();
}
const FRONT = new THREE.Vector3(0, 0, 1);
