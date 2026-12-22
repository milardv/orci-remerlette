import * as THREE from 'three';
import { Path, type LiftSystem } from './lifts';
import type { Loaded } from './data';
import type { Buildings } from './buildings';
import type { Forest } from './trees';
import { Extras } from './extras';

const jackets = [0x00a79d, 0xee3532, 0x206ade, 0xff841b, 0xc5de24, 0x813bad, 0xe2337d, 0x172b42];
const up = new THREE.Vector3(0, 1, 0);
const dark = 0x192639;
const white = 0xf3f6fa;
const capacity = 360;
/** En deçà, un skieur modelé remplace la silhouette simplifiée (m). */
const CLOSE = 85;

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
  nearest = Infinity;

  constructor(private data: Loaded, private lifts: LiftSystem, private forest: Forest, private buildings: Buildings) {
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
    if (this.people >= capacity) return;
    this.people++;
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
    if (distance > 500 || this.forest.hit(this.pos.x, this.pos.z, 0.55) || this.buildings.collide(this.probe.copy(this.pos), 0.5)) return;
    this.nearest = Math.min(this.nearest, distance); this.near = distance;
    this.data.near.normal(this.pos.x, this.pos.z, this.normal);
    const angle = Math.atan2(this.dir.x, this.dir.z) + Math.cos(turn) * 0.34;
    const size = THREE.MathUtils.smoothstep(Math.min(along, path.length - along), 0, 7)
      * (1 - THREE.MathUtils.smoothstep(distance, 440, 500));
    this.person(angle, jacket, Math.sin(turn) * (member >= 0 ? 0.22 : 0.56), member > 0, 0, size, phase, member === 0);
  }

  update(dt: number, focus: THREE.Vector3) {
    this.time += dt;
    this.people = this.boxes.count = this.bodies.count = 0;
    this.nearest = Infinity;
    this.extras.begin();
    for (const lift of this.lifts.lifts) {
      if (!lift.bars) continue;
      const loop = this.lifts.loopLen(lift);
      const seats = lift.mesh2 ? 6 : lift.data.occupancy;
      for (let index = 0; index < lift.carriers; index++) {
        if ((lift.mesh2 && index % 3 === 0) || index % 5 === 4 || this.lifts.guests.some(g => g.lift === lift && this.lifts.gap(lift, g.s, this.lifts.carrierS(lift, index)) < 4)) continue;
        const along = THREE.MathUtils.euclideanModulo(this.lifts.carrierS(lift, index), loop);
        const remaining = lift.up.length - along;
        if (remaining < 0) continue;
        lift.up.at(along, this.pos, this.dir);
        if (this.pos.distanceToSquared(focus) > 420 ** 2) continue;
        this.near = this.pos.distanceTo(focus);
        const heading = Math.atan2(this.dir.x, this.dir.z);
        const sit = THREE.MathUtils.smoothstep(along, lift.sBoard, lift.sBoard + 2) * THREE.MathUtils.smoothstep(remaining, 7, 11);
        const scale = THREE.MathUtils.smoothstep(Math.min(along, remaining), 0, 2)
          * (1 - THREE.MathUtils.smoothstep(this.pos.distanceTo(focus), 365, 420));
        const places = Math.min(seats - 1, 1 + index % 3);
        for (let place = 0; place < places; place++) {
          const slot = place >= Math.floor((seats - 1) / 2) ? place + 1 : place;
          const lateral = (slot - (seats - 1) / 2) * 0.55;
          lift.up.at(along, this.pos);
          this.pos.x += Math.cos(heading) * lateral;
          this.pos.z -= Math.sin(heading) * lateral;
          this.pos.addScaledVector(lift.right, Math.max(0, 7 - remaining) * 0.8 - Math.max(0, 6 - along) * 0.7);
          this.pos.y = THREE.MathUtils.lerp(this.data.near.height(this.pos.x, this.pos.z), this.pos.y - 2.81, sit);
          this.normal.copy(up);
          this.person(heading, jackets[(index + place * 3) % jackets.length], 0, false, sit, scale, index * 5 + place * 3);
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
