import * as THREE from 'three';
import { Path, type LiftSystem } from './lifts';
import type { Loaded } from './data';
import type { Buildings } from './buildings';
import type { Forest } from './trees';
import { Extras } from './extras';
import type { Queues } from './queue';
import type { View } from './tiles';
import { reach } from './lighten';

const jackets = [0x00a79d, 0xee3532, 0x206ade, 0xff841b, 0xc5de24, 0x813bad, 0xe2337d, 0x172b42];
const up = new THREE.Vector3(0, 1, 0);
const capacity = 360;
/** Trajet d'un siège vide au-delà du quai pendant lequel ses passagers restent visibles (m). */
const PAST = 24;

interface Run {
  path: Path;
  bounds: THREE.Box3;
  school: boolean;
  seed: number;
  count: number;
}

/** `loose` : libre de tomber, ni tiré par une perche ni enfant de l'école. */
export interface Neighbour { id: number; x: number; y: number; z: number; vx: number; vz: number; heading: number; jacket: number; coat: number; legs: number; loose: boolean; }

/** Suites d'un choc : écart à la trajectoire prévue (m), vitesse de cet écart, temps perdu. */
interface Knock { x: number; z: number; vx: number; vz: number; bx: number; bz: number; slow: number; age: number; sway: number; down: boolean; seen: number; }

export class Crowd {
  readonly group = new THREE.Group();
  private runs: Run[] = [];
  private root = new THREE.Object3D();
  private pos = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private normal = new THREE.Vector3();
  private probe = new THREE.Vector3();
  private yaw = new THREE.Quaternion();
  private people = 0;
  private time = 0;
  private extras = new Extras();
  private near = 0; private far = 1;          // distance de la personne en cours ; part des distances d'affichage
  private view: View | null = null;
  /** Trop loin pour être touché et hors champ. */
  private hidden(d: number) { return d > 30 && !!this.view && !this.view.sees(this.pos, 4); }
  /** Spectateurs qui sautent sur place. */
  fans: { x: number; y: number; z: number; yaw: number; jacket: number; coat: number; legs: number; beat: number }[] = [];
  nearest = Infinity;
  /** Skieurs à portée de contact, avec leur vitesse au sol (m/s). */
  readonly around: Neighbour[] = [];
  private before = new Map<number, { x: number; z: number }>();
  private dt = 1 / 60;
  private knocks = new Map<number, Knock>();
  /** Retard pris sur l'horaire, rattrapé peu à peu (s). */
  private lags = new Map<number, number>();
  private towed = false;
  /** Où en est le corps d'un skieur tombé ; rien une fois debout. */
  fallen: (id: number) => THREE.Vector3 | undefined = () => undefined;

  /** Un skieur est heurté : dévié et ralenti, ou à terre si `down`. */
  strike(id: number, vx: number, vz: number, down: boolean) {
    const old = this.knocks.get(id), side = Math.random() < 0.5 ? -1 : 1;
    this.knocks.set(id, { x: old?.x ?? 0, z: old?.z ?? 0, vx, vz, bx: 0, bz: 0, slow: down ? 1 : Math.min(0.85, 0.25 + Math.hypot(vx, vz) * 0.14), age: 0, sway: side * Math.min(1, 0.3 + Math.hypot(vx, vz) * 0.2), down, seen: this.time });
  }

  private cheer() {
    if (!this.fans.length || !this.focus || Math.hypot(this.fans[0].x - this.focus.x, this.fans[0].z - this.focus.z) > 320) return;
    for (const f of this.fans) {
      const d = Math.hypot(f.x - this.focus.x, f.z - this.focus.z), glad = 1 - THREE.MathUtils.smoothstep(d, 25, 70), hop = Math.abs(Math.sin(this.time * 4.2 + f.beat)) * 0.28 * glad;
      this.root.position.set(f.x, f.y + hop, f.z); this.root.rotation.set(0, f.yaw, 0); this.root.scale.setScalar(1); this.root.updateMatrix();
      this.extras.add(this.root.matrix, d, f.jacket, Math.sin(this.time * 2.1 + f.beat) * 0.16 * glad, 0, f.coat, f.legs);
    }
  }
  private focus: THREE.Vector3 | null = null;

