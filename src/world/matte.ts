import * as THREE from 'three';

const done = new Map<THREE.Material, THREE.MeshLambertMaterial>();

/** Même matière sans reflets : l'éclairage par pixel coûte bien moins cher sur un téléphone. */
export function matte(old: THREE.MeshStandardMaterial) {
  let m = done.get(old); if (m) return m;
  m = new THREE.MeshLambertMaterial().copy(old as unknown as THREE.MeshLambertMaterial);
  m.specularMap = null; m.combine = THREE.MultiplyOperation; m.reflectivity = 1;
  if (!m.map) m.map = null;
  if (old.metalness) m.color.multiplyScalar(1 - old.metalness);
  const { onBeforeCompile } = old, key = old.customProgramCacheKey.bind(old);
  m.onBeforeCompile = (sh, renderer) => {
    onBeforeCompile.call(old, sh, renderer);
    if (/\broughnessFactor\b/.test(sh.fragmentShader)) sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'float roughnessFactor, metalnessFactor;\nvoid main() {');
  };
  m.customProgramCacheKey = () => 'mat ' + key();
  done.set(old, m); return m;
}

export function matteAll(root: THREE.Object3D) {
  root.traverse(o => { if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && !(o.material instanceof THREE.MeshPhysicalMaterial)) o.material = matte(o.material); });
}

/** Voiles minces à deux faces : un seul dessin suffit, deux refont préparer la matière à chaque image. */
export function singlePass(root: THREE.Object3D) {
  root.traverse(o => { if (o instanceof THREE.Mesh) for (const m of [o.material].flat() as THREE.Material[]) if (m.transparent && m.side === THREE.DoubleSide) m.forceSinglePass = true; });
}

/**
 * Une matière partagée par des objets de nature différente (seuls ou répétés, ombrés ou non) change de programme
 * plusieurs fois par image, et Three.js refait à chaque fois l'inventaire de ses réglages. Une copie par nature l'évite.
 */
export function sortMaterials(root: THREE.Object3D) {
  const first = new Map<THREE.Material, string>(), copies = new Map<string, THREE.Material>();
  root.traverse(o => {
    if (!(o instanceof THREE.Mesh) || o instanceof THREE.SkinnedMesh || Array.isArray(o.material)) return;
    const m = o.material as THREE.Material, kind = `${o instanceof THREE.InstancedMesh}${!!(o as THREE.InstancedMesh).instanceColor}${o.receiveShadow}${!!o.geometry.attributes.color}${!!o.geometry.attributes.uv}`;
    const known = first.get(m); if (!known) { first.set(m, kind); return; } if (known === kind) return;
    const key = m.uuid + kind; let copy = copies.get(key);
    if (!copy) { copy = m.clone(); copy.onBeforeCompile = m.onBeforeCompile; copy.customProgramCacheKey = m.customProgramCacheKey; copies.set(key, copy); first.set(copy, kind); }
    o.material = copy;
  });
}
