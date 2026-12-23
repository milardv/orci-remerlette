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
