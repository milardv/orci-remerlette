import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Input } from '../../input';
import type { Avatar } from '../avatar';
import { clockOf, G, gear, lay, nf, Outing, Ropes, type Terrain } from './outing';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
/** Boucle du plateau de Rocherousse, choisie pour ses pentes douces. */
const LOOP = [1450, -1898, 1500, -1862, 1550, -1876, 1564, -1935, 1542, -1996, 1523, -2030, 1534, -2050, 1556, -2078, 1550, -2107, 1514, -2114, 1481, -2105, 1470, -2126, 1450, -2200, 1386, -2288, 1294, -2319, 1230, -2269, 1228, -2177, 1266, -2099, 1302, -2050, 1323, -2016, 1346, -1990, 1377, -1977, 1403, -1970, 1422, -1945];
const STEP = 1, FIRST = 3.6, PAIR = 1.85, TROT = 5.2, GALLOP = 11.9, TIP = 0.72;
/** Robes : gris loup, noir, roux, gris clair. */
const COATS: [number, number, number][] = [[0.1, 0.105, 0.115], [0.018, 0.018, 0.021], [0.27, 0.105, 0.042], [0.36, 0.34, 0.31]];
type Gait = 'Galop' | 'Trot' | 'Arret';
interface Dog { root: THREE.Object3D; mixer: THREE.AnimationMixer; clips: Map<string, THREE.AnimationAction>; gait: Gait | ''; ahead: number; side: number; bob: number; }

/** Attelage de huit huskies, conduit debout sur les patins. */
export class Dogs extends Outing {
  readonly id = 'dogs'; readonly gate; private xs: number[] = []; private zs: number[] = []; private length = 0; private dogs: Dog[] = []; private sleigh!: THREE.Object3D; private ropes!: Ropes; private stakes!: THREE.Group;
  private s = 0; private u = 0; private tip = 0; private tipV = 0; private breath = 1; private phase: 'wait' | 'run' | 'over' | 'done' = 'wait'; private top = 0; private spills = 0; private down = 0; private clock = 0; private woof = 0; private kick = 0; private mark = 0; private laid = 0; private effort = 0; private low = 1;
  private n = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private at = { x: 0, z: 0, h: 0 };
  constructor(w: Terrain) {
    super(w); const pts = Array.from({ length: LOOP.length / 2 }, (_, i) => new THREE.Vector3(LOOP[i * 2], 0, LOOP[i * 2 + 1])), curve = new THREE.CatmullRomCurve3(pts, true, 'centripetal'), n = Math.round(curve.getLength() / STEP);
    for (const p of curve.getSpacedPoints(n).slice(0, n)) {
      // un arbre ou un rocher sur le tracé : on passe à côté
      let { x, z } = p; look: for (let r = 0; r < 12; r += 1.5) for (let a = 0; a < 6.28; a += r ? 0.5 : 9) { const X = p.x + Math.sin(a) * r, Z = p.z + Math.cos(a) * r; if (w.clear(X, Z, 1.7)) { x = X; z = Z; break look; } } this.xs.push(x); this.zs.push(z);
    }
    for (let k = 0; k < 12; k++) for (const l of [this.xs, this.zs]) { const o = l.slice(), m = o.length; for (let i = 0; i < m; i++) l[i] = (o[(i + m - 1) % m] + 2 * o[i] + o[(i + 1) % m]) / 4; }
    this.length = n * STEP; const p = this.point(4); this.gate = { x: p.x, z: p.z, h: p.h };
  }
  /** Point de la boucle, `u` mètres à gauche. */
  private point(s: number, u = 0, out = { x: 0, z: 0, h: 0 }) {
    const n = this.xs.length, f = (((s / STEP) % n) + n) % n, i = Math.floor(f), t = f - i, j = (i + 1) % n, a = (i + n - 2) % n, b = (i + 3) % n; out.h = Math.atan2(this.xs[b] - this.xs[a], this.zs[b] - this.zs[a]);
    out.x = lerp(this.xs[i], this.xs[j], t) + Math.cos(out.h) * u; out.z = lerp(this.zs[i], this.zs[j], t) - Math.sin(out.h) * u; return out;
  }
  /** Tasse la trace devant l'attelage, au fil de l'avancée. */
  private trail() { const p = { x: 0, z: 0, h: 0 }; for (; this.laid < Math.min(this.length + 20, this.s + 38); this.laid += 1.7) { this.point(this.laid, 0, p); this.w.stamp(p.x, p.z, Math.sin(p.h), Math.cos(p.h), 1.3, 0.8, 0.93, -1); } }
  /** Neige tassée de la trace. */
  private floor(x: number, z: number) { return this.w.crust(x, z, 0.93); }
  private bend(s: number) { const a = this.point(s - 2).h, b = this.point(s + 2).h; return Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 4; }

