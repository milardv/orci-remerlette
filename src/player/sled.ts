import * as THREE from 'three';
import { reflective } from '../world/gleam';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Avatar } from './avatar';
import type { Holds } from './stunts';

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
      reflective(s); if (s.name === 'Verre') { s.transparent = true; s.opacity = 0.2; s.depthWrite = false; }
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
  private belt: THREE.Object3D[] = [];
  private lamp: THREE.Object3D; private halo: THREE.Sprite; private bulb: THREE.MeshStandardMaterial; private turned = NaN;

  constructor(p: Parts) {
    const copy = (n: Part) => { const o = p[n].clone(true); this.group.add(o); return o; };
    copy('Motoneige'); copy('PareBrise').traverse(o => { o.renderOrder = 3; }); this.belt.push(copy('Chenille')); this.bars = copy('Guidon'); this.wheel = copy('Galet'); this.lamp = copy('Gyrophare');
    this.skis = [-1, 1].map(s => { const o = copy('Ski'); o.position.set(s * 0.54, 0, 1.10); return o; });
    this.tour = p.Chenille.userData.tour; this.long = p.Chenille.userData.longueur;
    p.Crampon.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const i = new THREE.InstancedMesh(m.geometry, m.material, LUGS); i.frustumCulled = false; i.castShadow = false; i.receiveShadow = true; this.lugs.push(i); this.belt.push(i); this.group.add(i); }); this.belt.push(this.wheel); this.axle = this.wheel.position.y;
    this.bulb = new THREE.MeshStandardMaterial({ color: 0xff8a10, emissive: 0xff7a00, roughness: 0.25 }); this.lamp.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = this.bulb; });
    this.halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow(), color: 0xff9020, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); this.halo.position.copy(this.lamp.position).y += 0.03; this.group.add(this.halo);
    this.roll(0); this.flash(false, 0);
  }

  private axle: number;
  /** Débattement : skis et chenille remontent vers la caisse de `d` mètres. */
  sink(d: number) { for (const s of this.skis) s.position.y = d; for (const b of this.belt) b.position.y = (b === this.wheel ? this.axle : 0) + d * 0.8; }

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

const NOSE = new THREE.Vector3(0, 0.985, 0.395);   // milieu des poignées
const PITCH = new THREE.Quaternion(), BACKWARD = new THREE.Quaternion();
/** Corps tendu, tenu par les mains : inclinaison du corps, hauteur gagnée. */
const FLAT = { a: 1.42, up: 0.36 }, HIGH = { a: 2.6, up: 0.04 }, LONG = 1.0, LEG = 0.9;

