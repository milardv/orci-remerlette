import * as THREE from 'three';
import { PALETTE, type Look } from './look';

const { clamp, lerp, smoothstep } = THREE.MathUtils, UP = THREE.Object3D.DEFAULT_UP;
const REACH = 5.2, WIDE = 0.64, CHORD = 2.1;       // longueur des suspentes, demi-angle de l'arc, profondeur au centre (m)
const CELLS = 17, FINE = 4;                        // caissons, découpage de chacun

/** Bord d'attaque et profondeur à cette place de l'envergure (-1..1). */
const plan = (s: number) => { const k = s * s, chord = CHORD * (1 - 0.42 * k * k - 0.08 * k); return { chord, nose: 0.4 * CHORD - 0.3 * k * k - 0.06 * k }; };
const thick = (t: number) => 5 * 0.17 * (0.2969 * Math.sqrt(t) - 0.126 * t - 0.3516 * t * t + 0.2843 * t ** 3 - 0.1036 * t ** 4);

/** Point de la voile, origine au milieu de l'arc ; `puff` : gonflement du caisson. */
function point(s: number, t: number, top: boolean, puff: number, out: THREE.Vector3) {
  const { chord, nose } = plan(s), a = s * WIDE, y = (top ? 1.45 * thick(t) + 0.05 * Math.sin(Math.PI * t) + 0.035 * puff * Math.sin(Math.PI * Math.min(1, t + 0.12)) : -0.42 * thick(t) - 0.014 * puff * Math.sin(Math.PI * t)) * chord, r = REACH + y;
  return out.set(Math.sin(a) * r, Math.cos(a) * r - REACH, nose - t * chord);
}

let shape: THREE.BufferGeometry | null = null;
function build() {
  if (shape) return shape;
  const pos: number[] = [], sail: number[] = [], idx: number[] = [], p = new THREE.Vector3(), loop: [number, boolean][] = [];
  // du bord de fuite au bord d'attaque par-dessus, puis retour par-dessous
  for (let i = 0; i <= 12; i++) loop.push([(1 - i / 12) ** 1.6, true]);
  for (const t of [0.015, 0.05, 0.14, 0.3, 0.5, 0.75, 1]) loop.push([t, false]);
  for (let c = 0; c < CELLS; c++) for (let k = 0; k <= FINE; k++) {
    const s = (c + k / FINE) / CELLS * 2 - 1, puff = Math.sqrt(Math.sin(Math.PI * k / FINE)), base = pos.length / 3;
    for (const [t, top] of loop) { point(s, t, top, puff, p); pos.push(p.x, p.y, p.z); sail.push(s, t, top ? 1 : 0); }
    if (k < FINE) for (let i = 0; i < loop.length - 1; i++) { const a = base + i, b = a + loop.length; idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }
  // joues au bout des ailes
  for (const s of [-1, 1]) { const base = pos.length / 3; for (const [t, top] of loop) { point(s, t, top, 0, p); pos.push(p.x, p.y, p.z); sail.push(s, t, top ? 1 : 0); } for (let i = 1; i < loop.length - 2; i++) idx.push(base, base + i, base + i + 1); }
  shape = new THREE.BufferGeometry(); shape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); shape.setAttribute('sail', new THREE.Float32BufferAttribute(sail, 3)); shape.setIndex(idx); shape.computeVertexNormals(); return shape;
}

/** Ce qui porte la voile : attaches aux épaules, mains, et état du vol. */
export interface Rigging {
  straps: THREE.Vector3[]; hands: THREE.Vector3[]; up: THREE.Vector3; forward: THREE.Vector3; fill: number; left: number; right: number;
}
// droite puis gauche ; rangs avant et arrière, places sur l'envergure
const SPOTS = [0.12, 0.3, 0.5, 0.7, 0.86, 0.97], ROWS = [0.1, 0.58], LINES = 2 * (ROWS.length * (2 + SPOTS.length) + 1 + 3);

