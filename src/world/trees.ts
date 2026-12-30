import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Loaded } from './data';
import { resend, split } from './tiles';
import { uShadow, uShine } from './hour';

const STRIDE = 6; // x, y, z, échelle, type, rotation

/** Espèces : largeur et hauteur du modèle, part des instances proches, cône d'ombre. */
const KINDS = [
  { w: 7.4, h: 13.8, share: 0.62, shadow: 1, trunk: 0.35 },      // sapin
  { w: 7.2, h: 17, share: 1, shadow: 1.1, trunk: 0.35 },         // mélèze
  { w: 6.6, h: 9.6, share: 0.16, shadow: 0, trunk: 0.22 },       // feuillu nu
  { w: 3, h: 2.5, share: 0.16, shadow: 0, trunk: 0 },            // buisson, traversé à ski
];

function rand(i: number) { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }

function colorize(g: THREE.BufferGeometry, base: THREE.Color, snow: THREE.Color, snowBias: number, seed: number) {
  g.computeVertexNormals();
  const n = g.attributes.normal, p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const s = THREE.MathUtils.smoothstep(n.getY(i) + (rand(i + seed) - 0.5) * 0.5 + snowBias, 0.25, 0.65);
    c.copy(base).multiplyScalar(0.8 + rand(i * 3 + seed) * 0.35).lerp(snow, s);
    col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Mélèze en hiver : sans aiguilles, couronne de rameaux brun orangé, ~17 m. */
function larchGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.1, 0.34, 15, 6).translate(0, 7.5, 0);
  parts.push(colorize(trunk, new THREE.Color(0.3, 0.2, 0.15), new THREE.Color(0.3, 0.2, 0.15), -2, 3));
  // branches horizontales tombantes en fines lames
  for (let i = 0; i < 24; i++) {
    const f = i / 24;
    const y = 3 + f * 13;
    const len = (1 - f) * 3.4 + 0.4;
    const b = new THREE.PlaneGeometry(len, 0.08 + (1 - f) * 0.6).rotateX(-Math.PI / 2);
    b.translate(len / 2, 0, 0).rotateZ(-0.25 - rand(i) * 0.25).rotateY(i * 2.39996).translate(0, y, 0);
    parts.push(colorize(b, new THREE.Color(0.36, 0.25, 0.17), new THREE.Color(0.9, 0.92, 0.95), -0.25, i * 5));
  }
  // voile de rameaux fins (donne le volume vu de loin)
  const veil = new THREE.ConeGeometry(2.8, 13, 8, 3, true).translate(0, 9.5, 0);
  parts.push(colorize(veil, new THREE.Color(0.42, 0.31, 0.22), new THREE.Color(0.85, 0.86, 0.88), -0.4, 77));
  return mergeGeometries(parts.map(p => p.toNonIndexed()))!;
}

function twigTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.clearRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(255,255,255,1)';
  for (let i = 0; i < 520; i++) {
    const x = rand(i) * 256, y = rand(i + 1000) * 256, l = 6 + rand(i + 2000) * 22, a = Math.PI / 2 + (rand(i + 3000) - 0.5) * 1.6;
    g.lineWidth = 0.8 + rand(i + 4000) * 1.4;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}

export class Forest {
  readonly group = new THREE.Group();
  private near: THREE.InstancedMesh[] = [];
  private lastX = 1e9; private lastZ = 1e9;
  private grid = new Map<number, number[]>();
  readonly count: number;
  nearRadius = 260;
  private shadowProxy: THREE.InstancedMesh;
  private farUniforms = { uCam: { value: new THREE.Vector3() }, uNearR: { value: 260 } };

