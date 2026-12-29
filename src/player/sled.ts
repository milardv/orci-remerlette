import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Avatar } from './avatar';

const { clamp, lerp, damp } = THREE.MathUtils, G = 9.81;
const NAMES = ['Motoneige', 'PareBrise', 'Chenille', 'Crampon', 'Galet', 'Gyrophare', 'Ski', 'Guidon', 'Traineau', 'Blesse', 'Croix', 'Balise'] as const;
type Part = typeof NAMES[number];
export type Parts = Record<Part, THREE.Object3D>;

let parts: Promise<Parts> | null = null;
/** Le modèle n'est chargé qu'à la première sortie. */
export function sledParts() {
  parts ??= new GLTFLoader().loadAsync('data/motoneige.glb').then(({ scene }) => {
    scene.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return;
      const s = m.material as THREE.MeshStandardMaterial; m.castShadow = s.name !== 'Verre'; m.receiveShadow = true;
      if (s.name === 'Verre') { s.transparent = true; s.opacity = 0.2; s.depthWrite = false; }
      if (s.name === 'Phare') { s.emissive.set(0xfff1d0); s.emissiveIntensity = 1.6; }
      if (s.name === 'FeuArriere') { s.emissive.set(0xff1408); s.emissiveIntensity = 1.1; }
    });
    return Object.fromEntries(NAMES.map(n => [n, scene.getObjectByName(n)!])) as Parts;
  });
  parts.catch(() => { parts = null; });
  return parts;
}

const BALL = new THREE.Vector3(0, 0.437, -1.345), LUGS = 54;
/** Selle, repose-pieds et poignées, dans le repère de la motoneige. */
const SEAT = { hip: 0.86, z: -0.12 }, BACK = { hip: 0.93, z: -0.6 }, GRIPS = new THREE.Vector3(0.335, 0.125, -0.17);
const COLUMN = new THREE.Vector3(0, 0.87, -0.49).normalize();

/** Carrosserie, chenille qui tourne, skis et guidon qui braquent, gyrophare. */
export class SledModel {
  readonly group = new THREE.Group();
  readonly bars: THREE.Object3D; private skis: THREE.Object3D[]; private wheel: THREE.Object3D; private lugs: THREE.InstancedMesh[] = []; private tour: [number, number][]; private long: number; private run = 0;
  private lamp: THREE.Object3D; private halo: THREE.Sprite; private bulb: THREE.MeshStandardMaterial; private turned = NaN;

