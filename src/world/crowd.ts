import * as THREE from 'three';
import { Path, type LiftSystem } from './lifts';
import type { Loaded } from './data';
import type { Buildings } from './buildings';
import type { Forest } from './trees';
import { Extras } from './extras';
import type { Queues } from './queue';
import type { View } from './tiles';

const jackets = [0x00a79d, 0xee3532, 0x206ade, 0xff841b, 0xc5de24, 0x813bad, 0xe2337d, 0x172b42];
const up = new THREE.Vector3(0, 1, 0);
const dark = 0x192639;
const white = 0xf3f6fa;
const capacity = 360;
/** En deçà, un skieur modelé remplace la silhouette simplifiée (m). */
const CLOSE = 65;
/** Trajet d'un siège vide au-delà du quai pendant lequel ses passagers restent visibles (m). */
const PAST = 24;

function batch(geometry: THREE.BufferGeometry, parts: number) {
  const mesh = new THREE.InstancedMesh(geometry, new THREE.MeshStandardMaterial({ roughness: 0.74 }), capacity * parts);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

interface Run {
  path: Path;
  bounds: THREE.Box3;
  school: boolean;
  seed: number;
  count: number;
}

export interface Neighbour { id: number; x: number; y: number; z: number; vx: number; vz: number; }

export class Crowd {
  readonly group = new THREE.Group();
  private boxes = batch(new THREE.BoxGeometry(), 10);
  private bodies = batch(new THREE.SphereGeometry(0.5, 8, 6), 11);
  private runs: Run[] = [];
  private root = new THREE.Object3D();
  private part = new THREE.Object3D();
  private matrix = new THREE.Matrix4();
  private color = new THREE.Color();
  private pos = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private normal = new THREE.Vector3();
  private probe = new THREE.Vector3();
  private yaw = new THREE.Quaternion();
  private people = 0;
  private time = 0;
  private extras = new Extras();
  private near = 0;
  private view: View | null = null;
  /** Trop loin pour être touché et hors champ. */
  private hidden(d: number) { return d > 30 && !!this.view && !this.view.sees(this.pos, 4); }
  nearest = Infinity;
  /** Skieurs à portée de contact, avec leur vitesse au sol (m/s). */
  readonly around: Neighbour[] = [];
  private before = new Map<number, { x: number; z: number }>();
  private dt = 1 / 60;

  constructor(private data: Loaded, private lifts: LiftSystem, private forest: Forest, private buildings: Buildings, private queues: Queues) {
    this.group.add(this.boxes, this.bodies, this.extras.mesh);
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

  private piece(mesh: THREE.InstancedMesh, color: number, x: number, y: number, z: number,
    width: number, height: number, depth: number, pitch = 0, roll = 0, yaw = 0) {
    this.part.position.set(x, y, z);
    this.part.scale.set(width, height, depth);
    this.part.rotation.set(pitch, yaw, roll);
    this.part.updateMatrix();
    mesh.setMatrixAt(mesh.count, this.matrix.multiplyMatrices(this.root.matrix, this.part.matrix));
    mesh.setColorAt(mesh.count++, this.color.setHex(color));
  }

  private person(heading: number, jacket: number, lean: number, child: boolean, seat: number, size: number, id: number, guide = false) {
    if (this.people >= capacity || this.hidden(this.near)) return;
    this.people++;
    if (this.near < 16 && size > 0.6 && seat < 0.3) {
      const old = this.before.get(id), { x, y, z } = this.pos, k = old && this.dt > 0 ? 1 / this.dt : 0;
      this.around.push({ id, x, y, z, vx: (x - (old?.x ?? x)) * k, vz: (z - (old?.z ?? z)) * k });
    }
    this.root.position.copy(this.pos);
    this.root.scale.setScalar(size * (child ? 0.74 : 1));
    this.root.quaternion.setFromUnitVectors(up, this.normal).multiply(this.yaw.setFromAxisAngle(up, heading));
    this.root.updateMatrix();
    if (this.near < CLOSE && this.extras.add(this.root.matrix, jacket, lean, seat, child ? 4 : guide ? 1 : id % 4, guide ? 1 : (id >> 2) % 4)) return;
    const hip = 0.83 - 0.18 * Math.abs(lean) - seat * 0.21;
    const shift = -lean * 0.34;
    const foot = 0.46 * seat;
    const pants = guide ? 0xe02323 : dark;
    this.piece(this.bodies, jacket, shift, hip + 0.25, 0.04, 0.47, 0.76, 0.37, 0.27 - seat * 0.2, lean * 0.42);
    this.piece(this.bodies, child ? 0xffce16 : white, shift * 1.2, hip + 0.7, 0.13, 0.31, 0.34, 0.35);
    this.piece(this.boxes, dark, shift * 1.2, hip + 0.69, 0.26, 0.26, 0.105, 0.09);
    if (guide || child) this.piece(this.bodies, guide ? white : 0xffdc00, shift, hip + 0.31, 0.055, 0.48, 0.24, 0.39, 0.27, lean * 0.42);
    for (const side of [-1, 1]) {
      const boot = side * (child ? 0.2 : 0.14);
      const knee = 0.19 + 0.27 * seat;
      const rise = hip - 0.43;
      this.piece(this.bodies, pants, boot + shift * 0.5, hip - rise / 2, knee / 2, 0.19,
        Math.hypot(knee, rise, shift) + 0.11, 0.21, -Math.atan2(knee, rise), lean * 0.45);
      this.piece(this.bodies, pants, boot, 0.28, (knee + foot) / 2, 0.17, 0.5, 0.18, Math.atan2(knee - foot, 0.36));
      this.piece(this.boxes, dark, boot, 0.11, foot, 0.15, 0.17, 0.31);
      this.piece(this.boxes, guide ? dark : jacket, boot, 0.035, foot + 0.05, 0.096, 0.042, 1.68, 0, lean * 0.55, child ? -side * 0.14 : 0);
      const arm = shift + side * 0.275;
      this.piece(this.bodies, jacket, arm, hip + 0.25, 0.19, 0.15, 0.62, 0.15, -0.75, side * 0.16);
      this.piece(this.bodies, dark, arm, hip + 0.05, 0.39, 0.13, 0.14, 0.16);
      if (!child && seat < 0.2) this.piece(this.boxes, dark, arm, hip - 0.27, -0.04, 0.018, 1.22, 0.018, 0.91);
    }
  }

  private downhill(run: Run, along: number, lane: number, phase: number, jacket: number, member: number, focus: THREE.Vector3) {
    const path = run.path;
    path.at(along, this.pos);
    if (Math.abs(this.pos.x - focus.x) > 500 || Math.abs(this.pos.z - focus.z) > 500) return;
    path.at(along + 5, this.dir).sub(path.at(along - 5, this.probe)).normalize();
    const turn = along * (member >= 0 ? 0.112 : 0.081) + phase;
    const offset = lane + Math.sin(turn) * (member >= 0 ? 3 : 4.5);
    this.pos.x += this.dir.z * offset;
    this.pos.z -= this.dir.x * offset;
    this.pos.y = this.data.near.height(this.pos.x, this.pos.z);
    const distance = this.pos.distanceTo(focus);
    if (distance > 500 || this.hidden(distance) || this.forest.hit(this.pos.x, this.pos.z, 0.55) || this.buildings.collide(this.probe.copy(this.pos), 0.5)) return;
    this.nearest = Math.min(this.nearest, distance); this.near = distance;
    this.data.near.normal(this.pos.x, this.pos.z, this.normal);
    const angle = Math.atan2(this.dir.x, this.dir.z) + Math.cos(turn) * 0.34;
    const size = THREE.MathUtils.smoothstep(Math.min(along, path.length - along), 0, 7)
      * (1 - THREE.MathUtils.smoothstep(distance, 440, 500));
    this.person(angle, jacket, Math.sin(turn) * (member >= 0 ? 0.22 : 0.56), member > 0, 0, size, 1e6 + run.seed * 512 + Math.round(phase - run.seed) * 8 + member + 1, member === 0);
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
          if (this.near > 420) continue;
          this.data.near.normal(this.pos.x, this.pos.z, this.normal);
          this.person(Math.atan2(this.dir.x, this.dir.z), coat(i, 0), 0, false, 0, 1 - THREE.MathUtils.smoothstep(this.near, 365, 420), id);
          continue;
        }
        const past = THREE.MathUtils.euclideanModulo(this.lifts.carrierS(lift, i), this.lifts.loopLen(lift)) - lift.up.length + 3;
        if (past < 0 || past > PAST || !this.lifts.rides(lift, i)) continue;
        // perche lâchée : on dégage la piste sur le côté
        const go = 1 - (1 - past / PAST) ** 2, side = 3 + (id * 0.618) % 1 * 6, ahead = 1 + (id * 0.382) % 1 * 5;
        lift.up.at(lift.up.length - 5.2, this.pos).addScaledVector(lift.right, side * go).addScaledVector(lift.exitDir, ahead * go);
        this.pos.y = this.data.near.height(this.pos.x, this.pos.z); this.near = this.pos.distanceTo(focus);
        if (this.near > 365 || this.forest.hit(this.pos.x, this.pos.z, 0.55)) continue;
        this.normal.copy(up);
        this.person(Math.atan2(lift.exitDir.x, lift.exitDir.z) - Math.atan2(side, ahead) * Math.min(1, go * 3), coat(i, 0), 0, false, 0, THREE.MathUtils.smoothstep(PAST - past, 0, 2), id);
      }
    }
  }

  update(dt: number, focus: THREE.Vector3, view: View | null = null) {
    this.view = view;
    this.time += dt; this.dt = dt;
    if (dt > 0) { this.before.clear(); for (const p of this.around) this.before.set(p.id, p); }
    this.around.length = 0;
    this.people = this.boxes.count = this.bodies.count = 0;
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
        if (this.pos.distanceToSquared(focus) > 420 ** 2) continue;
        this.near = this.pos.distanceTo(focus);
        const heading = Math.atan2(this.dir.x, this.dir.z);
        const sit = THREE.MathUtils.smoothstep(along, lift.sBoard, lift.sBoard + 2) * THREE.MathUtils.smoothstep(remaining, 7, 11);
        const scale = THREE.MathUtils.smoothstep(Math.min(along, remaining + PAST), 0, 2)
          * (1 - THREE.MathUtils.smoothstep(this.pos.distanceTo(focus), 365, 420));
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
      if (run.bounds.distanceToPoint(this.probe) > 510) continue;
      const { path, seed, count } = run;
      for (let index = 0; index < count; index++) {
        const id = seed + index * 13;
        const along = (this.time * (7 + id % 8) + seed + index * path.length / count) % path.length;
        this.downhill(run, along, id % 11 - 5, id, jackets[id % jackets.length], -1, focus);
      }
      if (run.school) {
        const leader = (this.time * 4.6 + seed) % path.length;
        for (let member = 0; member <= 5; member++) {
          const along = THREE.MathUtils.euclideanModulo(leader - member * 5, path.length);
          this.downhill(run, along, 4, seed, member ? 0x1171e1 : 0xe41e27, member, focus);
        }
      }
    }
    this.extras.end();
    for (const mesh of [this.boxes, this.bodies]) {
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) {
        mesh.instanceColor.clearUpdateRanges();
        mesh.instanceColor.addUpdateRange(0, mesh.count * 3);
        mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