/** Assied un corps sur la selle ; `at` : 0 au guidon, 1 derrière ; `up` : debout sur les marchepieds ; `holds` : figure en cours. */
export function sit(avatar: Avatar, at: 0 | 1, bars: THREE.Object3D | null, o: { t: number; steer: number; pitch: number; bump: number; up?: number; holds?: Holds; side?: number }) {
  const k = avatar.tall, s = at ? BACK : SEAT, bounce = 0.05 * o.bump, up = o.up ?? 0, h = o.holds, free = h?.nohander ?? 0, flat = h?.superman ?? 0, high = h?.tsunami ?? 0, kick = h?.cancan ?? 0, far = Math.min(1, flat + high), over = o.side ?? 1;
  avatar.worn = { skis: false, poles: false };
  avatar.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, pace: 0, gait: 0, t: o.t });
  const foot = at ? 0.33 : 0.36, z = at ? -0.22 : 0.33, tilt = FLAT.a * flat + HIGH.a * high;
  const hip = new THREE.Vector3(-0.05 * o.steer - 0.1 * kick * over, s.hip + bounce + 0.13 * up + 0.06 * kick, s.z - 0.1 * up), feet = [-1, 1].map(side => ({ p: new THREE.Vector3(side * foot, 0.30, z), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.12, side * 0.12, 0)) }));
  if (kick) { const f = feet[over > 0 ? 1 : 0], arc = Math.sin(Math.PI * Math.min(1, kick)); f.p.lerp(new THREE.Vector3(-over * 0.62, 0.98, 0.42), kick).y += 0.22 * arc; f.p.z += 0.12 * arc; f.q.slerp(new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.9, 0, over * 0.5)), kick); }
  if (far) {
    // le buste et les jambes s'alignent : tout le corps bascule autour des poignées
    const w = flat + high || 1, a = (FLAT.a * flat + HIGH.a * high) / w, rise = (FLAT.up * flat + HIGH.up * high) / w, beat = 0.05 * Math.sin(o.t * 7);
    hip.lerp(new THREE.Vector3(0, NOSE.y - Math.cos(a) * LONG * k + rise, NOSE.z - Math.sin(a) * LONG * k), far);
    PITCH.setFromAxisAngle(X, tilt); BACKWARD.copy(PITCH).invert(); hip.applyQuaternion(BACKWARD);
    feet.forEach((f, i) => { const side = i ? 1 : -1; f.p.applyQuaternion(BACKWARD).lerp(new THREE.Vector3(side * 0.13, hip.y - LEG * k, hip.z + side * beat - 0.06), far); f.q.premultiply(BACKWARD).slerp(new THREE.Quaternion().setFromAxisAngle(X, 1.05), far); });
  }
  hip.y /= k; hip.z /= k;
  avatar.stance({ hip, fwd: ((at ? 0.1 : 0.24) + 0.35 * o.pitch + 0.1 * o.bump + 0.24 * up) * (1 - far) - 0.42 * free, twist: -0.18 * o.steer + 0.2 * kick * over, side: 0.16 * o.steer + 0.16 * kick * over, feet });
  const [bank, , , head] = avatar.joints; if (tilt) { bank.rotation.x = tilt; for (const foot of [avatar.joints[12], avatar.joints[15]]) { foot.position.applyQuaternion(PITCH); foot.quaternion.premultiply(PITCH); } head.rotation.x -= 0.75 * flat + 0.45 * high; } head.rotation.x -= 0.3 * free;
  avatar.root.updateMatrixWorld(true);
  const to = new THREE.Vector3(), open = new THREE.Vector3(), elbow = new THREE.Vector3();
  for (const i of [0, 1]) {
    const side = i ? 1 : -1;
    if (at) to.set(side * 0.2, s.hip + 0.16, s.z + 0.36).applyMatrix4(avatar.root.matrixWorld); else to.copy(GRIPS).setX(side * GRIPS.x).applyMatrix4(bars!.matrixWorld);
    if (free) to.lerp(open.set(side * 0.8, 1.72 + 0.06 * Math.sin(o.t * 6 + i), s.z - 0.28).applyMatrix4(avatar.root.matrixWorld), free);
    avatar.reach(i, to, 1, elbow.set(side * 0.9, -0.35, -0.5).applyQuaternion(BACKWARD.identity()));
  }
}

export interface Ground {
  height(x: number, z: number): number; groomed(x: number, z: number): number; /** Épaisseur de la poudreuse (m). */ loose?(): number; half: number;
  /** Écarte `p` d'un obstacle et rend la normale de sortie. */
  block(p: THREE.Vector3, r: number): THREE.Vector3 | null;
  stamp(x: number, z: number, dx: number, dz: number, length: number, width: number, press: number, berm: number): void;
  spray(p: THREE.Vector3, v: THREE.Vector3): void;
  /** Lèvre d'un tremplin franchie entre deux points : la vitesse devient celle du décollage. */
  takeoff?(from: THREE.Vector3, to: THREE.Vector3, v: THREE.Vector3): boolean;
}
export interface Drive { gas: number; brake: boolean; steer: number; }

