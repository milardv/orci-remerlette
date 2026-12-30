import * as THREE from 'three';
import { reach } from './lighten';
import type { Loaded } from './data';
import { NOISE_GLSL, uGrit } from './noise';
import { FLOW_GLSL, LAYER_GLSL, PASS_SIZE, periodicNoise, tile, type SnowCover } from './snow';
import { THROUGH_GLSL } from './shading';
import { matte } from './matte';
import { DIFF_COLOR } from './pistes';

const CH = 64;            // mailles par bloc
const LODS = 5;           // pas 1, 2, 4, 8, 16
const WIDE = [16, 32], WIDE_AT = [2200, 7000];   // blocs groupés du lointain : pas, et distance où ils commencent (m)
const RINGS = 4;          // anneaux fins autour du joueur, la maille double de l'un à l'autre
const TURN = [[1, 1], [-1, 1], [-1, -1], [1, -1]];   // quarts d'anneau, dans l'ordre des quarts de tour
const GROUP = 4;          // blocs écartés ensemble hors du champ, par côté
const PARTS = 8;          // carrés du relief lointain, par côté

/** Quart d'anneau, évidé de `hole` mailles près du centre ; chaque exemplaire porte son centre, sa maille et son quart de tour. */
function ringGeometry(hole: number, count: number, ring: number) {
  const half = ring / 2, n = half + 1, pos: number[] = [], idx: number[] = [];
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) pos.push(x, 0, z);
  for (let z = 0; z < half; z++) for (let x = 0; x < half; x++) {
    if (Math.max(x, z) + 0.5 < hole) continue;
    const a = z * n + x, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('aRing', new THREE.InstancedBufferAttribute(new Float32Array(count * 16), 4).setUsage(THREE.DynamicDrawUsage));
  g.setIndex(idx); g.instanceCount = 0;
  return g;
}

/** Géométrie d'un bloc : sommets en unités de maille, y = 1 pour la jupe. */
function chunkGeometry(step: number, size = CH): THREE.InstancedBufferGeometry {
  const n = size / step + 1;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) pos.push(x * step, 0, z * step);
  for (let z = 0; z < n - 1; z++) for (let x = 0; x < n - 1; x++) {
    const a = z * n + x, b = a + 1, c = a + n, d = c + 1;
    idx.push(a, c, b, b, c, d);
  }
  // jupes sur les 4 bords pour masquer les fissures entre niveaux de détail
  const edge = (list: number[]) => {
    const base = pos.length / 3;
    for (const i of list) pos.push(pos[i * 3], 1, pos[i * 3 + 2]);
    for (let k = 0; k < list.length - 1; k++) {
      const a = list[k], b = list[k + 1], c = base + k, d = base + k + 1;
      idx.push(a, b, c, b, d, c, a, c, b, b, c, d);
    }
  };
  const top = [], bottom = [], left = [], right = [];
  for (let i = 0; i < n; i++) { top.push(i); bottom.push((n - 1) * n + i); left.push(i * n); right.push(i * n + n - 1); }
  edge(top); edge(bottom); edge(left); edge(right);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  return g;
}

export const SNOW_GLSL = /* glsl */`
vec3 snowAlbedo(vec3 wp, vec4 sp, vec3 ortho, float slope, float dist, float n1, float n2, float n3, out float rough) {
  vec3 powder = vec3(0.86, 0.885, 0.93) * (0.95 + 0.05 * n1);
  // piste damée : grain plus gris, sillons de dameuse dans la ligne de pente
  vec3 groomed = vec3(0.83, 0.85, 0.89) * (0.96 + 0.04 * n2);
  vec3 col = mix(powder, groomed, sp.r);
  // traces de passages hors piste
  float tracks = smoothstep(0.62, 0.7, n3) * (1.0 - sp.r) * 0.05;
  col -= tracks;
  // rocher et éboulis : couleur de l'orthophoto désaturée, neige accrochée sur les replats
  // en plein hiver la neige tient jusque vers 45°, la roche ne perce que plus raide
  float rk = sp.b * smoothstep(0.5, 0.68, slope + 0.12 * (n1 - 0.5) + 0.1 * (n2 - 0.5));
  rk = max(rk, smoothstep(0.72, 0.88, slope + 0.14 * (n2 - 0.5)));
  vec3 rock = mix(vec3(dot(ortho, vec3(0.33))), ortho, 0.55) * 0.78;
  // vires et fissures plâtrées
  rock = mix(rock, powder * 0.92, 0.12 + 0.3 * smoothstep(0.45, 0.6, n2));
  col = mix(col, rock, clamp(rk, 0.0, 1.0));
  // sous-bois : neige plus terne ; au loin, la masse sombre des forêts
  col *= 1.0 - sp.g * 0.13;
  col = mix(col, vec3(0.36, 0.41, 0.43), sp.g * smoothstep(250.0, 1800.0, dist) * 0.65);
  // routes de station déneigées
  col = mix(col, vec3(0.42, 0.41, 0.4) * (0.9 + 0.2 * n2), clamp(sp.a * 1.3 - 0.15, 0.0, 0.85));
  rough = mix(mix(0.62, 0.5, sp.r), 0.9, rk);
  return col;
}
`;