  /** Les écarts s'amortissent, puis chacun reprend sa trace. */
  private settle(dt: number) {
    if (dt <= 0) return;
    for (const [id, lag] of this.lags) if (!this.knocks.has(id)) { if (lag <= 0.02) this.lags.delete(id); else this.lags.set(id, lag - dt * 0.12); }
    for (const [id, k] of this.knocks) {
      this.lags.set(id, (this.lags.get(id) ?? 0) + dt * k.slow);
      if (k.down) {
        const at = this.fallen(id); if (at) { k.x = at.x - k.bx; k.z = at.z - k.bz; k.seen = this.time; continue; }
        k.down = false; k.age = 0; k.vx = k.vz = k.sway = 0;
      }
      k.age += dt; const grip = Math.exp(-dt * 2.4), back = Math.exp(-dt * 0.55 * THREE.MathUtils.smoothstep(k.age, 0.5, 2.5));
      k.x = (k.x + k.vx * dt) * back; k.z = (k.z + k.vz * dt) * back; k.vx *= grip; k.vz *= grip; k.slow *= Math.exp(-dt * 0.9);
      if ((k.age > 2 && Math.hypot(k.x, k.z) < 0.06 && k.slow < 0.03) || this.time - k.seen > 6) this.knocks.delete(id);
    }
  }

  constructor(private data: Loaded, private lifts: LiftSystem, private forest: Forest, private buildings: Buildings, private queues: Queues) {
    this.group.add(this.extras.group);
    for (const piste of data.world.pistes) {
      if (piste.kind !== 'downhill' || piste.area || piste.pts.length < 2) continue;
      const points = piste.pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
      const first = points[0], last = points[points.length - 1];
      const drop = data.near.height(first.x, first.z) - data.near.height(last.x, last.z);
      if (Math.abs(drop) < 5) continue;
      if (drop < 0) points.reverse();
      const path = new Path(points);
      if (path.length < 65) continue;
      const school = piste.difficulty <= 1 && path.length > 180 && (piste.difficulty === 0 || piste.id % 3 === 0 || piste.name === 'Le Goulet');
      const count = Math.ceil(path.length / (piste.difficulty >= 3 ? 150 : 78));
      this.runs.push({ path, bounds: new THREE.Box3().setFromPoints(points), school, seed: piste.id % 997, count });
    }
  }

  private person(heading: number, jacket: number, lean: number, child: boolean, seat: number, size: number, id: number, guide = false) {
    const coat = child ? 4 : guide ? 1 : id % 4, legs = guide ? 1 : (id >> 2) % 4, k = this.knocks.get(id);
    if (k) {
      k.seen = this.time;
      if (k.down) { k.bx = this.pos.x; k.bz = this.pos.z; return; }
      this.pos.x += k.x; this.pos.z += k.z;
      if (seat < 0.3) this.pos.y = this.data.near.height(this.pos.x, this.pos.z);
      // bras écartés, il se rattrape d'une carre sur l'autre
      const reel = k.sway * Math.exp(-k.age * 1.7); lean = THREE.MathUtils.clamp(lean + Math.cos(k.age * 9) * reel * 0.75, -0.8, 0.8); heading += Math.sin(k.age * 6) * reel * 0.55;
    }
    if (this.people >= capacity || this.hidden(this.near)) return;
    this.people++;
    if (this.near < 16 && size > 0.6 && seat < 0.3) {
      const old = this.before.get(id), { x, y, z } = this.pos, k = old && this.dt > 0 ? 1 / this.dt : 0;
      this.around.push({ id, x, y, z, vx: (x - (old?.x ?? x)) * k, vz: (z - (old?.z ?? z)) * k, heading, jacket, coat, legs, loose: !child && !this.towed && size > 0.95 });
    }
    this.root.position.copy(this.pos);
    this.root.scale.setScalar(size * (child ? 0.74 : 1));
    this.root.quaternion.setFromUnitVectors(up, this.normal).multiply(this.yaw.setFromAxisAngle(up, heading));
    this.root.updateMatrix();
    this.extras.add(this.root.matrix, this.near, jacket, lean, seat, coat, legs);
  }