  constructor(p: Parts) {
    const copy = (n: Part) => { const o = p[n].clone(true); this.group.add(o); return o; };
    copy('Motoneige'); copy('PareBrise').traverse(o => { o.renderOrder = 3; }); copy('Chenille'); this.bars = copy('Guidon'); this.wheel = copy('Galet'); this.lamp = copy('Gyrophare');
    this.skis = [-1, 1].map(s => { const o = copy('Ski'); o.position.set(s * 0.54, 0, 1.10); return o; });
    this.tour = p.Chenille.userData.tour; this.long = p.Chenille.userData.longueur;
    p.Crampon.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const i = new THREE.InstancedMesh(m.geometry, m.material, LUGS); i.frustumCulled = false; i.castShadow = false; i.receiveShadow = true; this.lugs.push(i); this.group.add(i); });
    this.bulb = new THREE.MeshStandardMaterial({ color: 0xff8a10, emissive: 0xff7a00, roughness: 0.25 }); this.lamp.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = this.bulb; });
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: 0xff9020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.halo.position.copy(this.lamp.position).y += 0.03; this.group.add(this.halo);
    this.roll(0); this.flash(false, 0);
  }

  steer(a: number) { for (const s of this.skis) s.rotation.y = -a * 0.5; this.bars.quaternion.setFromAxisAngle(COLUMN, -a * 0.42); }

  /** Avance la chenille de `d` mètres. */
  roll(d: number) {
    this.run = (this.run + d * this.sense) % this.long; this.wheel.rotation.x += d / 0.15;
    if (Math.abs(this.run - this.turned) < 0.002) return; this.turned = this.run;
    const { tour } = this, n = tour.length, gap = this.long / LUGS, m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3();
    let k = 0, from = 0, next = (((this.run % gap) + gap) % gap), len = Math.hypot(tour[1][0] - tour[0][0], tour[1][1] - tour[0][1]);
    for (let i = 0; i < LUGS; i++) {
      while (from + len < next && k < n - 1) { from += len; k++; const a = tour[k], b = tour[(k + 1) % n]; len = Math.hypot(b[0] - a[0], b[1] - a[1]); }
      const a = tour[k], b = tour[(k + 1) % n], u = clamp((next - from) / (len || 1), 0, 1), dz = b[0] - a[0], dy = b[1] - a[1];
      // le crampon pointe vers l'extérieur de la boucle
      at.set(0, lerp(a[1], b[1], u), lerp(a[0], b[0], u)); q.setFromAxisAngle(X, Math.atan2(-dy * this.sense, dz * this.sense)); m.compose(at, q, one);
      for (const l of this.lugs) l.setMatrixAt(i, m);
      next += gap;
    }
    for (const l of this.lugs) l.instanceMatrix.needsUpdate = true;
  }
  /** Sens de parcours de la boucle : 1 si le brin du haut va vers l'avant. */
  private get sense() { return this.way ??= this.tour.reduce((s, a, i) => { const b = this.tour[(i + 1) % this.tour.length]; return s + a[0] * b[1] - b[0] * a[1]; }, 0) < 0 ? 1 : -1; }
  private way?: number;

  flash(on: boolean, t: number) {
    const beat = on ? Math.max(0, Math.cos(t * 9)) ** 6 : 0; this.lamp.rotation.y = on ? t * 9 : 0;
    this.bulb.emissiveIntensity = on ? 0.5 + 7 * beat : 0.05; this.halo.visible = beat > 0.03; this.halo.scale.setScalar(0.35 + 1.5 * beat); this.halo.material.opacity = 0.85 * beat;
  }
}
const X = new THREE.Vector3(1, 0, 0);

let disc: THREE.Texture | null = null;
/** Tache lumineuse douce. */
export function glow() {
  if (disc) return disc;
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d')!, r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, '#fff'); r.addColorStop(0.25, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  return disc = new THREE.CanvasTexture(c);
}

/** Assied un corps sur la selle ; `at` : 0 au guidon, 1 derrière. */
export function sit(avatar: Avatar, at: 0 | 1, bars: THREE.Object3D | null, o: { t: number; steer: number; pitch: number; bump: number }) {
  const k = avatar.tall, s = at ? BACK : SEAT, bounce = 0.05 * o.bump;
  avatar.worn = { skis: false, poles: false };
  avatar.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, pace: 0, gait: 0, t: o.t });
  const foot = at ? 0.33 : 0.36, z = at ? -0.22 : 0.33;
  avatar.stance({
    hip: new THREE.Vector3(-0.05 * o.steer, (s.hip + bounce) / k, s.z / k), fwd: (at ? 0.1 : 0.24) + 0.35 * o.pitch + 0.1 * o.bump, twist: -0.18 * o.steer, side: 0.16 * o.steer,
    feet: [-1, 1].map(side => ({ p: new THREE.Vector3(side * foot, 0.30, z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, side * 0.12, 0)) })),
  });
  avatar.root.updateMatrixWorld(true);
  const to = new THREE.Vector3(), elbow = new THREE.Vector3();
  for (const i of [0, 1]) {
    const side = i ? 1 : -1;
    if (at) to.set(side * 0.2, s.hip + 0.16, s.z + 0.36).applyMatrix4(avatar.root.matrixWorld); else to.copy(GRIPS).setX(side * GRIPS.x).applyMatrix4(bars!.matrixWorld);
    avatar.reach(i, to, 1, elbow.set(side * 0.9, -0.35, -0.5));
  }
}

