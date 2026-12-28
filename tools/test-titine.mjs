/** Depuis la racine, avec Node 24 : node tools/test-titine.mjs */
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TitineMotion } from '../src/player/titine.ts';
import { decode, encode, DEFAULT, TITINE_LOOK } from '../src/player/look.ts';

async function model(name) {
  const bytes = await readFile(new URL(`../public/data/${name}.glb`, import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
  let mesh;
  scene.traverse(o => { if (o.isSkinnedMesh && (name === 'skier' || o.name === 'Titine')) mesh ??= o; });
  return mesh;
}

const [base, suit] = await Promise.all(['skier', 'titine'].map(model));
assert.equal(decode(encode(TITINE_LOOK)).body, TITINE_LOOK.body);
assert.deepEqual(decode(encode(DEFAULT)), DEFAULT);
const hip = base.skeleton.getBoneByName('Pelvis'), spine = base.skeleton.getBoneByName('Spine');
const { skinIndex, skinWeight } = suit.geometry.attributes;
const used = new Set();
for (let i = 0; i < skinIndex.count; i++) {
  let total = 0;
  for (let k = 0; k < 4; k++) {
    const weight = skinWeight.getComponent(i, k);
    total += weight;
    if (weight) used.add(suit.skeleton.bones[skinIndex.getComponent(i, k)].name);
  }
  assert(Math.abs(total - 1) < 1e-5);
}

// Même virage et même retour au repos, à trois fréquences différentes.
let reference;
for (const rate of [120, 60, 30]) {
  const motion = new TitineMotion(base.skeleton, suit.skeleton);
  assert.equal(motion.springs.length, 8);
  assert.equal(motion.locks.length, 2);
  const peaks = motion.springs.map(() => 0);
  const hair = motion.locks.map(() => 0);
  for (let i = 0; i < 5 * rate; i++) {
    const t = i / rate, k = t > 1 && t < 1.6 ? Math.sin((t - 1) * Math.PI / .6) : 0;
    hip.position.y = .98 - .21 * k;
    spine.rotation.x = .1 + .45 * k;
    motion.update({ t, lean: k * .51, verticalSpeed: -3 * k }, hip, spine);
    motion.locks.forEach(({ offset }, j) => { hair[j] = Math.max(hair[j], offset.length()); });
    motion.springs.forEach(({ bone, rest }, j) => { peaks[j] = Math.max(peaks[j], bone.position.distanceTo(rest)); });
  }
  reference ??= peaks;
  motion.locks.forEach(({ offset }, j) => {
    assert(hair[j] > .01 && offset.length() < 1e-6);
  });
  motion.springs.forEach(({ bone, rest }, j) => {
    assert(used.has(bone.name));
    const [min, max] = bone.name.startsWith('BustHigh') ? [.045, .0551] : bone.name.startsWith('BustLow') ? [.025, .0431] : [.001, .0291];
    assert(peaks[j] > min && peaks[j] <= max);
    assert(Math.abs(peaks[j] - reference[j]) < .002);
    assert(bone.position.distanceTo(rest) < 1e-6);
  });
  motion.dispose();
  assert([...motion.springs, ...motion.locks].every(({ bone }) => !bone.parent));
  console.log(`${rate} Hz · 8 points pondérés, déplacement maximal de ${(Math.max(...peaks) * 1000).toFixed(1)} mm, retour au repos vérifié`);
}

// Flexion modérée, puis reprise d'appui sans nouvelle impulsion.
for (const rate of [30, 60, 120]) {
  const motion = new TitineMotion(base.skeleton, suit.skeleton);
  const points = motion.springs.filter(p => p.bust);
  const ys = points.map(() => []);
  for (let i = 0; i <= 2 * rate; i++) {
    const t = i / rate;
    hip.position.y = .98 - .025 * (1 - Math.cos(Math.min(1, t * 4) * Math.PI));
    motion.update({ t, lean: 0 }, hip, spine);
    points.forEach((p, j) => ys[j].push(p.offset.y));
  }
  for (const y of ys) {
    assert(Math.max(...y) > .003 && Math.max(...y) < .035);
    assert(Math.min(...y.slice(Math.ceil(.25 * rate))) < -.001);
    assert(Math.abs(y.at(-1)) < .0001);
  }
  motion.dispose();
}