/** Relief fin de la neige : pente, bosses, traces des skis. */
const RELIEF = /* glsl */`          // micro-relief de la neige, s'estompe au loin
          float fade = 1.0 - smoothstep(30.0, 400.0, dist);
          float a0 = 0.0, ax = 0.0, az = 0.0;
          float lod = log2(max(1.0, dist * 0.03));
          if (fade > 0.0) {
            const vec4 octaves = vec4(0.0, 0.85, 0.0, 0.15);
            vec2 q = vWP.xz * 1.7;
            a0 = dot(lumpAt(q, vec2(0.0), lod), octaves);
            ax = dot(lumpAt(q, vec2(6.0, 0.0), lod), octaves); az = dot(lumpAt(q, vec2(0.0, 6.0), lod), octaves);
          }
          vec2 uvSnow = vWP.xz * vec2(0.25, -0.25);
          mat2 rotation = mat2(0.8, 0.6, -0.6, 0.8);
          vec2 grain = texture(uSnowNormal, uvSnow).rg * 2.0 - 1.0;
          vec2 drifts = (texture(uSnowNormal, rotation * uvSnow * 0.31).rg * 2.0 - 1.0) * rotation;
          vec2 detail = mix(grain, drifts, 0.25 + 0.45 * a0) * (1.0 - smoothstep(12.0, 85.0, dist));
          // ondulations de neige soufflée, visibles de loin
          vec2 e2 = vec2(3.0, 0.0);
          float far = 1.0 - smoothstep(600.0, 3000.0, dist);
          float b0 = 0.0, bx = 0.0, bz = 0.0;
          if (far > 0.0) { b0 = noise(vWP.xz * 0.03); bx = noise((vWP.xz + e2.xy) * 0.03); bz = noise((vWP.xz + e2.yx) * 0.03); }
          wn = normalize(wn + vec3(a0 - ax, 0.0, a0 - az) * 1.8 * fade * (1.0 - gSp.r * 0.6)
                            + vec3(b0 - bx, 0.0, b0 - bz) * 2.2 * far * (1.0 - gSp.r * 0.7)
                            + vec3(detail.x, 0.0, -detail.y) * mix(0.48, 0.28, gSp.r));
          // couche de neige : épaisseur, bosses au bord des pistes, traces des skis
          vec4 cover = texture(uSnowMap, tuv);
          float edge = pisteEdge(cover);
          float close = 1.0 - smoothstep(160.0, 420.0, dist);
          vec4 lump = lumpAt(vWP.xz, vec2(0.0), lod);
          float keep = snowKeep(gSp);
          float pressed = 0.0;
          if (close > 0.0) {
            // écarts d'un texel exactement, sinon le pas du filtrage matériel dessine une trame
            vec2 one = vec2(1.0, 0.0), w = one * exp2(ceil(lod));
            vec3 track = trackAt(vWP.xz, vec2(0.0));
            float l0 = snowLayer(lump, track, cover, keep);
            vec2 grad = vec2(snowLayer(lumpAt(vWP.xz, w.xy, lod), track, cover, keep), snowLayer(lumpAt(vWP.xz, w.yx, lod), track, cover, keep)) - l0;
            grad /= 0.1 * w.x;
            if (dist < 70.0) grad += (vec2(snowLayer(lump, trackAt(vWP.xz, one.xy), cover, keep), snowLayer(lump, trackAt(vWP.xz, one.yx), cover, keep)) - l0) / 0.05;
            pressed = track.r;
            wn = normalize(mix(wn, gFlat, pressed * 0.7));
            wn = normalize(wn - vec3(grad.x, 0.0, grad.y) * close * wn.y);
          }`;
/** Le même pour les téléphones. */
const RELIEF_LIGHT = /* glsl */`          // une lecture par échelle : pentes calculées d'avance, sans les différences point à point
          float lod = log2(max(1.0, dist * 0.03)), fade = 1.0 - smoothstep(30.0, 400.0, dist), far = 1.0 - smoothstep(600.0, 3000.0, dist);
          vec4 lump = lumpAt(vWP.xz, vec2(0.0), lod), steep = textureLod(uLumpS, vWP.xz / 51.2, lod) * 2.0 - 1.0;
          mat2 rotation = mat2(0.8, 0.6, -0.6, 0.8);
          vec2 fold = (textureLod(uLumpS, vWP.xz / 30.1, lod).rg * 2.0 - 1.0) / 12.0 * fade;
          vec2 blown = (textureLod(uLumpS, rotation * vWP.xz / 290.0, max(0.0, lod - 2.5)).rg * 2.0 - 1.0) * rotation / 12.0 * far;
          vec2 detail = (texture(uSnowNormal, vWP.xz * vec2(0.25, -0.25)).rg * 2.0 - 1.0) * 0.6 * (1.0 - smoothstep(12.0, 85.0, dist));
          wn = normalize(wn - vec3(fold.x, 0.0, fold.y) * 9.2 * (1.0 - gSp.r * 0.6) - vec3(blown.x, 0.0, blown.y) * 16.0 * (1.0 - gSp.r * 0.7)
                            + vec3(detail.x, 0.0, -detail.y) * mix(0.48, 0.28, gSp.r));
          float a0 = 0.0, ax = 5.1 * fold.x, az = 5.1 * fold.y;
          vec4 cover = texture(uSnowMap, tuv);
          float edge = pisteEdge(cover), close = 1.0 - smoothstep(160.0, 420.0, dist), keep = snowKeep(gSp), pressed = 0.0;
          if (close > 0.0) {
            float rolled = rolledAt(edge), k = keep * cover.b, band = bumpBand(edge) * (0.45 + 0.75 * cover.r) * k;
            vec2 grad = (steep.rg / 12.0 * (mix((0.035 + 0.19 * cover.r) * uDepth.x, 0.13 * smoothstep(0.58, 0.9, cover.r), rolled) * k + 0.2 * band)
              + steep.ba / 1.2 * (mix(0.05 * uDepth.x, 0.02, rolled) * k + 0.1 * band)) / 0.1;
            if (dist < 60.0) {
              vec3 track = trackAt(vWP.xz, vec2(0.0));
              float l0 = snowLayer(lump, track, cover, keep);
              grad += (vec2(snowLayer(lump, trackAt(vWP.xz, vec2(1.0, 0.0)), cover, keep), snowLayer(lump, trackAt(vWP.xz, vec2(0.0, 1.0)), cover, keep)) - l0) / 0.05;
              pressed = track.r;
              wn = normalize(mix(wn, gFlat, pressed * 0.7));
            }
            wn = normalize(wn - vec3(grad.x, 0.0, grad.y) * close * wn.y);
          }`;