export interface Ground {
  height(x: number, z: number): number; groomed(x: number, z: number): number; /** Épaisseur de la poudreuse (m). */ loose?(): number; half: number;
  /** Écarte `p` d'un obstacle et rend la normale de sortie. */
  block(p: THREE.Vector3, r: number): THREE.Vector3 | null;
  stamp(x: number, z: number, dx: number, dz: number, length: number, width: number, press: number, berm: number): void;
  spray(p: THREE.Vector3, v: THREE.Vector3): void;
}
export interface Drive { gas: number; brake: boolean; steer: number; }

/** Vitesses de pointe (m/s) : seule, traîneau vide, blessé à bord. */
const TOP = [36.5, 30, 25];

/** Motoneige de secours : moteur, chenille, glisse et traîneau attelé. */
export class Sled {
  readonly group = new THREE.Group(); readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3(); readonly normal = new THREE.Vector3(0, 1, 0); readonly quat = new THREE.Quaternion();
  heading = 0; speed = 0; steer = 0; rpm = 0; /** Gaz lissés : le moteur s'éclaircit quand on accélère. */ load = 0; airborne = false; powder = 0; slope = 0;
  /** Choc de l'image (m/s), secousses et accélération latérale lissées : le blessé les sent. */
  hit = 0; bump = 0; across = 0; jolt = 0;
  towing = false; loaded = false; beacon = true;
  private slip = 0; private rate = 0; private t = 0; private mark = 0; private spray = 0; private carry = 0; private pitch = 0;
  private hull = new THREE.Vector3(); private cargo = new THREE.Group(); private bed: THREE.Object3D; private patient: THREE.Object3D;
  private f = new THREE.Vector3(); private s = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private m = new THREE.Matrix4(); private q = new THREE.Quaternion();

  constructor(readonly model: SledModel, p: Parts, private ground: Ground) {
    this.bed = p.Traineau.clone(true); this.patient = p.Blesse.clone(true); this.cargo.add(this.bed, this.patient); this.group.add(model.group, this.cargo); this.group.visible = false;
  }

  place(x: number, z: number, h: number) {
    this.heading = h; this.speed = this.slip = this.rate = this.steer = this.rpm = this.load = this.bump = this.across = this.jolt = this.hit = 0; this.airborne = false; this.vel.set(0, 0, 0);
    this.pos.set(x, this.ground.height(x, z), z); this.settle(1); this.pos.y = this.level(); this.hull.set(x - Math.sin(h) * 3.5, 0, z - Math.cos(h) * 3.5); this.hull.y = this.ground.height(this.hull.x, this.hull.z);
    // la neige est déjà tassée sous l'engin et son traîneau
    const sx = Math.sin(h), cz = Math.cos(h); for (let d = this.towing ? -4.6 : -1.4; d < 1.4; d += 0.25) for (const w of [-0.22, 0.22]) this.ground.stamp(x + sx * d + cz * w, z + cz * d - sx * w, sx, cz, 0.5, 0.26, 0.98, 0.1);
    this.show(0);
  }
  get forward() { return this.f.set(Math.sin(this.heading), 0, Math.cos(this.heading)); }
  /** Arrière du traîneau. */
  get tail() { return this.hull; }

  /** Appuis : skis devant, chenille au milieu et derrière. */
  private probe(along: number, across: number) { const s = Math.sin(this.heading), c = Math.cos(this.heading), x = this.pos.x + s * along + c * across, z = this.pos.z + c * along - s * across; return this.ground.height(x, z); }
  private level() { return (this.probe(1.1, 0.5) + this.probe(1.1, -0.5) + this.probe(0, 0) * 2 + this.probe(-0.9, 0) * 2) / 6; }
  private settle(k: number) {
    const front = (this.probe(1.1, 0.5) + this.probe(1.1, -0.5)) / 2, rear = this.probe(-0.9, 0), left = this.probe(0.4, 0.5), right = this.probe(0.4, -0.5);
    this.pitch = Math.atan2(front - rear, 2); const s = Math.sin(this.heading), c = Math.cos(this.heading);
    this.a.set(s * 2, front - rear, c * 2); this.b.set(c, left - right, -s); this.c.crossVectors(this.a, this.b).normalize(); this.normal.lerp(this.c, k).normalize();
  }

