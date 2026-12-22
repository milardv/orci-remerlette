import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Avatar } from '../player/avatar';
import { DEFAULT } from '../player/look';
import type { Pose } from '../player/avatar';

const KINDS = ['Haut', 'Bas', 'Casque', 'Gants', 'Peau', 'Monture', 'Chaussure', 'Ski'], LEAN = 0.5, SEAT = 0.42, MAX = 64;
const BASE = { crouch: 0.42, lean: 0, tuck: 0, pole: 0, t: 0 };
const POSES: Pose[] = [{ ...BASE, mode: 'ski' }, { ...BASE, mode: 'ski', lean: -LEAN }, { ...BASE, mode: 'ski', lean: LEAN }, { ...BASE, crouch: 0, sit: 1, mode: 'chair' }];

/** Figurants proches : quatre attitudes du skieur modelé, mélangées par la carte graphique. */
export class Extras {
  readonly mesh: THREE.InstancedMesh;
  private info = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4);
  private color = new THREE.Color();

  constructor() {
    const model = new Avatar(DEFAULT), hip = new THREE.Vector3();
    const [stand, left, right, sit] = POSES.map(p => {
      model.pose(p);
      const parts = model.freeze('Figurant');
      if (p.mode === 'chair') { model.seat(hip); for (const { points } of parts) for (let i = 0; i < points.length; i += 3) { points[i + 1] += SEAT - hip.y; points[i + 2] -= hip.z; } }
      return parts;
    });
    model.dispose();
    const geometry = mergeGeometries(stand.map((part, k) => {
      const g = new THREE.BufferGeometry(), n = part.points.length / 3, rest = part.geometry.attributes.position, c = part.geometry.attributes.color, paint = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) paint.set([KINDS.indexOf(part.kind), 0.42 + 0.58 * c.getX(i), rest.getX(i) / 8192, rest.getY(i) / 8192], i * 4);
      g.setIndex(part.geometry.index);
      const add = (name: string, points: Float32Array) => g.setAttribute(name, new THREE.BufferAttribute(points, 3));
      add('position', part.points); g.computeVertexNormals();
      const seated = new THREE.BufferGeometry(); seated.setIndex(g.index); seated.setAttribute('position', new THREE.BufferAttribute(sit[k].points, 3)); seated.computeVertexNormals();
      add('aLeft', left[k].points); add('aRight', right[k].points); add('aSit', sit[k].points); g.setAttribute('aSitN', seated.attributes.normal);
      g.setAttribute('aPaint', new THREE.BufferAttribute(paint, 4));
      return g;
    }))!;
    const blend = (depth: boolean) => (sh: THREE.WebGLProgramParametersWithUniforms) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute vec3 aLeft, aRight, aSit, aSitN; attribute vec4 aPaint, aInfo; varying vec4 vPaint; varying vec2 vWear;
void main() { vPaint = aPaint; vWear = aInfo.zw;`)
        .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
  float tip = aInfo.x * 0.6; objectNormal = vec3(objectNormal.x * cos(tip) + objectNormal.y * sin(tip), objectNormal.y * cos(tip) - objectNormal.x * sin(tip), objectNormal.z);
  objectNormal = mix(objectNormal, aSitN, aInfo.y);`)
        .replace('#include <begin_vertex>', `float way = aInfo.x / ${LEAN.toFixed(2)};
  vec3 transformed = mix(mix(position, way < 0.0 ? aLeft : aRight, min(1.15, abs(way))), aSit, aInfo.y);`);
      if (depth) return;
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec4 vPaint; varying vec2 vWear;\nvoid main() {')
        .replace('#include <color_fragment>', `
  vec3 coat = vColor.rgb, c = coat; float k = floor(vPaint.x + 0.5), w = vWear.x;
  if (k < 0.5) { if (w < 1.0) c = mix(coat, coat * 0.28, smoothstep(1.33, 1.34, vPaint.w - abs(vPaint.z) * 0.2)); else if (w < 2.0) c = mix(coat, vec3(0.86), 1.0 - smoothstep(0.02, 0.026, abs(vPaint.w - 1.3))); else if (w > 3.5) c = mix(coat, vec3(0.9, 0.75, 0.03), step(1.05, vPaint.w) * step(abs(vPaint.z), 0.17)); }
  else if (k < 1.5) c = vWear.y < 1.0 ? vec3(0.018, 0.03, 0.06) : vWear.y < 2.0 ? coat * 0.75 : vWear.y < 3.0 ? vec3(0.55, 0.56, 0.58) : vec3(0.12, 0.1, 0.08);
  else if (k < 2.5) c = w > 3.5 ? vec3(0.95, 0.6, 0.02) : mod(w, 2.0) < 1.0 ? vec3(0.82) : vec3(0.03);
  else if (k < 3.5) c = vec3(0.02); else if (k < 4.5) c = vec3(0.72, 0.44, 0.3); else if (k < 5.5) c = vec3(0.03, 0.035, 0.05);
  else if (k < 6.5) c = mod(w, 2.0) < 1.0 ? vec3(0.06) : vec3(0.7); else c = mix(coat, vec3(0.8), 0.25);
  diffuseColor.rgb = c * vPaint.y;`);
    };
    geometry.setAttribute('aInfo', this.info);
    const material = new THREE.MeshStandardMaterial({ roughness: 0.72 }); material.onBeforeCompile = blend(false);
    const mesh = this.mesh = new THREE.InstancedMesh(geometry, material, MAX);
    mesh.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }); mesh.customDepthMaterial.onBeforeCompile = blend(true);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.info.setUsage(THREE.DynamicDrawUsage);
    mesh.setColorAt(0, this.color); mesh.count = 0; mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  }

  begin() { this.mesh.count = 0; }
  /** `coat` : dessin de la veste (0..3), 4 pour un enfant de l'école ; `legs` : pantalon (0..3). Renvoie faux quand il n'y a plus de place. */
  add(place: THREE.Matrix4, jacket: number, lean: number, seat: number, coat: number, legs: number) {
    const { mesh, info } = this; if (mesh.count >= MAX) return false;
    mesh.setMatrixAt(mesh.count, place); mesh.setColorAt(mesh.count, this.color.setHex(jacket)); info.setXYZW(mesh.count++, lean, seat, coat, legs);
    return true;
  }
  end() { this.mesh.visible = this.mesh.count > 0; this.mesh.instanceMatrix.needsUpdate = this.mesh.instanceColor!.needsUpdate = this.info.needsUpdate = true; }
}