  private downhill(run: Run, planned: number, pace: number, lane: number, phase: number, jacket: number, member: number, focus: THREE.Vector3) {
    const { path } = run, id = 1e6 + run.seed * 512 + Math.round(phase - run.seed) * 8 + member + 1, lag = this.lags.get(id), along = lag ? THREE.MathUtils.euclideanModulo(planned - lag * pace, path.length) : planned;
    path.at(along, this.pos);
    if (Math.abs(this.pos.x - focus.x) > 500 * this.far || Math.abs(this.pos.z - focus.z) > 500 * this.far) return;
    path.at(along + 5, this.dir).sub(path.at(along - 5, this.probe)).normalize();
    const turn = along * (member >= 0 ? 0.112 : 0.081) + phase;
    const offset = lane + Math.sin(turn) * (member >= 0 ? 3 : 4.5);
    this.pos.x += this.dir.z * offset;
    this.pos.z -= this.dir.x * offset;
    this.pos.y = this.data.near.height(this.pos.x, this.pos.z);
    const distance = this.pos.distanceTo(focus);
    if (distance > 500 * this.far || this.hidden(distance) || this.forest.hit(this.pos.x, this.pos.z, 0.55) || this.buildings.collide(this.probe.copy(this.pos), 0.5)) return;
    this.nearest = Math.min(this.nearest, distance); this.near = distance;
    this.data.near.normal(this.pos.x, this.pos.z, this.normal);
    const angle = Math.atan2(this.dir.x, this.dir.z) + Math.cos(turn) * 0.34;
    const size = THREE.MathUtils.smoothstep(Math.min(along, path.length - along), 0, 7)
      * (1 - THREE.MathUtils.smoothstep(distance, 440 * this.far, 500 * this.far));
    this.person(angle, jacket, Math.sin(turn) * (member >= 0 ? 0.22 : 0.56), member > 0, 0, size, id, member === 0);
  }

  /** Remontée prise par le joueur : sa perche ne porte personne d'autre. */
  own: { lift: unknown; idx: number } | null = null;

  /** Files d'attente et skieurs tirés par une perche. */
  private lines(focus: THREE.Vector3) {
    for (const [rank, lift] of this.lifts.lifts.entries()) {
      if (!this.queues.has(lift)) continue;
      const drag = lift.kind === 'drag', seats = lift.data.occupancy, coat = (index: number, place: number) => jackets[(index + place * 3) % jackets.length];
      this.normal.copy(up);
      for (const { idx, s, size } of this.queues.rows(lift)) {
        const own = this.own?.lift === lift && this.own.idx === idx; if (drag && own) continue;
        for (let place = 0; place < this.lifts.rides(lift, idx); place++) {
          const slot = place >= Math.floor((seats - 1) / 2) ? place + 1 : place;
          const heading = this.queues.place(lift, s, drag ? 0 : (slot - (seats - 1) / 2) * 0.55, this.pos);
          this.near = this.pos.distanceTo(focus);
          this.person(heading, coat(idx, place), 0, false, 0, size, rank * 4096 + idx * 8 + place);
        }
      }
      if (!drag || lift.board.distanceTo(focus) > lift.up.length + 420) continue;
      for (let i = 0; i < lift.carriers; i++) {
        if (this.own?.lift === lift && this.own.idx === i) continue;
        const id = rank * 4096 + i * 8, s = this.lifts.towed(lift, i, this.probe);
        if (s >= 0) {
          lift.up.at(s, this.pos, this.dir); this.pos.x = this.probe.x; this.pos.z = this.probe.z;
          this.pos.y = this.data.near.height(this.pos.x, this.pos.z); this.near = this.pos.distanceTo(focus);
          if (this.near > 420 * this.far) continue;
          this.data.near.normal(this.pos.x, this.pos.z, this.normal);
          this.towed = true;
          this.person(Math.atan2(this.dir.x, this.dir.z), coat(i, 0), 0, false, 0, 1 - THREE.MathUtils.smoothstep(this.near, 365 * this.far, 420 * this.far), id);
          this.towed = false;
          continue;
        }
        const past = THREE.MathUtils.euclideanModulo(this.lifts.carrierS(lift, i), this.lifts.loopLen(lift)) - lift.up.length + 3;
        if (past < 0 || past > PAST || !this.lifts.rides(lift, i)) continue;
        // perche lâchée : on dégage la piste sur le côté
        const go = 1 - (1 - past / PAST) ** 2, side = 3 + (id * 0.618) % 1 * 6, ahead = 1 + (id * 0.382) % 1 * 5;
        lift.up.at(lift.up.length - 5.2, this.pos).addScaledVector(lift.right, side * go).addScaledVector(lift.exitDir, ahead * go);
        this.pos.y = this.data.near.height(this.pos.x, this.pos.z); this.near = this.pos.distanceTo(focus);
        if (this.near > 365 * this.far || this.forest.hit(this.pos.x, this.pos.z, 0.55)) continue;
        this.normal.copy(up);
        this.person(Math.atan2(lift.exitDir.x, lift.exitDir.z) - Math.atan2(side, ahead) * Math.min(1, go * 3), coat(i, 0), 0, false, 0, THREE.MathUtils.smoothstep(PAST - past, 0, 2), id);
      }
    }
  }