  constructor(private L: Loaded, renderer: THREE.WebGLRenderer, quality: number, models: Map<string, THREE.BufferGeometry>) {
    const t = L.trees; this.count = t.length / STRIDE;
    this.nearRadius = quality > 1 ? 280 : quality > 0 ? 150 : 130;
    this.farUniforms.uNearR.value = this.nearRadius;
    const half = L.near.half;

    const shade = (mat: THREE.Material, alphaVeil = false) => {
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uLightT = L.light; sh.uniforms.uHalf = { value: half };
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform sampler2D uLightT; uniform float uHalf; varying float vSun;\nvoid main() {')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vec4 ipos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            vSun = texture(uLightT, (ipos.xz + uHalf) / (2.0 * uHalf)).r;`);
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vSun;\nvoid main() {')
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= vSun;\n// aiguilles et rameaux traversés par le soleil\nfloat through = max(dot(-geometryViewDir, directLight.direction), 0.0); reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * vSun * through * through * through * 0.16;');
        if (alphaVeil) sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>');
      };
      return mat;
    };

    const pineMat = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
    const bareMat = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    const twig = twigTexture(); twig.repeat.set(3, 2);
    const larchMat = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, alphaMap: twig, alphaTest: 0.45, side: THREE.DoubleSide, alphaToCoverage: true }));
    const pine = models.get('Sapin')!, larch = larchGeometry(), bare = models.get('Feuillu')!, bush = models.get('Buisson')!;
    // uv pour l'alphaMap du voile (le tronc et les branches gardent une uv pleine)
    for (const g of [larch]) {
      const p = g.attributes.position; const uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { uv[i * 2] = Math.atan2(p.getZ(i), p.getX(i)) / 6.283 * 4; uv[i * 2 + 1] = p.getY(i) / 6; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    const maxNear = quality > 1 ? 14000 : quality > 0 ? 9000 : 5000;
    const species = [[pine, pineMat], [larch, larchMat], [bare, bareMat], [bush, bareMat]] as const;
    for (const [k, [g, m]] of species.entries()) {
      const im = new THREE.InstancedMesh(g, m, Math.round(maxNear * KINDS[k].share));
      im.castShadow = false; im.receiveShadow = true; im.count = 0; im.frustumCulled = false;
      this.near.push(im); this.group.add(im);
    }

    // ombres : cônes simplifiés, invisibles à l'écran, seulement à proximité
    const proxyGeo = new THREE.ConeGeometry(2.6, 11, 6).translate(0, 7.5, 0);
    const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.shadowProxy = new THREE.InstancedMesh(proxyGeo, proxyMat, 3000);
    this.shadowProxy.castShadow = quality > 0; this.shadowProxy.count = 0; this.shadowProxy.frustumCulled = false;
    this.group.add(this.shadowProxy);

    // imposteurs : rendu des deux modèles dans un atlas
    const atlas = this.bakeAtlas(renderer, species.map(s => s[0]), species.map(s => s[1]));
    const quad = () => {
      const a = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
      const b = a.clone().rotateY(Math.PI / 2);
      const g = mergeGeometries([a, b])!;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) / KINDS.length);
      return g;
    };
    const farMat = new THREE.MeshBasicMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide, alphaToCoverage: true });
    farMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.farUniforms, { uLightT: L.light, uShine, uShadow, uHalf: { value: half } });
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float aKind; uniform vec3 uCam; uniform float uNearR; uniform sampler2D uLightT; uniform float uHalf; varying float vSun;\nvoid main() {')
        .replace('#include <uv_vertex>', `#include <uv_vertex>\n          vMapUv.x += aKind / ${KINDS.length.toFixed(1)};`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          if (distance(ip.xz, uCam.xz) < uNearR) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
          vSun = texture(uLightT, (ip.xz + uHalf) / (2.0 * uHalf)).r;`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vSun; uniform vec3 uShine, uShadow;\nvoid main() {')
        // les rameaux fins gardent leur densité au loin malgré la réduction de texture
        .replace('#include <map_fragment>', `#include <map_fragment>
          vec2 texel = vMapUv * vec2(textureSize(map, 0));
          diffuseColor.a *= 1.0 + 0.4 * max(0.0, 0.5 * log2(max(dot(dFdx(texel), dFdx(texel)), dot(dFdy(texel), dFdy(texel)))));
          diffuseColor.rgb *= (0.42 * uShadow + 0.58 * vSun * uShine) * 1.45;`);
    };
    // toutes les espèces dans le même lot
    const cross = quad(), kinds = new Float32Array(this.count); cross.setAttribute('aKind', new THREE.InstancedBufferAttribute(kinds, 1));
    const far = new THREE.InstancedMesh(cross, farMat, this.count);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < this.count; i++) {
      const k = t[i * STRIDE + 4], sc = t[i * STRIDE + 3];
      const { w: wid, h: hgt } = KINDS[k];
      p.set(t[i * STRIDE], t[i * STRIDE + 1] - 0.3, t[i * STRIDE + 2]);
      q.setFromAxisAngle(up, t[i * STRIDE + 5]);
      s.set(wid * sc, hgt * sc, wid * sc);
      kinds[i] = k; far.setMatrixAt(i, m.compose(p, q, s));
      const cell = this.cellKey(p.x, p.z);
      let arr = this.grid.get(cell); if (!arr) this.grid.set(cell, arr = []); arr.push(i);
    }
    this.group.add(split(far, 1400, true));
  }

  private cellKey(x: number, z: number) { return (Math.floor((x + 6000) / 20) << 16) | Math.floor((z + 6000) / 20); }

  private bakeAtlas(renderer: THREE.WebGLRenderer, geos: THREE.BufferGeometry[], mats: THREE.Material[]): THREE.Texture {
    const n = KINDS.length, W = 512 * n, H = 1024;
    const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0xffffff, 1.4));
    const sun = new THREE.DirectionalLight(0xfff1df, 2.4); sun.position.set(0.4, 0.8, 0.6); scene.add(sun);
    const prevClear = renderer.getClearAlpha(), prevColor = renderer.getClearColor(new THREE.Color());
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0); renderer.clear();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 50);
    geos.forEach((g, k) => {
      const mat = (mats[k] as THREE.MeshStandardMaterial).clone();
      mat.onBeforeCompile = () => { };
      const mesh = new THREE.Mesh(g, mat); scene.add(mesh);
      const { w, h } = KINDS[k];
      cam.left = -w / 2; cam.right = w / 2; cam.top = h; cam.bottom = 0; cam.position.set(0, 0, 10); cam.updateProjectionMatrix();
      renderer.setViewport(k * W / n, 0, W / n, H); renderer.setScissor(k * W / n, 0, W / n, H); renderer.setScissorTest(true);
      renderer.render(scene, cam);
      scene.remove(mesh);
    });
    renderer.setScissorTest(false);
    renderer.setRenderTarget(null);
    const size = renderer.getSize(new THREE.Vector2());
    renderer.setViewport(0, 0, size.x, size.y); renderer.setScissor(0, 0, size.x, size.y);
    renderer.setClearColor(prevColor, prevClear);
    rt.texture.generateMipmaps = true;
    return rt.texture;
  }

  update(cam: THREE.Vector3, focus: THREE.Vector3) {
    if (Math.hypot(focus.x - this.lastX, focus.z - this.lastZ) < 15) return;
    // même centre pour les arbres proches et lointains : aucun ne manque à la limite
    this.lastX = focus.x; this.lastZ = focus.z; this.farUniforms.uCam.value.copy(focus);
    const t = this.L.trees, R = this.nearRadius, R2 = R * R;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const c = KINDS.map(() => 0);
    let sp = 0;
    const cr = Math.ceil(R / 20);
    const cx0 = Math.floor((focus.x + 6000) / 20), cz0 = Math.floor((focus.z + 6000) / 20);
    for (let gx = cx0 - cr; gx <= cx0 + cr; gx++) for (let gz = cz0 - cr; gz <= cz0 + cr; gz++) {
      const arr = this.grid.get((gx << 16) | gz); if (!arr) continue;
      for (const i of arr) {
        const dx = t[i * STRIDE] - focus.x, dz = t[i * STRIDE + 2] - focus.z;
        if (dx * dx + dz * dz > R2) continue;
        const k = t[i * STRIDE + 4];
        if (c[k] >= this.near[k].instanceMatrix.count) continue;
        const sc = t[i * STRIDE + 3];
        p.set(t[i * STRIDE], t[i * STRIDE + 1] - 0.3, t[i * STRIDE + 2]); q.setFromAxisAngle(up, t[i * STRIDE + 5]); s.setScalar(sc);
        this.near[k].setMatrixAt(c[k]++, m.compose(p, q, s));
        if (KINDS[k].shadow && (dx * dx + dz * dz) < 90 * 90 && sp < this.shadowProxy.instanceMatrix.count) {
          s.setScalar(sc * KINDS[k].shadow); this.shadowProxy.setMatrixAt(sp++, m.compose(p, q, s));
        }
      }
    }
    for (let k = 0; k < KINDS.length; k++) { this.near[k].count = c[k]; resend(this.near[k].instanceMatrix, c[k]); }
    this.shadowProxy.count = sp; resend(this.shadowProxy.instanceMatrix, sp);
  }

  /** Arbre le plus proche dans un rayon (collisions). Renvoie [dx, dz, distance, rayonTronc] ou null. */
  hit(x: number, z: number, r: number): { x: number; z: number; d: number; trunk: number; top: number } | null {
    const t = this.L.trees;
    const cx = Math.floor((x + 6000) / 20), cz = Math.floor((z + 6000) / 20);
    let best: { x: number; z: number; d: number; trunk: number; top: number } | null = null;
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
      const arr = this.grid.get((gx << 16) | gz); if (!arr) continue;
      for (const i of arr) {
        const tx = t[i * STRIDE], tz = t[i * STRIDE + 2];
        const trunk = KINDS[t[i * STRIDE + 4]].trunk * t[i * STRIDE + 3];
        if (!trunk) continue;
        const d = Math.hypot(tx - x, tz - z);
        if (d < r + trunk && (!best || d < best.d)) best = { x: tx, z: tz, d, trunk, top: t[i * STRIDE + 1] + 0.8 * KINDS[t[i * STRIDE + 4]].h * t[i * STRIDE + 3] };
      }
    }
    return best;
  }
}