export class Terrain {
  readonly group = new THREE.Group();
  private rings: THREE.Mesh[] = [];
  private meshes: THREE.Mesh[] = [];
  private chunkAttr: THREE.InstancedBufferAttribute[] = [];
  private minMax: Float32Array; private groups: Float32Array;
  private nChunks: number;
  private frustum = new THREE.Frustum();
  private box = new THREE.Box3();
  private m = new THREE.Matrix4();
  uniforms: Record<string, THREE.IUniform>;

  /** Côté d'un anneau en mailles, et plus petite maille (m). */
  private ring: number; private cell: number;
  /** `level` 2 : tout est calculé au point ; 1 : relief fin lu dans des textures toutes prêtes, reflets simplifiés ; 0 : sans reflets, pour les téléphones. */
  constructor(private L: Loaded, markers: THREE.Vector4, snow: SnowCover, private level = 2) {
    const hf = L.near; this.ring = level > 1 ? 128 : 72; this.cell = level > 1 ? 0.1 : 0.18;
    this.nChunks = (hf.n - 1) / CH;
    const heightTex = new THREE.DataTexture(hf.data, hf.n, hf.n, THREE.RedFormat, THREE.FloatType);
    heightTex.minFilter = heightTex.magFilter = THREE.NearestFilter;
    heightTex.needsUpdate = true;

    this.minMax = new Float32Array(this.nChunks * this.nChunks * 2);
    for (let cz = 0; cz < this.nChunks; cz++) for (let cx = 0; cx < this.nChunks; cx++) {
      let lo = 1e9, hi = -1e9;
      for (let z = 0; z <= CH; z += 4) for (let x = 0; x <= CH; x += 4) {
        const v = hf.data[(cz * CH + z) * hf.n + cx * CH + x]; lo = Math.min(lo, v); hi = Math.max(hi, v);
      }
      const k = (cz * this.nChunks + cx) * 2; this.minMax[k] = lo - 30; this.minMax[k + 1] = hi + 5;
    }
    const row = Math.ceil(this.nChunks / GROUP); this.groups = new Float32Array(row * row * 2);
    for (let i = 0; i < row * row; i++) this.groups.set([1e9, -1e9], i * 2);
    for (let cz = 0; cz < this.nChunks; cz++) for (let cx = 0; cx < this.nChunks; cx++) {
      const g = (Math.floor(cz / GROUP) * row + Math.floor(cx / GROUP)) * 2, k = (cz * this.nChunks + cx) * 2;
      this.groups[g] = Math.min(this.groups[g], this.minMax[k]); this.groups[g + 1] = Math.max(this.groups[g + 1], this.minMax[k + 1]);
    }

    const snowNormal = new THREE.TextureLoader().load('data/snow_04_nor_gl_1k.jpg');
    snowNormal.wrapS = snowNormal.wrapT = THREE.RepeatWrapping;
    snowNormal.anisotropy = 4;
    this.uniforms = {
      uSnowNormal: { value: snowNormal },
      uMarkers: { value: markers },
      uHeight: { value: heightTex }, uN: { value: hf.n }, uCell: { value: hf.cell }, uHalf: { value: hf.half },
      uSplat: { value: L.tex.splat }, uLight: L.light, uNormalT: { value: L.tex.normal }, uOrtho: { value: L.tex.ortho },
      uSkirt: { value: 40 }, uSunVis: { value: 1 }, uTime: { value: 0 }, uSunDir: { value: new THREE.Vector3(...L.world.sun) },
      uGlow: { value: new THREE.Vector3() },
      uTint: { value: [...DIFF_COLOR, '#f4f7fa'].map(c => new THREE.Color(c)) },
      ...snow.uniforms,
    };
    const mat = this.surface(false), fine = this.surface(true);

    for (let l = 0; l < LODS + WIDE.length; l++) {
      const g = l < LODS ? chunkGeometry(1 << l) : chunkGeometry(WIDE[l - LODS], CH * GROUP);
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(this.nChunks * this.nChunks * 2), 2);
      attr.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aChunk', attr);
      g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mat);
      mesh.frustumCulled = false;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      // la neige coûte cher à ombrer : dessinée après ce qui la cache, du plus proche au plus lointain
      mesh.renderOrder = 11 + l;
      this.group.add(mesh);
      this.meshes.push(mesh); this.chunkAttr.push(attr);
    }
    // le premier anneau est plein, chacun des suivants entoure le précédent
    for (const g of [ringGeometry(0, 1, this.ring), ringGeometry(this.ring / 4 - 2, RINGS - 1, this.ring)]) {
      const mesh = new THREE.Mesh(g, fine);
      mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      mesh.renderOrder = 10;
      this.group.add(mesh); this.rings.push(mesh);
    }
  }

  /** Matériau de neige ; `fine` pour les anneaux en relief autour du joueur. */
  private surface(fine: boolean) {
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.6, metalness: 0 }), light = this.level < 2, relief = light ? RELIEF_LIGHT : RELIEF;
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uniforms, { uGrit });
      sh.vertexShader = sh.vertexShader
        .replace('void main() {', `attribute vec2 aChunk; attribute vec4 aRing; uniform sampler2D uHeight, uSplat; uniform float uN, uCell, uHalf, uSkirt; varying vec3 vWP;
${LAYER_GLSL}
void main() {`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0, 1.0, 0.0);')
        .replace('#include <begin_vertex>', fine ? `
          vec2 turned = aRing.w < 1.0 ? position.xz : aRing.w < 2.0 ? vec2(-position.z, position.x) : aRing.w < 3.0 ? -position.xz : vec2(position.z, -position.x);
          vec2 xz = aRing.xy + turned * aRing.z;
          vec2 g = clamp((xz + uHalf) / uCell, vec2(0.0), vec2(uN - 1.001));
          ivec2 i = ivec2(g); vec2 f = fract(g);
          float h10 = texelFetch(uHeight, i + ivec2(1, 0), 0).r, h01 = texelFetch(uHeight, i + ivec2(0, 1), 0).r;
          // mêmes triangles que le maillage du terrain
          float hgt = f.x + f.y < 1.0
            ? mix(texelFetch(uHeight, i, 0).r, h10, f.x) + (h01 - texelFetch(uHeight, i, 0).r) * f.y
            : texelFetch(uHeight, i + 1, 0).r + (h01 - texelFetch(uHeight, i + 1, 0).r) * (1.0 - f.x) + (h10 - texelFetch(uHeight, i + 1, 0).r) * (1.0 - f.y);
          vec2 uvs = (xz + uHalf) / (2.0 * uHalf);
          vec2 away = abs(xz - uTrackC);
          float raised = 1.0 - smoothstep(36.0, 49.0, max(away.x, away.y));
          vec4 ground = textureLod(uSplat, uvs, 0.0);
          vec4 laid = textureLod(uSnowMap, uvs, 0.0);
          hgt += uDepth.y * bedAt(laid) + raised * snowLayer(lumpAt(xz, vec2(0.0), 0.0), trackAt(xz, vec2(0.0)), laid, snowKeep(ground));
          vec3 transformed = vec3(xz.x, hgt, xz.y);
          vWP = transformed;` : `
          vec2 g = clamp(position.xz + aChunk, vec2(0.0), vec2(uN - 1.0));
          float hgt = texelFetch(uHeight, ivec2(g), 0).r;
          if (uDepth.y > 0.0) hgt += uDepth.y * bedAt(textureLod(uSnowMap, g / (uN - 1.0), 0.0));
          vec3 transformed = vec3(-uHalf + g.x * uCell, hgt - position.y * uSkirt, -uHalf + g.y * uCell);
          vWP = transformed;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', `uniform sampler2D uSplat, uLight, uNormalT, uOrtho; uniform float uHalf, uSunVis, uTime; uniform vec3 uSunDir; varying vec3 vWP;
${NOISE_GLSL}
${SNOW_GLSL}
${LAYER_GLSL}
${FLOW_GLSL}
uniform vec3 uGlow; uniform vec3 uTint[6];
uniform sampler2D uSnowNormal, uHeight, uLumpS; uniform float uCell;
uniform vec4 uMarkers;
// pente lissée du relief, pour les bosses absentes de la texture de normales
vec3 reliefNormal(vec2 p) {
  vec2 g = (p + uHalf) / uCell, f = fract(g); ivec2 i = ivec2(g);
  vec2 s = vec2(0.0);
  for (int z = 0; z < 2; z++) for (int x = 0; x < 2; x++) {
    ivec2 k = i + ivec2(x, z);
    vec2 d = vec2(texelFetch(uHeight, k + ivec2(1, 0), 0).r - texelFetch(uHeight, k - ivec2(1, 0), 0).r, texelFetch(uHeight, k + ivec2(0, 1), 0).r - texelFetch(uHeight, k - ivec2(0, 1), 0).r);
    s += d * mix(1.0 - f.x, f.x, float(x)) * mix(1.0 - f.y, f.y, float(z));
  }
  return normalize(vec3(-s.x, 2.0 * uCell, -s.y));
}
vec3 gWN; vec4 gBorder; float gSunVis; float gAO; vec4 gSp;
${THROUGH_GLSL}
void main() {`)
        .replace('#include <map_fragment>', `
          vec2 tuv = (vWP.xz + uHalf) / (2.0 * uHalf);
          gSp = texture(uSplat, tuv);
          vec4 li = texture(uLight, tuv);
          vec3 nt = texture(uNormalT, tuv).xyz;
          vec3 wn = vec3(nt.x * 2.0 - 1.0, 0.0, nt.y * 2.0 - 1.0);
          wn.y = sqrt(max(0.0, 1.0 - dot(wn.xz, wn.xz)));
          float dist = length(vViewPosition);
          vec3 faceNormal = normalize(cross(dFdx(vWP), dFdy(vWP)));
          float lateral = abs(vWP.z - uMarkers.w);
          float park = smoothstep(uMarkers.z - 55.0, uMarkers.z - 50.0, vWP.x)
            * (1.0 - smoothstep(uMarkers.x + 54.0, uMarkers.x + 60.0, vWP.x))
            * (1.0 - smoothstep(11.0, 15.0, lateral));
          wn = normalize(mix(wn, faceNormal, park));
          int code = int(texelFetch(uSnowMap, ivec2(tuv * vec2(textureSize(uSnowMap, 0))), 0).a * 255.0 + 0.5);
          float steepness = nt.z * 1.8;
          if ((code & 8) != 0 && park <= 0.0) {
            // relief façonné : chargé de neige, la roche d'origine ne ressort plus
            float loaded = smoothstep(0.004, 0.045, 1.0 - texture(uSnowMap, tuv).b);
            wn = reliefNormal(vWP.xz);
            steepness = mix(steepness, (1.0 - wn.y) * 0.9, loaded); gSp.b *= 1.0 - loaded; gSp.a *= 1.0 - loaded;
          }
          vec3 gFlat = wn;
          // neige fraîche : le damage et les plaques disparaissent dessous
          float fresh = uFresh * (1.0 - park); gSp.r = max(gSp.r * (1.0 - 0.9 * fresh), park);
${relief}
          // damage : sillons de la dameuse, bandes de passage, traces des autres skieurs
          float inside = 1.0 - smoothstep(-0.9, 0.3, edge), level = cover.r + 0.6 * fresh + (lump.g - 0.5) * 0.3 + (lump.b - 0.5) * 0.12;
          float cord = 0.0, groove = 0.0, churn = 0.0, furrow = 0.0, scraped = 0.0, seam = 0.0, stripe = 0.0;
          float covered = 1.0 - smoothstep(0.1, 0.8, fresh);
          float reachP = 1.0 - smoothstep(${light ? '120.0, 260.0' : '260.0, 700.0'}, dist);
          if (reachP > 0.0 && edge < 9.0 && park <= 0.0) {
            vec4 fl = pisteFlow(vWP.xz, uHalf);
            vec2 along = normalize(fl.zw + 1e-5), across = vec2(along.y, -along.x), jx = dFdx(vWP.xz), jy = dFdy(vWP.xz);
            float size = abs(dot(jx, across)) + abs(dot(jy, across)), firm = keep * cover.b;
            scraped = (1.0 - smoothstep(0.16, 0.36, level)) * inside * firm * covered;
            cord = inside * firm * covered * smoothstep(0.2, 0.4, level) * (1.0 - smoothstep(0.66, 0.86, level)) * (1.0 - pressed);
            // sillons fins tout près, puis stries larges qui portent la direction de loin
            float lane = fl.x / 4.6, bed = fract(lane) - 0.5, sharp = 1.0 - smoothstep(0.024, 0.052, size), wave = fl.x * 6.28319 / 0.09;
            furrow = 0.5 + 0.5 * cos(wave);
            float slopeC = sin(wave) * 0.34 * sharp * cord;
            ${light ? 'vec2 wide = noiseX(vec2(fl.x * 2.3, fl.y * 0.05)); float s0 = wide.x, s1 = s0 + 0.5 * wide.y;' : 'float s0 = noise(vec2(fl.x * 2.3, fl.y * 0.05)), s1 = noise(vec2((fl.x + 0.22) * 2.3, fl.y * 0.05));'}
            stripe = covered * (s0 - 0.5) * (1.0 - smoothstep(0.2, 0.6, size)) * inside;
            slopeC += covered * (s0 - s1) * 0.55 * inside * firm * (1.0 - smoothstep(0.2, 0.6, size));
            seam = smoothstep(0.455, 0.49, abs(bed)) * cord * (1.0 - smoothstep(0.1, 0.35, size));
            slopeC += sign(bed) * seam * 0.35;
            wn = normalize(wn + vec3(across.x, 0.0, across.y) * slopeC * (1.0 - 0.75 * scraped));
            furrow *= sharp * cord;
            // traces : denses sur la piste, rares au-delà du bourrelet
            vec2 uvp = fl.xy / vec2(${PASS_SIZE.map(v => v.toFixed(1)).join(', ')}), sx = vec2(dot(jx, across), dot(jx, along)), sy = vec2(dot(jy, across), dot(jy, along));
            const vec2 per = 1.0 / vec2(${PASS_SIZE.map(v => v.toFixed(1)).join(', ')});
            vec4 pass = textureGrad(uPass, uvp, sx * per, sy * per);
            float used = mix(0.3 * (1.0 - smoothstep(3.0, 9.0, edge)), 0.55 + 0.45 * smoothstep(0.4, 0.75, level + 0.2 * (lump.b - 0.5)), inside) * firm * reachP * (1.0 - pressed) * (1.0 - 0.6 * scraped) * (0.12 + 0.88 * covered);
            vec2 tilt = (pass.rg * 2.0 - 1.0) * used * 1.5;
            wn = normalize(wn + vec3(across.x * tilt.x + along.x * tilt.y, 0.0, across.y * tilt.x + along.y * tilt.y));
            groove = pass.b * used; churn = pass.a * used;
          }
          gWN = wn;
          gSunVis = mix(li.r, 1.0, 0.0) * uSunVis;
          gAO = mix(0.55, 1.0, li.g);
          float rough;
          vec3 alb = snowAlbedo(vWP, gSp, texture(uOrtho, tuv).rgb, steepness, dist, ${light ? 'noise(vWP.xz * 0.045), lump.b, 0.0' : 'fbm(vWP.xz * 0.045), noise(vWP.xz * 0.6), noise(vWP.xz * vec2(0.08, 0.5))'}, rough);
          if (park > 0.0 && lateral < 5.0) {
            vec3 along = vWP.x - uMarkers.xyz - lateral * 0.58;
            vec3 chevrons = min(abs(along - 2.5), abs(along - 5.0));
            float paint = 1.0 - smoothstep(0.23, 0.39, min(min(chevrons.x, chevrons.y), chevrons.z));
            alb = mix(alb, vec3(0.04, 0.32, 0.69), paint * (1.0 - smoothstep(4.5, 5.0, lateral)) * 0.88);
          }
          // peu de neige : herbe et cailloux affleurent hors piste, plaques dures et lisses sur piste
          float groomed = 1.0 - smoothstep(-1.0, 1.5, edge);
          float amount = cover.r + 0.5 * fresh + uDepth.y * bedAt(cover) + (lump.g - 0.5) * 0.22;
          float bare = (1.0 - smoothstep(0.03, 0.2, amount)) * (1.0 - groomed) * keep * cover.b * 0.6;
          vec4 blades = bare > 0.0 ? textureLod(uLump, vWP.xz / 7.3, lod + 2.8) : vec4(0.0);
          float tuft = smoothstep(0.7 - 0.3 * bare, 0.8 - 0.26 * bare, 0.3 * lump.a + 0.3 * lump.b + 0.4 * blades.a) * bare;
          vec3 grass = mix(vec3(0.23, 0.185, 0.105), vec3(0.3, 0.29, 0.27), smoothstep(0.45, 0.7, lump.g)) * (0.55 + 0.9 * blades.b);
          alb = mix(alb, grass, tuft * 0.85);
          float ice = scraped * (1.0 - pressed * 0.5) * (0.55 + 0.45 * smoothstep(0.35, 0.65, lump.b));
          alb = mix(alb, vec3(0.7, 0.785, 0.87), ice * 0.62);
          rough = mix(rough, 0.3, ice * 0.75);
          // fond des sillons et des traces à l'ombre, neige brassée plus claire
          alb *= 1.0 - vec3(0.17, 0.115, 0.05) * furrow - vec3(0.2, 0.135, 0.06) * min(1.0, groove * 1.2) - vec3(0.1, 0.07, 0.03) * seam;
          alb *= 1.0 + 0.09 * stripe;
          alb = mix(alb, vec3(0.93, 0.95, 0.985), min(1.0, churn) * 0.4 + inside * smoothstep(0.6, 0.85, level) * keep * 0.35);
          // neige épaisse plus claire, creux entre les bosses et traces plus bleus
          alb = mix(alb, vec3(0.9, 0.925, 0.96), smoothstep(0.55, 0.85, amount) * (1.0 - groomed) * keep * 0.6);
          alb *= 1.0 - vec3(0.2, 0.14, 0.07) * bumpBand(edge) * cover.b * keep * (1.0 - smoothstep(0.0, 0.4, lump.r)) * 0.6;
          alb *= 1.0 - vec3(0.16, 0.1, 0.045) * pressed;
          rough = mix(rough, 0.42, pressed * 0.6);
          // liseré lumineux du bord de piste, posé sur la neige
          float across = -edge / 2.8;
          int tint = code >> 5;
          gBorder = vec4(0.0);
          if (uGlow.z > 0.0 && tint > 0 && across > -0.03 && across < 1.0) {
            float line = (pow(1.0 - max(across, 0.0), 2.2) * 0.32 + 0.42 * smoothstep(0.2, 0.1, across)) * smoothstep(-0.03, 0.09, across);
            gBorder = vec4(mix(uTint[tint - 1], vec3(1.0), 0.12) * 1.35, 0.7 * line * smoothstep(190.0, 45.0, distance(vWP.xz, uGlow.xy)));
          }
          float relief = (a0 - ax + a0 - az) * (1.0 - smoothstep(5.0, 40.0, dist));
          diffuseColor.rgb = alb * (1.0 + relief * (0.38 - 0.24 * gSp.r) * (1.0 - pressed));
          float gRough = rough;`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          normal = normalize((viewMatrix * vec4(gWN, 0.0)).xyz);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          reflectedLight.directDiffuse *= gSunVis;
          reflectedLight.directSpecular *= gSunVis;
          // neige à l'ombre : forte lumière du ciel en altitude, teinte bleutée
          reflectedLight.indirectDiffuse *= gAO;
          reflectedLight.indirectSpecular *= gAO;
          // la neige laisse filer la lumière : passage à l'ombre adouci et bleuté, crêtes des bosses qui luisent à contre-jour
          reflectedLight.directDiffuse += directLight.color * gSunVis * diffuseColor.rgb * 0.31831 * (1.0 - gSp.b)
            * seep(gWN, uSunDir, normalize(cameraPosition - vWP), 0.32, vec3(0.42, 0.68, 0.95), 0.55 * smoothstep(0.35, 0.9, lump.r) * (1.0 - smoothstep(20.0, 160.0, dist)));
${this.level === 1 ? `// reflet du soleil rasant, sans l'éclairage physique complet
          vec3 toEye = normalize(cameraPosition - vWP), halfway = normalize(toEye + uSunDir);
          float shine = 2.0 / max(0.02, gRough * gRough * gRough * gRough), rim = 1.0 - max(dot(toEye, halfway), 0.0), rim2 = rim * rim;
          reflectedLight.directDiffuse += directLight.color * max(dot(gWN, uSunDir), 0.0) * gSunVis * (shine + 2.0) * 0.0398 * pow(max(dot(gWN, halfway), 0.0), shine) * (0.04 + 0.96 * rim2 * rim2 * rim);
          ` : ''}${this.level ? `// éclats de cristaux de neige au soleil
          if (length(vViewPosition) < 40.0) {
          vec3 V = normalize(cameraPosition - vWP);
          vec3 H = normalize(V + uSunDir);
          float gd = length(vViewPosition), gz = 24.0 / exp2(floor(log2(max(1.0, gd * 0.28))));
          vec2 gp = vWP.xz * gz, cell = floor(gp);
          float r = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
          float glint = step(0.994, r) * (1.0 - smoothstep(0.08, 0.3, length(fract(gp) - 0.5))) * pow(max(dot(gWN, H), 0.0), 30.0) * (1.0 - smoothstep(6.0, 40.0, gd));
          reflectedLight.${this.level > 1 ? 'directSpecular' : 'directDiffuse'} += vec3(glint * 6.0) * gSunVis * (1.0 - gSp.b); }` : ''}`)
        .replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, gBorder.rgb, gBorder.a);\n#include <opaque_fragment>');
    };
    // les deux variantes partagent le même texte de fonction : clé de programme distincte
    mat.customProgramCacheKey = () => fine ? 'neige-fine' : 'terrain';
    return light ? matte(mat) : mat;
  }

  /** Choisit le niveau de détail et filtre les blocs hors du champ. */
  update(camera: THREE.PerspectiveCamera, focus: THREE.Vector3, detail: boolean) {
    const hf = this.L.near;
    this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    this.frustum.setFromProjectionMatrix(this.m);
    this.rings.forEach((mesh, i) => {
      const attr = mesh.geometry.attributes.aRing as THREE.InstancedBufferAttribute; let n = 0;
      if (detail) for (let k = 0; k < attr.count / 4; k++) {
        const cell = this.cell * 2 ** (i + k), snap = cell * 2, x = Math.round(focus.x / snap) * snap, z = Math.round(focus.z / snap) * snap, reach = cell * this.ring / 2, y = hf.height(x, z), tall = 4 + reach * 1.6;
        // le quart resté dans le dos de la caméra n'est pas envoyé
        TURN.forEach(([sx, sz], q) => {
          this.box.min.set(Math.min(x, x + sx * reach), y - tall, Math.min(z, z + sz * reach)); this.box.max.set(Math.max(x, x + sx * reach), y + tall, Math.max(z, z + sz * reach));
          if (this.frustum.intersectsBox(this.box)) attr.setXYZW(n++, x, z, cell, q);
        });
      }
      mesh.visible = n > 0; (mesh.geometry as THREE.InstancedBufferGeometry).instanceCount = n; attr.needsUpdate = true;
    });
    const counts = new Array(LODS + WIDE.length).fill(0);
    const cs = CH * hf.cell;
    const cp = camera.position, sharp = reach();
    // par groupes de 8 × 8 blocs : la plupart sont écartés d'un coup
    for (let gz = 0; gz < this.nChunks; gz += GROUP) for (let gx = 0; gx < this.nChunks; gx += GROUP) {
      const g = (gz / GROUP * Math.ceil(this.nChunks / GROUP) + gx / GROUP) * 2;
      this.box.min.set(-hf.half + gx * cs, this.groups[g], -hf.half + gz * cs); this.box.max.set(-hf.half + (gx + GROUP) * cs, this.groups[g + 1], -hf.half + (gz + GROUP) * cs);
      if (!this.frustum.intersectsBox(this.box)) continue;
      const away = this.box.distanceToPoint(cp) / sharp;
      if (away > WIDE_AT[0]) {
        const l = LODS + (away > WIDE_AT[1] ? 1 : 0), a = this.chunkAttr[l].array as Float32Array;
        a[counts[l] * 2] = gx * CH; a[counts[l]++ * 2 + 1] = gz * CH; continue;
      }
      for (let cz = gz; cz < Math.min(gz + GROUP, this.nChunks); cz++) for (let cx = gx; cx < Math.min(gx + GROUP, this.nChunks); cx++) {
        const k = (cz * this.nChunks + cx) * 2;
        const x0 = -hf.half + cx * cs, z0 = -hf.half + cz * cs;
        this.box.min.set(x0, this.minMax[k], z0); this.box.max.set(x0 + cs, this.minMax[k + 1], z0 + cs);
        if (!this.frustum.intersectsBox(this.box)) continue;
        const d = this.box.distanceToPoint(cp);
        const e = d / sharp, lod = e < 100 ? 0 : e < 320 ? 1 : e < 800 ? 2 : e < 1700 ? 3 : 4;
        const a = this.chunkAttr[lod].array as Float32Array;
        a[counts[lod] * 2] = cx * CH; a[counts[lod] * 2 + 1] = cz * CH;
        counts[lod]++;
    }
    }
    for (let l = 0; l < counts.length; l++) {
      (this.meshes[l].geometry as THREE.InstancedBufferGeometry).instanceCount = counts[l];
      this.chunkAttr[l].needsUpdate = true;
      this.chunkAttr[l].clearUpdateRanges(); this.chunkAttr[l].addUpdateRange(0, counts[l] * 2);
    }
  }
}

