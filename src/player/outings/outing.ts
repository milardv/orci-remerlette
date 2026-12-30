import * as THREE from 'three';
import { reflective } from '../../world/gleam';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Input } from '../../input';
import type { Action } from '../../settings';
import type { Run } from '../../world/courses';
import { Avatar } from '../avatar';
import { DEFAULT, type Look } from '../look';
import type { Ground } from '../sled';
import { glow } from '../sled';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
export const UP = THREE.Object3D.DEFAULT_UP, G = 9.81;
const X = new THREE.Vector3(1, 0, 0), Z = new THREE.Vector3(0, 0, 1);
export type OutingId = 'zip' | 'snake' | 'tubes' | 'dogs' | 'torches' | 'groomer' | 'patrol';

/** Ce que le domaine offre aux activités. */
export interface Terrain extends Ground {
  normal(x: number, z: number, out: THREE.Vector3, e?: number): THREE.Vector3;
  clear(x: number, z: number, r: number): boolean;
  /** Dessus de la neige, `press` : 0 intacte, 1 tassée à fond. */
  crust(x: number, z: number, press: number): number;
  runs: Run[];
  play(name: string, vol?: number, rate?: number, pan?: number, after?: number): void;
  puff(p: THREE.Vector3, count: number): void;
  toast(title: string, sub?: string): void;
  shake(k: number): void;
  eye: THREE.Vector3;
  /** Téléphone : moins de figurants. */
  light: boolean;
}
/** Cadrage de la caméra : ce qu'on suit, d'où, et vers où. */
export interface Frame { at: THREE.Vector3; yaw: number; dist: number; tilt: number; up: number; ahead: number; fov: number; }
export interface Status { title: string; sub: string; gauge: string; k: number; low?: boolean; to?: { x: number; z: number } | null; }
export interface Star { on: boolean; label: string; }
/** `mark` : résultat chiffré, comparé au meilleur ; `less` : plus petit vaut mieux. */
export interface Result { title: string; note: string; stars: Star[]; mark: number; shown: string; less?: boolean; }
export interface Ask { title: string; sub?: string; key: Action; }
/** Volume des boucles sonores, 0 à 1. */
export interface Noise { glide?: number; scrape?: number; zip?: number; dogs?: number; diesel?: number; load?: number; }
/** Joueur à skis, pour les activités qui se vivent chaussé. */
export interface Skis { pos: THREE.Vector3; vel: THREE.Vector3; speed: number; heading: number; fallen: number; }

/** Une activité de la station, du départ au résultat. */
export abstract class Outing {
  readonly group = new THREE.Group(); readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3();
  readonly frame: Frame = { at: new THREE.Vector3(), yaw: 0, dist: 6, tilt: 0.28, up: 1, ahead: 3, fov: 0 };
  readonly noise: Noise = {};
  heading = 0; speed = 0; t = 0; option = 0; result: Result | null = null; status: Status | null = null; ask: Ask | null = null;
  /** Heure imposée ; `quiet` : domaine fermé, sans autres skieurs ; `skis` : se vit skis aux pieds ; `inside` : commence dans le masque. */
  hour: number | null = null; quiet = false; skis = false; inside = false;
  abstract readonly id: OutingId;
  /** Où l'activité commence. */
  abstract readonly gate: { x: number; z: number; h: number };
  private loading: Promise<void> | null = null;
  constructor(protected w: Terrain) { }

  load() { return this.loading ??= this.build().catch(e => { this.loading = null; throw e; }); }
  protected abstract build(): Promise<void>;
  start(option: number, rider: Avatar) { this.option = option; this.t = 0; this.result = this.status = this.ask = null; this.speed = 0; this.vel.set(0, 0, 0); for (const k in this.noise) this.noise[k as keyof Noise] = 0; this.begin(rider); }
  protected abstract begin(rider: Avatar): void;
  abstract update(dt: number, inp: Input, rider: Avatar, sk: Skis): void;
  /** Une fois le skieur en position : ce qu'il tient en main. */
  late(_dt: number, _rider: Avatar, _limp: boolean) { }
  /** Regard du participant ; rend faux s'il n'y a pas de vue intérieure. */
  eye(_pos: THREE.Vector3, _quat: THREE.Quaternion): boolean { return false; }
  /** Fin de l'activité, terminée ou non. */
  stop(_rider: Avatar) { }
  /** Où l'on se retrouve à skis en partant. */
  get exit() { return { x: this.pos.x, z: this.pos.z, h: this.heading }; }
  get hint(): string[] { return []; }
}

