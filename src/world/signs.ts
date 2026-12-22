import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { DIFF_COLOR, DIFF_NAME } from './pistes';
import { split } from './tiles';

export interface Marker { x: number; y: number; z: number; yaw: number; name: string; d: number; n: number; right: boolean; }
export interface Board { x: number; y: number; z: number; yaw: number; name: string; d: number; }

const CELL = 256, COLS = 8, FONT = '"Barlow Condensed", sans-serif';
const texture = (cv: HTMLCanvasElement) => { const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };

function wood() {
  const mat = new THREE.MeshStandardMaterial({ color: 0xa9835a, roughness: 0.85 });
  mat.onBeforeCompile = sh => {
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vW;\nvoid main() { vW = position;');
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vW;\nvoid main() {')
      .replace('#include <color_fragment>', '#include <color_fragment>\nfloat a = atan(vW.z, vW.x); diffuseColor.rgb *= 0.82 + 0.13 * sin(a * 5.0 + sin(vW.y * 3.1) * 1.2) + 0.09 * sin(a * 13.0 + vW.y * 1.7);');
  };
  return mat;
}

/** Jalons à disque : nom de la piste et numéro, qui décroît vers le bas. Celui de droite a la tête orange. */
export function markers(list: Marker[]) {
  const group = new THREE.Group(), names = [...new Set(list.map(m => m.name + '|' + m.d))], rows = THREE.MathUtils.ceilPowerOfTwo(Math.ceil(names.length / COLS));
  const cv = document.createElement('canvas'); cv.width = CELL * COLS; cv.height = CELL * rows;
  const g = cv.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle';
  names.forEach((key, i) => {
    const [name, d] = key.split('|'), x = i % COLS * CELL, y = Math.floor(i / COLS) * CELL;
    g.fillStyle = DIFF_COLOR[Number(d)]; g.fillRect(x, y, CELL, CELL);
    g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 7; g.beginPath(); g.arc(x + CELL / 2, y + CELL / 2, 116, 0, 7); g.stroke();
    g.fillStyle = '#fff'; g.font = `700 ${name.length > 14 ? 34 : 42}px ${FONT}`; g.fillText(name.toUpperCase(), x + CELL / 2, y + 74, 176);
  });
  const dg = document.createElement('canvas'); dg.width = 1024; dg.height = 128;
  const n = dg.getContext('2d')!; n.fillStyle = '#000'; n.fillRect(0, 0, 1024, 128); n.fillStyle = '#fff'; n.textAlign = 'center'; n.textBaseline = 'middle'; n.font = `700 124px ${FONT}`;
  for (let i = 0; i < 10; i++) n.fillText(String(i), i * 102.4 + 51.2, 70);
  const digits = new THREE.CanvasTexture(dg); digits.anisotropy = 4;

  const face = new THREE.CircleGeometry(0.31, 24).translate(0, 0, 0.066), back = face.clone().rotateY(Math.PI);
  const rim = new THREE.CylinderGeometry(0.31, 0.31, 0.03, 24, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.051);
  back.translate(0, 0, 0.102);
  rim.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(rim.attributes.position.count * 2).fill(0.04), 2));
  const disc = mergeGeometries([face, back, rim])!.translate(0, 2.22, 0), pole = new THREE.CylinderGeometry(0.037, 0.043, 2.75, 7).translate(0, 1.1, 0);
  const info = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
  const mat = new THREE.MeshStandardMaterial({ map: texture(cv), roughness: 0.42 });
  mat.onBeforeCompile = sh => {
    sh.uniforms.uDigits = { value: digits };
    sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec3 aInfo; varying vec2 vDisc; varying float vN;\nvoid main() { vDisc = uv; vN = aInfo.z;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = aInfo.xy + uv * vec2(${(1 / COLS).toFixed(6)}, ${(1 / rows).toFixed(6)});`);
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform sampler2D uDigits; varying vec2 vDisc; varying float vN;\nvoid main() {')
      .replace('#include <map_fragment>', `#include <map_fragment>
        float num = floor(vN + 0.5), two = step(10.0, num);
        vec2 dq = vec2((vDisc.x - 0.5) / 0.23 + 0.5 + 0.5 * two, (vDisc.y - 0.13) / 0.46);
        if (dq.y > 0.0 && dq.y < 1.0 && dq.x > 0.0 && dq.x < 1.0 + two) {
          float digit = dq.x < 1.0 && two > 0.5 ? floor(num / 10.0) : mod(num, 10.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), textureGrad(uDigits, vec2((digit + 0.06 + 0.88 * fract(dq.x)) * 0.1, dq.y), dFdx(vDisc) * 0.4, dFdy(vDisc) * 2.0).r);
        }`);
  };
  const discs = new THREE.InstancedMesh(disc, mat, list.length), poles = new THREE.InstancedMesh(pole, wood(), list.length);
  const right = list.filter(m => m.right), tips = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.047, 0.047, 0.34, 7).translate(0, 1.72, 0), new THREE.MeshStandardMaterial({ color: 0xff5a14, roughness: 0.6 }), right.length);
  const m4 = new THREE.Matrix4(), lean = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  let r = 0;
  list.forEach((m, i) => {
    const k = names.indexOf(m.name + '|' + m.d), wild = Math.sin(m.x * 12.9 + m.z * 78.2) * 43758.5, a = wild - Math.floor(wild);
    // un piquet planté à la main n'est jamais tout à fait droit
    m4.compose(p.set(m.x, m.y - 0.25 * a, m.z), q.setFromEuler(lean.set((a - 0.5) * 0.12, m.yaw + (a - 0.5) * 0.35, (a * 7 % 1 - 0.5) * 0.12, 'YXZ')), one);
    discs.setMatrixAt(i, m4); poles.setMatrixAt(i, m4); if (m.right) tips.setMatrixAt(r++, m4);
    info.setXYZ(i, k % COLS / COLS, 1 - (Math.floor(k / COLS) + 1) / rows, m.n);
  });
  disc.setAttribute('aInfo', info);
  for (const mesh of [discs, poles, tips]) { mesh.castShadow = true; group.add(split(mesh, 400)); }
  return group;
}

/** Panneaux directionnels : planche de bois au nom de la piste et flèche à sa couleur, sur un poteau. */
export function boards(list: Board[]) {
  const group = new THREE.Group(), byName = new Map<string, Board[]>();
  for (const b of list) byName.set(b.name + '|' + b.d, [...byName.get(b.name + '|' + b.d) ?? [], b]);
  const post = new THREE.InstancedMesh(mergeGeometries([new THREE.CylinderGeometry(0.075, 0.085, 2.75, 9).translate(0, 1.2, -0.09), new THREE.CylinderGeometry(0.02, 0.075, 0.05, 9).translate(0, 2.6, -0.09)])!, wood(), list.length);
  const m4 = new THREE.Matrix4(); let k = 0;
  const arrow = (g: CanvasRenderingContext2D, y: number, h: number, inset: number) => { g.beginPath(); g.moveTo(8 + inset, y + h / 2); g.lineTo(60 + inset, y + inset); g.lineTo(504 - inset, y + inset); g.lineTo(504 - inset, y + h - inset); g.lineTo(60 + inset, y + h - inset); g.closePath(); };
  for (const items of byName.values()) {
    const { name, d } = items[0], cv = document.createElement('canvas'); cv.width = 512; cv.height = 256;
    const g = cv.getContext('2d')!; g.textBaseline = 'middle'; g.textAlign = 'center';
    g.fillStyle = '#7d5836'; arrow(g, 8, 128, 0); g.fill(); g.save(); g.clip();
    for (let i = 0; i < 46; i++) { g.strokeStyle = `rgba(${i % 2 ? '45,26,12' : '205,160,110'},${0.1 + 0.12 * (i * 0.618 % 1)})`; g.lineWidth = 1 + i % 3; const y = 8 + i * 2.8; g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(150, y + 5 * Math.sin(i), 330, y - 6 * Math.cos(i * 1.7), 512, y + 3 * Math.sin(i * 2.1)); g.stroke(); }
    g.restore(); g.fillStyle = '#fff'; g.font = `700 76px ${FONT}`; g.fillText(name.toUpperCase(), 280, 76, 400);
    g.fillStyle = DIFF_COLOR[d]; arrow(g, 146, 102, 0); g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 5; arrow(g, 146, 102, 8); g.stroke();
    g.fillStyle = '#fff'; g.font = `600 54px ${FONT}`; g.fillText(`PISTE ${DIFF_NAME[d].toUpperCase()}`, 280, 200, 400);
    const front = new THREE.PlaneGeometry(1.5, 0.75), geo = mergeGeometries([front.clone().translate(0, 2.05, 0.02), front.clone().scale(-1, 1, 1).translate(0, 2.05, -0.02)])!;
    // le dos du panneau : même découpe, face retournée
    const mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ map: texture(cv), alphaTest: 0.5, roughness: 0.6, side: THREE.DoubleSide }), items.length);
    items.forEach((b, i) => { m4.makeRotationY(b.yaw).setPosition(b.x, b.y - 0.1, b.z); mesh.setMatrixAt(i, m4); post.setMatrixAt(k++, m4); });
    mesh.castShadow = true; group.add(split(mesh, 400));
  }
  post.castShadow = true; group.add(split(post, 400));
  return group;
}
