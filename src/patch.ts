import * as THREE from 'three';
// toNonIndexed() sur une géométrie déjà non indexée : la renvoyer telle quelle, sans avertissement
const orig = THREE.BufferGeometry.prototype.toNonIndexed;
THREE.BufferGeometry.prototype.toNonIndexed = function (this: THREE.BufferGeometry) { return this.index ? orig.call(this) : this; };
