import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Loaded } from './data';
import { Path } from './lifts';

const recordKey = 'om.goulet.v1';
const halfWidth = 6;

export class Slalom {
  readonly group = new THREE.Group();
  readonly start: THREE.Vector3;
  readonly heading: number;
  private gates: { center: THREE.Vector3; direction: THREE.Vector3; color: number }[] = [];
  private flags: THREE.InstancedMesh;
  private index = 0;
  private elapsed = 0;
  private misses = 0;
  private previous = new THREE.Vector3();
  private offset = new THREE.Vector3();
  private finished = false;
  private best = 0;

  constructor(data: Loaded, private hud: HTMLElement) {
    const points = data.world.pistes.filter(piste => piste.name === 'Le Goulet').flatMap(piste => piste.pts);
    const route = new Path(points.map(([x, z]) => new THREE.Vector3(x, 0, z)));
    const tangent = new THREE.Vector3();
    this.start = route.at(8, new THREE.Vector3(), tangent);
    this.start.y = data.near.height(this.start.x, this.start.z);
    this.heading = Math.atan2(tangent.x, tangent.z);
    const pole = new THREE.CylinderGeometry(0.055, 0.075, 2.3, 8).translate(0, 1.1, 0);
    const panel = new THREE.BoxGeometry(1.05, 0.62, 0.055).translate(0.51, 1.63, 0);
    const stripe = new THREE.BoxGeometry(1.06, 0.105, 0.06).translate(0.51, 1.48, 0);
    const count = 2 * Math.ceil((route.length - 45) / 45);
    this.flags = new THREE.InstancedMesh(mergeGeometries([pole, panel])!, new THREE.MeshStandardMaterial(), count);
    const stripes = new THREE.InstancedMesh(stripe, new THREE.MeshStandardMaterial(), count);
    this.group.add(this.flags, stripes);
    const flag = new THREE.Object3D();
    let instance = 0;
    for (let distance = 33; distance < route.length - 12; distance += 45) {
      const direction = new THREE.Vector3();
      const center = route.at(distance, new THREE.Vector3(), direction);
      const across = new THREE.Vector3(direction.z, 0, -direction.x);
      const red = this.gates.length % 2 === 0;
      center.addScaledVector(across, red ? 3 : -3);
      const color = red ? 0xed222b : 0x005edf;
      this.gates.push({ center, direction, color });
      for (const side of [-1, 1]) {
        flag.position.copy(center).addScaledVector(across, side * halfWidth);
        flag.position.y = data.near.height(flag.position.x, flag.position.z);
        flag.rotation.y = Math.atan2(direction.x, direction.z) + (side < 0 ? Math.PI : 0);
        flag.updateMatrix();
        this.flags.setMatrixAt(instance, flag.matrix);
        stripes.setMatrixAt(instance++, flag.matrix);
      }
    }
    this.group.visible = false;
    try { this.best = Number(localStorage.getItem(recordKey)) || 0; } catch {}
  }

  get active() { return this.group.visible; }
  get label() { return `${this.gates.length} portes · +3 s par porte manquée${this.best ? ' · Record ' + this.best.toFixed(2) + ' s' : ''}`; }

  private paint(index: number, hex: number) {
    const color = new THREE.Color(hex);
    this.flags.setColorAt(index * 2, color);
    this.flags.setColorAt(index * 2 + 1, color);
    this.flags.instanceColor!.needsUpdate = true;
  }

  reset(active: boolean) {
    this.group.visible = active;
    this.hud.classList.toggle('hidden', !active);
    this.index = this.elapsed = this.misses = 0;
    this.finished = false;
    this.previous.copy(this.start);
    if (active) this.gates.forEach((gate, index) => this.paint(index, gate.color));
  }

  update(dt: number, position: THREE.Vector3) {
    if (!this.active || this.finished) return;
    const gate = this.gates[this.index];
    if (!this.elapsed && position.distanceTo(this.start) < 1) {
      this.hud.textContent = 'Le Goulet · Avance pour lancer le chrono';
      return;
    }
    this.elapsed += dt;
    const before = this.offset.subVectors(this.previous, gate.center).dot(gate.direction);
    const after = this.offset.subVectors(position, gate.center).dot(gate.direction);
    let event = '';
    if (after >= 0) {
      const crossing = this.offset.lerpVectors(this.previous, position, before < 0 ? -before / (after - before) : 1);
      const passed = Math.hypot(crossing.x - gate.center.x, crossing.z - gate.center.z) <= halfWidth;
      this.paint(this.index, passed ? 0x14cf80 : 0x464e56);
      if (!passed) this.misses++;
      this.index++;
      event = passed ? 'gate' : 'miss';
    }
    this.previous.copy(position);
    const total = this.elapsed + this.misses * 3;
    this.hud.textContent = `Le Goulet · ${this.index}/${this.gates.length} · ${total.toFixed(2)} s · +${this.misses * 3} s`;
    if (this.index === this.gates.length) {
      this.finished = true;
      const record = !this.best || total < this.best;
      if (record) {
        this.best = total;
        try { localStorage.setItem(recordKey, String(total)); } catch {}
      }
      this.hud.textContent = `Arrivée · ${total.toFixed(2)} s · ${record ? 'Nouveau record !' : 'Record ' + this.best.toFixed(2) + ' s'}`;
      event = 'finish';
    }
    return event;
  }
}
