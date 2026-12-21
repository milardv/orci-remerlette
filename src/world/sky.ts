import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';

/** Ciel de février par grand beau, soleil, lumière d'ambiance et brume bleutée. */
export class Atmosphere {
  readonly sun: THREE.DirectionalLight;
  readonly sky: Sky;
  readonly sunDir: THREE.Vector3;
  private target = new THREE.Object3D();

  constructor(private scene: THREE.Scene, renderer: THREE.WebGLRenderer, sunDir: [number, number, number], shadowSize: number) {
    this.sunDir = new THREE.Vector3(...sunDir).normalize();
    this.sky = new Sky();
    this.sky.scale.setScalar(200000);
    const u = this.sky.material.uniforms;
        u.rayleigh.value = 1.5;
    u.mieCoefficient.value = 0.0025;
    u.mieDirectionalG.value = 0.86;
    u.sunPosition.value.copy(this.sunDir);
    // grand beau : quelques nuages d'altitude seulement
    if (u.cloudCoverage) { u.cloudCoverage.value = 0.16; u.cloudDensity.value = 0.25; u.cloudScale.value = 0.00025; }
    scene.add(this.sky);

    // éclairage d'ambiance depuis le ciel réel
    const pm = new THREE.PMREMGenerator(renderer);
    const envScene = new THREE.Scene();
    const s2 = new Sky(); s2.scale.setScalar(1000);
        s2.material.uniforms.rayleigh.value = 1.5;
    s2.material.uniforms.mieCoefficient.value = 0.0025;
    s2.material.uniforms.mieDirectionalG.value = 0.86;
    s2.material.uniforms.sunPosition.value.copy(this.sunDir);
    if (s2.material.uniforms.cloudCoverage) s2.material.uniforms.cloudCoverage.value = 0.16;
    envScene.add(s2);
    // sol de neige pour le rebond de lumière
    const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9aa6b4 }));
    ground.position.y = -10; envScene.add(ground);
    scene.environment = pm.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.4;

    this.sun = new THREE.DirectionalLight(0xfff1df, 2.5);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(shadowSize, shadowSize);
    const c = this.sun.shadow.camera;
    c.left = -70; c.right = 70; c.top = 70; c.bottom = -70; c.near = 1; c.far = 900;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    this.sun.shadow.radius = 2;
    this.sun.target = this.target;
    scene.add(this.sun, this.target);
    scene.fog = new THREE.FogExp2(0xa9c3df, 0.000022);
    scene.background = null;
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
    const u = this.sky.material.uniforms; if (u.time) u.time.value = performance.now() / 1000;
  }
}
