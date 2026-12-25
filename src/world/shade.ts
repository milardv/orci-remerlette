import * as THREE from 'three';
import type { Loaded } from './data';

const TILES = 4;

/** Ombres portées des montagnes pour une autre heure : même calcul d'horizon que tools/build.py, sur la carte graphique. */
export class MountainShade {
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(); private mat: THREE.ShaderMaterial;
  private back: THREE.WebGLRenderTarget | null = null; private front: THREE.WebGLRenderTarget | null = null; private far: THREE.WebGLRenderTarget | null = null;
  private old: { near: THREE.Texture; far: THREE.Texture };
  private next = -1; private dir = new THREE.Vector3(); private size: number;

  constructor(private L: Loaded, private renderer: THREE.WebGLRenderer, light: boolean) {
    this.size = light ? 1024 : 2048; this.old = { near: L.tex.light, far: L.tex.farNormal };
    const far = new THREE.DataTexture(L.far.data, L.far.n, L.far.n, THREE.RedFormat, THREE.FloatType); far.minFilter = far.magFilter = THREE.NearestFilter; far.needsUpdate = true;
    this.mat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      uniforms: { uNear: { value: null }, uFar: { value: far }, uOld: { value: null }, uSun: { value: this.dir }, uHalf: { value: new THREE.Vector2(L.near.half, L.far.half) }, uWide: { value: false }, uSteps: { value: light ? 48 : 76 } },
      vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
        precision highp float; precision highp sampler2D;
        in vec2 vUv; out vec4 color;
        uniform sampler2D uNear, uFar, uOld; uniform vec3 uSun; uniform vec2 uHalf; uniform bool uWide; uniform int uSteps;
        float smoothRead(sampler2D t, vec2 g) {
          g = clamp(g, vec2(0.), vec2(textureSize(t, 0) - 2) + .999); ivec2 i = ivec2(g); vec2 f = g - vec2(i);
          return mix(mix(texelFetch(t, i, 0).r, texelFetch(t, i + ivec2(1, 0), 0).r, f.x), mix(texelFetch(t, i + ivec2(0, 1), 0).r, texelFetch(t, i + 1, 0).r, f.x), f.y);
        }
        float height(vec2 p) {
          if (max(abs(p.x), abs(p.y)) < uHalf.x) return smoothRead(uNear, (p + uHalf.x) / (2. * uHalf.x) * float(textureSize(uNear, 0).x - 1));
          return smoothRead(uFar, (p + uHalf.y) / (2. * uHalf.y) * float(textureSize(uFar, 0).x - 1));
        }
        void main() {
          vec4 kept = texture(uOld, vUv); vec2 p = (vUv * 2. - 1.) * (uWide ? uHalf.y : uHalf.x), dir = normalize(uSun.xz);
          float from = uWide ? 60. : 6., to = uWide ? 30000. : 22000., grow = pow(to / from, 1. / float(uSteps - 1)), best = -10., h0 = height(p) + (uWide ? 2. : 1.), d = from;
          for (int i = 0; i < uSteps; i++) { best = max(best, (height(p + dir * d) - h0) / d); d *= grow; }
          float soft = uWide ? 1.5 : 1.2, seen = clamp((degrees(asin(uSun.y)) - degrees(atan(best)) + soft) / (2. * soft), 0., 1.);
          color = uWide ? vec4(kept.rg, seen, kept.a) : vec4(seen, kept.gba);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat); quad.frustumCulled = false; this.scene.add(quad);
  }

  /** Lance le calcul pour cette direction ; `null` : ombres d'origine. */
  aim(sun: THREE.Vector3 | null, height: THREE.Texture) {
    this.next = -1;
    if (!sun) { this.L.light.value = this.old.near; this.L.farNormal.value = this.old.far; return; }
    this.dir.copy(sun); this.mat.uniforms.uNear.value = height; this.next = 0;
  }
  get busy() { return this.next >= 0; }

  private target(size: number, like: THREE.Texture) {
    const t = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, colorSpace: THREE.NoColorSpace }); t.texture.anisotropy = like.anisotropy; return t;
  }
  private draw(target: THREE.WebGLRenderTarget, old: THREE.Texture, wide: boolean) {
    const { renderer, mat } = this, auto = renderer.autoClear, u = mat.uniforms; u.uOld.value = old; u.uWide.value = wide;
    renderer.autoClear = false; renderer.setRenderTarget(target); renderer.render(this.scene, this.cam); renderer.setRenderTarget(null); renderer.autoClear = auto;
  }
  /** Un carreau par image, puis tout change d'un coup. */
  update() {
    if (this.next < 0) return;
    const { size, L } = this, back = this.back ??= this.target(size, this.old.near), side = size / TILES, i = this.next++, last = i === TILES * TILES - 1;
    // les niveaux réduits ne sont calculés qu'une fois l'image entière
    back.texture.generateMipmaps = last; back.scissorTest = true; back.scissor.set(i % TILES * side, Math.floor(i / TILES) * side, side, side); this.draw(back, this.old.near, false);
    if (!last) return;
    const far = this.far ??= this.target(L.far.n, this.old.far); this.draw(far, this.old.far, true);
    this.back = this.front; this.front = back; L.light.value = back.texture; L.farNormal.value = far.texture; this.next = -1;
  }
}