/** Arêtes et barres rocheuses en texture répétable : pente (rg), hauteur (b). Même dessin que `crag`. */
function crags() {
  const N = 512, SPAN = 16, h = new Float32Array(N * N), out = new Uint8Array(N * N * 4);
  const fbm = (cells: number, seed: number) => { const o = [periodicNoise(cells, cells, seed), periodicNoise(cells * 2, cells * 2, seed + 1), periodicNoise(cells * 4, cells * 4, seed + 2)]; return (u: number, v: number) => 0.55 * o[0](u, v) + 0.3 * o[1](u, v) + 0.15 * o[2](u, v); };
  const wide = fbm(SPAN, 31), fine = fbm(SPAN * 3, 41);
  for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) h[z * N + x] = 0.62 * (1 - Math.abs(wide(x / N, z / N) * 2 - 1)) + 0.38 * (1 - Math.abs(fine(x / N, z / N) * 2 - 1));
  const at = (x: number, z: number) => h[(z & (N - 1)) * N + (x & (N - 1))], pack = (v: number) => Math.max(0, Math.min(255, 127.5 + 127.5 * v));
  for (let z = 0, o = 0; z < N; z++) for (let x = 0; x < N; x++, o += 4) { out[o] = pack((at(x + 1, z) - at(x - 1, z)) * 2); out[o + 1] = pack((at(x, z + 1) - at(x, z - 1)) * 2); out[o + 2] = 255 * at(x, z); }
  return tile(out, N);
}

