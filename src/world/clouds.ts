import * as THREE from 'three';

const W = 3072, H = 768, TILE = 256, TILES = W / TILE * H / TILE, N = 64;

/** Bruit 3D raccordable : R formes larges, G détail en bourgeons. */
function noiseVolume() {
  const lattice = (n: number, seed: number) => {
    const v = new Float32Array(n * n * n); let s = seed;
    for (let i = 0; i < v.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; v[i] = s / 4294967296; }
    return (x: number, y: number, z: number) => {
      const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z);
      const f = (t: number) => t * t * (3 - 2 * t), a = f(x - X), b = f(y - Y), c = f(z - Z);
      const at = (i: number, j: number, k: number) => v[((Z + k) % n) * n * n + ((Y + j) % n) * n + (X + i) % n];
      const mix = (p: number, q: number, t: number) => p + (q - p) * t;
      return mix(mix(mix(at(0, 0, 0), at(1, 0, 0), a), mix(at(0, 1, 0), at(1, 1, 0), a), b), mix(mix(at(0, 0, 1), at(1, 0, 1), a), mix(at(0, 1, 1), at(1, 1, 1), a), b), c);
    };
  };
  const oct = [4, 8, 16, 32].map((n, i) => ({ n, f: lattice(n, 77 + i * 13) }));
  const data = new Uint8Array(N * N * N * 2);
  for (let z = 0, o = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++, o += 2) {
    const s = oct.map(({ n, f }) => f(x / N * n, y / N * n, z / N * n));
    data[o] = 255 * (s[0] * 0.5 + s[1] * 0.28 + s[2] * 0.14 + s[3] * 0.08);
    data[o + 1] = 255 * (Math.abs(s[1] * 2 - 1) * 0.45 + Math.abs(s[2] * 2 - 1) * 0.33 + Math.abs(s[3] * 2 - 1) * 0.22);
  }
  const t = new THREE.Data3DTexture(data, N, N, N);
  t.format = THREE.RGFormat; t.minFilter = t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping; t.needsUpdate = true;
  return t;
}

/**
 * Cumulus et voiles de cirrus, calculés dans un panorama (lancer de rayons, éclairage du soleil)
 * au chargement puis à chaque changement de temps ou d'heure ; il dérive ensuite lentement.
 */
export class Clouds {
  readonly mesh: THREE.Mesh;
  private material: THREE.ShaderMaterial;

  private bake: THREE.ShaderMaterial; private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera();
  private shown: THREE.WebGLRenderTarget; private next: THREE.WebGLRenderTarget | null = null; private tile = 0; private made = '';

