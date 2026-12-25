import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Clouds } from './clouds';

/** Ciel de février par grand beau, soleil, lumière d'ambiance et brume bleutée. */
export class Atmosphere {
  readonly sun: THREE.DirectionalLight;
  readonly sky: Sky;
  readonly sunDir: THREE.Vector3;
  readonly clouds: Clouds;
  /** Lumière du ciel. */
  readonly dome = new THREE.HemisphereLight(0xb4ceff, 0xe6ebf4, 1.7);
  private mist = { uVeil: { value: 0 }, uMist: { value: new THREE.Color() } };
  private target = new THREE.Object3D();

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer, sunDir: [number, number, number], shadowSize: number, shadowReach: number) {
    this.sunDir = new THREE.Vector3(...sunDir).normalize();
    this.sky = new Sky();
    this.sky.scale.setScalar(200000);
    // dessiné après le relief, au plus loin : seuls les pixels de ciel visibles sont calculés
    this.sky.renderOrder = 30;
    this.sky.material.vertexShader = this.sky.material.vertexShader.replace(/\}\s*$/, `gl_Position.z = ${renderer.capabilities.reversedDepthBuffer ? '0.0' : 'gl_Position.w'}; }`);
    const u = this.sky.material.uniforms;
    this.sky.material.fragmentShader = this.sky.material.fragmentShader.replace('#include <tonemapping_fragment>', 'gl_FragColor.rgb *= vec3(0.84, 0.98, 0.94);\n#include <tonemapping_fragment>');
    Object.assign(u, this.mist);
    this.sky.material.fragmentShader = this.sky.material.fragmentShader.replace('void main() {', 'uniform float uVeil; uniform vec3 uMist;\nvoid main() {').replace('#include <colorspace_fragment>', 'gl_FragColor.rgb = mix(gl_FragColor.rgb, uMist, uVeil);\n#include <colorspace_fragment>');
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
  veil(k: number, color: THREE.Color) { this.mist.uVeil.value = k; this.mist.uMist.value.copy(color); this.clouds.fade(1 - k); }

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
    this.clouds.update(p, performance.now() / 1000);
  }
}
