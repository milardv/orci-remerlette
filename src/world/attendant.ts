import * as THREE from 'three';
import { Avatar } from '../player/avatar';
import { DEFAULT, STYLES } from '../player/look';
import type { HeightField } from './data';
import type { LiftRuntime, LiftSystem } from './lifts';
import type { Queues } from './queue';

const { smoothstep: ss } = THREE.MathUtils, UP = new THREE.Vector3(0, 1, 0);

/** Perchman de la remontée la plus proche : il aide à embarquer et vient voir quand quelqu'un a un souci. */
export class Attendant {
  lift: LiftRuntime | null = null;
  readonly pos = new THREE.Vector3();
  /** Il a rejoint la personne en difficulté. */
  arrived = false;
  private avatar: Avatar; private heading = 0; private gait = 0; private pace = 0; private t = 0;
  private home = new THREE.Vector3(); private hand = new THREE.Vector3();

  constructor(scene: THREE.Scene, private hf: HeightField, private lifts: LiftSystem, private queues: Queues, private snow: (x: number, z: number) => number) {
    const vest = { ...DEFAULT, ...STYLES.find(s => s.name === 'Moniteur')!.set, topMotif: 5, top1: 13, top2: 12, top3: 3, bottomMotif: 1, bottom1: 2, hat1: 13, hat2: 3, back: 2, beard: 2 };
    this.avatar = new Avatar(vest); this.avatar.equipped = false; this.avatar.poled = false;
    this.avatar.root.visible = false; scene.add(this.avatar.root);
  }

  /** `trouble` : position de la personne à aider, tant qu'elle a besoin de lui. */
  update(dt: number, focus: THREE.Vector3, trouble: THREE.Vector3 | null) {
    let best: LiftRuntime | null = null, bd = 65;
    for (const l of this.lifts.lifts) if (this.queues.has(l)) { const d = l.board.distanceTo(focus); if (d < bd) { bd = d; best = l; } }
    this.avatar.root.visible = !!best;
    if (!best) { this.lift = null; this.arrived = false; return; }
    const spot = this.queues.post(best, this.home);
    if (best !== this.lift) { this.lift = best; this.pos.copy(this.home); this.heading = Math.atan2(spot.x - this.pos.x, spot.z - this.pos.z); }
    this.t += dt;
    const goal = trouble ?? this.home, dx = goal.x - this.pos.x, dz = goal.z - this.pos.z, d = Math.hypot(dx, dz), stop = trouble ? 1.25 : 0.08;
    this.arrived = !!trouble && d < 1.6;
    const v = d > stop ? Math.min(trouble ? 3.2 : 1.5, (d - stop) * 3 + 0.2) : 0;
    if (v > 0) { this.pos.x += dx / d * Math.min(d, v * dt); this.pos.z += dz / d * Math.min(d, v * dt); }
    const look = v > 0.3 || trouble ? Math.atan2(dx, dz) : Math.atan2(spot.x - this.pos.x, spot.z - this.pos.z), turn = look - this.heading;
    this.heading += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 7));
    this.gait += v * dt * 4.2; this.pace += (Math.min(1, v / 1.5) - this.pace) * (1 - Math.exp(-dt * 8));
    this.pos.y = this.hf.height(this.pos.x, this.pos.z) + this.snow(this.pos.x, this.pos.z);
    const { root } = this.avatar;
    root.position.copy(this.pos); root.quaternion.setFromAxisAngle(UP, this.heading);
    this.avatar.pose({ mode: 'walk', crouch: 0.05, lean: 0, tuck: 0, pole: 0, gait: this.gait, pace: this.pace, t: this.t });
    // il tend la perche, retient le siège, ou aide à se relever
    const soon = this.queues.soon(best), w = this.arrived ? 1 : trouble ? 0 : ss(1.6 - soon, 0, 0.7);
    if (w > 0) this.avatar.reach(0, this.arrived ? this.hand.copy(trouble!).setY(trouble!.y + 0.95) : this.hand.set(spot.x, spot.y + 1.15, spot.z), w);
  }
}