/** Vitesses de pointe (m/s) : seule, traîneau vide, blessé à bord. */
const TOP = [36.5, 30, 25];
const MIDDLE = 0.5;                                // hauteur du centre de gravité (m)
/** Réaction de la chenille sur l'assiette (rad/s par m/s de chenille) : les gaz lèvent le nez, le frein le fait plonger. */
const REACT = 0.026, SPOOL = 46, HALT = 105, OVER = 43;
/** Ce que la machine et son pilote encaissent : choc (m/s), gîte, nez planté, nez trop haut, travers (rad). */
const LIMIT = { hard: 16, tilt: 0.95, dive: 0.62, rear: 1.0, across: 0.6 };
export type Spill = 'dive' | 'rear' | 'side' | 'hard' | 'off' | 'wall';

/** Motoneige de secours : moteur, chenille, glisse et traîneau attelé. */
export class Sled {
  readonly group = new THREE.Group(); readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3(); readonly normal = new THREE.Vector3(0, 1, 0); readonly quat = new THREE.Quaternion();
  heading = 0; speed = 0; steer = 0; rpm = 0; /** Gaz lissés : le moteur s'éclaircit quand on accélère. */ load = 0; airborne = false; powder = 0; slope = 0;
  /** Choc de l'image (m/s), secousses et accélération latérale lissées : le blessé les sent. */
  hit = 0; bump = 0; across = 0; jolt = 0;
  towing = false; loaded = false; beacon = true;
  /** Vol en cours ou dernier vol : durée, temps restant estimé, distance, hauteur sous la machine. */
  readonly air = { t: 0, left: 0, far: 0, high: 0 };
  /** Rotation arrière et travers donnés par une figure. */
  loop = 0; whip = 0;
  /** Choc de la réception de cette image (m/s), et chute du pilote. */
  slam = 0; spill: Spill | null = null;
  /** Vitesse du pilote au moment où il est éjecté. */
  readonly thrown = new THREE.Vector3();
  /** Seul à bord, sans traîneau : on peut tomber. */
  solo = false; wrecked = false;
  private nose = 0; private bank = 0; private noseRate = 0; private bankRate = 0; private yawRate = 0; private belt = 0; private lip = 0; private guess = 0; private aimNose = 0; private aimBank = 0;
  private lean = new THREE.Vector3(0, 1, 0); private fromX = 0; private fromZ = 0; private squat = 0; private squatV = 0; private wreck = 0; private wreckTo = 0; private hullV = 0; private e = new THREE.Euler();
  private slip = 0; private rate = 0; private t = 0; private mark = 0; private spray = 0; private carry = 0; private pitch = 0;
  private from = new THREE.Vector3(); private jump = new THREE.Vector3(); private hull = new THREE.Vector3(); private cargo = new THREE.Group(); private bed: THREE.Object3D; private patient: THREE.Object3D;
  private f = new THREE.Vector3(); private s = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private m = new THREE.Matrix4(); private q = new THREE.Quaternion();

  constructor(readonly model: SledModel, p: Parts, private ground: Ground) {
    this.bed = p.Traineau.clone(true); this.patient = p.Blesse.clone(true); this.cargo.add(this.bed, this.patient); this.group.add(model.group, this.cargo); this.group.visible = false;
  }

  place(x: number, z: number, h: number) {
    this.heading = h; this.speed = this.slip = this.rate = this.steer = this.rpm = this.load = this.bump = this.across = this.jolt = this.hit = 0; this.airborne = this.wrecked = false; this.vel.set(0, 0, 0); this.spill = null; this.loop = this.whip = this.slam = this.squat = this.squatV = this.wreck = this.wreckTo = this.hullV = this.belt = this.lip = this.air.t = 0;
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
    this.t += dt; this.hit = this.slam = 0; this.spill = null; if (this.wrecked) d = { gas: 0, brake: true, steer: 0 };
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
      this.belt = Math.max(Math.abs(this.speed), this.belt - 60 * dt);
    } else this.float(dt, d);
    this.across = damp(this.across, Math.abs(this.rate * this.speed), 5, dt); this.jolt = damp(this.jolt, Math.abs(this.speed - v) / dt, 6, dt); this.bump *= Math.exp(-dt * 4);

