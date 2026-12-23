import * as THREE from 'three';
import { reach as sharp } from './lighten';

/** Distance d'affichage par mètre de rayon : au-delà, l'objet fait moins de deux pixels. */
const REACH = 1000;
/** Distance où une forêt commence à s'éclaircir, un arbre n'y faisant plus que quelques pixels (m). */
const DENSE = 2200;
const items: { o: THREE.Object3D; c: THREE.Vector3; radius: number; size: number; all: number }[] = [];
const seen = new THREE.Vector3(Infinity, 0, 0);

/** Masque un objet immobile dès que ses détails, de rayon `size`, ne se voient plus. */
export function fade(o: THREE.Object3D, center: THREE.Vector3, radius: number, size: number) {
  items.push({ o, c: center.clone(), radius, size, all: 0 }); seen.x = Infinity;
}

/** Renvoie à la carte graphique les `count` premiers éléments seulement. */
export function resend(a: THREE.BufferAttribute, count: number) { a.clearUpdateRanges(); if (count) { a.addUpdateRange(0, count * a.itemSize); a.needsUpdate = true; } }

/** Objet qui ne bouge plus : sa position n'est plus recalculée à chaque image. */
export function freeze(o: THREE.Object3D) { o.updateMatrixWorld(true); o.updateMatrixWorld = () => { }; }

/** Découpe des exemplaires immobiles en carrés : hors champ ou trop loin, un carré n'est pas dessiné. */
export function split(mesh: THREE.InstancedMesh, cell: number, far = false) {
  const group = new THREE.Group(), cells = new Map<string, number[]>(), m = new THREE.Matrix4(), color = new THREE.Color(), { geometry } = mesh;
  for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m); const key = Math.floor(m.elements[12] / cell) + ',' + Math.floor(m.elements[14] / cell);
    const list = cells.get(key); if (list) list.push(i); else cells.set(key, [i]);
  }
  geometry.computeBoundingSphere();
  const own = Object.entries(geometry.attributes).filter(([, a]) => a instanceof THREE.InstancedBufferAttribute);
  for (const list of cells.values()) {
    // forêt : ordre mêlé, on peut n'en dessiner qu'une partie
    if (far) list.forEach((v, i) => { const k = Math.imul(i + 1, 0x9e3779b1) >>> 0, j = k % (i + 1); list[i] = list[j]; list[j] = v; });
    let geo = geometry, size = 0;
    if (own.length) {
      geo = new THREE.BufferGeometry(); geo.setIndex(geometry.index); geo.boundingSphere = geometry.boundingSphere;
      for (const [name, a] of Object.entries(geometry.attributes)) geo.setAttribute(name, a);
      for (const [name, a] of own) geo.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(i => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k)))), a.itemSize));
    }
    const part = new THREE.InstancedMesh(geo, mesh.material, list.length);
    list.forEach((i, k) => { mesh.getMatrixAt(i, m); part.setMatrixAt(k, m); size = Math.max(size, geometry.boundingSphere!.radius * m.getMaxScaleOnAxis()); if (mesh.instanceColor) { mesh.getColorAt(i, color); part.setColorAt(k, color); } });
    part.name = mesh.name; part.castShadow = mesh.castShadow; part.receiveShadow = mesh.receiveShadow; part.renderOrder = mesh.renderOrder;
    part.computeBoundingSphere(); part.matrixAutoUpdate = false;
    fade(part, part.boundingSphere!.center, part.boundingSphere!.radius, size);
    if (far) items[items.length - 1].all = list.length;
    group.add(part);
  }
  mesh.dispose();
  return group;
}

export function updateTiles(camera: THREE.Vector3) {
  if (seen.distanceToSquared(camera) < 25) return;
  seen.copy(camera);
  const k = sharp();
  for (const { o, c, radius, size, all } of items) {
    const d = c.distanceTo(camera) - radius; o.visible = d < size * REACH * k;
    if (all) (o as THREE.InstancedMesh).count = Math.ceil(all * Math.min(1, DENSE * Math.max(k, 0.5) / Math.max(1, d)));
  }
}

/** Champ de la caméra, avec de la marge : ce qui en sort n'est pas dessiné. */
export class View {
  private frustum = new THREE.Frustum(); private m = new THREE.Matrix4(); private ball = new THREE.Sphere();
  set(camera: THREE.PerspectiveCamera) {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
  }
  sees(p: THREE.Vector3, radius: number) { this.ball.center.copy(p); this.ball.radius = radius; return this.frustum.intersectsSphere(this.ball); }
}
