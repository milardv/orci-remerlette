import * as THREE from 'three';

/**
 * Agrandissement net : interpolation de Catmull-Rom bornée aux points voisins (aucun halo),
 * puis accentuation qui s'efface là où le contraste est déjà fort. L'image est lue une fois ses couleurs finies.
 */
const ENLARGE = /* glsl */`
precision highp float;
uniform sampler2D uImage; uniform vec2 uSize; uniform float uCrisp; uniform vec2 uDaze;
out vec4 color;
in vec2 vAt;
vec3 at(vec2 p) { return textureLod(uImage, p / uSize, 0.0).rgb; }
// ivresse : vue double, bords flous, image qui ondule
vec3 soft(vec2 q, float r) { vec2 e = vec2(r, r * uSize.x / uSize.y); return (textureLod(uImage, q + e * vec2(0.9, 0.4), 0.0).rgb + textureLod(uImage, q + e * vec2(-0.4, 0.9), 0.0).rgb + textureLod(uImage, q - e * vec2(0.9, 0.4), 0.0).rgb + textureLod(uImage, q - e * vec2(-0.4, 0.9), 0.0).rgb) * 0.25; }
void main() {
  if (uDaze.x > 0.0) {
    float k = uDaze.x, t = uDaze.y; vec2 q = (vAt - 0.5) * (1.0 - 0.03 * k) + 0.5;
    q += k * 0.005 * vec2(sin(q.y * 7.0 + t * 1.3), sin(q.x * 6.0 - t * 1.1));
    float far = smoothstep(0.18, 0.72, length(vAt - 0.5)), r = k * (0.0011 + 0.0045 * far);
    vec2 d = k * vec2(0.008 + 0.006 * sin(t * 0.7), 0.003 * sin(t * 0.9));
    vec3 s = soft(q - d * 0.5, r) * 0.62 + soft(q + d, r) * 0.38;
    color = vec4(s * (1.0 - k * 0.42 * far * far * (0.8 + 0.2 * sin(t * 1.7))), 1.0); return;
  }
  if (uCrisp <= 0.0) { color = vec4(texelFetch(uImage, ivec2(gl_FragCoord.xy), 0).rgb, 1.0); return; }
  vec2 p = vAt * uSize, c = floor(p - 0.5) + 0.5, f = p - c;
  vec2 w0 = f * (-0.5 + f * (1.0 - 0.5 * f)), w1 = 1.0 + f * f * (-2.5 + 1.5 * f), w2 = f * (0.5 + f * (2.0 - 1.5 * f)), w3 = f * f * (-0.5 + 0.5 * f);
  vec2 w = w1 + w2, m = c + w2 / w, a = c - 1.0, b = c + 2.0;
  // cinq lectures filtrées pour seize points, les coins négligeables écartés ; elles servent aussi de bornes
  vec3 mid = at(m), up = at(vec2(m.x, a.y)), down = at(vec2(m.x, b.y)), left = at(vec2(a.x, m.y)), right = at(vec2(b.x, m.y));
  float k0 = w.x * w0.y, k1 = w0.x * w.y, k2 = w.x * w.y, k3 = w3.x * w.y, k4 = w.x * w3.y;
  vec3 s = (up * k0 + left * k1 + mid * k2 + right * k3 + down * k4) / (k0 + k1 + k2 + k3 + k4);
  vec3 low = min(mid, min(min(up, down), min(left, right))), high = max(mid, max(max(up, down), max(left, right))), wide = high - low;
  vec3 blur = (up + down + left + right) * 0.25, gain = uCrisp * (1.0 - smoothstep(0.12, 0.6, wide));
  s += (s - blur) * gain;
  color = vec4(clamp(s, low - wide * 0.06, high + wide * 0.06), 1.0);
}`;

/** Écran de jeu : la scène est calculée à la finesse que tient l'appareil, puis portée à celle de l'écran sans flou. */
export class Display {
  private target: THREE.WebGLRenderTarget;
  private pass: THREE.ShaderMaterial; private sheet = new THREE.Scene(); private eye = new THREE.OrthographicCamera();
  /** Objets et triangles de la dernière image. */
  readonly drawn = { calls: 0, triangles: 0 };
  private full = 1; private scale = 1;

  constructor(private renderer: THREE.WebGLRenderer, private samples: number) {
    const t = this.target = new THREE.WebGLRenderTarget(4, 4, { samples, depthBuffer: true, stencilBuffer: false, resolveDepthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    // couleurs finies dès la scène, comme à l'écran : mêmes programmes, huit bits suffisent
    t.texture.colorSpace = THREE.SRGBColorSpace; t.texture.internalFormat = 'RGBA8'; (t as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.pass = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uImage: { value: t.texture }, uSize: { value: new THREE.Vector2() }, uCrisp: { value: 0 }, uDaze: { value: new THREE.Vector2() } },
      vertexShader: 'out vec2 vAt; void main() { vAt = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: ENLARGE,
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mesh = new THREE.Mesh(g, this.pass); mesh.frustumCulled = false; this.sheet.add(mesh);
  }

  /** `full` : finesse de l'écran ; `scale` : finesse du calcul. */
  resize(width: number, height: number, full: number, scale: number) {
    this.size = [width, height, full, scale];
    this.full = full; this.scale = Math.min(scale, full);
    // sans lissage à faire ni agrandissement, la scène va droit à l'écran
    this.renderer.setPixelRatio(full); this.renderer.setSize(width, height);
    const w = Math.max(1, Math.round(width * this.scale)), h = Math.max(1, Math.round(height * this.scale));
    if (this.direct) this.target.dispose(); else { this.target.setSize(w, h); this.pass.uniforms.uSize.value.set(w, h); }
    const ratio = this.scale / full; this.pass.uniforms.uCrisp.value = ratio > 0.99 ? 0 : THREE.MathUtils.lerp(0.85, 0.45, (ratio - 0.5) * 2);
  }
  /** Lissage des contours : moins de points par pixel quand l'appareil peine. */
  smooth(samples: number) { if (samples >= this.samples) return; this.samples = this.target.samples = samples; this.target.dispose(); }
  private size: [number, number, number, number] = [1, 1, 1, 1]; private dazed = false;
  /** La vue se trouble : l'image doit passer par la feuille de rendu. */
  daze(k: number, t: number) { const on = k > 0.004; this.pass.uniforms.uDaze.value.set(on ? k : 0, t); if (on !== this.dazed) { this.dazed = on; this.resize(...this.size); } }
  /** Les autres scènes (menus, carte) restent nettes. */
  clear() { this.pass.uniforms.uDaze.value.x = 0; }
  private get direct() { return !this.dazed && !this.samples && this.scale > this.full * 0.99; }
  /** Taille d'un point de la scène par rapport à celui de l'écran. */
  get ratio() { return this.scale / this.full; }

  render(scene: THREE.Scene, camera: THREE.Camera) {
    const { renderer } = this;
    const { drawn } = this, count = () => { drawn.calls = renderer.info.render.calls; drawn.triangles = renderer.info.render.triangles; };
    if (this.direct) { renderer.render(scene, camera); count(); return; }
    renderer.setRenderTarget(this.target); renderer.render(scene, camera); renderer.setRenderTarget(null); count();
    const shadows = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    renderer.render(this.sheet, this.eye); renderer.shadowMap.autoUpdate = shadows;
  }
}
