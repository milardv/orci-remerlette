import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeightField } from './data';
import { FALLS, VOID, type Line } from './line';
import { fade } from './tiles';

const { smoothstep, clamp, lerp, damp } = THREE.MathUtils;
const FONT = '"Barlow Condensed", sans-serif';
const PUFFS = 540, BLOCKS = 130;
/** Avalanche : départ de la plaque, dernier mètre qu'elle atteint, vitesse la plus basse et la plus haute (m, m/s). */
const BREAK = 60, STOPS = 345, SLOW = 11.4, FAST = 29;
const ROOF = [172, 214];                   // elle passe par-dessus la grotte
const HOVER = 486;                         // l'hélico attend au-dessus du vide
const FINISH = 884, FANS = [842, 902];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const wave = (x: number, y = 0) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/** Volutes qui se répètent sans raccord visible, calculées une fois. */
function billow() {
  const N = 128, d = new Uint8Array(N * N);
  const at = (x: number, y: number, cells: number) => { const u = x / N * cells, v = y / N * cells, i = Math.floor(u), j = Math.floor(v), s = smoothstep(u - i, 0, 1), t = smoothstep(v - j, 0, 1), w = (a: number, b: number) => wave(a % cells + cells * 7, b % cells); return lerp(lerp(w(i, j), w(i + 1, j), s), lerp(w(i, j + 1), w(i + 1, j + 1), s), t); };
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) d[y * N + x] = 255 * clamp(at(x, y, 16) * 0.58 + at(x, y, 37) * 0.3 + at(x, y, 64) * 0.14, 0, 1);
  const t = new THREE.DataTexture(d, N, N, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

/** Nuages épais, de neige ou de fumée, dessinés d'un seul coup. */
class Puffs {
  readonly mesh: THREE.Mesh;
  private p = new Float32Array(PUFFS * 4); private look = new Float32Array(PUFFS * 4); private v = new Float32Array(PUFFS * 3);
  private age = new Float32Array(PUFFS).fill(1); private life = new Float32Array(PUFFS).fill(1); private grow = new Float32Array(PUFFS); private fall = new Float32Array(PUFFS); private thick = new Float32Array(PUFFS);
  private next = 0; private geo = new THREE.InstancedBufferGeometry(); private c = new THREE.Color();
  alive = 0;

  constructor(private ground: (x: number, z: number) => number) {
    const quad = new THREE.PlaneGeometry(2, 2); this.geo.index = quad.index; this.geo.setAttribute('position', quad.attributes.position);
    this.geo.setAttribute('aAt', new THREE.InstancedBufferAttribute(this.p, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('aLook', new THREE.InstancedBufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage));
    this.geo.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { billow: { value: billow() } },
      vertexShader: `attribute vec4 aAt, aLook; varying vec2 vUv; varying vec4 vLook; varying float vNear, vSeed;
        void main() {
          vUv = position.xy; vLook = aLook; vSeed = float(gl_InstanceID % 64) * 0.731;
          vec4 mv = viewMatrix * vec4(aAt.xyz, 1.0); float turn = vSeed * 6.0; mv.xy += mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy * aAt.w;
          vUv = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * position.xy;
          // un nuage traversé par la caméra s'efface au lieu de la boucher
          vNear = smoothstep(0.6, 5.0, -mv.z); gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `varying vec2 vUv; varying vec4 vLook; varying float vNear, vSeed;
        uniform sampler2D billow;
        void main() {
          float r = length(vUv); if (r > 1.0) discard;
          float b = texture2D(billow, vUv * 0.163 + vSeed * 1.37).r;
          float body = smoothstep(1.0, 0.45, r + (b - 0.5) * 0.8) * (1.0 - smoothstep(0.72, 0.98, r)); if (body < 0.01) discard;
          // dessus éclairé, ventre bleuté
          float lit = clamp(0.5 + vUv.y * 0.6 + (b - 0.5) * 1.7, 0.0, 1.0);
          gl_FragColor = vec4(vLook.rgb * mix(vec3(0.34, 0.45, 0.66), vec3(1.0), lit), body * vLook.a * vNear);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.mesh = new THREE.Mesh(this.geo, mat); this.mesh.frustumCulled = false; this.mesh.renderOrder = 3; this.mesh.visible = false;
  }

  /** `grow` : grossissement (m/s) ; `fall` : retombée (m/s²). */
  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, grow: number, fall: number, life: number, thick: number, hex = 0xffffff, glow = 1.3) {
    const i = this.next; this.next = (i + 1) % PUFFS;
    this.p.set([x, y, z, size], i * 4); this.v.set([vx, vy, vz], i * 3); this.c.setHex(hex); this.look.set([this.c.r * glow, this.c.g * glow, this.c.b * glow, 0], i * 4);
    this.age[i] = 0; this.life[i] = life; this.grow[i] = grow; this.fall[i] = fall; this.thick[i] = thick;
  }

  update(dt: number) {
    let alive = 0; const { p, v, look } = this, drag = Math.exp(-dt * 0.9);
    for (let i = 0; i < PUFFS; i++) {
      const j = i * 4, k = i * 3;
      if (this.age[i] >= this.life[i]) { look[j + 3] = 0; p[j + 3] = 0; continue; }
      const t = (this.age[i] += dt) / this.life[i]; alive++;
      v[k] *= drag; v[k + 2] *= drag; v[k + 1] = v[k + 1] * drag - this.fall[i] * dt;
      p[j] += v[k] * dt; p[j + 1] += v[k + 1] * dt; p[j + 2] += v[k + 2] * dt; p[j + 3] += this.grow[i] * dt * (1 - t * 0.6);
      // le nuage roule sur la neige et suit ses ruptures
      const floor = this.ground(p[j], p[j + 2]) + p[j + 3] * 0.35; if (p[j + 1] < floor) { p[j + 1] = floor; v[k + 1] = Math.max(0, v[k + 1]) + 0.6; }
      look[j + 3] = this.thick[i] * smoothstep(t, 0, 0.08) * (1 - smoothstep(t, 0.45, 1));
    }
    this.alive = alive; this.mesh.visible = alive > 0; this.geo.instanceCount = alive ? PUFFS : 0;
    if (alive) for (const n of ['aAt', 'aLook']) (this.geo.attributes[n] as THREE.BufferAttribute).needsUpdate = true;
  }
  clear() { this.age.fill(1); this.life.fill(1); }
}

const paint = (g: THREE.BufferGeometry, hex: number) => {
  const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g;
};

/** Hélicoptère de tournage : verrière, patins, boule de caméra et rotor. */
export class Chopper {
  readonly group = new THREE.Group();
  private rotor = new THREE.Group(); private tail = new THREE.Group(); private lamp: THREE.Mesh;
  readonly at = new THREE.Vector3(); private was = new THREE.Vector3(); private yaw = 0; private bank = new THREE.Vector2(); private time = 0;

  constructor() {
    const body: THREE.BufferGeometry[] = [], add = (g: THREE.BufferGeometry, hex: number) => body.push(paint(g, hex));
    const RED = 0xf2531b, DARK = 0x10212f, STEEL = 0x59636d;
    // coque : sections elliptiques du nez à la poutre de queue [z, y, demi-largeur, demi-hauteur]
    const hull = (rings: number[][], hex: (z: number, y: number) => number) => {
      const M = 22, pos: number[] = [], col: number[] = [], idx: number[] = [], c = new THREE.Color();
      rings.forEach(([z, y, w, h]) => { for (let k = 0; k <= M; k++) { const t = k / M * Math.PI * 2, px = Math.cos(t) * w, py = y + Math.sin(t) * h * (Math.sin(t) < 0 ? 0.9 : 1); pos.push(px, py, z); c.setHex(hex(z, Math.sin(t))).toArray(col, col.length); } });
      for (let r = 0; r < rings.length - 1; r++) for (let k = 0; k < M; k++) { const a = r * (M + 1) + k, b = a + M + 1; idx.push(a, b, a + 1, b, b + 1, a + 1); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals(); return g.toNonIndexed();
    };
    body.push(hull([[2.75, 1.15, 0.02, 0.02], [2.6, 1.16, 0.4, 0.34], [2.25, 1.22, 0.7, 0.62], [1.6, 1.36, 0.92, 0.86], [0.7, 1.45, 1, 0.98], [-0.3, 1.5, 1, 0.98], [-1.2, 1.62, 0.86, 0.84], [-2, 1.82, 0.5, 0.52], [-2.7, 1.95, 0.26, 0.28], [-5.6, 2.2, 0.13, 0.14]],
      (z, y) => z < -1.2 && z > -2.2 ? DARK : y < -0.35 ? DARK : RED));
    add(new THREE.BoxGeometry(0.62, 0.5, 2).translate(0, 2.55, -0.35), DARK); add(new THREE.CylinderGeometry(0.09, 0.13, 0.7, 10).translate(0, 3.05, -0.1), STEEL);
    add(new THREE.CylinderGeometry(0.14, 0.17, 0.7, 10).rotateX(Math.PI / 2).translate(0, 2.55, -1.6), STEEL);
    add(new THREE.BoxGeometry(0.08, 1.5, 0.6).applyMatrix4(new THREE.Matrix4().makeRotationX(-0.35)).translate(0, 2.75, -5.7), RED); add(new THREE.BoxGeometry(1.9, 0.06, 0.42).translate(0, 2.2, -4.6), DARK);
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.05, 0.05, 3.5, 8).rotateX(Math.PI / 2).translate(s * 1.05, 0, 0.2), STEEL); add(new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8).rotateX(0.9).translate(s * 1.05, 0.17, 2.15), STEEL);
      for (const z of [-0.75, 1]) add(new THREE.CylinderGeometry(0.04, 0.04, 0.95, 8).rotateZ(s * 0.55).translate(s * 0.82, 0.36, z), STEEL);
    }
    // boule de caméra sous le nez
    add(new THREE.CylinderGeometry(0.06, 0.06, 0.35, 8).translate(0, 0.42, 2.05), STEEL); add(new THREE.SphereGeometry(0.27, 16, 12).translate(0, 0.16, 2.05), 0x1a1f25); add(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 14).rotateX(Math.PI / 2).translate(0, 0.14, 2.31), 0x7fb4d8);
    const shell = new THREE.Mesh(mergeGeometries(body)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.38, metalness: 0.15 }));
    // verrière et portes vitrées
    const glass = new THREE.Mesh(mergeGeometries([
      new THREE.SphereGeometry(1, 26, 16, 0, Math.PI, 0.35, 1.35).scale(0.95, 0.86, 1.56).translate(0, 1.42, 1.13),
      ...[-1, 1].flatMap(s => [0.42, -0.62].map(z => new THREE.BoxGeometry(0.05, 0.72, 0.86).translate(s * 0.985, 1.72, z)))].map(g => { g.deleteAttribute('uv'); return g.index ? g.toNonIndexed() : g; }))!,
      new THREE.MeshStandardMaterial({ color: 0x0d2233, roughness: 0.06, metalness: 0.75, envMapIntensity: 1.6 }));
    const blade = (long: number, wide: number) => mergeGeometries([0, 1, 2].map(k => new THREE.BoxGeometry(long, 0.04, wide).translate(long / 2, 0, 0).rotateY(k * Math.PI * 2 / 3)))!;
    const metal = new THREE.MeshStandardMaterial({ color: 0x20272e, roughness: 0.5 }), blur = new THREE.MeshBasicMaterial({ color: 0x2b343d, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide });
    this.rotor.add(new THREE.Mesh(blade(5.2, 0.3), metal), new THREE.Mesh(new THREE.RingGeometry(0.5, 5.25, 48).rotateX(-Math.PI / 2), blur)); this.rotor.position.set(0, 3.42, -0.1);
    this.tail.add(new THREE.Mesh(blade(0.85, 0.12).rotateX(Math.PI / 2), metal), new THREE.Mesh(new THREE.RingGeometry(0.08, 0.88, 28), blur)); this.tail.rotation.y = Math.PI / 2; this.tail.position.set(0.2, 2.45, -5.75);
    this.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 0.25, 0.15) })); this.lamp.position.set(0, 0.52, 0.2);
    this.group.add(shell, glass, this.rotor, this.tail, this.lamp); this.group.scale.setScalar(1.15);
    this.group.traverse(o => { if (o instanceof THREE.Mesh && !(o.material instanceof THREE.MeshBasicMaterial)) o.castShadow = true; }); this.group.visible = false;
  }

  place(p: THREE.Vector3, yaw: number) { this.at.copy(p); this.was.copy(p); this.yaw = yaw; this.bank.set(0, 0); }
  /** Rejoint `to` en se penchant selon son élan. */
  fly(dt: number, to: THREE.Vector3, yaw: number, grip: number) {
    if (dt <= 0) return;
    this.time += dt; const g = this.group, k = 1 - Math.exp(-dt * grip); this.at.lerp(to, k);
    const vx = (this.at.x - this.was.x) / dt, vz = (this.at.z - this.was.z) / dt, s = Math.sin(this.yaw), c = Math.cos(this.yaw), ahead = vx * s + vz * c, across = vx * c - vz * s; this.was.copy(this.at);
    this.bank.x = damp(this.bank.x, clamp(ahead * 0.016, -0.35, 0.4), 3, dt); this.bank.y = damp(this.bank.y, clamp(-across * 0.022, -0.45, 0.45), 3, dt);
    this.yaw += Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * (1 - Math.exp(-dt * 2.6));
    g.position.copy(this.at); g.position.y += Math.sin(this.time * 1.7) * 0.18; g.rotation.set(this.bank.x, this.yaw, this.bank.y + Math.sin(this.time * 1.1) * 0.02, 'YXZ');
    this.rotor.rotation.y += dt * 41; this.tail.rotation.x += dt * 90; this.lamp.visible = this.time % 1.1 < 0.12;
  }
}