  /** Domaine fermé au public : personne sur les pistes. */
  asleep = false;
  update(dt: number, focus: THREE.Vector3, view: View | null = null) {
    this.group.visible = !this.asleep; if (this.asleep) { this.around.length = 0; this.nearest = Infinity; return; }
    this.view = view; this.focus = focus;
    this.time += dt; this.dt = dt;
    this.settle(dt);
    if (dt > 0) { this.before.clear(); for (const p of this.around) this.before.set(p.id, p); }
    this.around.length = 0;
    this.people = 0; this.far = reach();
    this.nearest = Infinity;
    this.extras.begin();
    this.lines(focus);
    for (const [rank, lift] of this.lifts.lifts.entries()) {
      if (!lift.bars) continue;
      const loop = this.lifts.loopLen(lift);
      const seats = lift.mesh2 ? 6 : lift.data.occupancy;
      for (let index = 0; index < lift.carriers; index++) {
        const places = this.lifts.rides(lift, index);
        if (!places) continue;
        const along = THREE.MathUtils.euclideanModulo(this.lifts.carrierS(lift, index), loop);
        const remaining = lift.up.length - along;
        // avant l'embarquement, ce groupe est encore dans la file
        if (remaining < -PAST || (along < lift.sBoard && lift.board.distanceTo(focus) < 150)) continue;
        lift.up.at(Math.min(along, lift.up.length - 0.01), this.pos, this.dir);
        if (this.pos.distanceToSquared(focus) > (420 * this.far) ** 2) continue;
        this.near = this.pos.distanceTo(focus);
        const heading = Math.atan2(this.dir.x, this.dir.z);
        const sit = THREE.MathUtils.smoothstep(along, lift.sBoard, lift.sBoard + 2) * THREE.MathUtils.smoothstep(remaining, 7, 11);
        const scale = THREE.MathUtils.smoothstep(Math.min(along, remaining + PAST), 0, 2)
          * (1 - THREE.MathUtils.smoothstep(this.pos.distanceTo(focus), 365 * this.far, 420 * this.far));
        for (let place = 0; place < places; place++) {
          const slot = place >= Math.floor((seats - 1) / 2) ? place + 1 : place;
          const lateral = (slot - (seats - 1) / 2) * 0.55;
          lift.up.at(Math.min(along, lift.up.length - 0.01), this.pos);
          this.pos.x += Math.cos(heading) * lateral;
          this.pos.z -= Math.sin(heading) * lateral;
          this.pos.addScaledVector(lift.right, Math.min(7, Math.max(0, 7 - remaining)) * 0.8);
          const id = rank * 4096 + index * 8 + place;
          let turn = 0;
          if (remaining < 0) {
            // en haut, chacun s'écarte de quelques mètres puis s'arrête un moment
            const go = 1 - (1 + remaining / PAST) ** 2, side = 1 + (id * 0.618) % 1 * 7, ahead = 2 + (id * 0.382) % 1 * 9;
            this.pos.addScaledVector(lift.right, side * go).addScaledVector(lift.exitDir, ahead * go);
            turn = -Math.atan2(side, ahead) * Math.min(1, go * 3);
            if (this.forest.hit(this.pos.x, this.pos.z, 0.55) || this.buildings.collide(this.probe.copy(this.pos), 0.5)) continue;
          }
          this.pos.y = THREE.MathUtils.lerp(this.data.near.height(this.pos.x, this.pos.z), this.pos.y - 2.81, sit);
          this.normal.copy(up);
          this.person(heading + turn, jackets[(index + place * 3) % jackets.length], 0, false, sit, scale, id);
        }
      }
    }
    for (const run of this.runs) {
      this.probe.set(focus.x, 0, focus.z);
      if (run.bounds.distanceToPoint(this.probe) > 510 * this.far) continue;
      const { path, seed, count } = run;
      for (let index = 0; index < count; index++) {
        const id = seed + index * 13;
        const along = (this.time * (7 + id % 8) + seed + index * path.length / count) % path.length;
        this.downhill(run, along, 7 + id % 8, id % 11 - 5, id, jackets[id % jackets.length], -1, focus);
      }
      if (run.school) {
        const leader = (this.time * 4.6 + seed) % path.length;
        for (let member = 0; member <= 5; member++) {
          const along = THREE.MathUtils.euclideanModulo(leader - member * 5, path.length);
          this.downhill(run, along, 4.6, 4, seed, member ? 0x1171e1 : 0xe41e27, member, focus);
        }
      }
    }
    this.cheer(); this.extras.end();
  }
}