/** Relief lointain (64 km) autour de la zone, version allégée du même ombrage. */
export class FarTerrain {
  readonly mesh = new THREE.Group();
  /** `level` sous 2 : rochers lus dans une texture ; 0 : une maille sur deux au-delà des premières crêtes, sans reflets. */
  constructor(L: Loaded, level = 2) {
    const hf = L.far, n = hf.n, light = level < 2;
    const pos = new Float32Array(n * n * 3);
    for (let z = 0; z < n; z++) for (let x = 0; x < n; x++) {
      const i = z * n + x;
      pos[i * 3] = -hf.half + x * hf.cell; pos[i * 3 + 1] = hf.data[i] - 4; pos[i * 3 + 2] = -hf.half + z * hf.cell;
    }
    const points = new THREE.BufferAttribute(pos, 3), side = Math.ceil((n - 1) / (level ? PARTS : 5));
    const nearHalf = L.near.half;
    const uCrag = { value: light ? crags() : null };
    // l'évidement central ne sert qu'aux carrés qui touchent la station : ailleurs, il ralentirait le tri des pixels cachés
    const surface = (hollow: boolean) => {
      const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75 });
      mat.customProgramCacheKey = () => 'lointain' + hollow;
      mat.onBeforeCompile = (sh) => {
        sh.uniforms.uGrit = uGrit; sh.uniforms.uCrag = uCrag;
        sh.uniforms.uFarN = L.farNormal;
        sh.uniforms.uOrthoF = { value: L.tex.orthoFar };
        sh.uniforms.uFarHalf = { value: hf.half };
        sh.uniforms.uNearHalf = { value: nearHalf };
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vWP;\nvoid main() {')
          .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0,1.0,0.0);')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;');
        sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D uFarN, uOrthoF, uCrag; uniform float uFarHalf, uNearHalf; varying vec3 vWP;
${NOISE_GLSL}
float crag(vec2 p) { return 0.62 * (1.0 - abs(fbm(p) * 2.0 - 1.0)) + 0.38 * (1.0 - abs(fbm(p * 3.1 + 7.0) * 2.0 - 1.0)); }
vec3 gWN; float gSun;
void main() {${hollow ? '\n  if (abs(vWP.x) < uNearHalf - 8.0 && abs(vWP.z) < uNearHalf - 8.0) discard;' : ''}`)
          .replace('#include <map_fragment>', `
          vec2 tuv = (vWP.xz + uFarHalf) / (2.0 * uFarHalf);
          vec4 fn = texture(uFarN, tuv);
          vec3 wn = vec3(fn.x * 2.0 - 1.0, 0.0, fn.y * 2.0 - 1.0); wn.y = sqrt(max(0.0, 1.0 - dot(wn.xz, wn.xz)));
          // arêtes, couloirs et barres rocheuses plus fins que la maille du relief lointain
          float gone = 1.0 - smoothstep(14000.0, 45000.0, length(vViewPosition));
          vec2 rp = vWP.xz * 0.0021 + 0.4 * vec2(noise(vWP.xz * 0.0009), noise(vWP.zx * 0.0011));
${light ? `          vec3 cut = texture(uCrag, rp / 16.0).xyz;
            float e0 = cut.z, ex = e0 + (cut.x * 2.0 - 1.0) * 0.4, ez = e0 + (cut.y * 2.0 - 1.0) * 0.4;` : `          float e0 = crag(rp), ex = crag(rp + vec2(0.05, 0.0)), ez = crag(rp + vec2(0.0, 0.05));`}
          float slope = 1.0 - wn.y, rough_ = smoothstep(0.03, 0.22, slope) * gone;
          wn = normalize(wn + vec3(e0 - ex, 0.0, e0 - ez) * 4.2 * rough_);
          gWN = wn; gSun = fn.z;
          slope = mix(slope, 1.0 - wn.y, 0.55) + (e0 - 0.72) * 0.5 * rough_;
          vec3 ortho = texture(uOrthoF, tuv).rgb;
          float n1 = ${light ? 'noise' : 'fbm'}(vWP.xz * 0.004);
          float snowLine = smoothstep(850.0, 1200.0, vWP.y + n1 * 250.0);
          vec3 col = vec3(0.95, 0.965, 0.99);
          float rk = 0.85 * smoothstep(0.36, 0.6, slope + (n1 - 0.5) * 0.22);
          col = mix(col, mix(vec3(dot(ortho, vec3(0.33))), ortho, 0.5) * 0.8, rk);
          // forêts sombres saupoudrées de neige
          col = mix(col, vec3(0.33, 0.38, 0.4), fn.w * 0.7);
          col = mix(mix(ortho * 0.9, vec3(0.8, 0.82, 0.84), 0.45), col, snowLine);
          diffuseColor.rgb = col;`)
          .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize((viewMatrix * vec4(gWN, 0.0)).xyz);')
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= gSun; reflectedLight.directSpecular *= gSun;');
      };
      return level ? mat : matte(mat);
    };
    const plain = surface(false), hollow = surface(true);
    // par carrés : seuls ceux du champ sont dessinés
    const box = new THREE.Box3(), p = new THREE.Vector3();
    for (let z0 = 0; z0 < n - 1; z0 += side) for (let x0 = 0; x0 < n - 1; x0 += side) {
      const idx: number[] = [], x1 = Math.min(n - 1, x0 + side), z1 = Math.min(n - 1, z0 + side); box.makeEmpty();
      for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) box.expandByPoint(p.fromArray(pos, (z * n + x) * 3));
      const s = !level && Math.max(Math.abs(box.min.x + box.max.x), Math.abs(box.min.z + box.max.z)) / 2 > nearHalf * 2.2 ? 2 : 1;
      for (let z = z0; z < z1; z += s) for (let x = x0; x < x1; x += s) {
        const e = Math.min(x1, x + s), f = Math.min(z1, z + s), a = z * n + x, b = z * n + e, c = f * n + x, d = f * n + e; idx.push(a, c, b, b, c, d);
      }
      if (Math.max(-box.min.x, box.max.x, -box.min.z, box.max.z) < nearHalf - 8) continue;
      const g = new THREE.BufferGeometry(); g.setAttribute('position', points); g.setIndex(idx);
      g.boundingBox = box.clone(); g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const inside = box.min.x < nearHalf && box.max.x > -nearHalf && box.min.z < nearHalf && box.max.z > -nearHalf;
      const part = new THREE.Mesh(g, inside ? hollow : plain); part.renderOrder = 20; this.mesh.add(part);
    }
  }
}