/** Voile de speed riding : tissu, suspentes et commandes. */
export class Canopy {
  readonly group = new THREE.Group();
  private fabric: THREE.Mesh; private cords: THREE.LineSegments; private skin: THREE.MeshStandardMaterial;
  private u = { uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() }, uBrake: { value: new THREE.Vector2() }, uT: { value: 0 }, uLoose: { value: 0 } };
  private m = new THREE.Matrix4(); private x = new THREE.Vector3(); private z = new THREE.Vector3(); private at = new THREE.Vector3(); private up = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private n = 0;

  constructor(look: Look) {
    const m = this.skin = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.62, metalness: 0 });
    m.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 sail; uniform vec2 uBrake; uniform float uT, uLoose; varying vec3 vSail;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vSail = sail; float tail = smoothstep(0.5, 1.0, sail.y), pulled = mix(uBrake.x, uBrake.y, smoothstep(-0.55, 0.55, sail.x)) * smoothstep(0.05, 0.45, abs(sail.x) + 0.25);
          transformed.y -= tail * tail * pulled * 0.5; transformed.z += tail * tail * pulled * 0.12;
          transformed.y += (0.008 + 0.012 * tail + 0.12 * uLoose) * sin(uT * 21.0 + sail.x * 19.0 + sail.y * 7.0) + 0.01 * sin(uT * 3.1 + sail.x * 4.0);`);
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uA, uB; varying vec3 vSail;')
        .replace('#include <map_fragment>', `
          float s = abs(vSail.x), cell = abs(fract((vSail.x * 0.5 + 0.5) * ${CELLS}.0) - 0.5) * 2.0;
          float edge = s + vSail.y * 0.34, white = step(0.60, edge) * step(edge, 0.70), wing = step(0.70, edge), heart = step(s + vSail.y * 0.2, 0.18);
          vec3 cloth = mix(mix(uA, uB, wing), vec3(0.93), white); cloth = mix(cloth, uB, heart);
          // bouches des caissons, coutures, puis la toile vue de dessous
          float mouth = (1.0 - step(0.5, vSail.z)) * step(vSail.y, 0.05) * step(cell, 0.86); cloth = mix(cloth, vec3(0.02), mouth);
          cloth *= 1.0 - 0.3 * smoothstep(0.93, 1.0, cell); cloth *= mix(0.86, 1.0, vSail.z);
          diffuseColor.rgb = cloth;`)
        // la lumière traverse le tissu
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.1;')
        // soleil derrière la toile : elle s'illumine dans sa couleur, coutures plus sombres
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
          float behind = max(-dot(normal, directLight.direction), 0.0);
          reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * diffuseColor.rgb * behind * 0.3 * (0.65 + 0.35 * vSail.z);`);
    };
    m.customProgramCacheKey = () => 'voile';
    this.fabric = new THREE.Mesh(build(), m); this.fabric.castShadow = true; this.fabric.receiveShadow = false; this.fabric.matrixAutoUpdate = false; this.fabric.frustumCulled = false;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(LINES * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.cords = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x2a2f36, transparent: true, opacity: 0.7 })); this.cords.frustumCulled = false;
    this.group.add(this.fabric, this.cords); this.group.visible = false; this.dress(look);
  }

  /** Mêmes couleurs que les skis. */
  dress(look: Look) { this.u.uA.value.set(PALETTE[look.ski1 ?? 6]); this.u.uB.value.set(PALETTE[look.ski2 ?? 11]); }

  private line(a: THREE.Vector3, b: THREE.Vector3) { const p = this.cords.geometry.attributes.position; p.setXYZ(this.n++, a.x, a.y, a.z); p.setXYZ(this.n++, b.x, b.y, b.z); }

  /** `ground` : dessus de la neige ; une voile qui retombe s'y pose. */
  update(t: number, r: Rigging, ground?: (x: number, z: number) => number) {
    // roulée, elle tient dans le dos ; elle s'éloigne et s'étale en se gonflant
    const { at, up, x, z, u } = this, f = r.fill, out = smoothstep(f, 0, 1), far = REACH * lerp(0.12, 1, smoothstep(f, 0, 0.6));
    at.copy(r.straps[0]).add(r.straps[1]).multiplyScalar(0.5); up.copy(r.up);
    const low = ground ? ground(at.x + up.x * far, at.z + up.z * far) + 0.3 + 0.5 * out - at.y : -1e9;
    if (up.y * far < low) { up.y = 0; const flat = up.length() || 1, y = clamp(low / far, -0.95, 0.95); up.multiplyScalar(Math.sqrt(1 - y * y) / flat); up.y = y; }
    x.crossVectors(up, r.forward); if (x.lengthSq() < 1e-4) x.crossVectors(up, UP); x.normalize(); z.crossVectors(x, up);
    // dégonflée : un chiffon étroit qui bat ; gonflée : les caissons se remplissent du centre vers les bouts
    const e = this.fabric.matrix; e.makeBasis(x, up, z); e.setPosition(this.a.copy(at).addScaledVector(up, far)); e.scale(this.b.set(lerp(0.06, 1, out), lerp(0.1, 1, out), lerp(0.08, 1, out)));
    this.fabric.matrixWorldNeedsUpdate = true; u.uT.value = t % 600; u.uLoose.value = 1 - out; u.uBrake.value.set(r.right, r.left);
    this.n = 0;
    for (const i of [0, 1]) {
      const side = i ? 1 : -1, strap = r.straps[i], riser = this.c.copy(strap).addScaledVector(up, 0.42 * out);
      const knot = new THREE.Vector3(), tie = (s: number, tt: number, drop: number) => { point(side * s, tt, false, 0, this.b); this.b.y -= drop * 0.5 * tt; return this.b.applyMatrix4(e); };
      ROWS.forEach((row, k) => {
        if (k === 0) this.line(strap, riser); else this.line(strap, riser);
        const hub = knot.copy(tie(0.52, row, 0)).lerp(riser, 0.42).clone(); this.line(riser, hub);
        for (const s of SPOTS) this.line(hub, tie(s, row, 0));
      });
      // commande : de la main au bord de fuite
      const pulled = i ? r.left : r.right, hub = tie(0.6, 0.98, pulled).clone().lerp(r.hands[i], 0.35); this.line(r.hands[i], hub);
      for (const s of [0.35, 0.62, 0.9]) this.line(hub, tie(s, 0.99, pulled));
    }
    this.cords.geometry.setDrawRange(0, this.n); this.cords.geometry.attributes.position.needsUpdate = true;
  }

  dispose() { this.group.removeFromParent(); this.skin.dispose(); this.cords.geometry.dispose(); (this.cords.material as THREE.Material).dispose(); }
}