  update(dt: number, d: Drive) {
    if (dt <= 0) return;
    this.t += dt; this.hit = 0;
    const g = this.ground, { pos } = this, groomed = g.groomed(pos.x, pos.z), soft = 1 - groomed; this.powder = damp(this.powder, soft, 6, dt);
    this.steer = damp(this.steer, d.steer, 9, dt);
    const heavy = this.loaded ? 0.76 : this.towing ? 0.86 : 1, top = TOP[this.loaded ? 2 : this.towing ? 1 : 0], grade = Math.sin(this.pitch), v = this.speed, gas = clamp(d.gas, 0, 1);
    if (!this.airborne) {
      // adhérence de la chenille, puis puissance : la montée raide se prend lancé
      const grip = lerp(5.2, 7.4, groomed) * heavy, power = (92 * heavy) / Math.max(4, Math.abs(v)) * (1 - THREE.MathUtils.smoothstep(v, top * 0.94, top)); let a = -G * grade;
      const back = d.brake && v < 0.6 && gas <= 0;
      if (gas > 0 && v > -0.5) a += Math.min(grip, power) * gas; else if (back) a -= v > -2.6 ? 3.2 : 0;
      const drag = lerp(1.9 * (0.9 + 0.35 * (g.loose?.() ?? 0.3)), 0.8, groomed) + (this.towing ? 0.4 : 0) + 0.0013 * v * v + Math.max(0, v - top) * 1.6 + (gas > 0 ? 0 : 1.2 + 0.03 * Math.abs(v)) + (d.brake && v > 0 ? lerp(4.5, 6.6, groomed) : 0), most = Math.abs(v) / dt;
      // moteur coupé, la chenille retient l'engin sur la pente
      if (gas <= 0 && !back && Math.abs(v) < 0.5 && Math.abs(G * grade) < 6.4) this.speed = v * Math.exp(-dt * 12); else this.speed = v + (a - Math.sign(v) * Math.min(drag, most + Math.abs(a))) * dt;
      if (v > 0 && this.speed < 0 && gas > 0 && grade > 0.3) this.speed = Math.max(this.speed, -1.2);
      const bite = lerp(5, 8.4, groomed), want = -this.steer * Math.sign(v) * Math.min(Math.abs(v) / 4.4, bite / Math.max(1, Math.abs(v))) * (v < 0 ? 0.7 : 1);
      this.rate = damp(this.rate, want, 7, dt); this.heading += this.rate * dt;
      // la machine dérive un peu vers l'extérieur, plus dans la poudreuse
      this.slip = damp(this.slip, clamp(-this.rate * v * lerp(0.24, 0.09, groomed), -4, 4), 4, dt);
    } else this.heading += this.rate * 0.4 * dt;
    this.across = damp(this.across, Math.abs(this.rate * this.speed), 5, dt); this.jolt = damp(this.jolt, Math.abs(this.speed - v) / dt, 6, dt); this.bump *= Math.exp(-dt * 4);

    const f = this.forward, cs = Math.cos(this.airborne ? 0 : this.pitch), sx = f.z, sz = -f.x, was = this.level();
    const vx = f.x * this.speed * cs + sx * this.slip, vz = f.z * this.speed * cs + sz * this.slip, steps = Math.max(1, Math.ceil(Math.hypot(vx, vz) * dt / 0.35)), edge = g.half - 40;
    for (let i = 0; i < steps; i++) {
      pos.x = clamp(pos.x + vx * dt / steps, -edge, edge); pos.z = clamp(pos.z + vz * dt / steps, -edge, edge);
      for (const along of [1.15, -0.55]) {
        const p = this.a.set(pos.x + f.x * along, pos.y + 0.4, pos.z + f.z * along), x = p.x, z = p.z, n = g.block(p, 0.52); if (!n) continue;
        pos.x += p.x - x; pos.z += p.z - z; const into = -(vx * n.x + vz * n.z); if (into <= 0) continue;
        this.hit = Math.max(this.hit, into); this.bump = Math.max(this.bump, Math.min(1.5, into / 6)); this.speed *= 1 - 0.85 * Math.min(1, into / (Math.abs(this.speed) || 1)); this.slip = 0; this.speed -= Math.sign(this.speed) * Math.min(0.8, into * 0.12);
        this.heading += clamp((f.x * n.z - f.z * n.x) * -0.03 * into, -0.06, 0.06); i = steps;
      }
    }
    const floor = this.level(), fall = this.vel.y - G * dt, free = pos.y + fall * dt;
    if (free > floor + (this.airborne ? 0 : 0.03 + 0.1 * soft) && Math.abs(this.speed) > 5) { this.airborne = true; this.vel.y = fall; pos.y = free; }
    else {
      const sink = (floor - was) / dt;
      if (this.airborne) { const shock = Math.max(0, sink - this.vel.y); this.bump = Math.max(this.bump, Math.min(1.5, shock / 5)); this.speed *= 1 - Math.min(0.25, shock * 0.02); }
      else this.bump = Math.max(this.bump, Math.min(0.6, Math.abs(sink - this.vel.y) / 9));
      this.airborne = false; this.vel.y = clamp(sink, -20, 14); pos.y = floor;
    }
    this.vel.x = vx; this.vel.z = vz; this.slope = this.pitch;
    this.settle(1 - Math.exp(-dt * (this.airborne ? 1.5 : 13)));
    // variateur : le régime monte d'abord avec les gaz, puis la vitesse le rattrape
    const pace = Math.min(1, Math.abs(this.speed) / TOP[0]); this.load = damp(this.load, gas, gas > 0 ? 4 : 2.5, dt);
    this.rpm = damp(this.rpm, clamp(gas > 0 ? 0.4 + 0.45 * pace ** 0.7 + 0.12 * Math.max(0, grade) + (this.airborne ? 0.08 : 0) : 0.62 * pace, 0, 1), gas > 0 ? 2.6 : 1.8, dt);
    this.haul(dt); this.prints(dt, groomed); this.show(this.speed * dt);
  }