/** Où en est le skieur sur la ligne. */
export interface Rider { pos: THREE.Vector3; vel: THREE.Vector3; airborne: boolean; fallen: number; at: [number, number] | null; }
export interface Fan { x: number; y: number; z: number; yaw: number; jacket: number; coat: number; legs: number; beat: number; }

/** Ce qui bouge sur la Grande Ligne : avalanche, hélicoptère, public et fumigènes. */
export class Saga {
  readonly group = new THREE.Group();
  readonly fans: Fan[] = [];
  /** Distance à l'avalanche (m) ; rien quand elle ne menace pas. */
  gap: number | null = null;
  /** Grondement 0..1 et bruit du rotor 0..1, entendus par le skieur. */
  roar = 0; beat = 0;
  /** La plaque vient de partir, elle a rattrapé le skieur, il s'élance au-dessus de l'hélico, il franchit l'arrivée. */
  onBreak: () => void = () => { }; onCaught: () => void = () => { }; onLeap: () => void = () => { }; onDrop: () => void = () => { }; onFinish: () => void = () => { };
  private puffs: Puffs; private blocks: THREE.InstancedMesh; private rolls: { side: number; back: number; size: number; spin: THREE.Vector3; hop: number }[] = [];
  readonly chopper = new Chopper();
  private front = 0; private speed = 0; private sliding = false; private spent = false; private since = 0; private last = -1; private due = 0; private flare = 0; private time = 0;
  private filming = 0; private aside = 0; private leapt = false; private done = false; private crack: THREE.Mesh;
  private v = new THREE.Vector3(); private to = new THREE.Vector3(); private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private s = new THREE.Vector3();