// ------------------------------------------------------------ matériel
type Kit = Record<string, THREE.Object3D>;
let kit: Promise<Kit> | null = null;
/** Matériel des activités, chargé à la première sortie. */
export function gear(): Promise<Kit> {
  kit ??= new GLTFLoader().loadAsync('data/activites.glb').then(({ scene }) => {
    scene.traverse(o => {
      const m = o as THREE.Mesh; if (!m.isMesh) return; m.castShadow = m.receiveShadow = true; const s = m.material as THREE.MeshStandardMaterial; reflective(s);
      if (s.name === 'Phare') { s.emissive.set(0xfff0d0); s.emissiveIntensity = 1.6; } if (s.name === 'FeuArriere') { s.emissive.set(0xff1408); s.emissiveIntensity = 1.2; } if (s.name === 'Ecran') { s.emissive.set(0x2a9fc0); s.emissiveIntensity = 0.7; }
      if (s.name === 'Bouee') s.side = THREE.DoubleSide; if (s.name === 'Vitre') { s.transparent = true; s.opacity = 0.42; s.depthWrite = false; }
    });
    return Object.fromEntries(scene.children.map(o => [o.name, o]));
  });
  kit.catch(() => { kit = null; }); return kit;
}

const some = (list: number[], i: number) => list[((i % list.length) + list.length) % list.length];
/** Figurant habillé au hasard, toujours pareil pour un même numéro. */
export function guest(i: number, skis = false) {
  const n = i * 7 + 3, look: Look = { ...DEFAULT, body: some([0, 1, 1, 0, 1, 0], n), skin: some([0, 1, 0, 2, 3, 0, 4], i), hair: some([0, 2, 1, 4, 0, 2], i), hairColor: some([1, 4, 2, 0, 5, 3], n), top: some([0, 1, 0, 1], i), topMotif: some([1, 0, 4, 1], n), top1: some([14, 5, 8, 11, 17, 7, 13, 18, 6], i), top2: some([0, 4, 11, 2, 7], n), bottomMotif: 1, bottom1: some([4, 3, 2, 21, 4, 10], n), hat: some([6, 1, 0, 1, 6, 0], i), hat1: some([11, 14, 5, 0, 17, 8], n), eyes: some([0, 1, 0], i), back: 2, build: some([1, 1, 2, 0, 3], n) };
  const a = new Avatar(look); a.worn = { skis, poles: skis }; a.root.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = true; }); return a;
}

/** Pose un objet sur la pente, tourné vers `h`. */
export function lay(q: THREE.Quaternion, n: THREE.Vector3, h: number, roll = 0) { q.setFromUnitVectors(UP, n).multiply(Q.setFromAxisAngle(UP, h)); return roll ? q.multiply(Q.setFromAxisAngle(Z, roll)) : q; }
/** Oriente une image à plat vers l'œil. */
export function facing(p: THREE.Vector3, eye: THREE.Vector3, q: THREE.Quaternion) { return q.setFromRotationMatrix(M.lookAt(eye, p, UP)); }
const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), A = new THREE.Vector3(), B = new THREE.Vector3(), E = new THREE.Euler();

/** Assis au ras du sol, jambes tendues : luge ou bouée. `hip` : hauteur d'assise ; `lean` : corps penché. */
export function recline(a: Avatar, t: number, o: { hip: number; back: number; foot: [number, number, number]; fwd: number; lean?: number; twist?: number; joy?: number; hands?: THREE.Vector3[]; into?: THREE.Object3D }) {
  a.worn = { skis: false, poles: false }; a.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, pace: 0, gait: 0, t, joy: o.joy });
  const [x, y, z] = o.foot, lean = o.lean ?? 0;
  a.stance({ hip: A.set(0, o.hip / a.tall, o.back).clone(), fwd: o.fwd, side: lean, twist: o.twist ?? 0, feet: [-1, 1].map(s => ({ p: new THREE.Vector3(s * x, y, z), q: new THREE.Quaternion().setFromEuler(E.set(-0.9, s * 0.15, 0)) })) });
  if (o.hands && o.into) { a.root.updateMatrixWorld(true); o.into.updateWorldMatrix(true, false); o.hands.forEach((h, i) => a.reach(i, B.copy(h).applyMatrix4(o.into!.matrixWorld), 1 - (i ? 0 : 1) * (o.joy ?? 0), A.set(i ? 0.7 : -0.7, -0.2, -0.5))); }
}