  constructor(private renderer: THREE.WebGLRenderer, sun: THREE.Vector3) {
    const bake = this.bake = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3,
      uniforms: { uNoise: { value: noiseVolume() }, uSun: { value: sun.clone() }, uCover: { value: 0 }, uHigh: { value: 0 }, uWarm: { value: 0 } },
      vertexShader: 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }',
      fragmentShader: /* glsl */`
        precision highp float; precision highp sampler3D;
        in vec2 vUv; out vec4 color;
        uniform sampler3D uNoise; uniform vec3 uSun; uniform float uCover, uHigh, uWarm;
        const float LOW = 1500., HIGH = 3500.;             // au-dessus du skieur
        float hash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float shape(vec3 p) {
          float h = (p.y - LOW) / (HIGH - LOW);
          if (h < 0. || h > 1.) return 0.;
          float far = length(p.xz);
          // champs de nuages épars, ciel ouvert du côté du soleil
          float field = texture(uNoise, vec3(p.xz / 34000., .37)).r;
          float clear = .13 * smoothstep(.55, .98, dot(normalize(p.xz), normalize(uSun.xz))) * (1. - smoothstep(9000., 20000., far));
          float cover = smoothstep(.5 - uCover, .66 - uCover, field - clear);
          if (cover <= 0.) return 0.;
          float top = mix(.16, .95, cover * texture(uNoise, vec3(p.xz / 15000., .8)).r * 1.5);
          float profile = smoothstep(0., .07, h) * (1. - smoothstep(top * .45, top, h));
          float base = texture(uNoise, p / vec3(6400., 5200., 6400.)).r;
          float d = base + .34 * cover - .74 + .12 * uCover + .2 * (profile - 1.) ;
          if (d * profile <= 0.) return 0.;
          float puff = texture(uNoise, p / 1900. + .3).g * .62 + texture(uNoise, p / 620.).g * .38;
          return clamp((d - puff * mix(.1, .19, h)) * 6., 0., 1.) * profile;
        }
        float phase(float c, float g) { return (1. - g * g) / pow(1. + g * g - 2. * g * c, 1.5) * .0796; }
        void main() {
          float az = vUv.x * 6.2831853, el = vUv.y * vUv.y * 1.5707963;
          vec3 ray = vec3(cos(el) * sin(az), sin(el), cos(el) * cos(az));
          vec3 light = vec3(0.); float through = 1.;
          float y = max(ray.y, .012), t0 = LOW / y, t1 = min(HIGH / y, 62000.);
          float c = dot(ray, uSun), forward = phase(c, .72) * .75 + phase(c, -.12) * .9 + .028;
          vec3 haze = vec3(.36, .5, .7);
          if (t0 < t1) {
            const int STEPS = 96;
            float span = (t1 - t0) / float(STEPS), t = t0 + span * hash(gl_FragCoord.xy);
            for (int i = 0; i < STEPS && through > .01; i++, t += span) {
              vec3 p = ray * t; float d = shape(p);
              if (d <= 0.) continue;
              float depth = 0., s = 70.;
              for (int k = 0; k < 6; k++) { depth += shape(p + uSun * s) * s * .85; s *= 1.7; }
              float direct = exp(-depth * .0042) * .72 + exp(-depth * .0009) * .28;
              float powder = 1. - .55 * exp(-d * 5.);
              float h = (p.y - LOW) / (HIGH - LOW);
              vec3 glow = mix(vec3(1., .955, .89), vec3(1.05, .62, .36), uWarm) * direct * powder * min(forward, .16) * 13. + mix(vec3(.86, .95, 1.1), vec3(1.05, 1.16, 1.3), smoothstep(0., .7, h));
              float fog = 1. - exp(-t * .000021);
              glow = mix(glow, haze, fog);
              float a = 1. - exp(-d * span * .0052);
              light += glow * a * through; through *= 1. - a;
            }
            through = mix(1., through, smoothstep(.012, .05, ray.y));
            light *= smoothstep(.012, .05, ray.y);
          }
          // cirrus : filaments étirés par le vent à haute altitude
          vec2 q = ray.xz / max(.05, ray.y + .06) * .62;
          q += .13 * vec2(texture(uNoise, vec3(q * .31, .2)).r, texture(uNoise, vec3(q * .27, .6)).r);
          vec2 w = vec2(q.x * .83 + q.y * .56, q.y * .83 - q.x * .56);
          float veil = texture(uNoise, vec3(w * vec2(.09, .4), .15)).r * .6 + texture(uNoise, vec3(w * vec2(.23, 1.7), .45)).r * .28 + texture(uNoise, vec3(w * vec2(.6, 5.1), .7)).r * .12;
          float where = smoothstep(.47 - uHigh, .72 - uHigh, texture(uNoise, vec3(q * .055, .9)).r);
          float thin = smoothstep(.44, .8, veil) * where * smoothstep(.05, .22, ray.y) * .5;
          light += through * thin * (vec3(.78, .86, .97) + mix(vec3(1., .95, .87), vec3(1.1, .6, .36), uWarm) * phase(c, .6) * 2.2);
          through *= 1. - thin;
          color = vec4(light, 1. - through);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), bake); quad.frustumCulled = false; this.scene.add(quad);
    this.shown = this.target(); for (let i = 0; i < TILES; i++) { this.draw(this.shown, i); renderer.getContext().flush(); }

    this.material = new THREE.ShaderMaterial({
      uniforms: { uPano: { value: this.shown.texture }, uDrift: { value: 0 }, uShow: { value: 1 }, uDay: { value: 1 } },
      vertexShader: 'varying vec3 vRay; void main() { vRay = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: /* glsl */`
        varying vec3 vRay; uniform sampler2D uPano; uniform float uDrift, uShow, uDay;
        void main() {
          vec3 r = normalize(vRay);
          if (r.y < .004) discard;
          float el = asin(r.y);
          vec2 at = vec2(atan(r.x, r.z) / 6.2831853 + uDrift, sqrt(el / 1.5707963));
          vec4 pano = textureLod(uPano, at, 0.);
          // teinte convertie avant d'appliquer l'opacité, sinon les bords fins brûlent
          gl_FragColor = vec4(pano.rgb / max(pano.a, 1e-4) * mix(vec3(.05, .075, .13), vec3(1.), uDay), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor = vec4(gl_FragColor.rgb * pano.a, pano.a) * uShow;
        }`,
      side: THREE.BackSide, transparent: true, depthWrite: false, fog: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(80000, 64, 32), this.material);
    this.mesh.renderOrder = -20; this.mesh.frustumCulled = false;
  }

  private target() {
    const t = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false }); t.texture.wrapS = THREE.RepeatWrapping; t.texture.generateMipmaps = false; t.texture.minFilter = THREE.LinearFilter; t.scissorTest = true; return t;
  }
  /** Par tuiles : le pilote graphique n'a jamais une passe trop longue. */
  private draw(to: THREE.WebGLRenderTarget, i: number) {
    const { renderer } = this, auto = renderer.autoClear; renderer.autoClear = false; to.scissor.set(i % (W / TILE) * TILE, Math.floor(i / (W / TILE)) * TILE, TILE, TILE);
    renderer.setRenderTarget(to); renderer.render(this.scene, this.cam); renderer.setRenderTarget(null); renderer.autoClear = auto;
  }
  /** Repeint le panorama pour une autre couverture (0,3 : beau temps) ou une autre heure, une tuile par image. */
  paint(cover: number, high: number, sun: THREE.Vector3) {
    const u = this.bake.uniforms, key = [cover, high, sun.x, sun.y].map(v => v.toFixed(2)).join(); if (key === (this.made || '0.30,0.50,0.33,0.48')) return; this.made = key;
    u.uCover.value = (cover - 0.3) * (cover < 0.3 ? 0.5 : 0.24); u.uHigh.value = (high - 0.5) * 0.3; u.uSun.value.copy(sun); if (sun.y < 0.02) u.uSun.value.setY(0.02).normalize();
    u.uWarm.value = (1 - THREE.MathUtils.smoothstep(sun.y, 0.08, 0.42)) * THREE.MathUtils.smoothstep(sun.y, -0.12, 0); this.next ??= this.target(); this.tile = 0;
  }

  /** `day` : clarté du jour sur les nuages. */
  fade(k: number, day = 1) { const u = this.material.uniforms; u.uShow.value = k; u.uDay.value = day; this.mesh.visible = k > 0.01; }
  update(at: THREE.Vector3, time: number) {
    if (this.next) {
      this.draw(this.next, this.tile++);
      if (this.tile === TILES) { this.shown.dispose(); this.shown = this.next; this.next = null; this.material.uniforms.uPano.value = this.shown.texture; }
    }
    this.mesh.position.copy(at);
    this.material.uniforms.uDrift.value = time * 0.000022;
  }
}