  constructor(private line: Line, private field: HeightField) {
    this.puffs = new Puffs((x, z) => field.height(x, z));
    const ball = new THREE.IcosahedronGeometry(1, 2); ball.deleteAttribute('uv'); ball.deleteAttribute('normal'); const rock = mergeVertices(ball), p = rock.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) { const k = 0.8 + 0.26 * Math.sin(p.getX(i) * 3.1 + 1) * Math.cos(p.getY(i) * 2.7 + p.getZ(i) * 3.3) + 0.16 * (wave(i, 9) - 0.5); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k); } rock.computeVertexNormals();
    this.blocks = new THREE.InstancedMesh(rock, new THREE.MeshStandardMaterial({ color: 0xe6eef8, roughness: 0.95 }), BLOCKS); this.blocks.frustumCulled = false; this.blocks.castShadow = true; this.blocks.visible = false;
    for (let i = 0; i < BLOCKS; i++) this.rolls.push({ side: rnd(-15, 15), back: rnd(-4, 16), size: 0.1 + Math.random() ** 3 * 0.62, spin: new THREE.Vector3(rnd(4, 9), rnd(-2, 2), rnd(-2, 2)), hop: Math.random() * 6 });
    this.crack = this.scar(); this.group.add(this.puffs.mesh, this.blocks, this.chopper.group, this.crack, this.ice(), ...this.finish());
  }

  reset() { this.sliding = this.spent = this.leapt = this.done = false; this.gap = null; this.last = -1; this.filming = 0; this.roar = this.beat = 0; this.puffs.clear(); this.blocks.visible = this.chopper.group.visible = this.crack.visible = false; }

  update(dt: number, r: Rider) {
    this.time += dt; const a = r.at && Math.abs(r.at[1]) < 26 ? r.at[0] : null;
    // remonté en haut : tout peut recommencer
    if (a !== null && a < 50 && this.last > 60) this.reset();
    if (a !== null && this.last < FALLS + 0.5 && this.last > FALLS - 30 && a >= FALLS + 0.5 && r.airborne) this.onDrop();
    this.slide(dt, r, a); this.film(dt, r, a); this.greet(dt, r, a);
    if (a !== null) this.last = a;
    this.puffs.update(dt);
  }

  // ----- avalanche
  private slide(dt: number, r: Rider, a: number | null) {
    const { line } = this;
    if (!this.sliding && !this.spent && a !== null && this.last >= 0 && this.last < 73 && a >= 73 && a < 110) { this.sliding = this.spent = true; this.front = BREAK; this.speed = 4; this.since = 0; this.crack.visible = true; this.onBreak(); }
    if (!this.sliding) { this.gap = null; this.roar = damp(this.roar, 0, 1.2, dt); this.blocks.visible = false; return; }
    const lead = a === null ? 60 : a - this.front, hidden = a !== null && a > ROOF[0] + 4 && a < ROOF[1] + 4;
    // elle presse un skieur rapide et rattrape celui qui traîne
    const want = r.fallen > 0 || lead < 0 ? 17 : Math.min(clamp(SLOW + (lead - 8.5) * 1.05, SLOW, FAST), 4 + this.since * 4.5); this.since += dt;
    this.speed = damp(this.speed, want, 2.2, dt);
    this.front += this.speed * dt; if (hidden && lead > 0) this.front = Math.min(this.front, a! - 8);
    const live = 1 - smoothstep(this.front, STOPS - 45, STOPS);
    this.due += dt * 150 * live;
    while (this.due >= 1) { this.due--; this.breathe(live); }
    // blocs qui roulent en tête
    this.blocks.visible = live > 0.02;
    if (this.blocks.visible) {
      this.rolls.forEach((b, i) => {
        const at = clamp(this.front - b.back + this.wing(b.side) * 0.5, 40, STOPS + 10), p = line.spot(at, b.side), y = this.top(p.x, p.z, at, b.side), hop = Math.abs(Math.sin(this.time * 5.5 + b.hop)) * (0.15 + b.size * 0.9);
        this.e.set(this.time * b.spin.x, p.yaw + this.time * b.spin.y, this.time * b.spin.z, 'YXZ');
        this.blocks.setMatrixAt(i, this.m.compose(this.v.set(p.x, y + b.size * 0.4 + hop, p.z), this.q.setFromEuler(this.e), this.s.setScalar(b.size * live)));
      }); this.blocks.instanceMatrix.needsUpdate = true;
    }
    this.roar = damp(this.roar, live * (1 - smoothstep(Math.abs(lead), 14, 120)) * (hidden ? 0.7 : 1), 3, dt);
    this.gap = a !== null && lead > 0 && live > 0.35 && r.fallen <= 0 ? lead : null;
    if (a !== null && a < STOPS - 20 && !hidden && lead < 1.5 && lead > -9 && Math.abs(r.at![1]) < 13 && r.fallen <= 0 && r.pos.y - this.field.height(r.pos.x, r.pos.z) < 6) this.onCaught();
    if (this.front >= STOPS) this.sliding = false;
  }
  /** Les bords filent devant : le nuage déborde de chaque côté du skieur. */
  private wing(side: number) { return 36 * smoothstep(Math.abs(side), 9, 16); }
  /** Surface où roule l'avalanche : la neige, ou le toit de la grotte. */
  private top(x: number, z: number, a: number, side: number) { const y = this.field.height(x, z), k = smoothstep(a, ROOF[0], ROOF[0] + 6) * (1 - smoothstep(a, ROOF[1] - 3, ROOF[1] + 2)) * (1 - smoothstep(Math.abs(side), 7, 13)); return y + 10.5 * k; }
  private breathe(live: number) {
    const side = (Math.random() < 0.5 ? -1 : 1) * (Math.random() < 0.55 ? rnd(11, 20) : rnd(0, 13)), at = this.front + this.wing(side) - rnd(0, 7) * (Math.random() < 0.3 ? 3 : 1), p = this.line.spot(clamp(at, 40, 400), side), big = rnd(1.8, 4.2) * lerp(0.6, 1, live), v = this.speed * rnd(0.75, 1.15), s = Math.sin(p.yaw), c = Math.cos(p.yaw), slope = (this.line.spot(at + 4).y - this.line.spot(at).y) / 4;
    const out = Math.sign(side) * rnd(0, 2.4);
    this.puffs.add(p.x, this.top(p.x, p.z, at, side) + rnd(0.4, 4.4), p.z, s * v - c * out, Math.max(-14, slope * v) + rnd(1.5, 6), c * v + s * out, big, rnd(1.4, 3.2), rnd(1.5, 4), rnd(1.6, 3.4), rnd(0.75, 1) * live);
  }
  /** Cassure nette laissée dans la corniche. */
  private scar() {
    const pos: number[] = [], N = 60;
    for (let i = 0; i <= N; i++) { const side = -13 + 26 * i / N, a = 63 + 2.5 * wave(Math.floor(i / 3), 5) + wave(i, 6) - 3 * (side / 13) ** 2; for (const [back, up] of [[0, 0.16], [0.9, 0.05]]) { const p = this.line.spot(a + back, side); pos.push(p.x, this.field.height(p.x, p.z) + up, p.z); } }
    const idx: number[] = []; for (let i = 0; i < N; i++) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x3d5a7c, side: THREE.DoubleSide, transparent: true, opacity: 0.75, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -20 })); o.visible = false; return o;
  }

  // ----- hélicoptère
  private film(dt: number, r: Rider, a: number | null) {
    const { chopper: h, line } = this;
    if (a !== null && a > 330 && a < VOID - 20 && !this.filming) { this.filming = 1; const p = line.spot(HOVER + 14, 20); h.place(this.v.set(p.x, p.y + 6, p.z), p.yaw + Math.PI); h.group.visible = true; }
    if (!this.filming) { this.beat = damp(this.beat, 0, 2, dt); return; }
    const lip = line.spot(VOID).y, p = line.spot(HOVER), low = this.field.height(p.x, p.z);
    if (this.filming === 1) {
      const at = a ?? 0, go = Math.hypot(r.vel.x, r.vel.z);
      // trop lent pour passer au-dessus : l'hélico s'écarte
      const flat = Math.min(go, 17.5), t = (HOVER - VOID) / Math.max(1, flat), over = lip + (1.6 + go * 0.14) * t - 4.9 * t * t - low;
      if (at < VOID) this.aside = damp(this.aside, over > 15.5 && Math.abs(r.at?.[1] ?? 99) < 10 ? 0 : 1, 5, dt);
      const dive = smoothstep(at, 426, 460), deck = low + clamp(over - 9.8, 4.5, 15), side = lerp(lerp(5, 0, dive), 24, this.aside);
      const spot = line.spot(lerp(HOVER - 20, HOVER + 2, dive), side); this.to.set(spot.x, lerp(lip + 5.5 * smoothstep(at, 350, 405) - 16 * (1 - smoothstep(at, 350, 405)), lerp(deck, low + 14, this.aside), dive), spot.z);
      h.fly(dt, this.to, Math.atan2(r.pos.x - h.at.x, r.pos.z - h.at.z), 4.2);
      if (!this.leapt && at >= HOVER - 14 && r.airborne) { this.leapt = true; if (this.aside < 0.4) this.onLeap(); }
      if (at > HOVER + 26 || a === null) this.filming = 2;
    } else {
      // il se met à hauteur du skieur, puis s'en va par-dessus la vallée
      const at = a ?? 1000, away = smoothstep(at, 720, 860), go = Math.atan2(r.vel.x, r.vel.z), side = 17 + 60 * away, c = Math.cos(go), s = Math.sin(go), ahead = 26 + 110 * away;
      this.to.set(r.pos.x - c * side + s * ahead, 0, r.pos.z + s * side + c * ahead); this.to.y = Math.max(r.pos.y + 6, this.field.height(this.to.x, this.to.z) + 10) + 50 * away;
      h.fly(dt, this.to, away > 0.3 ? go : Math.atan2(r.pos.x - h.at.x, r.pos.z - h.at.z), 2);
      if (h.at.distanceTo(r.pos) > 130 || a === null && h.at.distanceTo(r.pos) > 60) { this.filming = 0; h.group.visible = false; this.last = Math.max(this.last, VOID); }
    }
    // souffle du rotor sur la neige
    const floor = this.field.height(h.at.x, h.at.z), near = 1 - smoothstep(h.at.y - floor, 7, 22);
    if (near > 0.05 && Math.random() < dt * 26 * near) { const t = Math.random() * 6.3, d = rnd(2, 6), x = h.at.x + Math.cos(t) * d, z = h.at.z + Math.sin(t) * d; this.puffs.add(x, this.field.height(x, z) + 0.6, z, Math.cos(t) * 11, rnd(0.5, 2.5), Math.sin(t) * 11, rnd(0.7, 1.4), 2.4, 0.4, rnd(1, 1.8), 0.32 * near); }
    this.beat = damp(this.beat, 1 / (1 + (h.at.distanceTo(r.pos) / 24) ** 2), 6, dt);
  }

  // ----- arrivée
  private greet(dt: number, r: Rider, a: number | null) {
    if (a === null || a < 690) return;
    if (!this.done && a >= FINISH && this.last >= 690 && r.fallen <= 0) { this.done = true; this.onFinish(); }
    this.flare += dt * 15;
    while (this.flare >= 1) {
      this.flare--; const k = Math.floor(Math.random() * 6), s = k % 2 ? 1 : -1, p = this.line.spot(848 + Math.floor(k / 2) * 18, s * 9.3), wind = rnd(0.6, 2);
      this.puffs.add(p.x, this.field.height(p.x, p.z) + 1.25, p.z, wind + rnd(-0.4, 0.4), rnd(2.4, 4.2), wind * 0.4 + rnd(-0.4, 0.4), 0.28, 1.25, -0.2, rnd(2.6, 4.4), 0.48, k > 1 && k < 4 ? 0x3f8ae6 : 0xf5642e, 1.35);
    }
  }

  /** Arche, barrières, fumigènes et public des deux côtés. */
  private finish() {
    const parts: THREE.BufferGeometry[] = [], m = new THREE.Matrix4(), { line, field } = this, y = (x: number, z: number) => field.height(x, z);
    const put = (g: THREE.BufferGeometry, hex: number, a: number, side: number, up = 0, turn = 0, level?: number) => { const p = line.spot(a, side); parts.push(paint(g, hex).applyMatrix4(m.makeRotationY(p.yaw + turn).setPosition(p.x, (level ?? y(p.x, p.z)) + up, p.z))); };
    const mid = line.spot(FINISH), base = Math.max(...[-7.6, 0, 7.6].map(s => { const p = line.spot(FINISH, s); return y(p.x, p.z); }));
    // arche gonflée
    const arch = new THREE.CatmullRomCurve3([[-7.6, -0.6], [-7.6, 3], [-6.9, 5.1], [-4.6, 6.1], [0, 6.4], [4.6, 6.1], [6.9, 5.1], [7.6, 3], [7.6, -0.6]].map(([x, h]) => new THREE.Vector3(x, h, 0)));
    put(new THREE.TubeGeometry(arch, 60, 0.75, 16), 0xf2531b, FINISH, 0, 0, 0, base);
    let seed = 1; const jackets = [0xee3532, 0x206ade, 0xff841b, 0x00a79d, 0xc5de24, 0xe2337d, 0xf2f4f5, 0x172b42];
    for (const s of [-1, 1]) {
      for (let a = FANS[0] - 2; a < FANS[1]; a += 2.5) { put(new THREE.BoxGeometry(0.06, 1.15, 0.06).translate(0, 0.45, 0), 0x2a333d, a, s * 9.6); const p = line.spot(a, s * 9.6), n = line.spot(a + 2.5, s * 9.6), h0 = y(p.x, p.z), h1 = y(n.x, n.z), g = new THREE.BoxGeometry(0.03, 0.62, 2.5, 1, 1, 1).translate(0, 0.55, 1.25), q = g.attributes.position as THREE.BufferAttribute; for (let i = 0; i < q.count; i++) q.setY(i, q.getY(i) + (h1 - h0) * q.getZ(i) / 2.5); put(g, Math.floor((a - FANS[0]) / 2.5) % 2 ? 0x1580d8 : 0xf2531b, a, s * 9.6); }
      for (let k = 0; k < 3; k++) put(new THREE.CylinderGeometry(0.045, 0.045, 1.2, 7).translate(0, 0.6, 0), 0xc8201c, 848 + k * 18, s * 9.3);
      for (let i = 0; i < 17; i++) { seed++; const a = lerp(FANS[0], FANS[1] - 3, i / 16) + wave(seed, 1) * 1.1, side = s * (10.6 + wave(seed, 2) * 0.5 + (i % 3 ? 0 : 1.5)), p = line.spot(a, side); this.fans.push({ x: p.x, y: y(p.x, p.z), z: p.z, yaw: p.yaw + (s > 0 ? Math.PI / 2 : -Math.PI / 2) + (wave(seed, 3) - 0.5) * 0.9, jacket: jackets[Math.floor(wave(seed, 4) * jackets.length)], coat: Math.floor(wave(seed, 5) * 4), legs: Math.floor(wave(seed, 6) * 4), beat: wave(seed, 7) * 6.3 }); }
    }
    const solid = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide })); solid.castShadow = solid.receiveShadow = true;
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 192; const c = cv.getContext('2d')!; c.fillStyle = '#10212f'; c.fillRect(0, 0, 1024, 192); c.fillStyle = '#f2531b'; c.fillRect(0, 172, 1024, 20); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = `800 150px ${FONT}`; c.fillText('LA GRANDE LIGNE', 512, 94, 980);
    const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const cloth = mergeGeometries([0, Math.PI].map(turn => new THREE.PlaneGeometry(8.6, 1.6).translate(0, 4.75, 0.06).applyMatrix4(m.makeRotationY(mid.yaw + turn).setPosition(mid.x, base, mid.z))))!, sheet = new THREE.Mesh(cloth, new THREE.MeshStandardMaterial({ map, roughness: 0.7 }));
    for (const o of [solid, sheet]) { o.geometry.computeBoundingSphere(); fade(o, o.geometry.boundingSphere!.center, o.geometry.boundingSphere!.radius, 3); }
    return [solid, sheet];
  }

  // ----- cascade
  /** Colonnes de glace bleue plaquées contre le mur, frange de stalactites sous la lèvre. */
  private ice() {
    const U = 170, V = 40, W = 15, pos: number[] = [], col: number[] = [], idx: number[] = [], { line } = this, top = Math.min(...[-8, 0, 8].map(s => { const p = line.spot(FALLS + 0.3, s); return this.field.height(p.x, p.z); })) - 0.1, low = line.spot(272.6).y, deep = new THREE.Color(0x5aa9cf), pale = new THREE.Color(0xf2fafd), c = new THREE.Color();
    const column = (s: number) => { let b = 0; for (let k = 0; k < 13; k++) { const x = -W + (k + 0.15 + wave(k, 31) * 0.7) * W * 2 / 13, w = 0.7 + wave(k, 32) * 1.1; b = Math.max(b, (0.55 + wave(k, 33) * 0.9) * Math.sqrt(Math.max(0, 1 - ((s - x) / w) ** 2))); } return b; };
    for (let u = 0; u <= U; u++) for (let v = 0; v <= V; v++) {
      const s = lerp(-W, W, u / U), t = v / V, edge = smoothstep(W - Math.abs(s), 0, 3), rib = 0.14 * Math.sin(s * 9 + Math.sin(t * 9 + s) * 0.8) + 0.1 * Math.sin(s * 21 + t * 4), swell = soft(s * 0.9, t * 7) * 0.5 + soft(s * 2.3 + 9, t * 17) * 0.24, fat = column(s) * (0.45 + 0.75 * t) + rib * (0.4 + t) + swell * (0.5 + t) + 0.4;
      // la glace épouse le mur de neige et s'en écarte, plus encore à son pied
      const y = lerp(top, low + 0.4, t); let near = FALLS - 1.5, far = FALLS + 9;
      for (let k = 0; k < 14; k++) { const mid = (near + far) / 2, p = line.spot(mid, s); if (this.field.height(p.x, p.z) > y) near = mid; else far = mid; }
      const p = line.spot(far + (0.12 + fat * smoothstep(t, 0, 0.1) + 1.1 * smoothstep(t, 0.8, 1)) * edge - 0.6 * (1 - edge), s);
      pos.push(p.x, y - (v === V ? 1.6 : 0), p.z);
      const k = clamp(0.3 + column(s) * 0.35 + rib * 1.3 + swell * 1.1 - 0.12 * smoothstep(t, 0.1, 0.6) + 0.5 * smoothstep(t, 0.86, 1) + 0.5 * (1 - smoothstep(t, 0, 0.07)), 0, 1); c.copy(deep).lerp(pale, k).toArray(col, col.length);
    }
    for (let u = 0; u < U; u++) for (let v = 0; v < V; v++) { const a = u * (V + 1) + v, b = a + V + 1; idx.push(a, a + 1, b, b, a + 1, b + 1); }
    const wall = new THREE.BufferGeometry(); wall.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); wall.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); wall.setIndex(idx); wall.computeVertexNormals();
    const parts = [wall.toNonIndexed()];
    for (let i = 0; i < 90; i++) { const s = rndAt(i, 1) * W * 0.96, long = 0.5 + wave(i, 42) ** 3 * 3.4, p = line.spot(FALLS + 1.1 + wave(i, 43) * 1.1, s), g = paint(new THREE.ConeGeometry(0.05 + long * 0.045, long, 9).rotateX(Math.PI).translate(0, -long / 2, 0), i % 3 ? 0xbfe6f6 : 0x8fcbe6); parts.push(g.applyMatrix4(this.m.makeTranslation(p.x, top + 0.1 - wave(i, 44) * 1.2, p.z))); }
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.2, emissive: 0x1d5f86, emissiveIntensity: 0.4, side: THREE.DoubleSide })); mesh.castShadow = mesh.receiveShadow = true;
    mesh.geometry.computeBoundingSphere(); fade(mesh, mesh.geometry.boundingSphere!.center, mesh.geometry.boundingSphere!.radius, 4); return mesh;
  }
}
/** Bruit doux, -1..1. */
const soft = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), u = smoothstep(x - i, 0, 1), v = smoothstep(y - j, 0, 1); return 2 * lerp(lerp(wave(i, j), wave(i + 1, j), u), lerp(wave(i, j + 1), wave(i + 1, j + 1), u), v) - 1; };
const rndAt = (i: number, k: number) => wave(i, 40 + k) * 2 - 1;
