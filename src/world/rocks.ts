import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { Loaded } from './data';
import { reach } from './lighten';
import { matte } from './matte';
import { NOISE_GLSL, uGrit } from './noise';
import { resend } from './tiles';

const STRIDE = 6; // x, y, z, taille, modèle, rotation
const MODELS = 6, CELL = 24, BLOCK = 700;

/** Modèles Blender de rochers et d'arbres (tools/nature.py), par nom. */
export async function natureModels() {
  const { scene } = await new GLTFLoader().loadAsync('data/nature.glb');
  const out = new Map<string, THREE.BufferGeometry>();
  scene.traverse(o => { if (o instanceof THREE.Mesh) out.set(o.name, o.geometry); });
  return out;
}

/** Rochers posés là où la neige ne tient pas : modèles fins autour du joueur, allégés au loin. */
export class Rocks {
  readonly group = new THREE.Group();
  readonly count: number;
  private near: THREE.InstancedMesh[] = [];
  private blocks: { mesh: THREE.InstancedMesh; x: number; z: number; reach: number }[] = [];
  private grid = new Map<number, number[]>();
  private matrices: Float32Array;
  private lastX = 1e9; private lastZ = 1e9;
  private radius: number; private light: boolean;
  private uniforms = { uFocus: { value: new THREE.Vector3() }, uNear: { value: 0 } };

