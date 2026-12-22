import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Loaded } from './data';
import { NOISE_GLSL } from './noise';

/** Restaurant de Rocherousse : pose dans le relief, matières, clients et obstacles. */
export const CHALET = 163;                    // indice du bâtiment IGN
const ANGLE = 1.222, FLOOR = 2283.1;
const CX = 1558, CZ = -1754, COS = Math.cos(ANGLE), SIN = Math.sin(ANGLE);
const { smoothstep, lerp } = THREE.MathUtils;

type Placed = [number, number, number, number, number, number, number];           // x, y, z, cap, teinte, échelle, inclinaison
type Guest = [string, number, number, number, number, number, string, number, number]; // pose, x, y, z, cap, veste, tête, bonnet, verre
interface Plan {
  solids: number[][]; floors: number[][]; guests: Guest[]; staff: Guest[]; seats: [number, number, number][];
  bar: [number, number]; door: [number, number]; lamps: [number, number, number][];
}

/** Repère du chalet : x vers la terrasse sud, z vers la piste. */
export function toLocal(x: number, z: number) {
  const dx = x - CX, dz = z - CZ;
  return { x: dx * COS + dz * SIN, z: dz * COS - dx * SIN };
}
export function toWorld(x: number, y: number, z: number, out = new THREE.Vector3()) {
  return out.set(CX + x * COS - z * SIN, FLOOR + y, CZ + x * SIN + z * COS);
}
/** Cap du monde correspondant à un cap local. */
export const worldHeading = (a: number) => a - ANGLE;

/** Plateforme du chalet et contour des obstacles pour les skieurs ; à appeler avant de construire le terrain. */
export function prepareSite(L: Loaded) {
  const hf = L.near, r = Math.ceil(45 / hf.cell);
  const ci = Math.round((CX + hf.half) / hf.cell), cj = Math.round((CZ + hf.half) / hf.cell);
  const gap = (p: { x: number; z: number }, x0: number, x1: number, z0: number, z1: number) =>
    Math.hypot(Math.max(x0 - p.x, 0, p.x - x1), Math.max(z0 - p.z, 0, p.z - z1));
  for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) {
    const p = toLocal(i * hf.cell - hf.half, j * hf.cell - hf.half), k = j * hf.n + i;
    const apron = 1 - smoothstep(gap(p, -17, -5.5, 9, 17), 0, p.x > -5.5 ? 5 : 9);
    let h = lerp(hf.data[k], FLOOR - 0.16, apron);
    const under = 1 - smoothstep(gap(p, -15.8, 11.6, -14.6, 9), 0, 4);
    if (under > 0) h = Math.min(h, lerp(h, FLOOR - 0.4, under));
    hf.data[k] = h;
  }
  const outline = [[-18.2, -10], [-2.2, -10], [-2.2, -13.4], [17.2, -13.4], [17.2, 13.2], [15.6, 13.4], [15.6, 16.8], [-1, 16.6], [-3, 13.2], [-6.2, 8], [-18.2, 8]];
  L.world.buildings[CHALET].pts = outline.map(([x, z]) => { const p = toWorld(x, 0, z); return [p.x, p.z] as [number, number]; });
}

