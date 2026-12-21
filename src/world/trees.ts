import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Loaded } from './data';

const STRIDE = 6; // x, y, z, échelle, type (1 = mélèze), rotation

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

/** Pin cembro / pin à crochets enneigé, 1 unité = 1 m, ~13 m de haut. */
function pineGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.16, 0.3, 4, 6).translate(0, 2, 0);
  parts.push(colorize(trunk, new THREE.Color(0.22, 0.15, 0.11), new THREE.Color(0.22, 0.15, 0.11), -2, 1));
  const tiers = 6;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const r = 2.9 * (1 - f) + 0.45;
    const y = 2.2 + f * 9.2;
    const h = 2.6 - f * 0.9;
    const cone = new THREE.ConeGeometry(r, h, 16, 1, true);
    const p = cone.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) < 0) { // bord de l'étage : dentelé et tombant
        const branch = i % 17 % 16;
        const tip = branch % 2;
        const k = 0.72 + tip * 0.33 + rand(branch * 7 + t) * 0.22;
        p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); p.setY(i, p.getY(i) - tip * (0.24 + rand(branch + t * 13) * 0.5));
      }
    }
    cone.computeVertexNormals();
    cone.rotateY(t * 0.7).translate(0, y + h / 2, 0);
    parts.push(colorize(cone, new THREE.Color(0.075, 0.13, 0.085), new THREE.Color(0.93, 0.95, 0.98), 0.05, t * 31));
    // dessous de l'étage, sombre
    const under = new THREE.CircleGeometry(r * 0.92, 8).rotateX(Math.PI / 2).rotateY(t * 0.7).translate(0, y + 0.05, 0);
    parts.push(colorize(under, new THREE.Color(0.05, 0.08, 0.06), new THREE.Color(0.05, 0.08, 0.06), -2, t));
  }
  return mergeGeometries(parts.map(p => p.toNonIndexed()))!;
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
  private far: THREE.InstancedMesh;
  private lastX = 1e9; private lastZ = 1e9;
  private grid = new Map<number, number[]>();
  readonly count: number;
  nearRadius = 260;
  private shadowProxy: THREE.InstancedMesh;
  private farUniforms = { uCam: { value: new THREE.Vector3() }, uNearR: { value: 260 } };

  constructor(private L: Loaded, renderer: THREE.WebGLRenderer, private quality: number) {
    const t = L.trees; this.count = t.length / STRIDE;
    this.nearRadius = quality > 1 ? 280 : quality > 0 ? 190 : 130;
    this.farUniforms.uNearR.value = this.nearRadius;
    const lightTex = L.tex.light, half = L.near.half;

    const shade = (mat: THREE.Material, alphaVeil = false) => {
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uLightT = { value: lightTex }; sh.uniforms.uHalf = { value: half };
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform sampler2D uLightT; uniform float uHalf; varying float vSun;\nvoid main() {')
          .replace('#include <begin_vertex>', `#include <begin_vertex>
            vec4 ipos = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            vSun = texture(uLightT, (ipos.xz + uHalf) / (2.0 * uHalf)).r;`);
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vSun;\nvoid main() {')
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= vSun;');
        if (alphaVeil) sh.fragmentShader = sh.fragmentShader.replace('#include <alphatest_fragment>', '#include <alphatest_fragment>');
      };
      return mat;
    };

    const pineMat = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }));
    const twig = twigTexture(); twig.repeat.set(3, 2);
    const larchMat = shade(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, alphaMap: twig, alphaTest: 0.45, side: THREE.DoubleSide, alphaToCoverage: true }));
    const pine = pineGeometry(), larch = larchGeometry();
    // uv pour l'alphaMap du voile (le tronc et les branches gardent une uv pleine)
    for (const g of [larch]) {
      const p = g.attributes.position; const uv = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) { uv[i * 2] = Math.atan2(p.getZ(i), p.getX(i)) / 6.283 * 4; uv[i * 2 + 1] = p.getY(i) / 6; }
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    const maxNear = quality > 1 ? 14000 : quality > 0 ? 9000 : 5000;
    for (const [g, m] of [[pine, pineMat], [larch, larchMat]] as const) {
      const im = new THREE.InstancedMesh(g, m, maxNear);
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
    const atlas = this.bakeAtlas(renderer, [pine, larch], [pineMat, larchMat]);
    const quad = (u0: number) => {
      const a = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
      const b = a.clone().rotateY(Math.PI / 2);
      const g = mergeGeometries([a, b])!;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setX(i, u0 + uv.getX(i) * 0.5);
      return g;
    };
    const farMat = new THREE.MeshBasicMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide, alphaToCoverage: true });
    farMat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.farUniforms, { uLightT: { value: lightTex }, uHalf: { value: half } });
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform vec3 uCam; uniform float uNearR; uniform sampler2D uLightT; uniform float uHalf; varying float vSun; varying float vType;\nvoid main() {')
        .replace('#include <project_vertex>', `#include <project_vertex>
          vec4 ip = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          if (distance(ip.xz, uCam.xz) < uNearR) gl_Position = vec4(0.0, 0.0, -2.0, 1.0);
          vSun = texture(uLightT, (ip.xz + uHalf) / (2.0 * uHalf)).r;`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vSun;\nvoid main() {')
        .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(0.42, 1.0, vSun) * 1.45;');
    };
    // un seul InstancedMesh par type
    const counts = [0, 0];
    for (let i = 0; i < this.count; i++) counts[t[i * STRIDE + 4] > 0.5 ? 1 : 0]++;
    const farMeshes = [0, 1].map(k => {
      const g = quad(k * 0.5);
      const im = new THREE.InstancedMesh(g, farMat, counts[k]);
      im.frustumCulled = false; return im;
    });
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const ci = [0, 0];
    for (let i = 0; i < this.count; i++) {
      const k = t[i * STRIDE + 4] > 0.5 ? 1 : 0;
      const sc = t[i * STRIDE + 3];
      const hgt = k ? 17 : 13.5, wid = k ? 7.2 : 7.4;
      p.set(t[i * STRIDE], t[i * STRIDE + 1] - 0.3, t[i * STRIDE + 2]);
      q.setFromAxisAngle(up, t[i * STRIDE + 5]);
      s.set(wid * sc, hgt * sc, wid * sc);
      farMeshes[k].setMatrixAt(ci[k]++, m.compose(p, q, s));
      const cell = this.cellKey(p.x, p.z);
      let arr = this.grid.get(cell); if (!arr) this.grid.set(cell, arr = []); arr.push(i);
    }
    this.far = farMeshes[0];
    for (const f of farMeshes) this.group.add(f);
  }

  private cellKey(x: number, z: number) { return (Math.floor((x + 6000) / 20) << 16) | Math.floor((z + 6000) / 20); }

  private bakeAtlas(renderer: THREE.WebGLRenderer, geos: THREE.BufferGeometry[], mats: THREE.Material[]): THREE.Texture {
    const W = 1024, H = 1024;
    const rt = new THREE.WebGLRenderTarget(W, H, { samples: 4, colorSpace: THREE.SRGBColorSpace });
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xcfe3ff, 0xffffff, 1.4));
    const sun = new THREE.DirectionalLight(0xfff1df, 2.4); sun.position.set(0.4, 0.8, 0.6); scene.add(sun);
    const prevClear = renderer.getClearAlpha(), prevColor = renderer.getClearColor(new THREE.Color());
    renderer.setRenderTarget(rt);
    renderer.setClearColor(0x000000, 0); renderer.clear();
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -50, 50);
    const sizes = [[7.4, 13.5], [7.2, 17]];
    geos.forEach((g, k) => {
      const mat = (mats[k] as THREE.MeshStandardMaterial).clone();
      mat.onBeforeCompile = () => { };
      const mesh = new THREE.Mesh(g, mat); scene.add(mesh);
      const [w, h] = sizes[k];
      cam.left = -w / 2; cam.right = w / 2; cam.top = h; cam.bottom = 0; cam.position.set(0, 0, 10); cam.updateProjectionMatrix();
      renderer.setViewport(k * W / 2, 0, W / 2, H); renderer.setScissor(k * W / 2, 0, W / 2, H); renderer.setScissorTest(true);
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
    this.farUniforms.uCam.value.copy(focus);
    if (Math.hypot(focus.x - this.lastX, focus.z - this.lastZ) < 15) return;
    this.lastX = focus.x; this.lastZ = focus.z;
    const t = this.L.trees, R = this.nearRadius, R2 = R * R;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
    const c = [0, 0];
    let sp = 0;
    const cr = Math.ceil(R / 20);
    const cx0 = Math.floor((focus.x + 6000) / 20), cz0 = Math.floor((focus.z + 6000) / 20);
    for (let gx = cx0 - cr; gx <= cx0 + cr; gx++) for (let gz = cz0 - cr; gz <= cz0 + cr; gz++) {
      const arr = this.grid.get((gx << 16) | gz); if (!arr) continue;
      for (const i of arr) {
        const dx = t[i * STRIDE] - focus.x, dz = t[i * STRIDE + 2] - focus.z;
        if (dx * dx + dz * dz > R2) continue;
        const k = t[i * STRIDE + 4] > 0.5 ? 1 : 0;
        if (c[k] >= this.near[k].instanceMatrix.count) continue;
        const sc = t[i * STRIDE + 3];
        p.set(t[i * STRIDE], t[i * STRIDE + 1] - 0.3, t[i * STRIDE + 2]); q.setFromAxisAngle(up, t[i * STRIDE + 5]); s.setScalar(sc);
        this.near[k].setMatrixAt(c[k]++, m.compose(p, q, s));
        if ((dx * dx + dz * dz) < 90 * 90 && sp < this.shadowProxy.instanceMatrix.count) {
          s.setScalar(sc * (k ? 1.1 : 1)); this.shadowProxy.setMatrixAt(sp++, m.compose(p, q, s));
        }
      }
    }
    for (let k = 0; k < 2; k++) { this.near[k].count = c[k]; this.near[k].instanceMatrix.needsUpdate = true; }
    this.shadowProxy.count = sp; this.shadowProxy.instanceMatrix.needsUpdate = true;
  }

  /** Arbre le plus proche dans un rayon (collisions). Renvoie [dx, dz, distance, rayonTronc] ou null. */
  hit(x: number, z: number, r: number): { x: number; z: number; d: number; trunk: number } | null {
    const t = this.L.trees;
    const cx = Math.floor((x + 6000) / 20), cz = Math.floor((z + 6000) / 20);
    let best: { x: number; z: number; d: number; trunk: number } | null = null;
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
      const arr = this.grid.get((gx << 16) | gz); if (!arr) continue;
      for (const i of arr) {
        const tx = t[i * STRIDE], tz = t[i * STRIDE + 2];
        const trunk = 0.35 * t[i * STRIDE + 3];
        const d = Math.hypot(tx - x, tz - z);
        if (d < r + trunk && (!best || d < best.d)) best = { x: tx, z: tz, d, trunk };
      }
    }
    return best;
  }
}