// ------------------------------------------------------------ glisse libre sur le relief
export interface Habit { friction: number; drag: number; turn: number; grip: number; radius: number; }
/** Engin qui glisse sur la neige : pente, frottement, virage et obstacles. */
export class Glide {
  readonly pos = new THREE.Vector3(); readonly vel = new THREE.Vector3(); readonly normal = new THREE.Vector3(0, 1, 0);
  heading = 0; speed = 0; slip = 0; rate = 0; hit = 0; grade = 0; soft = 0; private n = new THREE.Vector3();
  constructor(private w: Terrain, readonly habit: Habit) { }
  place(x: number, z: number, h: number) { this.pos.set(x, this.w.height(x, z), z); this.heading = h; this.speed = this.slip = this.rate = this.hit = 0; this.vel.set(0, 0, 0); this.w.normal(x, z, this.normal, 1.2); }
  /** `pull` : accélération donnée (m/s²) ; `brake` : 0 à 1. */
  update(dt: number, o: { steer: number; brake: number; pull: number }) {
    const { habit: k, pos, w } = this, s = Math.sin(this.heading), c = Math.cos(this.heading), v = this.speed; this.hit = 0;
    this.grade = (w.height(pos.x + s * 1.4, pos.z + c * 1.4) - w.height(pos.x - s * 1.4, pos.z - c * 1.4)) / 2.8; this.soft = damp(this.soft, 1 - w.groomed(pos.x, pos.z), 5, dt);
    const slope = this.grade / Math.hypot(1, this.grade), hold = k.friction * G * (1 + 1.6 * this.soft) + k.drag * v * v + o.brake * 5.2 + Math.abs(this.rate) * v * 0.055, a = o.pull - G * slope;
    this.speed = v > 0.05 || a > hold ? Math.max(0, v + (a - hold) * dt) : 0;
    const want = -o.steer * Math.min(k.turn, k.grip / Math.max(1.5, v)) * smoothstep(v, 0, 2.5); this.rate = damp(this.rate, want, 5, dt); this.heading += this.rate * dt;
    // le dévers tire vers l'aval, le virage pousse dehors
    const cross = (w.height(pos.x + c * 0.8, pos.z - s * 0.8) - w.height(pos.x - c * 0.8, pos.z + s * 0.8)) / 1.6;
    this.slip = damp(this.slip, clamp(-cross * 2.2 * smoothstep(v, 0.5, 4) - this.rate * v * 0.12, -3, 3), 4, dt);
    let vx = s * this.speed + c * this.slip, vz = c * this.speed - s * this.slip; const n = Math.max(1, Math.ceil(Math.hypot(vx, vz) * dt / 0.3)), edge = w.half - 40;
    for (let i = 0; i < n; i++) {
      pos.x = clamp(pos.x + vx * dt / n, -edge, edge); pos.z = clamp(pos.z + vz * dt / n, -edge, edge);
      const p = A.set(pos.x, pos.y + 0.4, pos.z), x = p.x, z = p.z, out = w.block(p, k.radius); if (!out) continue;
      pos.x += p.x - x; pos.z += p.z - z; const into = -(vx * out.x + vz * out.z); if (into <= 0) continue;
      this.hit = Math.max(this.hit, into); this.speed *= 1 - 0.8 * Math.min(1, into / (this.speed || 1)); this.heading += clamp((s * out.z - c * out.x) * -0.06 * into, -0.12, 0.12); vx = vz = 0;
    }
    pos.y = w.height(pos.x, pos.z); this.vel.set(vx, -vx * this.normal.x - vz * this.normal.z, vz); this.normal.lerp(w.normal(pos.x, pos.z, this.n, 1.2), 1 - Math.exp(-dt * 10)).normalize();
  }
}

