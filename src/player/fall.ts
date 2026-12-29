import * as THREE from 'three';
import type { HeightField } from '../world/data';
import type { Avatar, Stance } from './avatar';
import type { Skier } from './skier';

const { clamp, lerp, smoothstep: ss } = THREE.MathUtils;
const UP = THREE.Object3D.DEFAULT_UP, G = 9.81, H = 1 / 240;
const HIP = 0.98, REACH = 0.93, ARM = 0.56;
const HURRY = 2.1;                           // pressé, on se relève plus vite
const LIE = 0.22, RISE = 1.15;                // au sol, puis le temps de se relever (s)
// bassin, épaules, tête (repère du bassin), puis mains et pieds ; droite avant gauche
const TRUNK: [number, number, number][] = [[-0.13, 0, 0], [0.13, 0, 0], [-0.2, 0.46, 0], [0.2, 0.46, 0], [0, 0.7, 0.1]];
const RADIUS = [0.17, 0.17, 0.17, 0.17, 0.16, 0.06, 0.06, 0.1, 0.1], WEIGHT = [0.7, 0.7, 0.8, 0.8, 1.3, 2.2, 2.2, 1.6, 1.6];
const HAND = 5, FOOT = 7;

interface Dot { p: THREE.Vector3; v: THREE.Vector3; o: THREE.Vector3; w: number; r: number; push: number; }
/** Un choc contre la neige : `force` 0..1. */
export interface Hit { at: THREE.Vector3; force: number; }
/** Pieds pris dans le snowboard : arrière puis avant. */
const BOUND = [-(Math.PI / 2 + 0.1), -(Math.PI / 2 - 0.3)], APART = 0.52;
interface Ski { p: THREE.Vector3; v: THREE.Vector3; q: THREE.Quaternion; spin: THREE.Vector3; free: boolean; rest: THREE.Matrix4; }

export interface FallEnv { hf: HeightField; height(x: number, z: number): number; obstacle(p: THREE.Vector3, r: number): THREE.Vector3 | null; powder(x: number, z: number): number; }

/**
 * Chute : le corps est simulé (neuf points articulés qui heurtent la neige, roulent et glissent),
 * les skis déchaussent, puis le skieur se relève.
 */