  constructor(private L: Loaded, private models: Map<string, THREE.BufferGeometry>, quality: number) {
    const t = L.rocks; this.count = t.length / STRIDE;
    this.light = !quality;
    this.radius = quality > 1 ? 105 : quality > 0 ? 75 : 30;
    this.uniforms.uNear.value = this.radius - 16;
    this.matrices = new Float32Array(this.count * 16);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), turn = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), n = new THREE.Vector3();
    const up = THREE.Object3D.DEFAULT_UP, groups = new Map<string, number[]>();
    for (let i = 0; i < this.count; i++) {
      const o = i * STRIDE, size = t[o + 3], kind = t[o + 4];
      L.near.normal(t[o], t[o + 2], n, 2.5 + size);
      // couché à moitié dans la pente, enterré du côté amont
      p.set(t[o], L.near.height(t[o], t[o + 2]) - size * 0.22, t[o + 2]);
      q.setFromUnitVectors(up, n.lerp(up, 0.45).normalize()).multiply(turn.setFromAxisAngle(up, t[o + 5]));
      s.set(size, size * (0.75 + 0.5 * ((i * 0.618) % 1)), size);
      m.compose(p, q, s).toArray(this.matrices, i * 16);
      const cell = this.key(p.x, p.z);
      let list = this.grid.get(cell); if (!list) this.grid.set(cell, list = []); list.push(i);
      const big = size > 1.9 ? 1 : 0;
      const block = `${Math.floor(p.x / BLOCK)},${Math.floor(p.z / BLOCK)},${big},${kind < 3 ? 0 : 3}`;
      let rows = groups.get(block); if (!rows) groups.set(block, rows = []); rows.push(i);
    }
    const near = this.material(false, !quality), far = this.material(true, !quality);
    for (let k = 0; k < MODELS; k++) {
      const mesh = new THREE.InstancedMesh(models.get('Roche' + k)!, near, 900);
      mesh.count = 0; mesh.castShadow = quality > 0; mesh.receiveShadow = true; mesh.frustumCulled = false;
      this.near.push(mesh); this.group.add(mesh);
    }
    for (const [name, rows] of groups) {
      const [bx, bz, big, kind] = name.split(',').map(Number);
      const mesh = new THREE.InstancedMesh(models.get('RocheLoin' + kind)!, far, rows.length);
      rows.forEach((i, slot) => mesh.setMatrixAt(slot, m.fromArray(this.matrices, i * 16)));
      mesh.computeBoundingSphere(); if (this.light) mesh.userData.near = 60;
      this.blocks.push({ mesh, x: (bx + 0.5) * BLOCK, z: (bz + 0.5) * BLOCK, reach: big ? 3000 : 600 });
      this.group.add(mesh);
    }
  }

  /** Blocs posés à la main, toujours détaillés. */
  place(list: { m: THREE.Matrix4; kind: number }[]) {
    const mat = this.fixed ??= this.material(false, this.light, true);
    return Array.from({ length: MODELS }, (_, k) => list.filter(b => b.kind === k)).flatMap((own, k) => {
      if (!own.length) return [];
      const mesh = new THREE.InstancedMesh(this.models.get('Roche' + k)!, mat, own.length);
      own.forEach((b, i) => mesh.setMatrixAt(i, b.m)); mesh.castShadow = mesh.receiveShadow = true;
      return [mesh];
    });
  }
  /** Volume de roche sur mesure, dans la même matière. */
  carve(geometry: THREE.BufferGeometry) {
    const mesh = new THREE.InstancedMesh(geometry, this.fixed ??= this.material(false, this.light, true), 1);
    mesh.setMatrixAt(0, new THREE.Matrix4()); mesh.castShadow = mesh.receiveShadow = true; return mesh;
  }
  private fixed?: THREE.Material;

  private key(x: number, z: number) { return (Math.floor((x + 6000) / CELL) << 16) | Math.floor((z + 6000) / CELL); }

  private material(far: boolean, light: boolean, fixed = false) {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.94 });
    mat.customProgramCacheKey = () => 'rocher' + far + fixed;
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.uniforms, { uGrit, uLightT: this.L.light, uHalf: { value: this.L.near.half } });
      sh.vertexShader = 'uniform vec3 uFocus; uniform float uNear; varying vec3 vRock, vPlace;\n' + sh.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
        vec4 spot = instanceMatrix * vec4(0., 0., 0., 1.);
        vPlace = (instanceMatrix * vec4(transformed, 1.)).xyz;
        vRock = position * length(instanceMatrix[0].xyz);
        ${fixed ? '' : far ? 'if (distance(spot.xz, uFocus.xz) < uNear) gl_Position = vec4(0., 0., -2., 1.);' : 'if (distance(spot.xz, uFocus.xz) >= uNear) gl_Position = vec4(0., 0., -2., 1.);'}`);
      sh.fragmentShader = `uniform sampler2D uLightT; uniform float uHalf; varying vec3 vRock, vPlace;
        ${NOISE_GLSL}
        float weather(vec3 p, vec3 n, float f) {
          vec3 w = abs(n); w /= w.x + w.y + w.z;
          return noise(p.yz * f) * w.x + noise(p.xz * f + 5.) * w.y + noise(p.xy * f + 11.) * w.z;
        }
      ` + sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 nw = inverseTransformDirection(normal, viewMatrix);
${light ? `
        // téléphone : une seule projection, trois lectures
        vec3 side = abs(nw); vec2 pick = side.y > max(side.x, side.z) ? vRock.xz : side.x > side.z ? vRock.zy : vRock.xy;
        float big = noise(pick * 1.7), mid = noise(pick * 6.5), bed = noise(vec2(pick.x * .55, pick.y * 5.5 + big * 1.6));
        vec3 stone = diffuseColor.rgb * (.65 + .55 * bed + .3 * mid);
        stone = mix(stone, stone * vec3(1.42, 1.08, .74), smoothstep(.56, .82, big) * .7);` : `
        float px = length(fwidth(vPlace)), fine = 1. - smoothstep(.01, .09, px);
        float big = weather(vRock, nw, 1.7), mid = weather(vRock, nw, 6.5), tiny = weather(vRock, nw, 27.);
        // lits de schiste irréguliers, fractures, lichen et coulures d'oxyde
        vec3 lay = vec3(vRock.x * .55, vRock.y * 5.5 + big * 1.6, vRock.z * .55);
        float bed = weather(lay, nw, 1.), leaf = weather(lay, nw, 3.3);
        float crack = (1. - smoothstep(.0, .035 + fwidth(mid) * .7, abs(weather(vRock + 7., nw, 1.15) - .5))) * .7;
        vec3 stone = diffuseColor.rgb * (.5 + .55 * bed + .3 * leaf * fine + .3 * mid) * (1. - .55 * crack * fine);
        stone = mix(stone, stone * vec3(1.42, 1.08, .74), smoothstep(.56, .82, big) * .7);
        stone = mix(stone, vec3(.3, .31, .22), smoothstep(.64, .78, mid * .55 + tiny * .45) * .5 * fine);
        stone *= 1. + (tiny - .5) * .6 * fine;`}
        ${far || light ? '' : `{
          float h = (.03 * mid + .03 * leaf + .011 * tiny - .03 * crack) * (1. - smoothstep(.004, .04, px));
          vec3 p = -vViewPosition, sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          normal = normalize(abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
        }`}
        // neige retenue sur les replats
        float hold = smoothstep(.8, .9, nw.y + (big - .5) * .5 + (mid - .5) * .22);
        diffuseColor.rgb = mix(stone, vec3(.9, .93, .97), hold);
        roughnessFactor = mix(.94, .8, hold);`)
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float open = texture(uLightT, (vPlace.xz + uHalf) / (2. * uHalf)).r;
          reflectedLight.directDiffuse *= open; reflectedLight.directSpecular *= open;`);
    };
    return light ? matte(mat) : mat;
  }

  update(focus: THREE.Vector3, camera: THREE.Vector3) {
    for (const b of this.blocks) b.mesh.visible = Math.hypot(b.x - camera.x, b.z - camera.z) < b.reach * reach() * (this.light ? 0.65 : 1) + BLOCK * 0.7;
    if (Math.hypot(focus.x - this.lastX, focus.z - this.lastZ) < 14) return;
    this.lastX = focus.x; this.lastZ = focus.z;
    this.uniforms.uFocus.value.copy(focus);
    const n = Array(MODELS).fill(0), r = Math.ceil(this.radius / CELL), t = this.L.rocks;
    const cx = Math.floor((focus.x + 6000) / CELL), cz = Math.floor((focus.z + 6000) / CELL);
    for (let x = cx - r; x <= cx + r; x++) for (let z = cz - r; z <= cz + r; z++) {
      for (const i of this.grid.get((x << 16) | z) ?? []) {
        const k = t[i * STRIDE + 4], mesh = this.near[k];
        if (n[k] < mesh.instanceMatrix.count) mesh.instanceMatrix.array.set(this.matrices.subarray(i * 16, i * 16 + 16), n[k]++ * 16);
      }
    }
    this.near.forEach((mesh, k) => { mesh.count = n[k]; resend(mesh.instanceMatrix, n[k]); });
  }

  /** Rocher touché dans un rayon r. */
  hit(x: number, z: number, r: number) {
    const t = this.L.rocks, cx = Math.floor((x + 6000) / CELL), cz = Math.floor((z + 6000) / CELL);
    for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gz = cz - 1; gz <= cz + 1; gz++) {
      for (const i of this.grid.get((gx << 16) | gz) ?? []) {
        const o = i * STRIDE, size = t[o + 3];
        if (size < 0.55) continue;                 // affleurement : on passe dessus
        if (this.L.near.over && size * 0.8 < this.L.near.over(t[o], t[o + 2])) continue;   // enfoui sous la poudreuse
        const d = Math.hypot(t[o] - x, t[o + 2] - z), trunk = size * 0.85;
        if (d < r + trunk) return { x: t[o], z: t[o + 2], d, trunk };
      }
    }
    return null;
  }
}