  protected async build() {
    const [k, husky] = await Promise.all([gear(), new GLTFLoader().loadAsync('data/husky.glb')]), body = husky.scene.getObjectByName('Corps') as THREE.SkinnedMesh, plain = body.geometry.attributes.color, fur = (body.material as THREE.MeshStandardMaterial).clone(); fur.vertexColors = true; fur.transparent = false; fur.alphaTest = 0; fur.depthWrite = true; fur.opacity = 1; fur.roughness = 0.95;
    // un seul maillage par chien ; l'alpha dit où la robe est foncée, on y change la teinte d'un chien à l'autre
    const parts: THREE.SkinnedMesh[] = []; husky.scene.traverse(o => { if ((o as THREE.SkinnedMesh).isSkinnedMesh) parts.push(o as THREE.SkinnedMesh); }); for (const m of parts) if (m !== body) m.removeFromParent();
    const coats = COATS.map(t => mergeGeometries(parts.map(m => {
      const from = m.geometry, g = new THREE.BufferGeometry(), n = from.attributes.position.count, c = new Float32Array(n * 3), own = (m.material as THREE.MeshStandardMaterial).color; g.setIndex(from.index); for (const k of ['position', 'normal', 'skinIndex', 'skinWeight']) g.setAttribute(k, from.attributes[k]);
      for (let i = 0; i < n; i++) { if (m !== body) { c.set([own.r, own.g, own.b], i * 3); continue; } const dark = plain.itemSize > 3 ? plain.getW(i) : 0; [plain.getX(i), plain.getY(i), plain.getZ(i)].forEach((v, j) => { c[i * 3 + j] = lerp(v, t[j], dark); }); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
    })));
    this.sleigh = k.Traineau.clone(true); this.group.add(this.sleigh); this.ropes = new Ropes(4 + 8, 0.011, 0xc8322a); this.group.add(this.ropes.mesh);
    const count = 8; for (let i = 0; i < count; i++) {
      const root = clone(husky.scene), size = 1.12 + 0.05 * Math.sin(i * 2.4); root.scale.setScalar(size); root.traverse(o => { const m = o as THREE.SkinnedMesh; if (!m.isMesh) return; m.frustumCulled = false; m.castShadow = o.name === 'Corps'; m.receiveShadow = true; if (o.name === 'Corps') { m.geometry = coats[[0, 1, 0, 3, 2, 0, 1, 0][i]]; m.material = fur; } });
      const mixer = new THREE.AnimationMixer(root), clips = new Map(husky.animations.map(c => [c.name, mixer.clipAction(c)])); this.group.add(root); this.dogs.push({ root, mixer, clips, gait: '', ahead: FIRST + (3 - (i >> 1)) * PAIR, side: i % 2 ? 0.43 : -0.43, bob: i * 1.7 });
    }
    // jalons le long de la trace
    this.stakes = new THREE.Group(); const at = { x: 0, z: 0, h: 0 }; for (let s = 0; s < this.length; s += 46) for (const side of [-2.6, 2.6]) { this.point(s, side, at); if (!this.w.clear(at.x, at.z, 0.5)) continue; const o = k.Jalon.clone(true); o.position.set(at.x, this.w.height(at.x, at.z) - 0.35, at.z); o.rotation.y = at.h + Math.PI; o.traverse(m => { m.castShadow = false; }); this.stakes.add(o); } this.group.add(this.stakes);
  }
  protected begin(rider: Avatar) {
    this.s = 4; this.u = this.tip = this.tipV = this.top = this.spills = this.down = this.clock = this.mark = this.effort = 0; this.breath = this.low = 1; this.phase = 'wait'; this.woof = 0.5;
    this.trail();
    this.move(0, rider, 0);
  }

  update(dt: number, inp: Input, rider: Avatar) {
    this.t += dt; const { w } = this, on = this.phase === 'run', left = this.length - 12 - this.s, push = on && (inp.push || inp.tuck), brake = inp.brake; let v = this.speed;
    this.point(this.s, 0, this.at); const h = this.at.h, sx = Math.sin(h), cz = Math.cos(h), grade = (w.height(this.at.x + sx * 3, this.at.z + cz * 3) - w.height(this.at.x - sx, this.at.z - cz)) / 4;
    if (this.phase === 'wait') { this.ask = { title: 'Lâcher le frein', key: 'lift' }; if (this.t > 0.4 && (inp.hit('lift') || inp.hit('jump') || inp.push)) { this.phase = 'run'; this.ask = null; w.play('bark', 0.9); w.play('bark', 0.7, 1.12, 0.3, 0.35); } }
    else if (this.phase === 'run') {
      this.clock += dt; const eager = push && this.breath > 0.04 ? 1 : 0; this.effort = damp(this.effort, eager, 2, dt); this.breath = clamp(this.breath + (v < 6.6 ? 0.05 : this.effort > 0.5 ? -0.03 - 0.12 * Math.max(0, grade) : 0.018) * dt, 0, 1); this.low = Math.min(this.low, this.breath);
      const want = lerp(TROT, GALLOP, this.effort) * (0.75 + 0.25 * smoothstep(this.breath, 0, 0.3)), pull = clamp((want - v) * 1.5, 0, 3.4);
      // en montée, un pied au sol aide les chiens
      const help = push && v < 7 && grade > 0.02 ? 0.7 : 0; v = Math.max(0, v + (pull + help - G * grade * 0.75 - 0.22 - 0.0045 * v * v - (v > want ? 0.35 * (v - want) : 0) - (brake ? 4.6 : 0)) * dt); this.top = Math.max(this.top, v); this.s += v * dt;
      // le traîneau verse vers l'extérieur du virage si l'on ne se penche pas
      const bend = this.bend(this.s); this.tipV += (bend * v * v * 0.62 - this.tip * 6.5 - this.tipV * 2.2 + inp.steer * -3.1 * Math.min(1, v / 4) * -1 + Math.sin(this.t * 1.3) * 0.12 * v * 0.2) * dt; this.tip += this.tipV * dt; this.u = damp(this.u, clamp(-bend * v * 1.1 - inp.steer * 0.25, -1, 1), 2, dt);
      if (Math.abs(this.tip) > TIP) { this.phase = 'over'; this.down = 2.8; this.spills++; w.shake(0.9); w.play('slam', 0.7); w.puff(this.pos, 40); w.toast('Versé !', 'Penche-toi vers l\'intérieur du virage'); w.play('bark', 0.6, 1.05, 0, 0.6); }
      if ((this.woof -= dt) <= 0) { this.woof = 7 + Math.random() * 9; w.play('bark', 0.45, 0.95 + Math.random() * 0.15, (Math.random() - 0.5) * 0.6); }
      if (left < 0) { this.phase = 'done'; }
    } else if (this.phase === 'over') { v = Math.max(0, v - 9 * dt); this.s += v * dt; this.tip = damp(this.tip, Math.sign(this.tip) * 1.35, 7, dt); if ((this.down -= dt) <= 0) { this.phase = 'run'; this.tip = this.tipV = 0; v = 0; } }
    else { v = Math.max(0, v - 4 * dt); this.s += v * dt; this.tip = damp(this.tip, 0, 4, dt); if (v === 0 && !this.result) { const kmh = this.top * 3.6; w.play('cheer', 0.6); w.play('bark', 0.8); this.result = { title: clockOf(this.clock), note: `${nf(this.length)} m sur le plateau, ${nf(kmh)} km/h en pointe`, mark: this.clock, less: true, shown: clockOf(this.clock), stars: [{ on: kmh >= 40, label: '40 km/h' }, { on: !this.spills, label: 'Jamais versé' }, { on: this.low > 0.25, label: 'Chiens en forme' }] }; } }
    this.trail(); this.speed = v; this.move(dt, rider, push && v < 7 ? 1 : 0); this.noise.dogs = smoothstep(v, 0.3, 11); this.noise.glide = Math.min(0.5, v / 22); this.noise.scrape = brake && v > 1 ? 0.6 : 0;
    this.mark += v * dt; if (this.mark > 0.5) { this.mark = 0; for (const k of [-0.27, 0.27]) w.stamp(this.pos.x + cz * k, this.pos.z - sx * k, sx, cz, 0.5, 0.04, 1, 0.2); if (v > 6) for (const d of this.dogs) if (Math.random() < 0.35) w.spray(this.a.copy(d.root.position).setY(d.root.position.y + 0.05), this.b.set(this.vel.x * 0.3, 0.9 + Math.random(), this.vel.z * 0.3)); }
    const f = this.frame; f.at.copy(this.pos); f.yaw = this.heading + 0.24; f.dist = 7.4; f.tilt = 0.4 - Math.atan(grade) * 0.6; f.up = 1.35; f.ahead = 6; f.fov = 10 * Math.min(1, v / 12);
    this.status = this.phase === 'done' ? null : { title: this.phase === 'wait' ? 'Huit chiens impatients' : this.phase === 'over' ? 'Traîneau versé' : v > 7.4 ? 'Au galop' : v > 1 ? 'Au trot' : 'Au pas', sub: this.phase === 'wait' ? 'Une boucle de 1,3 km' : Math.abs(this.tip) > 0.42 ? 'Penche-toi à l\'intérieur !' : this.breath < 0.2 ? 'Laisse-les souffler au trot' : `Encore ${nf(Math.max(0, left))} m`, gauge: 'Souffle', k: this.breath, low: this.breath < 0.25 };
  }

  /** Place le traîneau, la meute et le meneur. */
  private move(dt: number, rider: Avatar, kick: number) {
    const { w, at, n } = this, v = this.speed; this.point(this.s, this.u, at); this.heading = at.h; this.pos.set(at.x, this.floor(at.x, at.z), at.z); w.normal(at.x, at.z, n, 1.3); this.vel.set(Math.sin(at.h) * v, 0, Math.cos(at.h) * v);
    this.sleigh.position.copy(this.pos); lay(this.sleigh.quaternion, n, at.h, this.tip); this.sleigh.updateMatrixWorld(true);
    const nose = this.a.set(0, 0.37, 2.38).applyMatrix4(this.sleigh.matrixWorld).clone(), gait: Gait = v > 7 ? 'Galop' : v > 0.4 ? 'Trot' : 'Arret'; let from = nose;
    for (let i = this.dogs.length - 1; i >= 0; i--) {
      const d = this.dogs[i], ease = this.u * Math.max(0, 1 - d.ahead / 9); this.point(this.s + d.ahead + 0.12 * Math.sin(this.t * 0.9 + d.bob), ease + d.side + 0.07 * Math.sin(this.t * 1.1 + d.bob), at); d.root.position.set(at.x, this.floor(at.x, at.z), at.z); lay(d.root.quaternion, w.normal(at.x, at.z, n, 1), at.h + 0.05 * Math.sin(this.t * 1.7 + d.bob));
      if (gait !== d.gait) { const next = d.clips.get(gait)!, old = d.gait ? d.clips.get(d.gait) : undefined; next.reset().setEffectiveWeight(1).play(); next.time = (d.bob % 1) * next.getClip().duration; if (old) next.crossFadeFrom(old, 0.3, false); d.gait = gait; }
      const c = d.clips.get(gait)!; c.timeScale = gait === 'Galop' ? clamp(v / 9.5, 0.75, 1.35) * (1 + 0.03 * Math.sin(d.bob)) : gait === 'Trot' ? clamp(v / 4, 0.4, 1.7) : 1; d.mixer.update(dt);
      // trait central, puis une ligne par chien
      if (i % 2) { this.point(this.s + d.ahead - 0.75, ease, at); const knot = this.b.set(at.x, this.floor(at.x, at.z) + 0.42, at.z).clone(); this.ropes.set(i >> 1, from, knot); from = knot; this.knots[i >> 1] = knot; }
    }
    this.dogs.forEach((d, i) => { d.root.updateMatrixWorld(true); this.ropes.set(4 + i, this.knots[i >> 1], this.c.set(0, 0.5, -0.36).applyMatrix4(d.root.matrixWorld)); });
    // debout sur les patins, mains au guidon ; un pied pousse par moments
    this.kick = kick ? this.kick + dt * 1.25 : damp(this.kick % 1, 0, 6, dt); const k = kick ? Math.sin((this.kick % 1) * Math.PI * 2) : 0, bend = 0.05 + 0.1 * smoothstep(v, 6, 12), lean = clamp(-this.tip * 0.9, -0.5, 0.5); rider.worn = { skis: false, poles: false }; rider.root.position.copy(this.sleigh.position); rider.root.quaternion.copy(this.sleigh.quaternion);
    rider.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, pace: 0, gait: 0, t: this.t }); const bob = 0.012 * Math.sin(this.t * 14) * Math.min(1, v / 8);
    rider.stance({ hip: new THREE.Vector3(lean * -0.16, 0.95 - bend + bob, -0.42), fwd: 0.22 + bend, twist: 0, side: lean, feet: [{ p: new THREE.Vector3(-0.27, 0.08 + (kick ? Math.max(0, -k) * 0.12 : 0), -0.27 - (kick ? 0.28 + 0.3 * k : 0)), q: TILT.setFromAxisAngle(SIDE, kick ? Math.max(0, k) * 0.35 : 0).clone() }, { p: new THREE.Vector3(0.27, 0.08, -0.24), q: new THREE.Quaternion() }] });
    rider.root.updateMatrixWorld(true); for (const i of [0, 1]) rider.reach(i, this.a.set(i ? 0.17 : -0.17, 1.05, -0.04).applyMatrix4(this.sleigh.matrixWorld), 1, this.b.set(i ? 0.8 : -0.8, -0.5, -0.4));
  }
  private knots: THREE.Vector3[] = [];
  eye(pos: THREE.Vector3, quat: THREE.Quaternion) { if (!this.sleigh) return false; quat.copy(this.sleigh.quaternion); pos.set(0, 1.62, -0.22).applyQuaternion(quat).add(this.sleigh.position); quat.multiply(TILT.setFromAxisAngle(SIDE, 0.2)); return true; }
}
const SIDE = new THREE.Vector3(1, 0, 0), TILT = new THREE.Quaternion();