  /** Le traîneau suit la boule d'attelage, comme une remorque. */
  private haul(dt: number) {
    const f = this.forward, hx = this.pos.x - f.x * 1.345, hz = this.pos.z - f.z * 1.345, h = this.hull; let dx = hx - h.x, dz = hz - h.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    let bend = Math.atan2(dx * f.z - dz * f.x, dx * f.x + dz * f.z); const most = 1.05, stiff = this.speed < 0 ? 1 - Math.exp(-dt * 2.5) : 0;
    bend = clamp(bend * (1 - stiff), -most, most); const a = this.heading + bend;
    h.set(hx - Math.sin(a) * 2.15, 0, hz - Math.cos(a) * 2.15); h.y = this.ground.height(h.x, h.z);
  }

  private prints(dt: number, groomed: number) {
    const g = this.ground, f = this.forward, x = this.pos.x, z = this.pos.z, soft = 1 - groomed; this.mark += Math.abs(this.speed) * dt;
    if (this.mark > 0.42 && !this.airborne) {
      this.mark = 0; g.stamp(x - f.x * 0.5, z - f.z * 0.5, f.x, f.z, 0.5, 0.3, 0.9, 0.35 + 0.4 * soft);
      for (const s of [-1, 1]) g.stamp(x + f.x * 1.1 + f.z * s * 0.54, z + f.z * 1.1 - f.x * s * 0.54, f.x, f.z, 0.45, 0.08, 0.95, 0.4);
      if (this.towing) { const h = this.hull, a = this.a.set(x - f.x * 1.345 - h.x, 0, z - f.z * 1.345 - h.z).normalize(); g.stamp(h.x, h.z, a.x, a.z, 0.5, 0.22, 0.98, 0.2); }
    }
    // neige arrachée par la chenille et soulevée par les skis
    const v = Math.abs(this.speed); this.spray += v > 1.5 && !this.airborne ? dt * (v * (1.6 + 9 * soft) + 14 * Math.abs(this.rate) * v * 0.4) : 0; const n = Math.min(14, Math.floor(this.spray)); this.spray -= Math.floor(this.spray);
    for (let i = 0; i < n; i++) {
      const front = Math.random() < 0.4, s = Math.random() < 0.5 ? -1 : 1, along = front ? 1.4 : -1.2, wide = front ? s * 0.54 : (Math.random() - 0.5) * 0.6;
      this.a.set(x + f.x * along + f.z * wide, 0, z + f.z * along - f.x * wide); this.a.y = g.height(this.a.x, this.a.z) + 0.05;
      this.b.set(this.vel.x * 0.25 + f.z * s * (front ? 1.6 : 0.4) * Math.random() * (1 + soft), 0.6 + Math.random() * (1 + 1.8 * soft + v * 0.05), this.vel.z * 0.25 - f.x * s * (front ? 1.6 : 0.4) * Math.random() * (1 + soft)); g.spray(this.a, this.b);
    }
  }

