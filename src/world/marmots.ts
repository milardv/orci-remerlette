import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Piste } from './data';
import { halfW } from './pistes';
import { matteAll } from './matte';
import type { View } from './tiles';
import { reach } from './lighten';

/** Un peu plus grosses que nature, et davantage de loin, pour se remarquer depuis des skis. */
const SIZE = 1.5, GROW = 1.45;
/** Longueur du poil (m) et distance parcourue par foulée, à l'échelle du modèle. */
const FUR = 0.03, STRIDE = 0.76;
/** Taille du terrier et hauteur de sa butte (m). */
const BURROW = 1.35, RIM = 0.17;
const PACE = 4.6, SPRINT = 7.5;
const { clamp, damp, smoothstep, lerp } = THREE.MathUtils;
type Clip = 'Course' | 'Arret' | 'Guet' | 'Sifflet';
type Act = 'gone' | 'emerge' | 'watch' | 'run' | 'balk' | 'rest' | 'dive';

export interface Slope {
  pistes: Piste[];
  height(x: number, z: number): number;
  normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3;
  free(x: number, z: number, r: number): boolean;
  /** Un filet barre-t-il le passage ? */
  barred(a: THREE.Vector3, b: THREE.Vector3): boolean;
  print(x: number, z: number, dx: number, dz: number): void;
  puff(p: THREE.Vector3, count: number): void;
  whistle(vol: number, pan: number): void;
}
/** Celui qui approche : position, vitesse, et ce qu'il regarde. */
export interface Visitor { pos: THREE.Vector3; vel: THREE.Vector3; look: THREE.Vector3; ear: THREE.Vector3; }

const NOISE = /* glsl */`
float h13(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float n13(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(h13(i), h13(i + vec3(1,0,0)), f.x), mix(h13(i + vec3(0,1,0)), h13(i + vec3(1,1,0)), f.x), f.y), mix(mix(h13(i + vec3(0,0,1)), h13(i + vec3(1,0,1)), f.x), mix(h13(i + vec3(0,1,1)), h13(i + vec3(1,1,1)), f.x), f.y), f.z); }
`;
/** Couleur du pelage : fond de la robe, mèches, et sur le dos des pointes tantôt noires tantôt crème. Un motif plus fin qu'un pixel se fond. */
const COAT = /* glsl */`
vec3 coat(vec3 robe, vec3 at, float strand, float tip) {
  float px = length(fwidth(at)), tufts = 0.5 + (n13(at * vec3(170.0, 170.0, 70.0)) - 0.5) * 0.6 * (1.0 - smoothstep(0.35, 1.1, px * 170.0)) + (n13(at * vec3(60.0, 60.0, 34.0)) - 0.5) * 0.4 * (1.0 - smoothstep(0.35, 1.1, px * 60.0)), back = smoothstep(0.11, 0.17, at.y) * smoothstep(0.2, 0.14, at.z);
  float blur = smoothstep(0.35, 1.1, px * 170.0);
  vec3 c = robe * (1.02 + 0.7 * tufts) * vec3(0.98, 0.87, 0.84); c = mix(vec3(dot(c, vec3(0.3, 0.55, 0.15))), c, 0.7) * vec3(1.03, 1.0, 0.96); c *= 1.0 - blur * (0.12 + 0.5 * back);
  float mark = strand * 0.6 + tufts * 0.55;
  c = mix(c, vec3(0.016, 0.012, 0.01), smoothstep(0.62, 0.8, mark) * back * tip * 0.85);
  return mix(c, vec3(0.6, 0.49, 0.35), smoothstep(0.4, 0.24, mark) * (0.25 + 0.6 * back) * tip);
}
`;

