import * as THREE from 'three';
import type { Loaded } from './data';
import type { Terrain } from './terrain';
import { periodicNoise } from './snow';
import { NOISE_GLSL, uGrit } from './noise';

/** Lacs d'altitude au bord des pistes, contours OpenStreetMap (m). */
const LAKES: { name: string; pts: number[][] }[] = [
  { name: 'Lac des Sirènes', pts: [[2151, -2098], [2134, -2093], [2099, -2034], [2096, -2012], [2102, -1995], [2110, -1982], [2128, -1976], [2184, -1999], [2196, -2008], [2203, -2024], [2205, -2061], [2199, -2072], [2184, -2077], [2176, -2096], [2162, -2102]] },
  { name: 'Grand Lac des Estaris', pts: [[2302, -3730], [2263, -3704], [2267, -3694], [2267, -3675], [2263, -3659], [2245, -3645], [2237, -3644], [2214, -3622], [2204, -3610], [2197, -3594], [2191, -3575], [2189, -3448], [2196, -3407], [2194, -3370], [2197, -3360], [2201, -3359], [2208, -3374], [2212, -3379], [2216, -3379], [2233, -3353], [2241, -3350], [2259, -3356], [2264, -3354], [2276, -3325], [2287, -3318], [2295, -3305], [2302, -3301], [2316, -3303], [2333, -3313], [2352, -3306], [2366, -3308], [2394, -3330], [2402, -3341], [2428, -3361], [2454, -3388], [2478, -3405], [2493, -3407], [2509, -3385], [2521, -3377], [2557, -3435], [2569, -3484], [2561, -3494], [2559, -3551], [2549, -3575], [2529, -3581], [2525, -3623], [2518, -3632], [2508, -3640], [2475, -3647], [2431, -3662], [2402, -3676], [2388, -3687], [2377, -3708], [2366, -3719], [2346, -3725], [2324, -3739], [2310, -3737]] },
  { name: 'Lac Profond', pts: [[2313, -2687], [2310, -2692], [2301, -2692], [2296, -2685], [2287, -2683], [2288, -2650], [2296, -2613], [2305, -2597], [2304, -2586], [2330, -2563], [2356, -2559], [2354, -2579], [2362, -2594], [2364, -2605], [2350, -2624], [2342, -2659], [2335, -2672], [2328, -2673]] },
  { name: 'Petit lac du Gourou', pts: [[2053, -1149], [2045, -1146], [2053, -1124], [2081, -1126], [2081, -1137], [2062, -1148]] },
];
const { clamp, smoothstep } = THREE.MathUtils;
/** Largeur de rive où le relief rejoint la glace (m), portée du miroir (m) et finesse du masque (m). */
const SHORE = 7, SEEN = 420, GRAIN = 1.5, RISE = 0.03;

/** Réflexion plane, de plus en plus forte au ras de la glace, un peu diffuse sur le givre. */
const SEEN_GLSL = /* glsl */`          if (uClear > 0.0) {
            vec3 toEye = normalize(cameraPosition - vIce); float rim = 0.05 + 0.95 * pow(1.0 - toEye.y, 3.6); vec2 at = vInto.xy / vInto.w + gBend * vec2(0.6, 1.4), soft = vec2(0.0015, 0.005) * (0.5 + 3.0 * gFrost);
            vec3 seen = 0.4 * texture(uMirror, at).rgb + 0.2 * (texture(uMirror, at + soft).rgb + texture(uMirror, at - soft).rgb + texture(uMirror, at + vec2(-soft.x, soft.y)).rgb);
            gl_FragColor.rgb = mix(gl_FragColor.rgb, seen * vec3(0.8, 0.84, 0.86), uClear * clamp(rim + 0.12, 0.0, 0.88) * (1.0 - 0.72 * gFrost));
          }`;

interface Lake { name: string; level: number; x: number; z: number; w: number; h: number; nx: number; nz: number; edge: Float32Array; ice: Uint8Array; mesh?: THREE.Mesh; }

/** Lacs gelés : glace noire balayée par le vent entre des plaques de neige, où se reflètent les montagnes. */
export class Lakes {
  readonly group = new THREE.Group();
  private lakes: Lake[] = [];
  private mirror: THREE.WebGLRenderTarget | null = null; private eye = new THREE.PerspectiveCamera(); private beat = 0; private shown: Lake | null = null;
  private u = { uMirror: { value: null as THREE.Texture | null }, uInto: { value: new THREE.Matrix4() }, uClear: { value: 0 }, uTone: { value: new THREE.Color() }, uGrit };
  private box = new THREE.Box3(); private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private v = new THREE.Vector3(); private hidden: THREE.Object3D[] = [];