export class Fall {
  phase: 'none' | 'tumble' | 'lie' | 'rise' = 'none';
  readonly hits: Hit[] = [];
  /** Skis qui viennent de déchausser, ou de se remettre. */
  released = false; clicked = false;
  readonly center = new THREE.Vector3();
  /** Sens de la chute, pour la caméra. */
  readonly way = new THREE.Vector3();
  force = 0; t = 0; slide = 0;
  private k = 1;               // échelle du corps
  private dots: Dot[] = RADIUS.map((r, i) => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), o: new THREE.Vector3(), w: WEIGHT[i], r, push: 0 }));
  private links: [number, number, number][] = [];
  private skis: Ski[] = [0, 1].map(() => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), q: new THREE.Quaternion(), spin: new THREE.Vector3(), free: false, rest: new THREE.Matrix4() }));
  private calm = 0; private rest = 0; private left = 0; private quiet = 0;
  private x = new THREE.Vector3(); private y = new THREE.Vector3(); private z = new THREE.Vector3();
  private up0 = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private n = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);
  private q = new THREE.Quaternion(); private inv = new THREE.Quaternion(); private m = new THREE.Matrix4();
  private stance: Stance = { hip: new THREE.Vector3(0, HIP, 0), fwd: 0.1, twist: 0, side: 0, feet: [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() })) };
  private from: { pos: THREE.Vector3; rot: THREE.Quaternion; bones: THREE.Quaternion[]; places: THREE.Vector3[] } | null = null;

  constructor(private env: FallEnv, private avatar: Avatar, private pieces: THREE.Object3D[], private gear: THREE.Object3D) {
    const at = TRUNK.map(p => new THREE.Vector3(...p));
    for (let i = 0; i < at.length; i++) for (let j = 0; j < i; j++) this.links.push([i, j, at[i].distanceTo(at[j])]);
  }

  /** Le snowboard reste aux pieds ; les autres engins s'échappent. */
  private get bound() { return this.avatar.mount?.ride.id === 'snowboard'; }
  private board = new THREE.Matrix4(); private boardQ = new THREE.Quaternion();

  private hurry = false;
  /** Le plus gros est passé : le joueur peut abréger. */
  get ready() { return this.active && !this.hurry && (this.phase !== 'tumble' || (this.t > 0.6 && this.pace < 6)); }
  private pace = 0;
  get active() { return this.phase !== 'none'; }
  /** Le corps n'obéit plus au skieur. */
  get limp() { return this.phase === 'tumble' || this.phase === 'lie'; }

  /** Part de l'attitude affichée : la chute prolonge le geste en cours. */
  start(sk: Skier) {
    const { avatar, dots } = this, v = sk.vel, speed = v.length();
    avatar.root.updateMatrixWorld(true); const k = this.k = avatar.tall;
    RADIUS.forEach((r, i) => { dots[i].r = r * k; });
    this.q.copy(avatar.root.quaternion);
    const hip = this.center.copy(avatar.seat(this.a)); hip.addScaledVector(this.b.copy(UP).applyQuaternion(this.q), 0.2 * k);
    TRUNK.forEach((p, i) => dots[i].p.set(...p).multiplyScalar(k).applyQuaternion(this.q).add(hip));
    for (const i of [0, 1]) { dots[HAND + i].p.setFromMatrixPosition(avatar.grip(i)); dots[FOOT + i].p.setFromMatrixPosition(avatar.boot(i)); }
    this.way.copy(v).setY(0); if (this.way.lengthSq() < 0.5) sk.forward(this.way); this.way.normalize();
    // les pieds restent pris dans la neige, le buste part en avant
    const axis = this.y.crossVectors(UP, this.way), turn = clamp(1.6 + speed * 0.27, 2, 7.5), side = (Math.random() - 0.5) * 2;
    const spin = this.z.copy(axis).multiplyScalar(turn).addScaledVector(UP, side * turn * 0.45).addScaledVector(this.way, (Math.random() - 0.5) * turn * 0.7);
    for (const d of dots) {
      d.v.crossVectors(spin, this.a.copy(d.p).sub(hip)).add(v); d.push = 0;
      d.v.y += Math.min(1.1, 0.4 + speed * 0.035);
    }
    this.phase = 'tumble'; this.hurry = false; this.t = this.calm = this.rest = this.slide = 0; this.quiet = 0.12; this.released = this.clicked = false; this.from = null;
    this.force = clamp(speed / 20, 0.15, 1);
    this.hits.length = 0; this.hits.push({ at: hip.clone().setY(this.env.height(hip.x, hip.z)), force: this.force });
    // au-delà d'une petite vitesse les fixations lâchent
    this.gear.visible = true; avatar.equipped = false; avatar.poled = true;
    this.pieces.forEach((g, i) => { g.visible = i < 2; });
    this.skis.forEach((s, i) => {
      s.free = !this.bound && (speed > 5 || !!avatar.mount);
      avatar.deck(i).decompose(s.p, s.q, this.a);
      s.v.copy(v).multiplyScalar(0.55 + Math.random() * 0.3).addScaledVector(axis, (i ? 1 : -1) * (0.8 + Math.random() * 1.8)); s.v.y += 1.6 + speed * 0.13 * (0.6 + Math.random());
      s.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(6 + speed * 0.5).addScaledVector(axis, turn * 0.8);
    });
    this.released = speed > 5 && !this.bound;
    sk.fallen = 9;
  }

  stop() {
    if (!this.active) return;
    this.phase = 'none'; this.from = null; this.hits.length = 0; this.slide = 0;
    this.gear.visible = false; this.pieces.forEach(g => { g.visible = true; }); this.avatar.equipped = true;
  }

  /** Avance la chute ; le skieur suit le corps. */
  update(dt: number, sk: Skier, stand: (x: number, z: number) => number, hurry = false) {
    this.hurry ||= hurry && this.ready;
    this.hits.length = 0; this.released = this.clicked = false; this.t += dt;
    if (this.phase === 'rise') {
      const before = this.left; this.left -= dt * (this.hurry ? HURRY : 1); sk.fallen = Math.max(0.001, this.left); sk.vel.set(0, 0, 0); sk.speed = 0;
      if (before > RISE * 0.36 && this.left <= RISE * 0.36) this.clicked = true;
      if (this.left <= 0) { sk.fallen = 0; this.stop(); }
      return;
    }
    this.rest += dt;
    for (; this.rest >= H; this.rest -= H) this.step();
    const { dots } = this, vel = this.a.set(0, 0, 0); this.center.set(0, 0, 0);
    for (let i = 0; i < 4; i++) { this.center.addScaledVector(dots[i].p, 0.25); vel.addScaledVector(dots[i].v, 0.25); }
    const speed = this.pace = vel.length(), g = this.env.hf.height(this.center.x, this.center.z);
    sk.pos.set(this.center.x, g, this.center.z); sk.vel.copy(vel); sk.speed = speed; sk.clearance = this.center.y - g; sk.airborne = false;
    this.env.hf.normal(this.center.x, this.center.z, sk.normal);
    this.slide += ((sk.clearance < 0.55 ? Math.min(1, speed / 11) : 0) - this.slide) * Math.min(1, dt * 14);
    this.calm = speed < 0.9 ? this.calm + dt : 0;
    if (this.hurry ? speed > 3.2 : this.calm < LIE && this.t < 6) return;
    // debout sur place, skis en travers de la pente
    this.phase = 'rise'; this.left = RISE; sk.fallen = RISE; sk.vel.set(0, 0, 0); sk.speed = 0; sk.clearance = 0; this.slide = 0;
    sk.heading = stand(sk.pos.x, sk.pos.z); sk.edge = sk.skid = sk.carveLoad = 0;
    const { avatar } = this;
    this.from = { pos: avatar.root.position.clone(), rot: avatar.root.quaternion.clone(), bones: avatar.joints.map(j => j.quaternion.clone()), places: avatar.moving.map(j => j.position.clone()) };
    this.skis.forEach((s, i) => { s.rest.copy(this.pieces[i].matrix); });
  }

  private step() {
    const { dots, env, links } = this, late = Math.max(0, this.t - 1.25), powder = env.powder(this.center.x, this.center.z);
    // le corps s'enfonce un peu dans la neige, davantage hors-piste
    const sink = lerp(0.03, 0.1, powder), up = env.hf.normal(this.center.x, this.center.z, this.up0), before = this.rising(up);
    this.quiet -= H;
    for (const d of dots) { d.o.copy(d.p); d.v.y -= G * H; d.p.addScaledVector(d.v, H); d.push = 0; }
    for (let k = 0; k < 6; k++) {
      for (const [i, j, l] of links) this.tie(i, j, l, l);
      this.frame();
      for (const s of [0, 1]) {
        this.tie(2 + s, HAND + s, 0.2, ARM); this.tie(s, FOOT + s, 0.42, REACH); this.tie(4, HAND + s, 0.24, 9);
        this.limb(FOOT + s, (s ? 1 : -1) * 0.17, -0.74, 0.16, -0.34, 0.32, 0.004);
        this.limb(HAND + s, (s ? 1 : -1) * 0.46, 0.3, 0.26, -0.42, 0.95, 0.0025);
      }
      this.tie(FOOT, FOOT + 1, this.bound ? APART : 0.2, this.bound ? APART : 1.25); this.tie(HAND, HAND + 1, 0.16, 9);
      for (const d of dots) {
        const deep = env.height(d.p.x, d.p.z) + d.r - sink - d.p.y;
        if (deep > 0) { d.p.y += deep; d.push += deep; }
      }
    }
    let worst = 0, where: Dot | null = null, touching = false;
    dots.forEach((d, i) => {
      const vn0 = d.push > 0 ? d.v.dot(env.hf.normal(d.p.x, d.p.z, this.n)) : 0;
      d.v.copy(d.p).sub(d.o).divideScalar(H);
      if (d.push > 0) {
        // la neige absorbe presque tout le choc et retient ce qui frotte
        touching = true;
        const vn = d.v.dot(this.n), hard = Math.max(0, -vn0), back = hard > 1.8 ? hard * lerp(0.12, 0.03, powder) : 0;
        d.v.addScaledVector(this.n, back - vn);
        const tangent = this.a.copy(d.v).addScaledVector(this.n, -d.v.dot(this.n)), vt = tangent.length();
        const mu = (i >= FOOT ? 0.46 : i >= HAND ? 0.36 : 0.36) + 0.25 * powder + late * 0.35;
        if (vt > 0.001) d.v.addScaledVector(tangent, -Math.min(1, mu * (hard + back + G * H) / vt));
        if (i < HAND && hard > worst) { worst = hard; where = d; }
      }
      if (late > 0) d.v.multiplyScalar(1 - Math.min(0.5, late * 1.3) * H * 4);
      if (d.v.lengthSq() > 45 ** 2) d.v.setLength(45);
    });
    // un pied ou une main qui accroche fait rouler le corps, sans le catapulter
    const most = touching ? Math.max(before, lerp(0.7, 0.3, powder) + Math.min(0.9, worst * 0.09)) : before, extra = this.rising(up) - most;
    if (extra > 0) for (const d of dots) d.v.addScaledVector(up, -extra);
    if (worst > 1.7 && this.quiet <= 0 && where) { this.quiet = 0.13; this.hits.push({ at: (where as Dot).p.clone(), force: clamp((worst - 1) / 7, 0.08, 1) }); }
    // arbre, rocher, mur
    const c = this.a.set(0, 0, 0); for (let i = 0; i < 4; i++) c.addScaledVector(dots[i].p, 0.25);
    const old = this.b.copy(c), wall = env.obstacle(c, 0.4);
    if (wall) {
      const shift = c.sub(old), vn = dots[0].v.dot(wall);
      for (const d of dots) { d.p.x += shift.x; d.p.z += shift.z; const u = d.v.dot(wall); if (u < 0) d.v.addScaledVector(wall, -1.3 * u); }
      if (vn < -2) this.hits.push({ at: old.clone(), force: clamp(-vn / 9, 0.2, 1) });
    }
    this.skis.forEach((s, i) => { if (s.free) this.skid(s, powder, late, i); });
  }

  /** Vitesse d'ensemble du corps, membres compris, dans la direction `n`. */
  private rising(n: THREE.Vector3) {
    let v = 0, mass = 0; for (const d of this.dots) { v += d.v.dot(n) / d.w; mass += 1 / d.w; }
    return v / mass;
  }

  /** Repère du bassin : x à gauche, y vers la tête, z devant. */
  private frame() {
    const [a, b, c, d] = this.dots;
    this.x.copy(b.p).sub(a.p).add(d.p).sub(c.p);
    this.y.copy(c.p).add(d.p).sub(a.p).sub(b.p).normalize();
    this.x.addScaledVector(this.y, -this.x.dot(this.y)).normalize(); this.z.crossVectors(this.x, this.y);
  }

  private tie(i: number, j: number, min: number, max: number) {
    const a = this.dots[i], b = this.dots[j], d = this.a.copy(b.p).sub(a.p), l = d.length() || 1e-4, want = clamp(l, min * this.k, max * this.k);
    if (want === l) return;
    d.multiplyScalar((l - want) / l / (a.w + b.w)); a.p.addScaledVector(d, a.w); b.p.addScaledVector(d, -b.w);
  }

  /** Un pied ou une main ne passe pas derrière le corps ; un reste de tonus le ramène vers sa place. */
  private limb(i: number, x: number, y: number, z: number, back: number, high: number, tone: number) {
    const { k } = this; x *= k; y *= k; z *= k; back *= k; high *= k;
    const d = this.dots[i].p, o = this.a.copy(this.dots[0].p).add(this.dots[1].p).multiplyScalar(0.5), r = this.b.copy(d).sub(o);
    const lx = r.dot(this.x), ly = r.dot(this.y), lz = r.dot(this.z);
    d.addScaledVector(this.x, (x - lx) * tone).addScaledVector(this.y, (y - ly) * tone + Math.min(0, high - ly) * 0.5).addScaledVector(this.z, (z - lz) * tone + Math.max(0, back - lz) * 0.5);
  }

  /** Ski lâché : il tourne en l'air, rebondit, puis se couche et glisse. */
  private skid(s: Ski, powder: number, late: number, i: number) {
    s.v.y -= G * H; s.p.addScaledVector(s.v, H);
    const w = s.spin.length(); if (w > 0.01) s.q.premultiply(this.q.setFromAxisAngle(this.a.copy(s.spin).divideScalar(w), w * H)).normalize();
    const { env } = this, g = env.height(s.p.x, s.p.z), long = this.a.set(0, 0, 1).applyQuaternion(s.q);
    let deep = g + 0.03 - s.p.y;
    for (const e of [-0.75, 0.85]) { const x = s.p.x + long.x * e, z = s.p.z + long.z * e; deep = Math.max(deep, env.height(x, z) + 0.03 - s.p.y - long.y * e); }
    if (deep <= 0) return;
    s.p.y += Math.min(deep, 0.05);
    const n = env.hf.normal(s.p.x, s.p.z, this.n), vn = s.v.dot(n);
    if (vn < 0) s.v.addScaledVector(n, -vn * (vn < -1.5 ? 1.35 : 1));
    // le frein de ski s'ouvre : il ne part pas jusqu'en bas
    const vt = s.v.length(); if (vt > 0) s.v.multiplyScalar(Math.max(0, 1 - (0.75 + 0.3 * powder + late * 0.5) * G * H / vt));
    s.spin.multiplyScalar(1 - 7 * H);
    const flat = this.b.copy(long).addScaledVector(n, -long.dot(n)).normalize(), left = this.y.crossVectors(n, flat);
    this.q.setFromRotationMatrix(this.m.makeBasis(left, n, flat));
    // un snowscoot finit couché sur le côté
    if (this.avatar.mount?.ride.id === 'snowscoot') { this.q.multiply(this.inv.setFromAxisAngle(this.b.set(0, 0, 1), 1.15)); s.p.y += deep > 0 && s.p.y < g + 0.12 ? 0.004 : 0; }
    s.q.slerp(this.q, Math.min(1, (5 + i) * H));
  }

  /** Corps et skis pendant la chute. */
  pose() {
    const { avatar, dots, stance } = this, root = avatar.root;
    this.frame();
    root.quaternion.setFromRotationMatrix(this.m.makeBasis(this.x, this.y, this.z)); this.inv.copy(root.quaternion).invert();
    const hip = this.a.copy(dots[0].p).add(dots[1].p).multiplyScalar(0.5);
    root.position.copy(hip).addScaledVector(this.y, -HIP * this.k);
    if (this.bound) {
      // la planche suit la ligne des pieds, semelle à l'opposé du corps
      const long = this.b.copy(dots[FOOT + 1].p).sub(dots[FOOT].p).normalize(), leg = this.n.copy(this.y).addScaledVector(long, -this.y.dot(long)).normalize();
      this.board.makeBasis(new THREE.Vector3().crossVectors(leg, long), leg, long); this.boardQ.setFromRotationMatrix(this.board);
      this.board.setPosition(this.b.copy(dots[FOOT].p).add(dots[FOOT + 1].p).multiplyScalar(0.5).add(this.n.set(-0.055, 0, 0).applyQuaternion(this.boardQ)));
    }
    for (const i of [0, 1]) {
      const f = stance.feet[i]; if (this.bound) { f.p.copy(dots[FOOT + i].p).sub(root.position).applyQuaternion(this.inv); f.q.copy(this.inv).multiply(this.boardQ).multiply(this.q.setFromAxisAngle(this.b.set(0, 1, 0), BOUND[i])); continue; }
      f.p.copy(dots[FOOT + i].p).sub(root.position).applyQuaternion(this.inv);
      const leg = this.b.set(i ? 0.11 : -0.11, HIP, 0).multiplyScalar(this.k).sub(f.p).normalize(), out = this.n.set(1, 0, 0).addScaledVector(leg, -leg.x).normalize();
      f.q.setFromRotationMatrix(this.m.makeBasis(out, leg, this.z.crossVectors(out, leg)));
      f.q.multiply(this.q.setFromAxisAngle(this.b.set(1, 0, 0), -0.25));
    }
    const wild = Math.sin(this.t * 9) * Math.min(1, dots[4].v.length() / 12);
    stance.fwd = 0.16 + 0.1 * wild; stance.twist = 0.12 * Math.sin(this.t * 6.3) * Math.abs(wild);
    avatar.stance(stance);
    root.updateMatrixWorld(true);
    for (const i of [0, 1]) avatar.reach(i, dots[HAND + i].p, 1);
    root.updateMatrixWorld(true);
    this.skis.forEach((s, i) => { if (s.free) this.pieces[i].matrix.compose(s.p, s.q, this.one); else this.pieces[i].matrix.copy(this.bound ? this.board : avatar.deck(i)); });
    this.gear.updateMatrixWorld(true);
  }

  /** 0 au sol .. 1 debout. */
  get up() { return this.phase === 'rise' ? 1 - this.left / RISE : 0; }

  /** Fond l'attitude au sol dans celle du skieur debout, déjà posée. */
  blend() {
    const f = this.from; if (!f || this.phase !== 'rise') return;
    const { avatar } = this, root = avatar.root, k = ss(this.up, 0, 0.78), first = ss(this.up, 0, 0.5);
    root.quaternion.copy(this.q.copy(f.rot).slerp(root.quaternion, k));
    // le corps se rassemble avant de se dresser
    root.position.lerpVectors(f.pos, root.position, first);
    avatar.joints.forEach((j, i) => j.quaternion.copy(this.q.copy(f.bones[i]).slerp(j.quaternion, first)));
    avatar.moving.forEach((j, i) => j.position.lerpVectors(f.places[i], j.position, first));
    root.updateMatrixWorld(true);
    const s = ss(this.up, 0.2, 0.64), pos = this.a, rot = this.q, to = this.b, turn = this.inv;
    this.skis.forEach((ski, i) => {
      ski.rest.decompose(pos, rot, this.one); avatar.deck(i).decompose(to, turn, this.one); this.one.set(1, 1, 1);
      pos.lerp(to, s); pos.y += Math.sin(Math.PI * s) * 0.35;
      this.pieces[i].matrix.compose(pos, rot.slerp(turn, s), this.one);
    });
    this.gear.updateMatrixWorld(true);
  }
}
