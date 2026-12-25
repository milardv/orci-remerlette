import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Clouds } from './clouds';
import { NOISE_GLSL, uGrit } from './noise';

/** Ciel de février par grand beau, soleil, lumière d'ambiance et brume bleutée. */
export class Atmosphere {
  readonly sun: THREE.DirectionalLight;
  readonly sky: Sky;
  readonly sunDir: THREE.Vector3;
  readonly clouds: Clouds;
  /** Lumière du ciel. */
  readonly dome = new THREE.HemisphereLight(0xb4ceff, 0xe6ebf4, 1.7);
  private mist = { uVeil: { value: 0 }, uMist: { value: new THREE.Color() }, uGrey: { value: 0 }, uOver: { value: new THREE.Color() }, uEdge: { value: new THREE.Color() }, uNight: { value: 0 }, uDusk: { value: 0 }, uSunD: { value: new THREE.Vector3() }, uMoon: { value: new THREE.Vector3(0.42, 0.62, 0.66).normalize() }, uT: { value: 0 }, uGrit };
  private target = new THREE.Object3D();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, sunDir: [number, number, number], shadowSize: number, shadowReach: number) {
    this.sunDir = new THREE.Vector3(...sunDir).normalize();
    this.sky = new Sky();
    this.sky.scale.setScalar(200000);
    // dessiné après le relief, au plus loin : seuls les pixels de ciel visibles sont calculés
    this.sky.renderOrder = 30;
    this.sky.material.vertexShader = this.sky.material.vertexShader.replace('void main() {', 'varying vec3 vRay;\nvoid main() { vRay = position;').replace(/\}\s*$/, `gl_Position.z = ${renderer.capabilities.reversedDepthBuffer ? '0.0' : 'gl_Position.w'}; }`);
    const u = this.sky.material.uniforms;
    this.sky.material.fragmentShader = this.sky.material.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= vec3(0.84, 0.98, 0.94);\n#include <tonemapping_fragment>');
    Object.assign(u, this.mist);
    this.sky.material.fragmentShader = this.sky.material.fragmentShader.replace('void main() {', `uniform float uVeil, uGrey, uNight, uDusk, uT; uniform vec3 uMist, uOver, uEdge, uSunD, uMoon; varying vec3 vRay;
${NOISE_GLSL}
void main() {`).replace('#include <colorspace_fragment>', `vec3 ray = normalize(vRay);
      if (uDusk > 0.0) {
        // soleil au ras des crêtes : orange de son côté, rose en face, bleu profond au-dessus
        float side = 0.5 + 0.5 * dot(normalize(ray.xz), normalize(uSunD.xz)), h = max(ray.y, 0.0);
        vec3 low = mix(vec3(0.50, 0.34, 0.44), vec3(1.0, 0.44, 0.14), side * side), mid = mix(vec3(0.24, 0.27, 0.46), vec3(0.62, 0.42, 0.40), side * side);
        vec3 dusk = mix(mix(low, mid, smoothstep(0.0, 0.17, h)), vec3(0.07, 0.13, 0.30), smoothstep(0.1, 0.72, h)); dusk += vec3(1.0, 0.62, 0.3) * 0.5 * pow(max(dot(ray, uSunD), 0.0), 90.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, dusk, uDusk);
      }
      if (uNight > 0.0) {
        // nuit claire : fond bleu, étoiles, lune et son halo
        vec3 deep = mix(vec3(0.028, 0.05, 0.1), vec3(0.006, 0.013, 0.036), smoothstep(0.0, 0.6, ray.y));
        vec3 cell = floor(ray * 170.0), spot = fract(ray * 170.0) - 0.5; float h = hash12(cell.xy + cell.z * 17.3);
        deep += step(0.9965, h) * smoothstep(0.42, 0.0, length(spot)) * (0.35 + 0.65 * hash12(cell.yz + 3.0)) * vec3(0.85, 0.92, 1.0) * smoothstep(0.02, 0.2, ray.y);
        float m = dot(ray, uMoon); deep += vec3(0.95, 0.93, 0.86) * smoothstep(0.99985, 0.9999, m) + vec3(0.10, 0.13, 0.19) * pow(max(m, 0.0), 160.0);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, deep, uNight);
      }
      if (uGrey > 0.0) {
        // couche de nuages : nappes plus ou moins épaisses, un peu plus claire vers le soleil
        vec2 q = ray.xz / (max(ray.y, 0.0) + 0.16) * 1.1 + uT * 0.004; float n = fbm(q) * 0.7 + 0.3 * fbm(q * 3.1 + 5.0);
        vec3 over = uOver * (0.66 + 0.62 * n + 0.3 * pow(max(dot(ray, uSunD), 0.0), 7.0)); over = mix(over, uEdge, smoothstep(0.2, 0.0, ray.y));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, over, uGrey);
      }
      gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist, uVeil);
#include <colorspace_fragment>`);
    u.rayleigh.value = 1.15;
    u.mieCoefficient.value = 0.0016;
    u.mieDirectionalG.value = 0.86;
    u.sunPosition.value.copy(this.sunDir);
    // les nuages ont leur propre calque, plus détaillé
    if (u.cloudCoverage) { u.cloudCoverage.value = 0; u.cloudDensity.value = 0; }
    this.clouds = new Clouds(renderer, this.sunDir);
    scene.add(this.sky, this.clouds.mesh);

    scene.add(this.dome);

    this.sun = new THREE.DirectionalLight(0xfff0dc, 4.3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const c = this.sun.shadow.camera;
    c.left = c.bottom = -shadowReach; c.right = c.top = shadowReach; c.near = 1; c.far = 900;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.sun.shadow.radius = 2;
    this.sun.target = this.target;
    scene.add(this.sun, this.target);
    scene.fog = new THREE.FogExp2(0xa9c3df, 0.000022);
    scene.background = null;
  }

  /** Jour blanc : le ciel disparaît dans la couleur du brouillard. */
  veil(k: number, color: THREE.Color) { this.mist.uVeil.value = k; this.mist.uMist.value.copy(color); }
  /** Habille le ciel selon l'heure et la couche de nuages. */
  dress(sun: THREE.Vector3, day: number, gold: number, night: number, grey: number, over: THREE.Color, edge: THREE.Color) {
    const { mist } = this, u = this.sky.material.uniforms; mist.uGrey.value = grey; mist.uOver.value.copy(over); mist.uEdge.value.copy(edge); mist.uNight.value = night; mist.uDusk.value = 1 - THREE.MathUtils.smoothstep(sun.y, 0.02, 0.16); mist.uSunD.value.copy(sun);
    u.sunPosition.value.copy(sun); u.rayleigh.value = 1.15 + 1.1 * gold; u.mieCoefficient.value = 0.0016 + 0.002 * gold;
    this.clouds.fade((1 - mist.uVeil.value) * (1 - grey * grey), day);
  }

  setShadowExtent(r: number) {
    const c = this.sun.shadow.camera; c.left = -r; c.right = r; c.top = r; c.bottom = -r; c.updateProjectionMatrix();
  }

  /** Le soleil suit le joueur : la carte d'ombre couvre ses environs. */
  follow(p: THREE.Vector3) {
    // aligner sur la grille de texels pour éviter le scintillement
    const snap = 0.5;
    const x = Math.round(p.x / snap) * snap, y = Math.round(p.y / snap) * snap, z = Math.round(p.z / snap) * snap;
    this.target.position.set(x, y, z);
    this.sun.position.set(x + this.sunDir.x * 400, y + this.sunDir.y * 400, z + this.sunDir.z * 400);
    this.sky.position.set(p.x, 0, p.z);
    this.mist.uT.value = performance.now() / 1000; this.clouds.update(p, this.mist.uT.value);
  }
}