/** Peau sous les poils ; de loin elle gonfle et porte seule la silhouette. */
function skinMaterial(far: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uFar = far;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform float uFar; varying vec3 vAt;\nvoid main() {').replace('#include <begin_vertex>', `vAt = position; vec3 transformed = position + normal * color.a * ${(FUR * 0.62).toFixed(4)} * uFar;`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform float uFar; varying vec3 vAt;\n${NOISE}${COAT}\nvoid main() {`)
      .replace('#include <color_fragment>', 'diffuseColor.rgb = mix(vColor.rgb * (0.8 + 0.5 * n13(vAt * 900.0)) * mix(1.0, 0.5, smoothstep(0.03, 0.12, vColor.a)), coat(vColor.rgb, vAt, 0.5, 0.5), uFar);');
  };
  m.customProgramCacheKey = () => 'marmotte peau'; return m;
}
/** Couches de poils : chaque mèche s'amincit vers la pointe et se couche vers la queue. */
function furMaterial(grain: { value: number }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.88 });
  m.onBeforeCompile = sh => {
    sh.uniforms.uGrain = grain;
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aShell; attribute vec2 aFur; varying vec3 vAt; varying vec2 vFur; varying float vTip;\nvoid main() {')
      .replace('#include <begin_vertex>', `vAt = position; vFur = aFur; vTip = aShell;
  vec3 comb = vec3(0.0, -0.45, -1.0); comb -= normal * dot(comb, normal);
  vec3 transformed = position + color.a * ${FUR.toFixed(4)} * (normal * aShell * (1.0 - 0.3 * aShell) + comb * pow(aShell, 1.6) * 0.75);`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform float uGrain; varying vec3 vAt; varying vec2 vFur; varying float vTip;\n${NOISE}${COAT}\nvoid main() {`)
      .replace('#include <color_fragment>', `vec2 cell = vFur * uGrain, id = floor(cell); float r1 = h13(vec3(id, 1.7)), r2 = h13(vec3(id, 9.1));
  vec2 off = cell - id - 0.5 - (vec2(r2, r1) - 0.5) * 0.4; float solid = smoothstep(0.6, 1.3, length(fwidth(cell)));
  float tall = mix(0.45 + 0.55 * r1, 0.62, solid); r2 = mix(r2, 0.5, solid);
  if (vColor.a < 0.012 || vTip > tall || length(off) > mix(0.62 * (1.0 - vTip / tall) + 0.08, 1.0, solid)) discard;
  diffuseColor.rgb = coat(vColor.rgb, vAt, r2, smoothstep(0.1, 0.7, vTip)) * mix(0.45, 1.2, mix(vTip, 0.7, solid));`);
  };
  m.customProgramCacheKey = () => 'marmotte poils'; return m;
}

export class Marmot {
  readonly root = new THREE.Group();
  readonly pos = new THREE.Vector3(); readonly from = new THREE.Vector3(); readonly to = new THREE.Vector3();
  act: Act = 'gone'; since = 0; delay = 0; speed = 0; heading = 0; size = SIZE; rest = 0; whistled = false;
  private mixer: THREE.AnimationMixer; private clips = new Map<string, THREE.AnimationAction>(); private playing: THREE.AnimationAction | null = null;
  private far = { value: 0 }; private grain = { value: 24 }; private fur: THREE.InstancedBufferGeometry; private coat: THREE.SkinnedMesh; private bits: THREE.SkinnedMesh; private stepped = 0;
  readonly hop = new THREE.Vector3();

  constructor(model: THREE.Object3D, clips: THREE.AnimationClip[], fur: THREE.InstancedBufferGeometry, private shells: number) {
    const body = clone(model); this.root.add(body); this.root.visible = false;
    const skin = body.getObjectByName('Corps') as THREE.SkinnedMesh; this.bits = body.getObjectByName('Details') as THREE.SkinnedMesh;
    skin.material = skinMaterial(this.far); skin.castShadow = skin.receiveShadow = true;
    // chaque marmotte règle le nombre de ses couches : géométrie partagée, compte à part
    this.fur = new THREE.InstancedBufferGeometry(); this.fur.index = fur.index; Object.assign(this.fur.attributes, fur.attributes); this.fur.instanceCount = shells;
    this.coat = new THREE.SkinnedMesh(this.fur, furMaterial(this.grain)); this.coat.bind(skin.skeleton, skin.bindMatrix); this.coat.receiveShadow = true;
    skin.parent!.add(this.coat); for (const m of [skin, this.bits, this.coat]) { m.frustumCulled = false; m.onBeforeRender = m.onBeforeShadow = () => { }; }   // pas d'allègement automatique : il avale les pattes
    this.mixer = new THREE.AnimationMixer(body); for (const c of clips) this.clips.set(c.name, this.mixer.clipAction(c));
  }

  play(name: Clip, fade = 0.16) {
    const next = this.clips.get(name)!; if (next === this.playing) return;
    next.reset().setEffectiveWeight(1).play(); if (name === 'Guet' || name === 'Arret') next.time = Math.random() * next.getClip().duration;
    if (this.playing) next.crossFadeFrom(this.playing, fade, false); this.playing = next;
  }
  turn(act: Act) { this.act = act; this.since = 0; }

  /** `sink` : enfoncement dans le terrier, 0 dehors, 1 disparue. */
  draw(dt: number, slope: Slope, eye: THREE.Vector3, sink: number, upright: number, normal: THREE.Vector3, yaw: THREE.Quaternion, still: boolean) {
    const d = this.pos.distanceTo(eye), size = this.size * lerp(1, GROW, smoothstep(d, 5, 20)), run = this.clips.get('Course')!; run.timeScale = Math.max(0.6, this.speed / (STRIDE * size) * run.getClip().duration);
    slope.normal(this.pos.x, this.pos.z, normal).lerp(THREE.Object3D.DEFAULT_UP, upright).normalize();
    this.root.quaternion.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, normal).multiply(yaw.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.heading));
    if (sink > 0) this.root.quaternion.multiply(yaw.setFromAxisAngle(X, sink * (this.act === 'dive' ? 0.9 : -0.7)));
    this.root.position.copy(this.pos); this.root.position.y += this.hop.y - sink * 0.5; this.root.scale.setScalar(size);
    const near = d / Math.max(0.45, reach()), part = 1 - smoothstep(near, 4, 14);
    this.coat.visible = near < 17; this.fur.instanceCount = Math.max(4, Math.round(this.shells * (0.25 + 0.75 * part))); this.far.value = smoothstep(near, 11, 17); const fine = 24 / near; this.grain.value = fine > 16 ? 25 : fine > 9 ? 15 : fine > 5 ? 9 : 6;
    this.bits.visible = near < 34; this.mixer.update(dt);
    // empreintes et neige soulevée, une fois par foulée
    if (this.act !== 'run' || still || d > 60) return;
    this.stepped += this.speed * dt; if (this.stepped < STRIDE * size * 0.5) return; this.stepped = 0;
    const s = Math.sin(this.heading), c = Math.cos(this.heading); for (const k of [-1, 1]) slope.print(this.pos.x + c * 0.07 * k, this.pos.z - s * 0.07 * k, s, c);
    if (d < 40) slope.puff(this.root.position, 2);
  }
}
const X = new THREE.Vector3(1, 0, 0);

/**
 * De temps en temps, une ou plusieurs marmottes guettent au bord d'une piste devant le skieur, sifflent à son approche,
 * traversent au galop et plongent dans leur terrier d'en face. Elles l'évitent toujours.
 */
export class Marmots {
  readonly group = new THREE.Group();
  /** Temps restant avant la prochaine traversée (s). */
  wait = 14 + Math.random() * 12;
  readonly pack: Marmot[] = [];
  /** Celle de l'accueil, à part de la troupe. */
  host: Marmot | null = null;
  private holes: THREE.InstancedMesh | null = null;
  /** Le visiteur est passé assez près pour les voir. */
  private met = false;
  private on = false; private since = 0; private away = 0;
  private mid = new THREE.Vector3(); private across = new THREE.Vector3();
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private n = new THREE.Vector3(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private m = new THREE.Matrix4();

  constructor(private slope: Slope, private quality: number) { }

  /** Chargées une fois le jeu affiché ; `ready` prépare leurs matières avant la première sortie. */
  async load(ready: (group: THREE.Group) => Promise<unknown>) {
    const { scene, animations } = await new GLTFLoader().loadAsync('data/marmotte.glb'); scene.updateMatrixWorld(true);
    let skin!: THREE.SkinnedMesh; const parts: THREE.SkinnedMesh[] = []; let hole!: THREE.Mesh;
    scene.traverse(o => { if (o instanceof THREE.SkinnedMesh) { if (o.name === 'Corps') skin = o; else parts.push(o); } else if (o instanceof THREE.Mesh) hole = o; });
    hole.removeFromParent();
    // yeux, truffe, dents, griffes et moustaches en un seul dessin ; ce qui est sombre et lisse brille
    const shine: number[] = [], bits = mergeGeometries(parts.map(p => {
      const g = p.geometry.clone(), mat = p.material as THREE.MeshStandardMaterial, n = g.attributes.position.count, c = new Float32Array(n * 3); g.deleteAttribute('uv');
      for (let i = 0; i < n; i++) { mat.color.toArray(c, i * 3); shine.push(mat.roughness); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
    }))!; bits.setAttribute('aShine', new THREE.Float32BufferAttribute(shine, 1));
    const gloss = new THREE.MeshStandardMaterial({ vertexColors: true, envMapIntensity: 1.3 });
    gloss.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aShine; varying float vShine;\nvoid main() { vShine = aShine;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vShine;\nvoid main() {').replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vShine;');
    };
    gloss.customProgramCacheKey = () => 'marmotte détails';
    const details = new THREE.SkinnedMesh(bits, gloss); details.name = 'Details'; details.bind(skin.skeleton, skin.bindMatrix); skin.parent!.add(details); for (const p of parts) p.removeFromParent();
    const count = [8, 15, 22][this.quality], fur = new THREE.InstancedBufferGeometry(); fur.index = skin.geometry.index!.clone();
    for (const k of ['position', 'normal', 'color', 'skinIndex', 'skinWeight']) fur.setAttribute(k, skin.geometry.attributes[k]); fur.setAttribute('aFur', skin.geometry.attributes.uv); skin.geometry.deleteAttribute('uv');
    // les dernières couches d'abord : proches, elles cachent les suivantes
    fur.setAttribute('aShell', new THREE.InstancedBufferAttribute(Float32Array.from({ length: count }, (_, i) => ((i * 7) % count + 1) / count), 1));
    for (let i = 0; i < 3; i++) { const one = new Marmot(scene, animations, fur, count); this.pack.push(one); this.group.add(one.root); }
    this.holes = new THREE.InstancedMesh(hole.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), 2); this.holes.receiveShadow = true; this.holes.frustumCulled = false; this.holes.userData.near = 0; this.group.add(this.holes);
    const host = new Marmot(scene, animations, fur, count), all = [...this.pack, host]; this.group.add(host.root);
    if (!this.quality) matteAll(this.group);
    for (const o of all) o.root.visible = true; await ready(this.group); for (const o of all) o.root.visible = false; this.host = host; this.holes.visible = false;
  }

  /** Cherche une piste à traverser devant le visiteur. */
  private site(v: Visitor) {
    const { slope, a, b } = this, fast = Math.hypot(v.vel.x, v.vel.z), way = fast > 2.5 ? v.vel : v.look, l = Math.hypot(way.x, way.z) || 1, best = 40 + fast * 4.2;
    const list: { x: number; z: number; tx: number; tz: number; half: number; s: number }[] = [];
    for (const p of slope.pistes) {
      if (p.area || p.kind !== 'downhill') continue;
      for (let i = 1; i < p.pts.length; i++) {
        const [ax, az] = p.pts[i - 1], dx = p.pts[i][0] - ax, dz = p.pts[i][1] - az, len = Math.hypot(dx, dz); if (len < 1) continue;
        for (let s = Math.random() * 8; s < len; s += 8) {
          const x = ax + dx * s / len, z = az + dz * s / len, ox = x - v.pos.x, oz = z - v.pos.z, d = Math.hypot(ox, oz); if (d < best * 0.7 || d > best * 1.5) continue;
          const ahead = (ox * way.x + oz * way.z) / d / l; if (ahead < 0.72) continue;
          list.push({ x, z, tx: dx / len, tz: dz / len, half: halfW(p), s: Math.abs(d - best) / best + (1 - ahead) * 3 + Math.random() * 0.25 });
        }
      }
    }
    list.sort((p, q) => p.s - q.s);
    look: for (const { x, z, tx, tz, half } of list.slice(0, 40)) {
      const side = Math.random() < 0.5 ? -1 : 1, slant = (Math.random() - 0.5) * 7, out = half + 2;
      a.set(x + tz * out * side - tx * slant, 0, z - tx * out * side - tz * slant); b.set(x - tz * out * side + tx * slant, 0, z + tx * out * side + tz * slant);
      if (!slope.free(a.x, a.z, 2.4) || !slope.free(b.x, b.z, 2.4) || slope.barred(a, b)) continue;
      for (let i = 0, n = Math.ceil(a.distanceTo(b)); i <= n; i++) { const X = lerp(a.x, b.x, i / n), Z = lerp(a.z, b.z, i / n); if (!slope.free(X, Z, 0.5) || slope.normal(X, Z, this.n).y < 0.76) continue look; }
      return true;
    }
    return false;
  }

  private start(v: Visitor) {
    if (!this.holes || !this.site(v)) return false;
    const { slope, a, b, pack } = this, many = Math.random(), count = many < 0.5 ? 1 : many < 0.8 ? 2 : 3;
    this.mid.addVectors(a, b).multiplyScalar(0.5); this.mid.y = slope.height(this.mid.x, this.mid.z); this.across.subVectors(b, a).normalize();
    for (const [i, h] of [a, b].entries()) {
      h.y = slope.height(h.x, h.z); slope.normal(h.x, h.z, this.n);
      this.q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, this.n).multiply(this.q2.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, Math.atan2(this.across.x, this.across.z) + (i ? Math.PI : 0)));
      this.holes.setMatrixAt(i, this.m.compose(h, this.q, ONE.setScalar(BURROW)));
    }
    this.holes.instanceMatrix.needsUpdate = true; this.holes.visible = true;
    pack.forEach((o, i) => {
      if (i >= count) { o.act = 'gone'; return; }
      // les suivantes, plus jeunes, sortent après la première et courent dans sa trace
      const gap = i ? (i === 1 ? -1 : 1) : 0, c = this.across, post = Math.random() < 0.5 ? -1 : 1;
      o.size = SIZE * (i ? 0.62 + Math.random() * 0.12 : 0.95 + Math.random() * 0.1); o.whistled = i > 0; o.delay = i * (0.45 + Math.random() * 0.25); o.speed = 0; o.rest = Math.random() < 0.6 ? 2.5 + Math.random() * 5 : 0; o.hop.set(0, 0, 0);
      o.from.copy(a).addScaledVector(c, i ? 0.5 : 0.42); o.from.x += c.z * gap; o.from.z -= c.x * gap; o.to.copy(b); o.pos.copy(o.from);
      // celle qui reste guetter s'arrête à côté du trou, sans gêner les autres
      if (o.rest) { o.to.addScaledVector(c, -0.5 - i * 0.4); o.to.x += c.z * post * (1 + i * 0.5); o.to.z -= c.x * post * (1 + i * 0.5); } o.pos.y = slope.height(o.pos.x, o.pos.z);
      o.heading = Math.atan2(v.pos.x - o.pos.x, v.pos.z - o.pos.z); o.turn('emerge'); o.play(i ? 'Arret' : 'Guet', 0);
    });
    this.on = true; this.met = false; this.since = this.away = 0; return true;
  }

  /** Range tout le monde et attend la prochaine occasion. */
  private stop(wait: number) { this.on = false; this.wait = wait; for (const o of this.pack) { o.act = 'gone'; o.root.visible = false; } if (this.holes) this.holes.visible = false; }

  update(dt: number, v: Visitor, active: boolean, view: View) {
    if (!this.holes) return;
    if (!this.on) {
      if (!active || dt <= 0) return;
      this.wait -= dt; if (this.wait <= 0 && !this.start(v)) this.wait = 1.5;
      return;
    }
    this.holes.userData.near = Math.min(this.a.distanceTo(v.ear), this.b.distanceTo(v.ear));
    const { slope } = this, still = dt <= 0; this.since += dt; let left = false;
    const px = v.pos.x, pz = v.pos.z, fast = Math.hypot(v.vel.x, v.vel.z);
    // délai avant que le visiteur coupe la ligne des marmottes
    const closing = -((px - this.mid.x) * v.vel.x + (pz - this.mid.z) * v.vel.z) / Math.max(1, Math.hypot(px - this.mid.x, pz - this.mid.z)), eta = closing > 0.5 ? this.mid.distanceTo(v.pos) / closing : 99;
    const cross = this.a.distanceTo(this.b) / PACE;
    for (const o of this.pack) {
      if (o.act === 'gone') { o.root.visible = false; continue; }
      left = true; o.since += dt; let sink = 0, upright = 0.75;
      const d = Math.hypot(px - o.pos.x, pz - o.pos.z), face = (x: number, z: number, k: number) => { const t = Math.atan2(x, z); o.heading += Math.atan2(Math.sin(t - o.heading), Math.cos(t - o.heading)) * (1 - Math.exp(-dt * k)); };
      const lead = o === this.pack[0]; if (o.act === 'run' && d < 45) this.met = true;
      if (o.act === 'emerge') { sink = 1 - smoothstep(o.since, 0, 0.7); if (o.since > 0.7) o.turn('watch'); }
      else if (o.act === 'watch') {
        face(px - o.pos.x, pz - o.pos.z, 3); // au milieu de la piste quand il n'est plus qu'à une seconde et demie
        const go = lead ? eta < cross * 0.5 + 2.6 || d < 24 || this.since > 16 : this.pack[0].act !== 'watch' && this.pack[0].act !== 'emerge';
        if (go && !o.whistled) { o.whistled = true; o.since = 0; o.play('Sifflet', 0.08); this.call(o, v); }
        else if (go && o.since > (lead ? 0.6 : o.delay)) { o.turn('run'); o.play('Course'); }
      } else if (o.act === 'run' || o.act === 'balk') {
        upright = 0; const tx = o.to.x - o.pos.x, tz = o.to.z - o.pos.z, rest = Math.hypot(tx, tz);
        // va-t-il lui couper la route ? elle accélère si elle passe devant, sinon elle s'arrête net
        const rx = o.pos.x - px, rz = o.pos.z - pz, ux = tx / (rest || 1), uz = tz / (rest || 1); let want = PACE, risk = false;
        if (fast > 2) {
          const wx = ux * PACE - v.vel.x, wz = uz * PACE - v.vel.z, t = -(rx * wx + rz * wz) / (wx * wx + wz * wz || 1);
          if (t > 0 && t < 2.2 && Math.hypot(rx + wx * t, rz + wz * t) < 2.8) {
            // distance qui lui reste jusqu'à la trace du skieur, et temps qu'il met pour y arriver
            const turn = ux * v.vel.z - uz * v.vel.x || 1e-3, left = (rz * v.vel.x - rx * v.vel.z) / turn, due = (rz * ux - rx * uz) / turn;
            risk = true; want = left < 1.4 || (left + 1.4) / SPRINT < due ? SPRINT : 0;
          }
        }
        if (o.act === 'run' && want === 0) { o.turn('balk'); o.play('Arret', 0.12); } else if (o.act === 'balk' && (!risk || o.since > 1.6)) { o.turn('run'); o.play('Course', 0.1); }
        o.speed = damp(o.speed, o.act === 'balk' ? 0 : want || PACE, o.act === 'balk' ? 9 : 5, dt); const swerve = Math.sin(o.since * 5 + o.delay * 9) * 0.16 * smoothstep(rest, 2, 5);
        if (o.act === 'run') face(tx + tz * swerve, tz - tx * swerve, 9);
        const go = Math.min(rest, o.speed * dt); o.pos.x += Math.sin(o.heading) * go; o.pos.z += Math.cos(o.heading) * go;
        if (rest < (o.rest > 0 ? 0.25 : 0.55) || (o.since > 14 && o.act === 'run')) { if (o.rest > 0 && d > 9 && o.since <= 14) { o.turn('rest'); o.play(Math.random() < 0.7 ? 'Guet' : 'Arret', 0.25); } else if (o.rest > 0) { o.rest = 0; o.to.copy(this.b); } else { o.turn('dive'); slope.puff(o.pos, 14); } }
      } else if (o.act === 'rest') {
        o.speed = 0; face(px - o.pos.x, pz - o.pos.z, 4); if (o.since > o.rest || d < 8) { o.rest = 0; o.to.copy(this.b); o.turn('run'); o.play('Course', 0.1); }
      } else { upright = 0.4; o.speed = 2; o.pos.x = damp(o.pos.x, this.b.x, 8, dt); o.pos.z = damp(o.pos.z, this.b.z, 8, dt); sink = smoothstep(o.since, 0, 0.42); if (o.since > 0.42) { o.act = 'gone'; o.root.visible = false; continue; } }
      // bond de côté si on lui arrive dessus
      if (!still && d < 1.3 && o.act !== 'dive') { const nx = o.pos.x - px, nz = o.pos.z - pz, k = (1.3 - d) / (d || 1); o.pos.x += nx * k; o.pos.z += nz * k; if (o.hop.y < 0.05) o.hop.x = 3; if (o.act !== 'run') { o.turn('run'); o.play('Course', 0.06); } }
      if (o.hop.x || o.hop.y > 0) { o.hop.x -= 14 * dt; o.hop.y = Math.max(0, o.hop.y + o.hop.x * dt); if (!o.hop.y) o.hop.x = 0; }
      const hole = Math.min(Math.hypot(o.pos.x - this.a.x, o.pos.z - this.a.z), Math.hypot(o.pos.x - this.b.x, o.pos.z - this.b.z));
      o.pos.y = slope.height(o.pos.x, o.pos.z) + RIM * (1 - smoothstep(hole, 0.45, 0.95)); const gap = o.pos.distanceTo(v.ear);
      o.root.visible = gap < 220 * reach() && view.sees(o.pos, 1.5); if (o.root.visible) o.draw(dt, slope, v.ear, sink, upright, this.n, this.q, still); else if (o.act !== 'run') o.speed = 0;
    }
    this.away = Math.hypot(px - this.mid.x, pz - this.mid.z) > 70 && !view.sees(this.mid, 14) ? this.away + dt : 0;
    if ((!left && (this.away > 0.5 || this.since > 60)) || this.away > 6 || this.mid.distanceTo(v.pos) > 320) this.stop(this.met ? 38 + Math.random() * 50 : 7);
  }

  free(x: number, z: number) { return this.slope.free(x, z, 0.8); }
  whistle() { this.slope.whistle(0.8, 0); }
  puff(p: THREE.Vector3) { this.slope.puff(p, 14); }
  /** Pose la marmotte de l'accueil sur la neige. */
  present(o: Marmot, dt: number, eye: THREE.Vector3, sink: number) {
    if (o.hop.x || o.hop.y > 0) { o.hop.x -= 14 * dt; o.hop.y = Math.max(0, o.hop.y + o.hop.x * dt); if (!o.hop.y) o.hop.x = 0; }
    o.pos.y = this.slope.height(o.pos.x, o.pos.z); o.root.visible = sink < 1 && o.pos.distanceTo(eye) < 160; if (o.root.visible) o.draw(dt, this.slope, eye, sink, o.act === 'run' ? 0 : 0.75, this.n, this.q, dt <= 0);
  }

  private call(o: Marmot, v: Visitor) {
    const d = o.pos.distanceTo(v.ear), side = ((o.pos.x - v.ear.x) * -v.look.z + (o.pos.z - v.ear.z) * v.look.x) / (d || 1) / (Math.hypot(v.look.x, v.look.z) || 1);
    this.slope.whistle(clamp(1.15 - d / 150, 0.12, 1), clamp(side, -0.8, 0.8));
  }
}
const ONE = new THREE.Vector3(1, 1, 1);