  private show(run: number) {
    const f = this.forward, side = this.s.crossVectors(this.normal, f).normalize(), front = this.a.crossVectors(side, this.normal);
    this.quat.setFromRotationMatrix(this.m.makeBasis(side, this.normal, front));
    const g = this.model.group; g.position.copy(this.pos); g.position.y += 0.012 * Math.sin(this.t * 71) * Math.min(1, this.rpm * 1.5) * 0.3;
    // la caisse prend un peu de gîte dans les virages
    g.quaternion.copy(this.quat).multiply(this.q.setFromAxisAngle(Z, clamp(this.rate * this.speed * 0.011, -0.09, 0.09)));
    this.model.steer(this.steer); this.model.roll(run); this.model.flash(this.beacon, this.t);
    this.cargo.visible = this.towing; this.patient.visible = this.loaded; g.updateMatrixWorld(true); if (!this.towing) return;
    const ball = this.b.copy(BALL).applyMatrix4(g.matrixWorld); ball.y -= BALL.y; const h = this.hull, z = this.a.copy(ball).sub(h); z.normalize();
    const x = this.s.set(z.z, 0, -z.x).normalize(); x.y = clamp(this.ground.height(h.x + x.x * 0.35, h.z + x.z * 0.35) - this.ground.height(h.x - x.x * 0.35, h.z - x.z * 0.35), -0.4, 0.4) / 0.7; x.normalize();
    const y = this.c.crossVectors(z, x).normalize(); x.crossVectors(y, z); this.cargo.quaternion.setFromRotationMatrix(this.m.makeBasis(x, y, z)); this.cargo.position.copy(ball);
  }

  /** Pilote au guidon, posé sur l'engin. */
  ride(avatar: Avatar, dt: number) {
    this.carry = damp(this.carry, this.bump, 10, dt); const g = this.model.group; avatar.root.position.copy(g.position); avatar.root.quaternion.copy(g.quaternion);
    sit(avatar, 0, this.model.bars, { t: this.t, steer: this.steer, pitch: clamp(this.pitch, -0.5, 0.6), bump: this.carry });
  }
  /** Personne ramenée sur la place arrière. */
  behind(avatar: Avatar) {
    const g = this.model.group; avatar.root.position.copy(g.position); avatar.root.quaternion.copy(g.quaternion);
    sit(avatar, 1, null, { t: this.t, steer: this.steer * 0.5, pitch: clamp(this.pitch, -0.5, 0.6), bump: this.carry });
  }
}
const Z = new THREE.Vector3(0, 0, 1);
