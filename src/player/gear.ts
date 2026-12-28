import * as THREE from 'three';
import type { Audio } from '../audio';
import type { Avatar, Loose, Stance } from './avatar';
import { FEET, carryOf } from './rides';

const { lerp, clamp, smoothstep: ss } = THREE.MathUtils;
const UP = THREE.Object3D.DEFAULT_UP, SIDE = new THREE.Vector3(1, 0, 0), AXIS = new THREE.Vector3(0, 0, 1);

/** Durée de la chausse ; la déchausse suit le même mouvement à l'envers. */
const LENGTH = 4.8, SHIFT = 1.25;
/** Les skis se posent à droite du skieur. */
const OFF = 0.45;
const CLICK = [3.16, 4.26], STEP = [2.3, 3.4];
const HOLD = new THREE.Vector3(-0.5, -0.8, -0.35);

export interface Slope {
  height(x: number, z: number): number;                         // surface de la neige à pied
  ski(x: number, z: number): number;                            // surface sous les skis
  normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3;
  puff(p: THREE.Vector3, count: number): void;
  trace(x: number, z: number, dx: number, dz: number): void;
}
export type Rest = 'shoulder' | 'planted';
type Move = 'on' | 'off' | 'plant' | 'take';

/** Skis et bâtons hors des pieds : portés, plantés, posés, chaussés. */
export class Gear {
  readonly group = new THREE.Group();
  rest: Rest = 'shoulder';
  move: Move | null = null;
  /** Où se tenait le skieur en plantant ou en déchaussant : il y revient pour reprendre ses skis. */
  readonly stand = new THREE.Vector3(); heading = 0;
  /** Position et cap des skis au sol. */
  readonly spot = new THREE.Vector3();
  private loose: Loose;
  private t = 0;
  private tilt = new THREE.Quaternion(); private yaw = new THREE.Quaternion();
  private pair = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private from = { p: new THREE.Vector3(), q: new THREE.Quaternion() };
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3();
  private q = new THREE.Quaternion(); private r = new THREE.Quaternion(); private e = new THREE.Euler();
  private m = new THREE.Matrix4(); private k = new THREE.Matrix4(); private one = new THREE.Vector3(1, 1, 1);
  private feet = [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() }));
  private stance: Stance = { hip: new THREE.Vector3(), fwd: 0, twist: 0, side: 0, feet: this.feet };

  constructor(private avatar: Avatar, private audio: Audio, private ground: Slope) {
    this.loose = avatar.loose();
    this.group.add(...this.loose.skis, ...this.loose.poles);
    this.group.visible = false;
  }

  /** Skis puis bâtons quand ils sont portés, posés ou tenus à part. */
  get pieces() { return [...this.loose.skis, ...this.loose.poles]; }
  get busy() { return this.move !== null; }
  /** Endroit où sont plantés les skis. */
  get planted() { return this.at(-OFF, 0, 0.55, this.c); }

  /** Échelle du corps et du matériel. */
  private get size() { return this.avatar.tall; }

  /** Skis sur l'épaule, sans animation. */
  shoulder() { this.hide(); this.rest = 'shoulder'; this.move = null; this.group.visible = true; this.avatar.equipped = false; }
  hide() {
    this.move = null; this.group.visible = false; this.gathered = false;
    for (const s of this.loose.skis) s.visible = true;
    this.avatar.equipped = true;
  }

  /** Port de l'engin choisi ; absent à skis. */
  private get kit() { return this.avatar.mount ? carryOf(this.avatar.look) : null; }

  private gathered = false;
  /** Skis aux pieds, les deux bâtons réunis dans la main gauche : `k` va de 0 (un par gant) à 1. */
  gather(k: number, hand: THREE.Vector3, tilt: number) {
    const { avatar } = this, root = avatar.root;
    if (k <= 0 || avatar.mount) { if (this.gathered) this.hide(); return; }
    if (!this.gathered) {
      this.gathered = this.group.visible = true; avatar.poled = false;
      for (const s of this.loose.skis) s.visible = false;
    }
    avatar.reach(1, this.b.copy(hand).multiplyScalar(this.size).applyQuaternion(root.quaternion).add(root.position), k);
    const held = new THREE.Quaternion(), scale = new THREE.Vector3(), left = new THREE.Vector3();
    this.m.copy(avatar.grip(1)).decompose(left, held, scale);
    for (let i = 0; i < 2; i++) {
      this.m.copy(avatar.grip(i)).decompose(this.a, held, scale);
      this.q.copy(root.quaternion).multiply(this.r.setFromEuler(this.e.set(tilt + i * 0.05, 0, i * 0.05 - 0.02)));
      this.loose.poles[i].matrix.compose(this.a.lerp(left, k), held.slerp(this.q, k), this.one);
    }
    this.group.updateMatrixWorld(true);
  }

  /** Point au sol à côté d'un skieur à pied. */
  static beside(p: THREE.Vector3, heading: number, side: number, out: THREE.Vector3) {
    return out.set(p.x + Math.cos(heading) * side, p.y, p.z - Math.sin(heading) * side);
  }

  private settle(p: THREE.Vector3, heading: number) {
    this.stand.copy(p); this.heading = heading;
    this.stand.y = this.ground.height(p.x, p.z);
    Gear.beside(p, heading, -OFF, this.spot);
    this.spot.y = this.ground.ski(this.spot.x, this.spot.z);
    this.yaw.setFromAxisAngle(UP, heading);
    this.tilt.setFromUnitVectors(UP, this.ground.normal(this.spot.x, this.spot.z, this.a)).multiply(this.yaw);
  }

  /** Chausser depuis l'épaule ou depuis les skis plantés. */
  putOn(p: THREE.Vector3, heading: number) { this.settle(p, heading); this.move = 'on'; this.t = 0; }
  /** Déchausser : `p` est la position sur les skis. */
  takeOff(p: THREE.Vector3, heading: number, rest: Rest) {
    this.hide();
    this.settle(Gear.beside(p, heading, OFF, this.b), heading);
    this.rest = rest; this.move = 'off'; this.t = LENGTH;
    this.group.visible = true; this.avatar.equipped = false;
  }
  plant(p: THREE.Vector3, heading: number) { this.settle(p, heading); this.move = 'plant'; this.t = 0; }
  take() { this.move = 'take'; this.t = SHIFT; }

  private at(x: number, y: number, z: number, out: THREE.Vector3) {
    const s = Math.sin(this.heading), c = Math.cos(this.heading);
    return out.set(this.stand.x + c * x + s * z, this.stand.y + y, this.stand.z - s * x + c * z);
  }

  /** Avance l'animation ; rend le mouvement terminé, s'il vient de finir. */
  update(dt: number, clock: number): Move | null {
    const move = this.move; if (!move) return null;
    const back = move === 'off' || move === 'take', before = this.t;
    this.t += back ? -dt : dt;
    const crossed = (at: number) => back ? before > at && this.t <= at : before <= at && this.t > at;
    if (move === 'on' || move === 'off') this.dress(clock, crossed, move === 'off');
    else this.shift(clock, crossed, move === 'take');
    if (back ? this.t > 0 : this.t < (move === 'on' ? LENGTH : SHIFT)) return null;
    this.move = null;
    if (move === 'plant') this.rest = 'planted';
    if (move === 'take') this.rest = 'shoulder';
    return move;
  }

  private dress(clock: number, crossed: (t: number) => boolean, off: boolean) {
    const { audio, avatar, ground, stance } = this, u = clamp(this.t, 0, LENGTH);
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const kit = this.kit, clips = !kit || kit.stuck, feet = kit && FEET[avatar.mount!.ride.id];
    // bruits et neige calés sur le geste
    if (!kit && crossed(0.3)) audio.play('pole', 0.6);
    if (off) {
      if (clips) for (const c of CLICK) if (crossed(c)) audio.play('ski-out', 0.8, 0.95 + Math.random() * 0.1);
      for (const s of STEP) if (crossed(s + 0.05)) audio.play('boot-snow', 0.6, 0.95 + Math.random() * 0.1);
      if (crossed(1.95)) audio.play('ski-lift', 0.9);
      if (this.rest === 'planted' && crossed(0.45)) { audio.play('ski-plant', 0.9); ground.puff(this.planted, 14); }
    } else {
      if (this.rest === 'planted' && crossed(0.35)) audio.play('ski-lift', 0.8);
      if (crossed(1.9)) {
        audio.play('ski-drop', 0.9);
        for (const x of kit ? [0] : [-0.12 * this.size, 0.12 * this.size]) {
          ground.puff(Gear.beside(this.spot, this.heading, x, this.a), 16);
          ground.trace(this.a.x + fx * 0.1, this.a.z + fz * 0.1, fx, fz);
        }
      }
      for (const c of CLICK) if (crossed(c)) { audio.play(clips ? 'ski-in' : 'boot-snow', 1, 0.95 + Math.random() * 0.1); ground.puff(this.spot, 5); }
    }

    // le corps passe du sol aux skis
    const right = ss(u, STEP[0], STEP[0] + 0.9), left = ss(u, STEP[1], STEP[1] + 0.9), m = (right + left) / 2;
    const root = avatar.root;
    root.position.copy(this.stand); root.position.y -= 0.045;
    root.position.lerp(this.spot, m);
    root.quaternion.slerpQuaternions(this.yaw, this.tilt, m);
    avatar.pose({ mode: u < 2.7 ? 'walk' : 'ski', crouch: 0.08, lean: 0, tuck: 0, pole: 0, t: clock });

    const inverse = this.r.copy(root.quaternion).invert(), air = [0, 0];
    for (let i = 0; i < 2; i++) {
      const side = (i ? 0.12 : -0.12) * this.size, t = (u - STEP[i]) / 0.9;
      const go = ss(t, 0, 0.72), press = ss(t, 0.74, 0.95);
      const at = feet?.[i], q = this.feet[i].q.slerpQuaternions(this.yaw, at ? this.q.setFromAxisAngle(UP, at[3]).premultiply(this.tilt) : this.tilt, go), p = this.feet[i].p;
      this.at(side, -0.045, 0, p).lerp((at ? this.a.set(at[0], at[1], at[2]).multiplyScalar(this.size) : this.a.set(side, 0, 0)).applyQuaternion(this.tilt).add(this.spot), go);
      air[i] = Math.sin(Math.PI * go);
      p.y += 0.3 * air[i];
      // la pointe entre d'abord dans la butée, puis le talon s'enfonce
      const toe = this.a.set(0, 0.06, 0.2).applyQuaternion(q);
      q.multiply(this.q.setFromAxisAngle(SIDE, 0.4 * ss(t, 0.2, 0.6) * (1 - press)));
      p.add(toe).sub(this.b.set(0, 0.06, 0.2).applyQuaternion(q));
      p.sub(root.position).applyQuaternion(inverse); q.premultiply(inverse);
    }
    const low = off ? 0.1 : 0.24;
    const bow = ss(u, 0.75, 1.6) * (1 - ss(u, 1.95, 2.55)), work = Math.max(air[0], air[1]);
    const wr = 1 - 0.7 * air[0], wl = 1 - 0.7 * air[1];
    const { size } = this;
    stance.hip.set((this.feet[0].p.x * wr + this.feet[1].p.x * wl) / (wr + wl) / size - 0.05 * bow,
      lerp(lerp(0.965, 0.935, m) - 0.035 * work, off ? 0.55 : 0.62, bow * (kit?.ground ? 0.25 : 1)), feet ? ((this.feet[0].p.z * wr + this.feet[1].p.z * wl) / (wr + wl) / size) * m - 0.27 * bow * (1 - m) : lerp(0, -0.06, m) - 0.27 * bow);
    stance.fwd = lerp(0.05, 0.13, m) + (off ? 1.0 : 0.85) * bow * (kit?.ground ? 0.2 : 1) + 0.22 * work;
    stance.twist = -0.42 * bow; stance.side = 0.22 * bow;
    avatar.stance(stance);
    if (avatar.mount) avatar.mount.settle(ss(u, 3.75, LENGTH - 0.05), clock);

    // paire de skis : repos, tenue à la hanche, au ras de la neige, lâchée à plat
    const s1 = ss(u, 0.3, 1.1), s2 = ss(u, 1.05, 1.68), drop = clamp((u - 1.72) / 0.2, 0, 1) ** 2;
    this.restPose(this.from);
    const { p, q } = this.pair;
    p.copy(this.from.p); if (!kit?.ground) p.lerp(this.at(-OFF, 0.88 * size, 0.12, this.a), s1);
    p.addScaledVector(this.b.set(Math.cos(this.heading), 0, -Math.sin(this.heading)), -0.14 * Math.sin(Math.PI * s1));
    p.lerp(this.a.copy(this.spot).addScaledVector(UP, low), s2).lerp(this.spot, drop);
    if (kit) q.copy(this.from.q).slerp(this.tilt, Math.max(0.35 * s1, s2)); else q.copy(this.from.q).slerp(this.q.setFromEuler(this.e.set(0.06, this.heading, 0, 'YXZ')), s1).slerp(this.tilt, s2);
    this.lay(Math.PI / 2 * s1, drop);

    // main droite sur les skis, main gauche sur les bâtons plantés
    const grasp = (this.rest === 'planted' ? ss(u, 0, 0.3) : 1) * (1 - ss(u, 1.72, 2.05));
    this.grasp(lerp(this.rest === 'planted' ? 0.1 : 0.64, 0.08, s1), 0.07, grasp);
    const planted = (this.rest === 'planted' ? 1 : ss(u, 0, 0.32)) * (1 - ss(u, 2.15, 2.5)), share = ss(u, 2.6, 3.1), free = ss(u, 3.3, 3.8);
    this.poles(planted, share, free, this.rest === 'planted' ? ss(u, 0.1, 0.5) : 1);
    // en déchaussant, la pointe du bâton appuie sur la talonnière
    if (off && !kit) for (let i = 0; i < 2; i++) {
      const w = 1 - ss(Math.abs(u - CLICK[i] - 0.06), 0.06, 0.4); if (w <= 0) continue;
      const side = i ? 1 : -1;
      const hand = this.a.set(side * 0.38, 1.13, 0.3).multiplyScalar(size).applyQuaternion(this.tilt).add(this.spot);
      const heel = this.b.set(side * 0.12, 0.14, -0.2).multiplyScalar(size).applyQuaternion(this.tilt).add(this.spot);
      avatar.reach(i, hand, w);
      this.q.setFromUnitVectors(this.c.set(0, -1, 0), heel.sub(hand).normalize());
      this.m.copy(avatar.grip(i)).decompose(this.a, this.r, this.c);
      this.loose.poles[i].matrix.compose(this.a, this.r.slerp(this.q, w), this.one);
    }
    this.group.updateMatrixWorld(true);
  }

  /** Planter les skis ou les remettre sur l'épaule. */
  private shift(clock: number, crossed: (t: number) => boolean, take: boolean) {
    const u = clamp(this.t, 0, SHIFT), s = ss(u, 0.1, 0.95), bow = Math.sin(Math.PI * ss(u, 0.2, 1.25));
    if (take ? crossed(1.05) : crossed(0.9)) {
      this.audio.play(take ? 'ski-lift' : 'ski-plant', 0.9);
      this.ground.puff(this.planted, take ? 8 : 16);
    }
    this.avatar.root.position.copy(this.stand); this.avatar.root.position.y -= 0.045;
    this.avatar.root.quaternion.copy(this.yaw);
    this.avatar.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, t: clock });
    this.stance.hip.set(-0.02 * bow, 0.965 - 0.07 * bow, -0.05 * bow);
    this.stance.fwd = 0.05 + 0.3 * bow; this.stance.twist = -0.15 * bow; this.stance.side = 0;
    this.feet.forEach((f, i) => { f.p.set((i ? 0.12 : -0.12) * this.size, 0, 0); f.q.identity(); });
    this.avatar.stance(this.stance);
    const { p, q } = this.pair;
    this.carried(this.pair); this.upright(this.from);
    p.lerp(this.from.p, s); q.slerp(this.from.q, s);
    p.addScaledVector(this.b.set(Math.cos(this.heading), 0, -Math.sin(this.heading)), -0.16 * Math.sin(Math.PI * s)).addScaledVector(UP, 0.12 * Math.sin(Math.PI * s));
    this.lay(0, 0);
    this.grasp(lerp(0.64, 0.1, s), 0.05, 1 - ss(u, 1.1, SHIFT));
    this.poles(ss(u, 0.2, 0.7), 0, 0, 1 - ss(u, 0.9, 1.2));
    this.group.updateMatrixWorld(true);
  }

  /** À pied entre deux mouvements : à appeler après la pose de marche. */
  carry(sway: number) {
    if (this.rest !== 'shoulder') return;
    this.carried(this.pair);
    this.lay(0, 0);
    this.grasp(0.64, 0.05, 1);
    this.poles(0, 0, 0, 1, sway);
    this.group.updateMatrixWorld(true);
  }

  private restPose(out: { p: THREE.Vector3; q: THREE.Quaternion }) { if (this.rest === 'planted') this.upright(out); else this.carried(out); }

  /** Paire posée sur l'épaule droite, spatules devant, butées calées derrière l'épaule. */
  private carried(out: { p: THREE.Vector3; q: THREE.Quaternion }) {
    const { kit } = this, { root } = this.avatar;
    if (kit) {
      // sous le bras, ou roulé à côté de soi
      out.q.copy(root.quaternion).multiply(this.q.setFromEuler(this.e.set(...kit.e))); out.p.set(...kit.p).multiplyScalar(this.size).applyQuaternion(root.quaternion).add(root.position);
      if (kit.ground) out.p.y = this.ground.height(out.p.x, out.p.z); return;
    }
    this.m.copy(this.avatar.chest).decompose(out.p, out.q, this.a);
    this.q.setFromEuler(this.e.set(0.17, 0.05, 0));
    out.p.add(this.a.set(-0.205, 0.655, 0).sub(this.b.set(0, 0, 0.36).applyQuaternion(this.q)).multiplyScalar(this.size).applyQuaternion(out.q));
    out.q.multiply(this.q);
  }

  private upright(out: { p: THREE.Vector3; q: THREE.Quaternion }) {
    if (this.kit && !this.kit.stuck) {
      this.at(-OFF - 0.1, 0, 0.35, out.p); out.p.y = this.ground.height(out.p.x, out.p.z);
      out.q.setFromUnitVectors(UP, this.ground.normal(out.p.x, out.p.z, this.a)).multiply(this.q.setFromAxisAngle(UP, this.heading)); return;
    }
    this.at(-OFF, 0, 0.55, out.p);
    out.p.y = this.ground.height(out.p.x, out.p.z) + 0.6 * this.size;
    out.q.setFromEuler(this.e.set(-Math.PI / 2 + 0.07, this.heading, 0, 'YXZ'));
  }

  /** Place les deux skis dans le repère de la paire : semelle contre semelle (0) à posés côte à côte (1). */
  private lay(roll: number, open: number) {
    this.k.compose(this.pair.p, this.pair.q, this.one);
    if (this.kit) { this.loose.skis[0].matrix.copy(this.k); return; }
    for (let i = 0; i < 2; i++) {
      const turn = i ? Math.PI + roll + open * Math.PI / 2 : roll * (1 - open);
      this.m.compose(this.a.set((i ? 1 : -1) * 0.12 * this.size * open, 0, 0), this.q.setFromAxisAngle(AXIS, turn), this.one);
      this.loose.skis[i].matrix.multiplyMatrices(this.k, this.m);
    }
  }

  private grasp(z: number, above: number, weight: number) {
    if (this.kit) { this.avatar.reach(0, this.a.set(...this.kit.hand).multiplyScalar(this.size).applyMatrix4(this.k), weight, HOLD); return; }
    this.avatar.reach(0, this.a.set(0, 0, z * this.size).applyMatrix4(this.k).addScaledVector(UP, above), weight, HOLD);
  }

  /** Bâtons : dans la main gauche, plantés à gauche, puis un dans chaque gant. */
  private poles(planted: number, share: number, free: number, hold: number, sway = 0) {
    if (this.kit) return;
    const { avatar } = this, root = avatar.root;
    const carry = this.b.set(0.33, 1.04 + 0.015 * Math.cos(sway * 2), 0.2 + 0.1 * Math.sin(sway)).multiplyScalar(this.size).applyQuaternion(root.quaternion).add(root.position);
    const fixed = this.at(0.42 * this.size, 1.1 * this.size, 0.3 * this.size, this.c);
    carry.lerp(fixed, planted);
    avatar.reach(1, carry, hold * (1 - free));
    const g = this.a, scale = new THREE.Vector3(), held = new THREE.Quaternion();
    for (let i = 0; i < 2; i++) {
      const own = i ? 1 : share;
      this.m.copy(avatar.grip(1)).decompose(g, held, scale);
      if (hold < 1) g.lerp(fixed, planted);
      this.q.setFromEuler(this.e.set(lerp(0.58 + 0.1 * Math.sin(sway), 0.04 + i * 0.07, planted), this.heading, lerp(0.02, i * 0.09 - 0.04, planted), 'YXZ'));
      if (own > 0 && share > 0) {
        this.m.copy(avatar.grip(i)).decompose(this.b, held, scale);
        g.lerp(this.b, own); this.q.slerp(held, Math.min(own, share));
      }
      this.loose.poles[i].matrix.compose(g, this.q, this.one);
    }
  }
}
