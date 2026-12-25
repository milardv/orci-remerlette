import * as THREE from 'three';
import type { Course } from './courses';

/** Cerceau à traverser : sur le tracé, à une distance donnée du départ. */
export interface Hoop { s: number; x: number; y: number; z: number; dx: number; dz: number; r: number; }
const RADIUS = 4.5;
const NEXT = new THREE.Color(0xff5a1f), LATER = new THREE.Color(0xffa47d), DONE = new THREE.Color(0x35d07f), SHOWN = 4;

/** Place les cerceaux d'une descente, tantôt à gauche, tantôt à droite, là où rien ne gêne. */
export function setHoops(c: Course, line: number, ground: (x: number, z: number) => number, free: (x: number, z: number) => boolean): Hoop[] {
  // plus la piste est raide, plus les cerceaux sont grands et près de l'axe
  const out: Hoop[] = [], every = THREE.MathUtils.clamp(60 + c.length * 0.045, 70, 200), r = [4.5, 4.5, 5.5, 6.5][c.difficulty] ?? 4.5, side = Math.max(0, Math.min(c.half - r - 1, [5, 5, 3, 1][c.difficulty] ?? 4));
  for (let s = line + every * 0.75, n = 0; s < c.finish - 22; s += every, n++) {
    const wish = n % 2 ? side : -side; let best: Hoop | null = null, least = 1e9;
    for (const shift of [0, 9, -9, 18, -18, 27, -27]) for (const off of [wish, wish / 2, 0, -wish / 2, -wish]) {
      const at = s + shift; if (at < line + 25 || at > c.finish - 15) continue;
      const p = c.at(at), a = c.at(at - 30), b = c.at(at + 12), x = p.x + p.dz * off, z = p.z - p.dx * off;
      // jamais en plein virage
      const cost = Math.abs(Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz)) * 6 + Math.abs(shift) / 18 + Math.abs(off - wish) / 5; if (cost >= least) continue;
      let clear = true;
      for (const l of [-0.8, -0.4, 0, 0.4, 0.8]) for (const e of [-7, 0, 6]) clear &&= free(x + p.dz * l * r + p.dx * e, z - p.dx * l * r + p.dz * e);
      if (clear) { best = { s: at, x, y: ground(x, z), z, dx: p.dx, dz: p.dz, r }; least = cost; }
    }
    if (best) out.push(best);
  }
  return out;
}

/** Cerceaux dressés sur la neige : on ne voit que les prochains, le premier est voilé de lumière. */
export class Hoops {
  readonly group = new THREE.Group();
  private rings: THREE.InstancedMesh; private veil: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private list: Hoop[] = []; private next = 0; private burst = 1; private t = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private e = new THREE.Vector3();

  constructor() {
    this.rings = new THREE.InstancedMesh(new THREE.TorusGeometry(RADIUS, 0.2, 10, 56), new THREE.MeshBasicMaterial({ toneMapped: false }), SHOWN + 1);
    this.veil = new THREE.Mesh(new THREE.CircleGeometry(RADIUS, 48), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uTime: { value: 0 }, uColor: { value: NEXT } },
      vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime; uniform vec3 uColor; varying vec2 vP;
        void main() { float r = length(vP), w = 0.5 + 0.5 * sin(r * 14.0 - uTime * 6.0); gl_FragColor = vec4(uColor, r * r * (0.26 + 0.16 * w));
#include <colorspace_fragment>
        }`,
    }));
    this.rings.frustumCulled = false; this.group.add(this.rings, this.veil); this.group.visible = false;
    for (let i = 0; i <= SHOWN; i++) this.rings.setColorAt(i, LATER);
  }

  show(list: Hoop[]) { this.list = list; this.next = 0; this.burst = 1; this.group.visible = true; }
  hide() { this.group.visible = false; }
  /** Cerceau franchi : il éclate en vert et le suivant s'allume. */
  pass(next: number) { this.next = next; this.burst = 0; }

  private put(slot: number, h: Hoop | undefined, scale: number, color: THREE.Color) {
    if (h && scale > 0) {
      this.q.setFromAxisAngle(this.e.set(0, 1, 0), Math.atan2(h.dx, h.dz));
      this.m.compose(this.p.set(h.x, h.y + h.r * 0.72, h.z), this.q, this.e.setScalar(scale * h.r / RADIUS)); this.rings.setColorAt(slot, color);
    } else this.m.makeScale(0, 0, 0);
    this.rings.setMatrixAt(slot, this.m);
  }

  update(dt: number) {
    if (!this.group.visible) return;
    this.t += dt; this.burst = Math.min(1, this.burst + dt * 2.6);
    const { list, next } = this, first = list[next];
    for (let i = 0; i < SHOWN; i++) this.put(i, list[next + i], i ? 0.94 : 1 + 0.025 * Math.sin(this.t * 6), i ? LATER : NEXT);
    this.put(SHOWN, this.burst < 1 ? list[next - 1] : undefined, 1 + this.burst * 0.7, DONE);
    this.rings.instanceMatrix.needsUpdate = true; this.rings.instanceColor!.needsUpdate = true;
    this.veil.visible = !!first; if (!first) return;
    this.veil.position.set(first.x, first.y + first.r * 0.72, first.z); this.veil.scale.setScalar(first.r / RADIUS); this.veil.rotation.y = Math.atan2(first.dx, first.dz); this.veil.material.uniforms.uTime.value = this.t;
  }
}