/** Chemin déjà parcouru : ce qui suit passe là où la tête est passée. */
export class Wake {
  private xs: number[] = []; private zs: number[] = []; private total = 0; readonly dir = { x: 0, z: 1 };
  constructor(private step = 0.25, private keep = 400) { }
  /** Part de `x, z` avec une traîne droite derrière. */
  reset(x: number, z: number, h: number, back: number) { this.xs.length = this.zs.length = 0; this.total = 0; for (let d = back; d >= 0; d -= this.step) { this.xs.push(x - Math.sin(h) * d); this.zs.push(z - Math.cos(h) * d); } }
  push(x: number, z: number) {
    for (let guard = 0; guard < 40; guard++) {
      const n = this.xs.length - 1, dx = x - this.xs[n], dz = z - this.zs[n], d = Math.hypot(dx, dz); if (d < this.step) break;
      this.xs.push(this.xs[n] + dx / d * this.step); this.zs.push(this.zs[n] + dz / d * this.step); this.total += this.step;
    }
    if (this.xs.length > this.keep * 2) { this.xs.splice(0, this.xs.length - this.keep); this.zs.splice(0, this.zs.length - this.keep); }
    this.hx = x; this.hz = z;
  }
  private hx = 0; private hz = 0;
  /** Point à `d` mètres derrière la tête. */
  at(d: number, out: { x: number; z: number }) {
    const n = this.xs.length - 1, tip = Math.hypot((this.hx || this.xs[n]) - this.xs[n], (this.hz || this.zs[n]) - this.zs[n]), f = clamp(n - (d - Math.min(tip, this.step)) / this.step, 0, n), i = Math.min(n - 1, Math.floor(f)), k = f - i;
    out.x = lerp(this.xs[i], this.xs[i + 1], k); out.z = lerp(this.zs[i], this.zs[i + 1], k); const a = Math.max(0, i - 2), b = Math.min(n, i + 3), dx = this.xs[b] - this.xs[a], dz = this.zs[b] - this.zs[a], l = Math.hypot(dx, dz) || 1; this.dir.x = dx / l; this.dir.z = dz / l; return out;
  }
  forget() { this.hx = this.hz = 0; }
}

// ------------------------------------------------------------ repères et lumières
/** Colonne de lumière et cercle au sol sur le lieu à rejoindre. */
export class Beacon {
  readonly group = new THREE.Group(); private beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  constructor(private w: Terrain, private r = 4) {
    const fade = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uK: { value: 1 } },
      vertexShader: 'varying float vH; void main() { vH = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform float uK; varying float vH; void main() { gl_FragColor = vec4(1.4, 0.5, 0.17, uK * 0.45 * pow(1.0 - vH, 1.6)); }' });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 60, 18, 1, true).translate(0, 30, 0), fade); this.beam.frustumCulled = false; this.beam.renderOrder = 4;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.93, 1, 72, 1), new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.85, depthWrite: false, side: THREE.DoubleSide })); this.ring.frustumCulled = false; this.ring.renderOrder = 4; this.group.add(this.beam, this.ring);
  }
  set(at: { x: number; z: number } | null) {
    this.group.visible = !!at; if (!at) return; const { x, z } = at, p = this.ring.geometry.attributes.position as THREE.BufferAttribute, n = p.count / 2; this.beam.position.set(x, this.w.height(x, z) - 0.5, z);
    for (let i = 0; i < p.count; i++) { const a = (i % n) / (n - 1) * Math.PI * 2, d = i < n ? this.r - 0.3 : this.r, X_ = x + Math.cos(a) * d, Z_ = z + Math.sin(a) * d; p.setXYZ(i, X_, this.w.height(X_, Z_) + 0.12, Z_); } p.needsUpdate = true;
  }
  update(from: THREE.Vector3) { const d = from.distanceTo(this.beam.position), k = Math.max(1, d / 150); this.beam.scale.set(k, 1, k); this.beam.material.uniforms.uK.value = smoothstep(d, 5, 30); }
}