    const f = this.forward, cs = Math.cos(this.pitch), sx = f.z, sz = -f.x, was = this.level();
    let vx = this.airborne ? this.vel.x : f.x * this.speed * cs + sx * this.slip, vz = this.airborne ? this.vel.z : f.z * this.speed * cs + sz * this.slip; const steps = Math.max(1, Math.ceil(Math.hypot(vx, vz) * dt / 0.35)), edge = g.half - 40;
    this.from.copy(pos);
    for (let i = 0; i < steps; i++) {
      pos.x = clamp(pos.x + vx * dt / steps, -edge, edge); pos.z = clamp(pos.z + vz * dt / steps, -edge, edge);
      for (const along of [1.15, -0.55]) {
        const p = this.a.set(pos.x + f.x * along, pos.y + 0.4, pos.z + f.z * along), x = p.x, z = p.z, n = g.block(p, 0.52); if (!n) continue;
        pos.x += p.x - x; pos.z += p.z - z; const into = -(vx * n.x + vz * n.z); if (into <= 0) continue;
        this.hit = Math.max(this.hit, into); this.bump = Math.max(this.bump, Math.min(1.5, into / 6)); this.speed *= 1 - 0.85 * Math.min(1, into / (Math.abs(this.speed) || 1)); this.slip = 0; this.speed -= Math.sign(this.speed) * Math.min(0.8, into * 0.12);
        if (this.airborne) { vx += n.x * into * 1.15; vz += n.z * into * 1.15; }
        if (into > 10 && this.solo && !this.wrecked) { this.thrown.set(vx, this.vel.y, vz).addScaledVector(n, into * (this.airborne ? 0 : 1.1)); this.eject('wall'); }
        this.heading += clamp((f.x * n.z - f.z * n.x) * -0.03 * into, -0.06, 0.06); i = steps;
      }
    }
    const floor = this.level(), leap = this.jump.set(vx, (floor - was) / dt, vz);
    // les suspensions comprimées dans la rampe se détendent sur la lèvre, surtout gaz ouverts
    const kicked = !this.airborne && !this.wrecked && this.speed > 6 && !!g.takeoff?.(this.from, pos, leap); if (kicked) { vx = leap.x; vz = leap.z; this.vel.y = leap.y + Math.min(1.2, this.speed * (0.03 + 0.03 * gas)) * (this.towing ? 0.4 : 1); pos.y = floor + 0.05; }
    const fall = this.vel.y - G * dt, free = pos.y + fall * dt, over = this.airborne ? 0.45 * (1 - this.c.copy(UP).applyQuaternion(this.quat).y) : 0;
    if (free > floor + (this.airborne ? over : 0.03 + 0.1 * soft) && (this.airborne || Math.abs(this.speed) > 5)) {
      // les suspensions avalent une partie de la rampe
      const kept = !this.airborne && !kicked && fall > 2 ? 0.82 : 1; if (!this.airborne) this.launch(gas);
      const { air } = this; air.t += dt; air.far = Math.hypot(pos.x - this.fromX, pos.z - this.fromZ); air.high = Math.max(air.high, free - floor); this.vel.y = fall * kept; pos.y = free; this.speed = Math.hypot(vx, vz) * (this.speed < 0 ? -1 : 1);
    } else {
      const sink = (floor - was) / dt;
      if (this.airborne) { this.land(vx, fall, vz, gas); this.vel.y = clamp(Math.sin(this.pitch) * this.speed, -20, 14); }
      else { this.bump = Math.max(this.bump, Math.min(0.6, Math.abs(sink - this.vel.y) / 9)); this.vel.y = clamp(sink, -20, 14); }
      this.airborne = false; pos.y = floor;
    }
    this.vel.x = vx; this.vel.z = vz;
    if (this.airborne) this.slope = damp(this.slope, clamp(Math.atan2(this.vel.y, Math.hypot(vx, vz)), -0.6, 0.35), 2.5, dt);
    else { const old = this.pitch; this.settle(1 - Math.exp(-dt * 13)); this.lip = damp(this.lip, clamp((this.pitch - old) / dt, -2.5, 2.5), 14, dt); this.slope = damp(this.slope, this.pitch, 14, dt); }
    // suspensions : elles s'écrasent à la réception et se détendent en l'air
    const rest = this.airborne ? -0.07 : 0, h = Math.min(dt, 0.02), n = Math.ceil(dt / h); for (let i = 0; i < n; i++) { this.squatV += ((rest - this.squat) * 150 - this.squatV * 9.5) * dt / n; this.squat = clamp(this.squat + this.squatV * dt / n, -0.08, 0.24); }
    if (this.wrecked) this.wreck = damp(this.wreck, this.wreckTo, 3.2, dt);
    // variateur : le régime monte d'abord avec les gaz, puis la vitesse le rattrape
    const pace = Math.min(1, Math.abs(this.speed) / TOP[0]); this.load = damp(this.load, gas, gas > 0 ? 4 : 2.5, dt);
    this.rpm = damp(this.rpm, clamp(gas > 0 ? 0.4 + 0.45 * pace ** 0.7 + 0.12 * Math.max(0, grade) + (this.airborne ? 0.24 : 0) : 0.62 * pace, 0, 1), gas > 0 ? 2.6 : 1.8, dt);
    this.haul(dt); this.prints(dt, groomed); this.show(this.speed * dt);
  }

  /** Décollage : la machine garde l'élan, la rotation prise sur la bosse et la vitesse de sa chenille. */
  private launch(gas: number) {
    const { air } = this; this.airborne = true; air.t = air.high = air.far = 0; this.fromX = this.pos.x; this.fromZ = this.pos.z; this.lean.copy(this.normal);
    this.e.setFromQuaternion(this.flat(), 'YXZ'); this.nose = -this.e.x; this.bank = this.e.z;
    // les skis quittent la neige avant la chenille : sans gaz, le nez tombe
    this.noseRate = clamp(this.lip * 0.5, -0.9, 0.9) - 0.3 + 0.36 * gas; this.bankRate = 0; this.yawRate = this.rate * 0.55; this.guess = 0; this.foresee();
  }

  /** Où et quand la machine retombera, et la pente qu'elle y trouvera. */
  private foresee() {
    const { pos, vel, air } = this, g = this.ground; let t = 0, x = pos.x, y = pos.y, z = pos.z, v = vel.y;
    for (; t < 5; t += 0.07) { x += vel.x * 0.07; z += vel.z * 0.07; v -= G * 0.07; y += v * 0.07; if (y < g.height(x, z)) break; }
    air.left = t; const s = Math.sin(this.heading), c = Math.cos(this.heading);
    const slope = Math.atan2(g.height(x + s * 1.2, z + c * 1.2) - g.height(x - s * 1.2, z - c * 1.2), 2.4), tilt = Math.atan2(g.height(x + c * 0.8, z - s * 0.8) - g.height(x - c * 0.8, z + s * 0.8), 1.6);
    this.aimNose = clamp(slope + 0.06, -0.7, 0.6); this.aimBank = clamp(tilt, -0.5, 0.5);
  }

  /** En l'air : la chenille qui accélère ou qui freine fait basculer la caisse, le pilote équilibre avec son poids. */
  private float(dt: number, d: Drive) {
    const old = this.belt; if (d.brake) this.belt = Math.max(0, old - HALT * dt); else if (d.gas > 0) this.belt = Math.min(OVER, old + SPOOL * d.gas * dt); else this.belt = Math.max(0, old - 7 * dt);
    this.noseRate += (this.belt - old) * REACT + ((this.aimNose - this.nose) * 2.3 - this.noseRate * 1.5) * dt; this.nose = clamp(this.nose + this.noseRate * dt, -1.3, 1.3);
    this.bankRate += ((this.aimBank + 0.16 * d.steer - this.bank) * 4 - this.bankRate * 2.6) * dt; this.bank += this.bankRate * dt;
    this.yawRate = damp(this.yawRate, -d.steer * 0.55, 1.4, dt); this.heading += this.yawRate * dt;
    this.air.left = Math.max(0, this.air.left - dt); if ((this.guess -= dt) <= 0) { this.guess = 0.1; this.foresee(); }
  }

  /** Réception : ce que la pente rend en vitesse, ce que les suspensions avalent, et la chute si l'angle n'y est pas. */
  private land(vx: number, vy: number, vz: number, gas: number) {
    const up = this.a.copy(UP).applyQuaternion(this.quat).clone(), nose = this.b.set(0, 0, 1).applyQuaternion(this.quat).clone(), base = this.lean.copy(UP).applyQuaternion(this.q.setFromEuler(this.e.set(-this.nose, this.heading, this.bank, 'YXZ'))).clone();
    this.settle(1); const n = this.normal.clone(), f = this.forward, along = this.c.copy(f).addScaledVector(n, -f.dot(n)).normalize(), v = this.s.set(vx, vy, vz), hard = Math.max(0, -v.dot(n)), flight = Math.hypot(vx, vz), pitch = Math.asin(clamp(nose.dot(n), -1, 1));
    const slide = flight > 6 ? Math.acos(clamp((nose.x * vx + nose.z * vz) / (flight * (Math.hypot(nose.x, nose.z) || 1)), -1, 1)) : 0, roll = Math.acos(clamp(up.dot(n), -1, 1));
    this.slam = hard; this.thrown.copy(v).addScaledVector(n, hard * 0.9); this.speed = v.dot(along); this.slip = clamp(vx * f.z - vz * f.x, -6, 6);
    // un filet de gaz à la réception adoucit le choc, un nez qui touche en premier l'aggrave
    const shock = hard * (gas > 0 ? 0.85 : 1) * (1 + Math.max(0, -pitch) * 0.6); this.speed *= 1 - Math.min(0.3, shock * 0.012 + slide * 0.12);
    this.bump = Math.max(this.bump, Math.min(1.5, shock / 6)); this.squatV += Math.min(5, shock * 0.42);
    this.normal.copy(base); this.rate = 0;
    if (this.solo && this.air.t > 0.3) { if (pitch < -LIMIT.dive) this.eject('dive'); else if (pitch > LIMIT.rear) this.eject('rear'); else if (roll > LIMIT.tilt || slide > LIMIT.across) this.eject('side'); else if (shock > LIMIT.hard) this.eject('hard'); }
    this.loop = 0;
  }

  /** Le pilote part devant, la machine se couche et glisse. */
  eject(why: Spill) { if (this.wrecked) return; this.spill = why; this.wrecked = true; this.wreckTo = (this.slip < 0 ? -1 : 1) * (Math.abs(this.speed) > 17 ? 1.42 + Math.PI * 2 : 1.42); this.speed *= 0.6; }

  /** Attitude sur la pente. */
  private flat() { const f = this.forward, side = this.s.crossVectors(this.normal, f).normalize(), front = this.a.crossVectors(side, this.normal); return this.quat.setFromRotationMatrix(this.m.makeBasis(side, this.normal, front)); }

  /** Le traîneau suit la boule d'attelage, comme une remorque. */
  private haul(dt: number) {
    const f = this.forward, hx = this.pos.x - f.x * 1.345, hz = this.pos.z - f.z * 1.345, h = this.hull; let dx = hx - h.x, dz = hz - h.z; const d = Math.hypot(dx, dz) || 1; dx /= d; dz /= d;
    let bend = Math.atan2(dx * f.z - dz * f.x, dx * f.x + dz * f.z); const most = 1.05, stiff = this.speed < 0 ? 1 - Math.exp(-dt * 2.5) : 0;
    bend = clamp(bend * (1 - stiff), -most, most); const a = this.heading + bend;
    h.set(hx - Math.sin(a) * 2.15, 0, hz - Math.cos(a) * 2.15); const low = this.ground.height(h.x, h.z), fly = h.y + (this.hullV - G * dt) * dt; if (this.airborne && fly > low) { this.hullV -= G * dt; h.y = Math.min(fly, this.pos.y + 1.2); } else { this.hullV = clamp((low - h.y) / dt, -14, 12); h.y = low; }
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
    if (this.airborne) { this.quat.setFromEuler(this.e.set(-this.nose, this.heading, this.bank, 'YXZ')); if (this.loop) this.quat.multiply(this.q.setFromAxisAngle(X, -this.loop)); } else this.flat();
    if (Math.abs(this.whip) > 0.001) this.quat.multiply(this.q.setFromAxisAngle(UP, this.whip * 0.8)).multiply(this.q.setFromAxisAngle(Z, -this.whip * 0.85));
    if (this.wreck) this.quat.multiply(this.q.setFromAxisAngle(Z, this.wreck));
    // tout tourne autour du centre de gravité
    const g = this.model.group; g.position.copy(this.pos).addScaledVector(this.airborne ? this.lean : this.normal, MIDDLE).sub(this.b.set(0, MIDDLE, 0).applyQuaternion(this.quat)); g.position.y += 0.012 * Math.sin(this.t * 71) * Math.min(1, this.rpm * 1.5) * 0.3 - this.squat; this.model.sink(this.squat);
    // la caisse prend un peu de gîte dans les virages
    g.quaternion.copy(this.quat).multiply(this.q.setFromAxisAngle(Z, this.airborne ? 0 : clamp(this.rate * this.speed * 0.011, -0.09, 0.09)));
    this.model.steer(this.steer); this.model.roll(this.airborne ? this.belt * Math.min(0.05, Math.abs(run) / (Math.abs(this.speed) || 1)) : run); this.model.flash(this.beacon, this.t);
    this.cargo.visible = this.towing; this.patient.visible = this.loaded; g.updateMatrixWorld(true); if (!this.towing) return;
    const ball = this.b.copy(BALL).applyMatrix4(g.matrixWorld); ball.y -= BALL.y; const h = this.hull, z = this.a.copy(ball).sub(h); z.normalize();
    const x = this.s.set(z.z, 0, -z.x).normalize(); x.y = clamp(this.ground.height(h.x + x.x * 0.35, h.z + x.z * 0.35) - this.ground.height(h.x - x.x * 0.35, h.z - x.z * 0.35), -0.4, 0.4) / 0.7; x.normalize();
    const y = this.c.crossVectors(z, x).normalize(); x.crossVectors(y, z); this.cargo.quaternion.setFromRotationMatrix(this.m.makeBasis(x, y, z)); this.cargo.position.copy(ball);
  }

  /** Pilote au guidon, posé sur l'engin. */
  ride(avatar: Avatar, dt: number, holds?: Holds, side = 1) {
    this.stand = damp(this.stand, this.airborne ? 1 : Math.min(0.8, this.bump), this.airborne ? 7 : 5, dt);
    this.carry = damp(this.carry, this.bump, 10, dt); const g = this.model.group; avatar.root.position.copy(g.position); avatar.root.quaternion.copy(g.quaternion);
    sit(avatar, 0, this.model.bars, { t: this.t, steer: this.steer, pitch: this.airborne ? 0 : clamp(this.pitch, -0.5, 0.6), bump: this.carry, up: this.stand, holds, side });
  }
  private stand = 0;
  /** Personne ramenée sur la place arrière. */
  behind(avatar: Avatar) {
    const g = this.model.group; avatar.root.position.copy(g.position); avatar.root.quaternion.copy(g.quaternion);
    sit(avatar, 1, null, { t: this.t, steer: this.steer * 0.5, pitch: clamp(this.pitch, -0.5, 0.6), bump: this.carry });
  }
}
const Z = new THREE.Vector3(0, 0, 1), UP = THREE.Object3D.DEFAULT_UP;
