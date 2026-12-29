import * as THREE from 'three';
import type { Input } from '../../input';
import type { Avatar, Loose } from '../avatar';
import { G, gear, nf, Outing, Ropes, type Terrain, UP, X } from './outing';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
/** Tracé réel : du sommet du Drouvet au lac Long. Flèche du câble (m) et longueur du frein. */
const FROM = { x: 321, z: -2242 }, TO = { x: 1921, z: -3079 }, SAG = 53, SPRING = 90, HANG = 0.98;
/** Traînée selon la position : bras serrés, bras relâchés, bras en croix. */
const DRAG = { tight: 0.00053, loose: 0.0015, wide: 0.0052 };

/** Câble et gares, visibles toute l'année. */
export class ZipLine {
  readonly group = new THREE.Group(); readonly length: number; readonly yaw: number; private y0: number; private y1: number;
  constructor(w: Terrain) {
    const dx = TO.x - FROM.x, dz = TO.z - FROM.z; this.length = Math.hypot(dx, dz); this.yaw = Math.atan2(dx, dz); this.y0 = w.height(FROM.x, FROM.z) + 5.2; this.y1 = w.height(TO.x, TO.z) + 4.4;
    const steel = new THREE.MeshStandardMaterial({ color: 0x4c5661, roughness: 0.5, metalness: 0.5 }), wood = new THREE.MeshStandardMaterial({ color: 0x8a6238, roughness: 0.85 }), n = 90, pts = Array.from({ length: n + 1 }, (_, i) => this.at(this.length * i / n, new THREE.Vector3()));
    const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 260, 0.026, 5), new THREE.MeshStandardMaterial({ color: 0x20262d, roughness: 0.5, metalness: 0.6 })); cable.frustumCulled = false; this.group.add(cable);
    const bar = (g: THREE.Group, x: number, y: number, z: number, sx: number, sy: number, sz: number, m: THREE.Material, rx = 0, rz = 0) => { const b = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), m); b.position.set(x, y, z); b.rotation.set(rx, 0, rz); b.castShadow = b.receiveShadow = true; g.add(b); };
    for (const [p, y, top] of [[FROM, this.y0, true], [TO, this.y1, false]] as const) {
      const g = new THREE.Group(), low = w.height(p.x, p.z), h = y - low, back = top ? -1 : 1; g.position.set(p.x, low, p.z); g.rotation.y = this.yaw;
      // portique en A et haubans, puis la plateforme de bois et ses garde-corps
      for (const s of [-1, 1]) { bar(g, s * 1.25, h / 2 + 0.1, back * 2.6, 0.22, h + 1.2, 0.22, steel, 0, s * 0.24); bar(g, s * 1.25, h / 2 - 0.2, back * 5.4, 0.12, h * 1.45, 0.12, steel, back * 0.72, s * 0.1); }
      bar(g, 0, h + 0.42, back * 2.6, 1.5, 0.3, 0.42, steel); const deck = h - 2.05; bar(g, 0, deck, back * 1.2, 3.2, 0.16, 4.4, wood);
      for (const s of [-1, 1]) { bar(g, s * 1.55, deck + 0.95, back * 1.4, 0.07, 0.07, 4, wood); for (const z of [-0.5, 1.4, 3.3]) { bar(g, s * 1.55, deck + 0.48, back * z, 0.07, 0.95, 0.07, wood); bar(g, s * 1.45, deck / 2 - 0.4, back * z, 0.16, deck + 0.9, 0.16, steel); } }
      for (let i = 0; i < 9; i++) bar(g, 0, deck - 0.18 - i * 0.28, back * (3.6 + i * 0.3), 1.3, 0.06, 0.32, wood); this.group.add(g);
    }
  }
  /** Point du câble à `u` mètres du départ. */
  at(u: number, out: THREE.Vector3) { const k = u / this.length; return out.set(lerp(FROM.x, TO.x, k), lerp(this.y0, this.y1, k) - 4 * SAG * k * (1 - k), lerp(FROM.z, TO.z, k)); }
  slope(u: number) { return (this.y1 - this.y0) / this.length - 4 * SAG / this.length * (1 - 2 * u / this.length); }
}

