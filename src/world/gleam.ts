import * as THREE from 'three';
import type { Atmosphere } from './sky';

let current: Gleam | null = null; const early: [THREE.Material, number][] = [];
/** Matière créée après coup (tenue, engin) : elle reflétera le ciel elle aussi. */
export function reflective(m: THREE.Material, power = 1) { if (current) current.own(m, power); else if (early.length < 400) early.push([m, power]); }

/** Reflets du ciel : le vrai ciel du moment (heure, nuages, brume), en lumière non bornée, vu par les matières brillantes. */
export class Gleam {
  private pmrem: THREE.PMREMGenerator; private scene = new THREE.Scene(); private target: THREE.WebGLRenderTarget | null = null; private spare: THREE.WebGLRenderTarget | null = null;
  private ground: THREE.ShaderMaterial; private clouds: THREE.Mesh; private made = ''; private wait = 0;
  private shiny = new Set<THREE.MeshStandardMaterial>();
  /** Ciel du moment, pour les matières écrites à la main. */
  readonly map: THREE.IUniform<THREE.Texture | null> = { value: null };

  constructor(renderer: THREE.WebGLRenderer, private atmo: Atmosphere) {
    this.pmrem = new THREE.PMREMGenerator(renderer);
    const sky = new THREE.Mesh(atmo.sky.geometry, atmo.sky.material); sky.scale.setScalar(60);
    this.clouds = new THREE.Mesh(new THREE.SphereGeometry(28, 32, 16), atmo.clouds.mesh.material); this.clouds.renderOrder = 31;
    // neige éclairée sous l'horizon, crêtes sombres et claires juste au-dessus
    this.ground = new THREE.ShaderMaterial({
      side: THREE.BackSide, transparent: true, depthWrite: false, uniforms: { uSnow: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3() } },
      vertexShader: 'varying vec3 vRay; void main() { vRay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */`varying vec3 vRay; uniform vec3 uSnow, uShade, uSun;
        void main() {
          vec3 r = normalize(vRay); float a = atan(r.x, r.z);
          float ridge = 0.07 + 0.045 * sin(a * 3.0 + 1.0) + 0.03 * sin(a * 7.0) + 0.018 * abs(sin(a * 17.0 + 2.0)) + 0.01 * sin(a * 41.0);
          float rock = smoothstep(0.35, 0.8, 0.5 + 0.5 * sin(a * 23.0 + r.y * 60.0)) * smoothstep(0.0, 0.06, r.y);
          float lit = 0.5 + 0.5 * dot(normalize(r.xz + 1e-4), -normalize(uSun.xz + 1e-4));
          vec3 c = mix(uShade, uSnow, r.y < 0.0 ? 1.0 : 0.25 + 0.75 * lit) * (1.0 - 0.55 * rock);
          gl_FragColor = vec4(c, 1.0 - smoothstep(ridge - 0.008, ridge + 0.008, r.y));
        }`,
    });
    const land = new THREE.Mesh(new THREE.SphereGeometry(24, 48, 32), this.ground); land.renderOrder = 32;
    this.scene.add(sky, this.clouds, land); current = this; for (const [m, k] of early) this.own(m, k); early.length = 0;
  }

  /** Donne le ciel à refléter à toutes les matières brillantes d'un objet. */
  add(root: THREE.Object3D, except: THREE.Object3D[] = []) {
    if (except.includes(root)) return;
    if (root instanceof THREE.Mesh) for (const m of [root.material].flat() as THREE.Material[]) this.own(m);
    for (const o of root.children) this.add(o, except);
  }
  own(m: THREE.Material, power = 1) {
    if (!(m instanceof THREE.MeshStandardMaterial) || m.envMap || this.shiny.has(m)) return;
    m.envMap = this.map.value; if (m.envMapIntensity === 1) m.envMapIntensity = power; this.shiny.add(m); m.addEventListener('dispose', () => this.shiny.delete(m));
  }

  /** Refait le ciel quand la lumière a vraiment changé, une fois au plus toutes les deux secondes. */
  update(dt: number) {
    const { atmo } = this, s = atmo.sun, u = atmo.sky.material.uniforms; this.wait -= dt;
    const key = [atmo.sunDir.x, atmo.sunDir.y, u.uGrey.value * 0.7, u.uVeil.value * 0.7, u.uNight.value * 0.7, u.uDusk.value * 0.7].map(v => Math.round(v * 14)).join();
    if (key === this.made || this.wait > 0) return;
    this.made = key; this.wait = 2;
    const dome = atmo.dome, up = Math.max(0, atmo.sunDir.y), g = this.ground.uniforms;
    g.uShade.value.copy(dome.color).multiplyScalar(dome.intensity * 0.26); g.uSnow.value.copy(s.color).multiplyScalar(s.intensity * up * 0.27).add(g.uShade.value); g.uSun.value.copy(atmo.sunDir);
    this.clouds.visible = atmo.clouds.mesh.visible;
    // le disque du soleil est déjà rendu par la lumière directe
    const disc = u.showSunDisc, shown = disc?.value; if (disc) disc.value = 0;
    const next = this.pmrem.fromScene(this.scene, 0, 0.1, 200, { size: 128 }); if (disc) disc.value = shown;
    this.spare?.dispose(); this.spare = this.target; this.target = next; this.map.value = next.texture;
    for (const m of this.shiny) m.envMap = next.texture;
  }
}