const SURFACE: Record<string, string> = {
  // lames de 14,5 cm : joint creux, veines, nœuds
  bardage: `
    float across = vUvM.x / .145, row = floor(across), f = fract(across), w = fwidth(across);
    float seam = 1. - smoothstep(.0, .055 + w, min(f, 1. - f));
    float shift = hash12(vec2(row, 3.)) * 9., end = fract((vUvM.y + shift) / 3.7) * 3.7;
    seam = max(seam, 1. - smoothstep(.002, .008 + fwidth(vUvM.y), min(end, 3.7 - end)));
    float near = 1. - smoothstep(.25, 1.1, w);
    float grain = noise(vec2(vUvM.x * 95., vUvM.y * 1.6 + row * 7.)) * .6 + noise(vec2(vUvM.x * 260., vUvM.y * 5.)) * .4;
    vec2 cell = vec2(row, floor(vUvM.y * 1.3 + shift));
    vec2 knot = (vec2(f, fract(vUvM.y * 1.3 + shift)) - vec2(.3 + .4 * hash12(cell), .5)) * vec2(1., 4.6);
    float eye = (1. - smoothstep(.03, .13, length(knot))) * step(.72, hash12(cell + 11.));
    diffuseColor.rgb *= .84 + .32 * hash12(vec2(row, 1.));
    diffuseColor.rgb *= 1. + near * (.34 * (grain - .5) - .42 * eye) - .62 * seam * mix(.35, 1., near);
    relief = (-.005 * seam + .0006 * grain - .001 * eye) * near;
    gloss = .74 + .16 * grain;`,
  poutre: `
    float w = fwidth(vUvM.x), near = 1. - smoothstep(.02, .12, w);
    float grain = noise(vec2(vUvM.x * 70., vUvM.y * 1.1)) * .55 + noise(vec2(vUvM.x * 210., vUvM.y * 4.)) * .45;
    float crack = smoothstep(.8, .9, noise(vec2(vUvM.x * 26., vUvM.y * .5 + 9.)));
    diffuseColor.rgb *= 1. + near * (.42 * (grain - .5) - .4 * crack);
    relief = near * (.0016 * grain - .003 * crack);
    gloss = .78;`,
  // moellons irréguliers jointoyés, tons gris, ocre et brun des photos
  pierre: `
    vec2 q = vUvM.yx * vec2(2.7, 4.4);
    q += .22 * vec2(noise(q * 1.3), noise(q * 1.3 + 7.));
    vec2 ip = floor(q), fp = fract(q);
    float d1 = 9., d2 = 9.; vec2 id = ip;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(x, y), o = .5 + .38 * (vec2(hash12(ip + g), hash12(ip + g + 31.7)) * 2. - 1.);
      vec2 r = abs(g + o - fp); float d = max(r.x * .95, r.y) * .6 + length(r) * .4;
      if (d < d1) { d2 = d1; d1 = d; id = ip + g; } else if (d < d2) d2 = d;
    }
    float joint = 1. - smoothstep(.03, .11, d2 - d1), tone = hash12(id + 5.);
    float rough = noise(vUvM * 26.) * .6 + noise(vUvM * 71.) * .4;
    vec3 stone = mix(vec3(.29, .27, .25), vec3(.42, .33, .23), smoothstep(.35, .75, tone));
    stone = mix(stone, vec3(.2, .17, .15), smoothstep(.86, .9, tone)) * (.62 + .6 * hash12(id)) * (.75 + .5 * rough);
    diffuseColor.rgb = mix(stone, vec3(.3, .28, .25) * (.7 + .4 * rough), joint) * (diffuseColor.r + diffuseColor.g + diffuseColor.b) * 1.35;
    relief = -.016 * joint + .005 * rough;
    gloss = .92;`,
  neige: `
    vec2 q = vChalet.xz + vChalet.y * vec2(.83, .71);
    float soft = noise(q * 1.7) * .62 + noise(q * 5.3) * .3 + noise(q * 23.) * .08 * (1. - smoothstep(.01, .06, length(fwidth(q))));
    diffuseColor.rgb = vec3(.86, .905, .985) * (.95 + .07 * soft);
    relief = .035 * soft;
    gloss = .82;`,
  uni: '', kit: 'gloss = .68;',
};

const lampCount = 12;

/** Copie légère d'une géométrie avec une teinte par instance (négative : aucune). */
function tinted(geo: THREE.BufferGeometry, tints: number[]) {
  const out = new THREE.BufferGeometry(), data = new Float32Array(tints.length * 3), c = new THREE.Color();
  out.index = geo.index;
  for (const [name, attribute] of Object.entries(geo.attributes)) out.setAttribute(name, attribute);
  tints.forEach((t, i) => c.set(t < 0 ? 0xffffff : t).toArray(data, i * 3));
  return out.setAttribute('aTint', new THREE.InstancedBufferAttribute(data, 3));
}

export class Chalet {
  readonly group = new THREE.Group();
  readonly detail = new THREE.Group();
  readonly plan: Plan;
  readonly hero: THREE.Group;
  readonly liquid: THREE.Object3D; readonly foam: THREE.Object3D;
  readonly ownSkis = new THREE.Group();
  private uniforms = { uTime: { value: 0 }, uLamps: { value: Array.from({ length: lampCount }, () => new THREE.Vector3(0, -99, 0)) } };
  private moving: { mesh: THREE.InstancedMesh; slot: number; guest: Guest; part: 'head' | 'arm'; phase: number; pivot: THREE.Vector3 }[] = [];
  private barman!: Guest;
  private skisGeo: THREE.BufferGeometry;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler(); private s = new THREE.Vector3(1, 1, 1); private p = new THREE.Vector3();
  /** Regard du serveur : 0 il travaille, 1 il s'occupe du joueur. */
  serving = 0;