/** Tyrolienne tête la première. */
export class Zip extends Outing {
  readonly id = 'zip'; readonly gate; private trolley!: THREE.Object3D; private sling!: THREE.Mesh; private straps!: Ropes; private skisUp: Loose | null = null;
  private u = 0; private swing = 0; private rate = 0; private tight = 0; private wide = 0; private top = 0; private most = 0; private met = 0; private phase: 'wait' | 'fly' | 'caught' | 'done' = 'wait'; private wait = 0;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private q = new THREE.Quaternion(); private tilt = new THREE.Quaternion(); private body = new THREE.Quaternion(); private head = new THREE.Vector3();
  constructor(w: Terrain, readonly line: ZipLine) { super(w); this.inside = true; this.gate = { x: FROM.x - Math.sin(line.yaw) * 9, z: FROM.z - Math.cos(line.yaw) * 9, h: line.yaw }; }
  protected async build() {
    const k = await gear(); this.trolley = k.Chariot.clone(true); this.straps = new Ropes(5, 0.011, 0x1c2f5c);
    // sangle qui porte le buste et les cuisses, ouverte vers le haut
    this.sling = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.2, 1.05, 20, 1, true, -1.75, 3.5).rotateX(Math.PI / 2).rotateZ(Math.PI), new THREE.MeshStandardMaterial({ color: 0x1b4fa8, roughness: 0.8, side: THREE.DoubleSide })); this.sling.castShadow = true;
    this.group.add(this.trolley, this.sling, this.straps.mesh);
  }
  protected begin(rider: Avatar) {
    this.u = 3; this.swing = this.rate = this.tight = this.wide = this.top = this.most = this.met = 0; this.phase = 'wait'; this.wait = 0; this.heading = this.line.yaw;
    this.skisUp ??= rider.loose(); for (const g of [...this.skisUp.skis, ...this.skisUp.poles]) { this.group.add(g); g.visible = true; }
    this.pose(rider); this.w.play('bar-down', 0.6);
  }
  stop() { for (const g of this.skisUp ? [...this.skisUp.skis, ...this.skisUp.poles] : []) g.removeFromParent(); this.skisUp = null; }
  get exit() { const { yaw } = this.line; return this.u > this.line.length / 2 ? { x: TO.x + Math.cos(yaw) * 7, z: TO.z - Math.sin(yaw) * 7, h: yaw + 1.9 } : this.gate; }
  get hint() { return ['Bras le long du corps pour aller plus vite', 'Contre le balancement avec gauche et droite', 'Bras en croix avant l\'arrivée']; }

  update(dt: number, inp: Input, rider: Avatar) {
    this.t += dt; const { line } = this, left = line.length - 5 - this.u, going = this.phase === 'fly';
    const pull = this.phase === 'fly' && (inp.push || inp.tuck), open = this.phase === 'fly' && inp.brake; this.tight = damp(this.tight, pull && !open ? 1 : 0, 6, dt); this.wide = damp(this.wide, open ? 1 : 0, 6, dt);
    if (this.phase === 'wait') { this.ask = { title: 'S\'élancer', key: 'lift' }; if ((this.wait += dt) > 0.4 && (inp.hit('lift') || inp.hit('jump') || inp.push)) { this.phase = 'fly'; this.speed = 2; this.ask = null; this.w.play('bar-up', 0.8); this.w.play('giggle-2', 0.35, 1.1, 0, 0.5); } }
    else if (going) {
      const s = line.slope(this.u), k = lerp(lerp(DRAG.loose, DRAG.tight, this.tight), DRAG.wide, this.wide) * (1 + 1.5 * Math.abs(this.swing));
      this.speed = Math.max(5, this.speed + (-G * s / Math.hypot(1, s) - 0.045 - k * this.speed ** 2) * dt); this.top = Math.max(this.top, this.speed);
      // rafales de travers : le corps se balance sous le câble
      const gust = (Math.sin(this.t * 0.83) * Math.sin(this.t * 0.37 + 1) + 0.6 * Math.sin(this.t * 1.71 + 2)) * 1.7 * smoothstep(this.speed, 8, 30);
      this.rate += (-7.2 * Math.sin(this.swing) - 0.75 * this.rate + gust - inp.steer * 3.4) * dt; this.swing = clamp(this.swing + this.rate * dt, -1, 1); this.most = Math.max(this.most, Math.abs(this.swing));
      if (left < SPRING) { this.phase = 'caught'; this.met = this.speed; this.w.play('zip-stop', Math.min(1, 0.4 + this.speed / 40)); this.w.shake(Math.min(1, this.speed / 34)); }
    } else if (this.phase === 'caught') {
      this.speed = Math.max(left > 9 ? 5 : 0, this.speed - (this.speed ** 2 / (2 * Math.max(1.5, left)) + 0.35) * dt); this.rate += (-7.2 * Math.sin(this.swing) - 1.4 * this.rate) * dt; this.swing += this.rate * dt;
      if (this.speed < 0.7) { this.speed = 0; this.phase = 'done'; const kmh = this.top * 3.6; this.w.play('cheer', 0.7); this.result = { title: `${nf(kmh)} km/h`, note: `${nf(line.length)} m au-dessus du vide en ${nf(this.t - this.wait, 1)} s`, mark: Math.round(kmh * 10) / 10, shown: `${nf(kmh)} km/h`, stars: [{ on: kmh >= 120, label: '120 km/h' }, { on: this.most < 0.36, label: 'Bien droit' }, { on: this.met * 3.6 < 75, label: 'Arrivée douce' }] }; }
    } else { this.rate += (-7.2 * Math.sin(this.swing) - 2 * this.rate) * dt; this.swing += this.rate * dt; }
    this.u = Math.min(line.length - 5, this.u + this.speed * Math.cos(Math.atan(line.slope(this.u))) * dt); this.pose(rider);
    const deep = Math.max(0, this.pos.y - this.w.height(this.pos.x, this.pos.z)); this.noise.zip = this.speed / 34;
    this.status = this.phase === 'done' ? null : { title: this.phase === 'wait' ? 'Roll\'Air Câble' : `${nf(deep)} m de vide`, sub: this.phase === 'wait' ? 'Du Drouvet au lac Long, 1,8 km' : left < 300 && this.phase === 'fly' ? `Arrivée dans ${nf(left)} m, ouvre les bras` : `Lac Long à ${nf(left)} m`, gauge: 'Stabilité', k: 1 - Math.min(1, Math.abs(this.swing) / 0.7), low: Math.abs(this.swing) > 0.36 };
  }

  /** Tout pend au câble : chariot, sangle, corps à plat, skis au-dessus. */
  private pose(rider: Avatar) {
    const { line, a, b, c } = this, pitch = Math.atan(line.slope(this.u)), hang = line.at(this.u, a), sway = this.phase === 'fly' ? 0.02 * Math.sin(this.t * 9) * Math.min(1, this.speed / 25) : 0;
    this.q.setFromAxisAngle(UP, line.yaw).multiply(this.tilt.setFromAxisAngle(X, -pitch)); this.trolley.position.copy(hang); this.trolley.quaternion.copy(this.q).multiply(this.tilt.setFromAxisAngle(FWD, this.swing * 0.55));
    this.body.copy(this.q).multiply(this.tilt.setFromAxisAngle(FWD, this.swing + sway)); const down = b.set(0, -HANG, 0).applyQuaternion(this.body); this.pos.copy(hang).add(down); this.vel.copy(c.set(0, 0, 1).applyQuaternion(this.q)).multiplyScalar(this.speed);
    const long = 0.98 * rider.tall; rider.worn = { skis: false, poles: false }; rider.root.quaternion.copy(this.body).multiply(this.tilt.setFromAxisAngle(X, Math.PI / 2 - 0.06)); rider.root.position.copy(this.pos).add(c.set(0, 0, -long).applyQuaternion(this.body));
    rider.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, pace: 0, gait: 0, t: this.t, nod: -0.95, gaze: 0 }); rider.root.updateMatrixWorld(true);
    // bras le long du corps, relâchés, ou en croix
    for (const i of [0, 1]) { const s = i ? 1 : -1, shut = this.tight * (1 - this.wide); c.set(s * lerp(lerp(0.42, 0.25, shut), 0.78, this.wide), lerp(lerp(1.0, 0.82, shut), 1.42, this.wide) * rider.tall, lerp(lerp(0.2, -0.02, shut), 0.03, this.wide)); rider.reach(i, c.applyMatrix4(rider.root.matrixWorld), 1, b.set(s * 0.8, -0.1, -0.5)); }
    this.sling.position.copy(this.pos).add(c.set(0, 0.0, 0.0).applyQuaternion(this.body)); this.sling.quaternion.copy(this.body);
    this.trolley.updateMatrixWorld(true); const eye = (z: number, i: number, s: number) => { a.set(0, -0.33, z * 0.8).applyMatrix4(this.trolley.matrixWorld); b.set(s * 0.2, 0.02, z).applyQuaternion(this.body).add(this.pos); this.straps.set(i, a, b); };
    eye(0.45, 0, 1); eye(0.45, 1, -1); eye(-0.42, 2, 1); eye(-0.42, 3, -1); this.straps.set(4, a.set(0, 0, 0.0).applyMatrix4(this.trolley.matrixWorld), a.clone().add(c.set(0, -0.3, 0).applyQuaternion(this.body)));
    // les skis voyagent au-dessus, le long de la barre
    if (this.skisUp) this.skisUp.skis.forEach((g, i) => { g.matrix.compose(c.set(i ? 0.1 : -0.1, -0.22, -0.15).applyMatrix4(this.trolley.matrixWorld), this.q, ONE); g.matrixWorldNeedsUpdate = true; }); this.skisUp?.poles.forEach(g => { g.visible = false; });
    this.head.copy(this.pos).add(c.set(0, 0.06, 0.78 * rider.tall).applyQuaternion(this.body));
    const f = this.frame; f.at.copy(this.pos); f.yaw = line.yaw + 0.42; f.dist = 3.9 + this.speed * 0.03; f.tilt = 0.1 - pitch * 0.6; f.up = 0.1; f.ahead = 2.2; f.fov = 18 * Math.min(1, this.speed / 34);
  }
  eye(pos: THREE.Vector3, quat: THREE.Quaternion) { pos.copy(this.head); quat.copy(this.body).multiply(this.tilt.setFromAxisAngle(X, 0.16)); return true; }
}
const FWD = new THREE.Vector3(0, 0, 1), ONE = new THREE.Vector3(1, 1, 1);