/** Halos et taches de lumière sur la neige, sans lampe : des dizaines pour le prix d'une. */
export class Glows {
  readonly group = new THREE.Group(); private halo: THREE.InstancedMesh; private pool: THREE.InstancedMesh; private m = new THREE.Matrix4(); private s = new THREE.Vector3(); private q = new THREE.Quaternion(); private n = new THREE.Vector3(); private c = new THREE.Color();
  constructor(private w: Terrain, readonly count: number, color: number) {
    const mat = () => new THREE.MeshBasicMaterial({ map: glow(), color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    this.halo = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat(), count); this.pool = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), mat(), count); (this.pool.material as THREE.Material).polygonOffset = true; (this.pool.material as THREE.Material).polygonOffsetFactor = (this.pool.material as THREE.Material).polygonOffsetUnits = -6;
    for (const o of [this.halo, this.pool]) { o.frustumCulled = false; o.renderOrder = 5; for (let i = 0; i < count; i++) { o.setMatrixAt(i, this.m.makeScale(0, 0, 0)); o.setColorAt(i, this.c.set(color)); } } this.pool.renderOrder = 3; this.base = new THREE.Color(color); this.group.add(this.pool, this.halo);
  }
  private base: THREE.Color;
  /** `size` : halo (m) ; `spread` : tache au sol (m) ; `k` : intensité. */
  set(i: number, p: THREE.Vector3, size: number, spread: number, k = 1, eye?: THREE.Quaternion) {
    this.halo.setMatrixAt(i, this.m.compose(p, eye ?? this.q.identity(), this.s.setScalar(size))); this.halo.setColorAt(i, this.c.copy(this.base).multiplyScalar(k));
    const y = this.w.height(p.x, p.z); this.w.normal(p.x, p.z, this.n, 1.5); this.pool.setMatrixAt(i, this.m.compose(A.set(p.x, y + 0.14, p.z), this.q.setFromUnitVectors(UP, this.n), this.s.setScalar(spread))); this.pool.setColorAt(i, this.c.copy(this.base).multiplyScalar(k * 0.34));
  }
  hide(i: number) { this.m.makeScale(0, 0, 0); this.halo.setMatrixAt(i, this.m); this.pool.setMatrixAt(i, this.m); }
  flush() { for (const o of [this.halo, this.pool]) { o.instanceMatrix.needsUpdate = true; if (o.instanceColor) o.instanceColor.needsUpdate = true; } }
}

/** Tache de lumière étalée devant un engin, qui épouse le relief. */
export class Beam {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; private base: Float32Array;
  constructor(private w: Terrain, wide: number, long: number, color: number) {
    const g = new THREE.PlaneGeometry(wide, long, 10, 16).rotateX(-Math.PI / 2); this.base = (g.attributes.position.array as Float32Array).slice();
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: glow(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 })); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  set(x: number, z: number, h: number) { const p = this.mesh.geometry.attributes.position as THREE.BufferAttribute, s = Math.sin(h), c = Math.cos(h); for (let i = 0; i < p.count; i++) { const l = this.base[i * 3], f = this.base[i * 3 + 2], X_ = x + s * f + c * l, Z_ = z + c * f - s * l; p.setXYZ(i, X_, this.w.crust(X_, Z_, 0) + 0.16, Z_); } p.needsUpdate = true; }
}

/** Cordes, sangles et câbles tendus entre deux points. */
export class Ropes {
  readonly mesh: THREE.InstancedMesh; private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private d = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Vector3();
  constructor(count: number, private r: number, color: number) { this.mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 6), new THREE.MeshStandardMaterial({ color, roughness: 0.75 }), count); this.mesh.frustumCulled = false; for (let i = 0; i < count; i++) this.hide(i); }
  set(i: number, a: THREE.Vector3, b: THREE.Vector3) { this.d.subVectors(b, a); const l = this.d.length() || 0.001; this.q.setFromUnitVectors(UP, this.d.divideScalar(l)); this.mesh.setMatrixAt(i, this.m.compose(this.c.addVectors(a, b).multiplyScalar(0.5), this.q, this.s.set(this.r, l, this.r))); this.mesh.instanceMatrix.needsUpdate = true; }
  hide(i: number) { this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0)); this.mesh.instanceMatrix.needsUpdate = true; }
}
export { X, Z };
export const nf = (v: number, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
export const clockOf = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