  static async load() {
    return new Chalet((await new GLTFLoader().loadAsync('data/rocherousse.glb')).scene);
  }

  private constructor(scene: THREE.Group) {
    this.group.position.set(CX, FLOOR, CZ);
    this.group.rotation.y = -ANGLE;
    this.group.updateMatrixWorld(true);
    this.plan = JSON.parse(scene.getObjectByName('Chalet')!.userData.plan);
    this.plan.lamps.slice(0, lampCount).forEach((p, i) => this.uniforms.uLamps.value[i].set(p[0], p[1] - 0.3, p[2]));

    const mats = new Map<string, THREE.Material>();
    const material = (name: string) => {
      if (!mats.has(name)) mats.set(name, this.material(name));
      return mats.get(name)!;
    };
    const meshes = (name: string) => {
      const out: THREE.Mesh[] = [];
      scene.getObjectByName(name)!.traverse(o => { if (o instanceof THREE.Mesh) out.push(o); });
      return out.map(o => ({ geo: o.geometry as THREE.BufferGeometry, name: (o.material as THREE.Material).name }));
    };
    const cast = (name: string) => !['vitre', 'feu', 'lumiere'].includes(name);
    for (const { geo, name } of meshes('Chalet')) {
      const mesh = new THREE.Mesh(geo, material(name));
      mesh.castShadow = cast(name); mesh.receiveShadow = true;
      if (name === 'vitre') mesh.renderOrder = 3;
      this.group.add(mesh);
    }
    // mobilier
    for (const obj of scene.children) {
      const rows: Placed[] = obj.userData.layout ? JSON.parse(obj.userData.layout) : [];
      if (!rows.length) continue;
      for (const { geo, name } of meshes(obj.name)) {
        const mesh = new THREE.InstancedMesh(tinted(geo, rows.map(r => r[4])), material(name), rows.length);
        rows.forEach(([x, y, z, a, , s, tilt], i) => mesh.setMatrixAt(i, this.at(x, y, z, a, tilt, s)));
        mesh.castShadow = cast(name) && !['Verre', 'Tasse', 'Assiette'].includes(obj.name);
        mesh.receiveShadow = true;
        this.detail.add(mesh);
      }
    }
    // clients et serveur : corps fixes, têtes et bras animés
    const people = [...this.plan.guests, ...this.plan.staff];
    this.barman = this.plan.staff[0];
    const crew = (part: string, who: Guest[], tint: (g: Guest) => number, moving?: 'head' | 'arm') => {
      if (!who.length) return;
      const mesh = new THREE.InstancedMesh(tinted(meshes(part)[0].geo, who.map(tint)), material('kit'), who.length);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      who.forEach((g, i) => {
        const [neck, shoulder] = JOINTS[g[0]];
        const pivot = new THREE.Vector3(...(moving === 'head' ? neck : moving === 'arm' ? shoulder : [0, 0, 0]) as [number, number, number]);
        pivot.applyAxisAngle(THREE.Object3D.DEFAULT_UP, g[4]).add(this.p.set(g[1], g[2], g[3]));
        mesh.setMatrixAt(i, this.at(pivot.x, pivot.y, pivot.z, g[4]));
        if (moving) this.moving.push({ mesh, slot: i, guest: g, part: moving, phase: (g[1] * 3.7 + g[3] * 5.1) % 20 + 20, pivot });
      });
      this.detail.add(mesh);
    };
    for (const pose of Object.keys(JOINTS)) crew(pose, people.filter(g => g[0] === pose), g => g[5]);
    for (const head of ['bonnet', 'lunettes', 'long', 'casquette']) crew('Tete_' + head, people.filter(g => g[6] === head), g => g[7], 'head');
    crew('BrasVerre', people.filter(g => g[8]), g => g[5], 'arm');
    crew('Bras', people.filter(g => !g[8]), g => g[5], 'arm');
    this.group.add(this.detail);

    // verre du joueur
    this.hero = new THREE.Group();
    const single = (name: string) => {
      const { geo, name: mat } = meshes(name)[0];
      const mesh = new THREE.Mesh(geo, mat === 'vitre' ? new THREE.MeshStandardMaterial({ color: 0xdfeef5, transparent: true, opacity: 0.32, roughness: 0.05, side: THREE.DoubleSide, depthWrite: false }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.25, emissive: name === 'Biere' ? 0x5a2c00 : 0x222222 }));
      if (mat === 'vitre') mesh.renderOrder = 4; else mesh.castShadow = true;
      return mesh;
    };
    this.liquid = single('Biere'); this.foam = single('Mousse');
    this.hero.add(this.liquid, this.foam, single('Chope'));
    this.hero.visible = false;

