import * as THREE from 'three';

/** Lumière du moment pour ce qui ne passe pas par les lampes de la scène : arbres lointains, vitres. */
export const uShine = { value: new THREE.Color(1, 1, 1) }, uShadow = { value: new THREE.Color(1, 1, 1) }, uNight = { value: 0 };

const LAT = THREE.MathUtils.degToRad(44.7), DECL = THREE.MathUtils.degToRad(-12.7);
/** Direction du soleil un 15 février à la station (x est, z sud), à l'heure légale. */
export function sunAt(hour: number, out = new THREE.Vector3()) {
  const h = THREE.MathUtils.degToRad((hour - 1 + 6.31 / 15 - 0.237 - 12) * 15);
  return out.set(-Math.cos(DECL) * Math.sin(h), Math.sin(LAT) * Math.sin(DECL) + Math.cos(LAT) * Math.cos(DECL) * Math.cos(h), Math.sin(LAT) * Math.cos(DECL) * Math.cos(h) - Math.cos(LAT) * Math.sin(DECL));
}