  constructor(L: Loaded) {
    LAKES.forEach(({ name, pts }, k) => {
      const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), x = Math.min(...xs) - SHORE, z = Math.min(...zs) - SHORE, w = Math.max(...xs) + SHORE - x, h = Math.max(...zs) + SHORE - z;
      const nx = Math.ceil(w / GRAIN), nz = Math.ceil(h / GRAIN), edge = new Float32Array(nx * nz), ice = new Uint8Array(nx * nz), heights: number[] = [];
      for (let j = 0, o = 0; j < nz; j++) for (let i = 0; i < nx; i++, o++) {
        const px = x + (i + 0.5) / nx * w, pz = z + (j + 0.5) / nz * h; let best = 1e9, inside = false;
        for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
          const [ax, az] = pts[a], [bx, bz] = pts[b], dx = bx - ax, dz = bz - az, t = clamp(((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
          best = Math.min(best, Math.hypot(px - ax - dx * t, pz - az - dz * t)); if ((az > pz) !== (bz > pz) && px < ax + dx * (pz - az) / dz) inside = !inside;
        }
        edge[o] = inside ? best : -best; if (inside) heights.push(L.near.height(px, pz));
      }
      heights.sort((a, b) => a - b); const level = heights[heights.length >> 1];
      // le vent dégage de longues plages et laisse des langues de neige en travers
      const u = w / 90, v = h / 90, wide = periodicNoise(Math.ceil(u * 4), Math.ceil(v * 3), 40 + k), tongue = periodicNoise(Math.ceil(u * 7), Math.ceil(v * 22), 50 + k), small = periodicNoise(Math.ceil(u * 26), Math.ceil(v * 34), 60 + k);
      for (let j = 0, o = 0; j < nz; j++) for (let i = 0; i < nx; i++, o++) {
        const a = i / nx, b = j / nz, n = 0.5 * wide(a, b) + 0.33 * tongue(a, b) + 0.17 * small(a, b); ice[o] = 255 * smoothstep(n, 0.355, 0.425) * smoothstep(edge[o] + 8 * (small(a, b) - 0.5), 1.5, 6);
      }
      const lake = { name, level, x, z, w, h, nx, nz, edge, ice }; this.lakes.push(lake);
      // le relevé garde quelques bosses de neige : la glace est plane
      const hf = L.near, d = hf.data, at = (q: number) => (q + hf.half) / hf.cell;
      for (let j = Math.ceil(at(z)); j <= at(z + h); j++) for (let i = Math.ceil(at(x)); i <= at(x + w); i++) {
        const e = this.read(lake, edge, i * hf.cell - hf.half, j * hf.cell - hf.half), o = j * hf.n + i; d[o] += (level - d[o]) * smoothstep(e, -SHORE, 0);
      }
    });
  }

  private find(x: number, z: number) { for (const l of this.lakes) if (x > l.x && x < l.x + l.w && z > l.z && z < l.z + l.h) return l; return null; }
  private read(l: Lake, a: Float32Array | Uint8Array, x: number, z: number) {
    const fx = clamp((x - l.x) / l.w * l.nx - 0.5, 0, l.nx - 1.001), fz = clamp((z - l.z) / l.h * l.nz - 0.5, 0, l.nz - 1.001), i = fx | 0, j = fz | 0, tx = fx - i, tz = fz - j, o = j * l.nx + i;
    return (a[o] * (1 - tx) + a[o + 1] * tx) * (1 - tz) + (a[o + l.nx] * (1 - tx) + a[o + l.nx + 1] * tx) * tz;
  }
  /** Surface plane et balayée, 0..1. */
  smoothed(x: number, z: number) { const l = this.find(x, z); return l ? smoothstep(this.read(l, l.edge, x, z), -2, 2) : 0; }
  /** Glace vive sous les skis, 0..1. */
  slick(x: number, z: number) { const l = this.find(x, z); return l ? this.read(l, l.ice, x, z) / 255 * 0.8 : 0; }

  /** Hauteur de la glace au-dessus du relief (m), sous les skis. */
  crust(x: number, z: number) { return this.slick(x, z) > 0.1 ? RISE + 0.015 : 0; }

  /** Pose la glace ; `mirrored` : les montagnes s'y reflètent, sinon seulement le ciel. */
  build(mirrored: boolean) {
    if (mirrored) {
      const t = this.mirror = new THREE.WebGLRenderTarget(4, 4, { samples: 0, depthBuffer: true, generateMipmaps: false });
      // mêmes couleurs finies qu'à l'écran : mêmes programmes que la vue principale
      t.texture.colorSpace = THREE.SRGBColorSpace; t.texture.internalFormat = 'RGBA8'; (t as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true; this.u.uMirror.value = t.texture;
    }
    for (const l of this.lakes) {
      const mask = new THREE.DataTexture(l.ice, l.nx, l.nz, THREE.RedFormat); mask.unpackAlignment = 1; mask.magFilter = THREE.LinearFilter; mask.minFilter = THREE.LinearMipmapLinearFilter; mask.generateMipmaps = true; mask.needsUpdate = true;
      const mat = new THREE.MeshStandardMaterial({ color: 0x0f2a38, roughness: 0.16, transparent: true, depthWrite: false });
      mat.customProgramCacheKey = () => 'lac' + mirrored;
      mat.onBeforeCompile = sh => {
        Object.assign(sh.uniforms, this.u, { uMask: { value: mask }, uPlot: { value: new THREE.Vector4(l.x, l.z, 1 / l.w, 1 / l.h) } });
        // un peu rapprochée de l'œil avec la distance : le relief simplifié du lointain ne passe pas devant
        sh.vertexShader = 'uniform mat4 uInto; varying vec4 vInto; varying vec3 vIce;\n' + sh.vertexShader.replace('#include <project_vertex>', `vec4 mvPosition = modelViewMatrix * vec4(transformed, 1.0); vIce = transformed; vInto = uInto * vec4(transformed, 1.0);
          vec4 lifted = mvPosition; lifted.xyz *= 1.0 - 0.02 * smoothstep(20.0, 260.0, -mvPosition.z); gl_Position = projectionMatrix * lifted;`);
        sh.fragmentShader = `uniform sampler2D uMask, uMirror; uniform vec4 uPlot; uniform float uClear; uniform vec3 uTone; varying vec4 vInto; varying vec3 vIce; float gRim, gFrost; vec2 gBend;
${NOISE_GLSL}
// fissures : frontières de cellules tirées au hasard
float cracks(vec2 p, float px) {
  vec2 i = floor(p), f = p - i; float a = 9.0, b = 9.0;
  for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) { vec2 o = vec2(x, y), c = i + o; float d = length(o + 0.15 + 0.7 * vec2(hash12(c), hash12(c + 31.7)) - f); if (d < a) { b = a; a = d; } else b = min(b, d); }
  return 1.0 - smoothstep(0.004, 0.014 + px * 1.5, b - a);
}
` + sh.fragmentShader.replace('#include <map_fragment>', `
          float ice = texture(uMask, (vIce.xz - uPlot.xy) * uPlot.zw).r; if (ice < 0.01) discard;
          vec2 p = vIce.xz; float px = length(fwidth(p)), near_ = 1.0 - smoothstep(0.15, 0.9, px);
          vec2 warp = p + 1.6 * vec2(noise(p * 0.35), noise(p * 0.35 + 9.0));
          float deep = noise(p * 0.09 + 3.0), big = cracks(warp * 0.13, px * 0.13), thin = cracks(warp * 0.55 + 4.0, px * 0.55) * near_;
          float air = smoothstep(0.7, 0.86, noise(p * 5.0) * 0.55 + noise(p * 1.3 + 7.0) * 0.45) * near_, dust = smoothstep(0.42, 0.8, noise(p * vec2(0.8, 2.3)) * 0.6 + noise(p * vec2(3.1, 7.0)) * 0.4);
          diffuseColor.rgb = mix(vec3(0.02, 0.05, 0.068), vec3(0.075, 0.165, 0.195), deep);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.55, 0.72, 0.78), clamp(big * 0.6 + thin * 0.35 + air * 0.5, 0.0, 1.0));
          // givre en langues, plus dense en bordure de plage
          gFrost = clamp(dust * 0.26 + 0.9 * (1.0 - smoothstep(0.25, 0.8, ice)) + big * 0.35, 0.0, 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.89, 0.95), gFrost * 0.75); diffuseColor.a = smoothstep(0.02, 0.35, ice);
          gBend = (vec2(noise(p * 0.7), noise(p * 0.7 + 5.0)) - 0.5) * 0.016 + vec2(big, thin) * 0.012;`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.12, 0.75, gFrost);')
          .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + (viewMatrix * vec4(gBend.x, 0.0, gBend.y, 0.0)).xyz);')
          .replace('#include <colorspace_fragment>', '#include <colorspace_fragment>\n' + (mirrored ? SEEN_GLSL : ''))
          // sans miroir ni reflet du ciel, la glace en prend au moins la couleur
          .replace('#include <opaque_fragment>', (mirrored ? '' : 'outgoingLight = mix(outgoingLight, uTone, (0.3 + 0.55 * pow(1.0 - normalize(cameraPosition - vIce).y, 3.0)) * (1.0 - 0.72 * gFrost));\n') + '#include <opaque_fragment>');
      };
      const g = new THREE.PlaneGeometry(l.w, l.h).rotateX(-Math.PI / 2).translate(l.x + l.w / 2, l.level + RISE, l.z + l.h / 2), mesh = l.mesh = new THREE.Mesh(g, mat);
      mesh.receiveShadow = true; mesh.renderOrder = 22; mesh.matrixAutoUpdate = false; this.group.add(mesh);
    }
    return this;
  }

  /** Lac visible depuis ici, ou rien. */
  private pick(camera: THREE.PerspectiveCamera) {
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let best: Lake | null = null, least = SEEN;
    for (const l of this.lakes) {
      this.box.min.set(l.x, l.level - 0.5, l.z); this.box.max.set(l.x + l.w, l.level + 0.5, l.z + l.h); const d = this.box.distanceToPoint(camera.position);
      if (d < least && camera.position.y > l.level + 0.2 && this.frustum.intersectsBox(this.box)) { best = l; least = d; }
    }
    return best;
  }

  /** Couleur du ciel pour la glace sans miroir. */
  tint(dome: THREE.HemisphereLight) { this.u.uTone.value.copy(dome.color).multiplyScalar(dome.intensity * 0.3); }
  /** Plus de miroir : ne pas garder à la surface une vue figée. */
  still() { this.u.uClear.value = 0; this.shown = null; }

  /** Redessine le reflet une image sur deux, seulement quand un lac est en vue. */
  reflect(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, terrain: Terrain, focus: THREE.Vector3, keep: THREE.Object3D[], width: number, height: number) {
    if (!this.mirror) return; camera.updateMatrixWorld();
    const lake = this.pick(camera), { eye, u } = this; u.uClear.value = lake ? 1 - smoothstep(this.box.set(this.v.set(lake.x, lake.level, lake.z), new THREE.Vector3(lake.x + lake.w, lake.level, lake.z + lake.h)).distanceToPoint(camera.position), SEEN * 0.6, SEEN) : 0;
    if (!lake) { this.shown = null; return; }
    if (this.shown === lake && this.beat++ % 2) return; this.shown = lake;
    const w = Math.max(64, Math.round(width * 0.42)), h = Math.max(64, Math.round(height * 0.42)); if (this.mirror.width !== w || this.mirror.height !== h) this.mirror.setSize(w, h);
    // œil symétrique par rapport à la glace
    const y = lake.level + RISE, look = camera.getWorldDirection(this.v); eye.position.set(camera.position.x, 2 * y - camera.position.y, camera.position.z); eye.up.set(0, 1, 0).applyQuaternion(camera.quaternion); eye.up.y *= -1;
    eye.fov = camera.fov; eye.aspect = camera.aspect; eye.near = camera.near; eye.far = camera.far; eye.lookAt(eye.position.x + look.x, eye.position.y - look.y, eye.position.z + look.z);
    eye.updateProjectionMatrix(); eye.updateMatrixWorld(); eye.projectionMatrix.copy(camera.projectionMatrix); eye.projectionMatrixInverse.copy(camera.projectionMatrixInverse);
    u.uInto.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(eye.projectionMatrix).multiply(eye.matrixWorldInverse);
    for (const o of scene.children) if (o.visible && !(o instanceof THREE.Light) && !keep.includes(o)) { o.visible = false; this.hidden.push(o); }
    terrain.update(eye, focus, false);
    const shadows = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.mirror); renderer.render(scene, eye); renderer.setRenderTarget(null); renderer.shadowMap.autoUpdate = shadows;
    for (const o of this.hidden) o.visible = true; this.hidden.length = 0;
    return true;
  }
}