    // skis du joueur, plantés à l'endroit où il les quitte
    this.skisGeo = meshes('Skis')[0].geo;
    const skis = new THREE.Mesh(this.skisGeo, new THREE.MeshStandardMaterial({ vertexColors: true, color: 0x2d9fc4, roughness: 0.4 }));
    skis.castShadow = true; skis.rotation.x = 0.07; skis.position.y = -0.18;
    this.ownSkis.add(skis); this.ownSkis.visible = false;
  }

  private at(x: number, y: number, z: number, a: number, tilt = 0, s = 1, nod = 0) {
    this.q.setFromEuler(this.e.set(tilt + nod, a, 0, 'YXZ'));
    return this.m.compose(this.p.set(x, y, z), this.q, this.s.setScalar(s));
  }

  /** Mini-modèle pour la carte 3D. */
  miniature() {
    const g = new THREE.Group();
    for (const o of this.group.children) if (o instanceof THREE.Mesh) {
      const old = o.material as THREE.MeshStandardMaterial;
      if (['vitre', 'feu', 'lumiere'].includes(old.name)) continue;
      g.add(new THREE.Mesh(o.geometry, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 })));
    }
    g.rotation.y = -ANGLE;
    return g;
  }

  private material(name: string): THREE.Material {
    if (name === 'feu') {
      const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
      mat.name = name;
      mat.onBeforeCompile = sh => {
        sh.uniforms.uTime = this.uniforms.uTime;
        sh.vertexShader = 'uniform float uTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          float up = max(0., position.y - .34);
          transformed.y += up * .35 * sin(uTime * 9. + position.x * 31.);
          transformed.x += up * .22 * sin(uTime * 7. + position.x * 17. + position.y * 6.);`);
      };
      mat.color.setScalar(3.4);
      return mat;
    }
    if (name === 'lumiere') { const mat = new THREE.MeshBasicMaterial({ vertexColors: true }); mat.color.setScalar(3); mat.name = name; return mat; }
    const glass = name === 'vitre';
    const mat = new THREE.MeshStandardMaterial(glass
      ? { color: 0x20303a, transparent: true, opacity: 0.24, roughness: 0.06, side: THREE.DoubleSide, depthWrite: false }
      : { vertexColors: true, roughness: 0.8, side: name === 'kit' ? THREE.DoubleSide : THREE.FrontSide });
    mat.name = name;
    mat.customProgramCacheKey = () => 'chalet-' + name;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.uniforms);
      sh.vertexShader = 'varying vec3 vChalet; varying vec2 vUvM;\n' + sh.vertexShader
        .replace('#include <project_vertex>', `
          vec4 site = vec4(transformed, 1.);
          #ifdef USE_INSTANCING
            site = instanceMatrix * site;
          #endif
          vChalet = site.xyz;
          vUvM = vec2(uv.x, 1. - uv.y);
          ${name === 'kit' ? 'vTint = mix(vec3(1.), aTint, step(.5, uv.x));' : ''}
          #include <project_vertex>`);
      // seules les parties marquées dans l'uv prennent la teinte de l'instance
      if (name === 'kit') {
        sh.vertexShader = 'attribute vec3 aTint; varying vec3 vTint;\n' + sh.vertexShader;
        sh.fragmentShader = 'varying vec3 vTint;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vTint;');
      }
      const common = `varying vec3 vChalet; varying vec2 vUvM; uniform float uTime; uniform vec3 uLamps[${lampCount}];
        ${NOISE_GLSL}
        vec3 embossed(vec3 n, float h) {
          vec3 p = -vViewPosition, sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx);
          float det = dot(sx, r1);
          return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
        }
        float indoors(vec3 p) {
          float a = step(-12.3, p.x) * step(p.x, -2.) * step(-9.8, p.z) * step(p.z, 7.8);
          float b = step(-2., p.x) * step(p.x, 9.) * step(-12.6, p.z) * step(p.z, 7.8);
          return max(a, b);
        }
      `;
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', common + 'void main() {')
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          float relief = 0., gloss = .8;
          { ${glass ? '' : SURFACE[name]} }
          ${glass ? '' : 'roughnessFactor = gloss; normal = embossed(normal, relief);'}`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          vec3 nw = inverseTransformDirection(normal, viewMatrix);
          ${glass ? `
          vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
          float rim = .05 + .7 * pow(1. - abs(dot(normalize(vViewPosition), normal)), 4.);
          vec3 seen = mix(vec3(.75, .8, .86), vec3(.16, .34, .68), smoothstep(-.02, .5, ray.y + .06 * noise(ray.xz * 9.)));
          reflectedLight.directDiffuse *= .3;
          totalEmissiveRadiance += seen * rim * 1.5;
          diffuseColor.a = clamp(.16 + rim * .75, 0., .8);` : `
          float room = indoors(vChalet);
          if (room > .5) {
            // le soleil n'entre que sous le linteau des baies
            reflectedLight.directDiffuse *= 1. - smoothstep(2.3, 2.45, vChalet.y);
            vec3 n = vec3(nw.x * ${COS.toFixed(5)} + nw.z * ${SIN.toFixed(5)}, nw.y, nw.z * ${COS.toFixed(5)} - nw.x * ${SIN.toFixed(5)});
            vec3 glow = vec3(.42, .37, .34);
            for (int i = 0; i < ${lampCount}; i++) {
              vec3 d = uLamps[i] - vChalet; float r = dot(d, d);
              if (r < 40.) glow += vec3(2.9, 1.75, .86) * (.35 + .65 * max(0., dot(n, d) / sqrt(r))) / (.55 + r) * (1. - r / 40.);
            }
            vec3 hearth = vec3(-7.6, .6, 5.) - vChalet; float r = dot(hearth, hearth);
            glow += vec3(3.4, 1.25, .32) * (.4 + .6 * max(0., dot(n, hearth) / sqrt(r))) / (.8 + r) * (.85 + .15 * sin(uTime * 11.) * sin(uTime * 7.3));
            vec3 day = vec3(.8, .92, 1.08);
            glow += day * (.95 * exp((vChalet.x - 9.) * .34) * (.6 + .4 * n.x) + .6 * exp((vChalet.z - 7.8) * .42) * (.6 + .4 * n.z) * smoothstep(-5.5, -3., vChalet.x)
              + .4 * exp((-12.6 - vChalet.z) * .42) * (.6 - .4 * n.z));
            float corner = smoothstep(-.1, .55, vChalet.y) * .3 + .7;
            reflectedLight.indirectDiffuse = glow * corner * diffuseColor.rgb;
          } else {
            // sous les débords de toit et au ras de la terrasse
            float porch = step(vChalet.y, 6.) * step(-6.4, vChalet.x) * step(vChalet.x, 9.4) * step(7.8, vChalet.z) * (1. - smoothstep(9.2, 11.6, vChalet.z));
            reflectedLight.indirectDiffuse *= 1. - .3 * porch;
            ${name === 'uni' || name === 'bardage' || name === 'pierre' ? 'reflectedLight.indirectDiffuse *= mix(.45, 1., smoothstep(-3.6, -.1, vChalet.y));' : ''}
          }`}`);
    };
    return mat;
  }

  /** Vrai si le point du monde est sur le plancher (salle ou terrasse). */
  floorAt(x: number, z: number) {
    const p = toLocal(x, z);
    return this.plan.floors.some(([x0, z0, x1, z1]) => p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1) ? FLOOR : null;
  }

  indoor(x: number, z: number) {
    const p = toLocal(x, z);
    return p.x > -12.3 && p.x < 9 && p.z > (p.x < -2 ? -9.8 : -12.6) && p.z < (p.x < -8.8 ? 6.3 : 7.8);
  }

  /** Repousse le marcheur hors des murs et du mobilier (repère du monde). */
  push(pos: THREE.Vector3, radius: number) {
    const p = toLocal(pos.x, pos.z);
    if (Math.abs(p.x) > 24 || Math.abs(p.z) > 24) return;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const [x0, z0, x1, z1] of this.plan.solids) {
        const qx = Math.min(Math.max(p.x, x0), x1), qz = Math.min(Math.max(p.z, z0), z1);
        const dx = p.x - qx, dz = p.z - qz, d = Math.hypot(dx, dz);
        if (d >= radius) continue;
        moved = true;
        if (d > 1e-5) { p.x = qx + dx / d * radius; p.z = qz + dz / d * radius; continue; }
        const out = [p.x - x0, x1 - p.x, p.z - z0, z1 - p.z], k = out.indexOf(Math.min(...out));
        if (k === 0) p.x = x0 - radius; else if (k === 1) p.x = x1 + radius; else if (k === 2) p.z = z0 - radius; else p.z = z1 + radius;
      }
      if (!moved) break;
    }
    const w = toWorld(p.x, 0, p.z, this.p); pos.x = w.x; pos.z = w.z;
  }

  /** Part du trajet libre entre deux points avant un mur (caméra). */
  clear(from: THREE.Vector3, to: THREE.Vector3, margin = 0.22) {
    const a = toLocal(from.x, from.z), b = toLocal(to.x, to.z);
    const dx = b.x - a.x, dz = b.z - a.z;
    let best = 1;
    for (const [x0, z0, x1, z1, tall] of this.plan.solids) {
      if (!tall) continue;
      let t0 = 0, t1 = 1;
      for (const [o, d, lo, hi] of [[a.x, dx, x0 - margin, x1 + margin], [a.z, dz, z0 - margin, z1 + margin]]) {
        if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) t0 = 2; continue; }
        const u = (lo - o) / d, v = (hi - o) / d;
        t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      }
      if (t0 <= t1 && t0 > 0) best = Math.min(best, t0);
    }
    return best;
  }

  update(dt: number, camera: THREE.Vector3, player: THREE.Vector3) {
    const d = camera.distanceTo(this.group.position);
    this.detail.visible = d < 520;
    this.uniforms.uTime.value += dt;
    if (d > 70 || dt <= 0) return;
    const t = this.uniforms.uTime.value, me = toLocal(player.x, player.z);
    const touched = new Set<THREE.InstancedMesh>();
    for (const it of this.moving) {
      const [pose, gx, , gz, yaw] = it.guest;
      const u = t + it.phase * 3, server = it.guest === this.barman;
      let a = yaw, nod = 0, lift = 0;
      if (it.part === 'head') {
        const away = Math.hypot(me.x - gx, me.z - gz);
        let look = Math.sin(u * 0.31) * 0.55 + Math.sin(u * 0.83 + 2) * 0.22;
        // on se retourne quand quelqu'un passe tout près
        const to = Math.atan2(me.x - gx, me.z - gz) - yaw, turn = Math.atan2(Math.sin(to), Math.cos(to));
        const notice = server ? this.serving : (1 - smoothstep(away, 1.3, 2.6)) * 0.8;
        look = lerp(look * (pose === 'Allonge' ? 0.45 : 1), THREE.MathUtils.clamp(turn, -1.15, 1.15), notice);
        a += look; nod = Math.sin(u * 1.7) * 0.05 + (pose === 'Allonge' ? -0.32 : 0.04);
      } else {
        // une gorgée de temps en temps
        const cycle = (u * 0.12) % 1, sip = it.guest[8] ? smoothstep(cycle, 0.6, 0.68) * (1 - smoothstep(cycle, 0.78, 0.86)) : 0;
        lift = -sip * 1.25 + Math.sin(u * 1.1) * 0.05;
        if (server) lift = -0.35 * this.serving + Math.sin(u * (2 + 2 * this.serving)) * 0.12;
        a += sip * 0.5;
      }
      it.mesh.setMatrixAt(it.slot, this.at(it.pivot.x, it.pivot.y, it.pivot.z, a, 0, 1, nod + lift));
      touched.add(it.mesh);
    }
    for (const mesh of touched) mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Cou et épaule droite de chaque posture. */
const JOINTS: Record<string, [[number, number, number], [number, number, number]]> = {
  Assis: [[0, 1.16, 0.01], [-0.21, 1.05, 0]],
  Allonge: [[0, 1.01, -0.3], [-0.21, 0.91, -0.25]],
  Debout: [[0, 1.5, 0.01], [-0.21, 1.4, 0]],
  Serveur: [[0, 1.5, 0.01], [-0.21, 1.4, 0]],
};
