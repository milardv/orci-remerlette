import * as THREE from 'three';

/**
 * Agrandissement net : interpolation de Catmull-Rom bornée aux points voisins (aucun halo),
 * puis accentuation qui s'efface là où le contraste est déjà fort. L'image est lue une fois ses couleurs finies.
 */
const ENLARGE = /* glsl */`
precision highp float;
uniform sampler2D uImage; uniform vec2 uSize; uniform float uCrisp;
out vec4 color;
in vec2 vAt;
vec3 at(vec2 p) { return textureLod(uImage, p / uSize, 0.0).rgb; }
vec3 sharp() {
  if (uCrisp <= 0.0) return texelFetch(uImage, ivec2(gl_FragCoord.xy), 0).rgb;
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
  return clamp(s, low - wide * 0.06, high + wide * 0.06);
}
`;
const PLAIN = 'void main() { color = vec4(sharp(), 1.0); }';

/** Profondeur en mètres, depuis la carte de profondeur inversée. */
const DEPTH = /* glsl */`
uniform sampler2D uDepth; uniform vec2 uNearFar; uniform vec2 uSlope;
// centre du point réellement lu : entre deux points, l'arrondi dessinerait des lignes
vec2 snap(vec2 at) { vec2 s = vec2(textureSize(uDepth, 0)); return (floor(at * s) + 0.5) / s; }
float metres(float d) { return uNearFar.x * uNearFar.y / (uNearFar.x + d * (uNearFar.y - uNearFar.x)); }
vec3 place(vec2 uv, float z) { return vec3((uv * 2.0 - 1.0) * uSlope * z, -z); }
float grid(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
`;

/** Calcul à demi-finesse : ombre des creux (r), rayons du soleil entre les crêtes (g), lumière dans l'air (b), distance (a). */
const AIR = /* glsl */`
precision highp float; precision highp sampler2DShadow;
in vec2 vAt; out vec4 color;
${DEPTH}
uniform vec4 uSun; uniform float uThick, uCreases; uniform mat4 uToLight; uniform sampler2DShadow uShade; uniform vec3 uSunView;
void main() {
  vec2 here = snap((floor(gl_FragCoord.xy) * 2.0 + 0.5) / vec2(textureSize(uDepth, 0)));
  float d = textureLod(uDepth, here, 0.0).r, z = metres(d), turn = grid(gl_FragCoord.xy), hollow = 0.0;
  vec3 p = place(here, z);
  if (uCreases > 0.0 && z < 260.0 && z > 0.7) {
    vec3 n = normalize(cross(dFdx(p), dFdy(p)));
    float reach = 0.45 + 0.022 * z; vec2 size = reach / (z * uSlope) * 0.5;
    for (int i = 0; i < 6; i++) {
      float r = sqrt((float(i) + 0.5) / 6.0), a = float(i) * 2.39996 + turn * 6.28319; vec2 at = snap(here + vec2(cos(a), sin(a)) * r * size);
      vec3 v = place(at, metres(textureLod(uDepth, at, 0.0).r)) - p; float vv = dot(v, v), h = max(0.0, 1.0 - vv / (reach * reach * 1.6));
      hollow += max(0.0, dot(v, n) - 0.004 * z - 0.02) / sqrt(vv + 0.0004) * h;
    }
    hollow = min(1.0, hollow * 0.4 * uCreases) * (1.0 - smoothstep(150.0, 260.0, z));
  }
  float rays = 0.0;
  if (uSun.z > 0.0) {
    vec2 way = uSun.xy - vAt; float far = length(way * vec2(uSun.w, 1.0)), k = 1.0;
    way *= min(1.0, 0.55 / max(far, 0.001)) / 12.0; vec2 at = vAt + way * turn;
    for (int i = 0; i < 12; i++) { at += way; float open = step(textureLod(uDepth, at, 0.0).r, 0.0) * step(0.0, min(at.x, at.y)) * step(max(at.x, at.y), 1.0); rays += open * k; k *= 0.93; }
    rays = rays / 8.3 * uSun.z * pow(max(0.0, 1.0 - far * 0.85), 2.4);
  }
  float glow = 0.0;
  if (uThick > 0.0) {
    // air chargé : le soleil l'éclaire partout où rien ne lui fait d'ombre
    vec3 ray = p / z; float to = min(z, 58.0), step_ = to / 8.0, c = dot(normalize(p), uSunView), phase = 0.25 + 0.95 * pow(max(c, 0.0), 6.0);
    for (int i = 0; i < 8; i++) {
      vec4 q = uToLight * vec4(ray * (float(i) + turn) * step_, 1.0);
      glow += texture(uShade, q.xyz / q.w);
    }
    glow = glow / 8.0 * (1.0 - exp(-to * 0.03)) * phase * uThick;
  }
  color = vec4(1.0 - hollow, rays, glow, clamp(log2(z + 1.0) / 17.0, 0.0, 1.0));
}`;

/** Image finale : flou de vitesse, creux, lumière dans l'air, couleurs du moment. */
const FINISH = /* glsl */`
${DEPTH}
uniform sampler2D uAir; uniform vec2 uAirSize; uniform bool uFull, uLit; uniform float uBlur; uniform mat3 uBack; uniform vec3 uShift; uniform vec2 uOldSlope; uniform vec4 uBody; uniform vec3 uGlow; uniform vec3 uCool, uWarm; uniform vec2 uTone;
vec4 air(float z) {
  // quatre voisins, sans déborder d'un objet sur ce qui est derrière lui
  float here = log2(z + 1.0) / 17.0; vec2 g = vAt * uAirSize - 0.5, f = fract(g); ivec2 i = ivec2(floor(g)), top = ivec2(uAirSize) - 1; vec4 sum = vec4(0.0); float all = 0.0;
  for (int y = -1; y < 3; y++) for (int x = -1; x < 3; x++) {
    vec4 s = texelFetch(uAir, clamp(i + ivec2(x, y), ivec2(0), top), 0); vec2 away = abs(vec2(x, y) - f);
    float w = max(0.0, 2.0 - away.x) * max(0.0, 2.0 - away.y) / (1.0 + 6000.0 * (s.a - here) * (s.a - here)) + 1e-4; sum += s * w; all += w;
  }
  return sum / all;
}
void main() {
  float d = textureLod(uDepth, vAt, 0.0).r, z = metres(d); vec3 c, p = place(vAt, z); bool done = false;
  if (uBlur > 0.0) {
    vec3 old = uBack * p + uShift; vec2 was = old.xy / (-old.z * uOldSlope) * 0.5 + 0.5, v = old.z < -0.05 ? (vAt - was) * uBlur : vec2(0.0);
    // le skieur suivi par la caméra reste net
    v *= smoothstep(uBody.w, uBody.w * 2.2, distance(p, uBody.xyz)); float l = length(v * uSize); v *= min(1.0, 0.035 * uSize.x / max(l, 0.001));
    if (l > 1.2) {
      float turn = grid(gl_FragCoord.xy) - 0.5, all = 1.0; c = textureLod(uImage, vAt, 0.0).rgb; done = true;
      for (int i = 0; i < 6; i++) {
        vec2 at = vAt + v * ((float(i) + 0.5 + turn) / 6.0 - 0.5); float other = metres(textureLod(uDepth, at, 0.0).r);
        float w = smoothstep(uBody.w * 0.8, uBody.w * 1.6, distance(place(at, other), uBody.xyz)); c += textureLod(uImage, at, 0.0).rgb * w; all += w;
      }
      c /= all;
    }
  }
  if (!done) c = sharp();
  // au loin, sans rayon ni brume, il n'y a rien à ajouter
  if (uFull && (uLit || z < 260.0)) {
    vec4 a = air(z); c *= mix(vec3(0.34, 0.43, 0.58), vec3(1.0), a.r);
    vec3 lit = uGlow * (a.g + a.b); c = 1.0 - (1.0 - c) * (1.0 - min(lit, 1.0));
  }
  // étalonnage : contraste doux, ombres un peu froides, lumières un peu chaudes, sans toucher aux blancs
  c = clamp(c, 0.0, 1.0); c = mix(c, c * c * (3.0 - 2.0 * c), 0.2); float l = dot(c, vec3(0.299, 0.587, 0.114)); vec2 q = vAt - 0.5;
  c += mix(vec3(-0.004, 0.0, 0.006), vec3(0.01, 0.003, -0.01), smoothstep(0.25, 0.85, l)) * smoothstep(0.0, 0.2, l) * (1.0 - smoothstep(0.88, 1.0, l));
  c = mix(vec3(l), c, uTone.x) * mix(uCool, uWarm, smoothstep(0.15, 0.8, l)) * (1.0 - uTone.y * smoothstep(0.18, 0.62, dot(q, q) * 1.15));
  color = vec4(c + (grid(gl_FragCoord.xy + 7.0) - 0.5) / 255.0, 1.0);
}`;

/** Ce que la prise de vue doit savoir du moment. */
export interface Lens {
  /** Direction du soleil, sa couleur et ce qui en reste derrière les nuages, 0..1. */
  sun: THREE.Vector3; color: THREE.Color; clear: number; shadow: THREE.DirectionalLightShadow; shaded: boolean;
  /** Air chargé de brume ou de neige, 0..1. */
  thick: number;
  /** Personnage suivi et rayon à garder net (m) ; intensité du flou, 0..1. */
  body: THREE.Vector3; clearance: number; blur: number; dt: number;
  gold: number; night: number; grey: number;
}

/** Écran de jeu : la scène est calculée à la finesse que tient l'appareil, puis portée à celle de l'écran sans flou. */
export class Display {
  private target: THREE.WebGLRenderTarget;
  private pass: THREE.ShaderMaterial; private sheet = new THREE.Scene(); private eye = new THREE.OrthographicCamera();
  /** Objets et triangles de la dernière image. */
  readonly drawn = { calls: 0, triangles: 0 };
  private full = 1; private scale = 1;
  /** Finition : `null` sur les appareils modestes. */
  private finish: THREE.ShaderMaterial | null = null; private air: THREE.ShaderMaterial | null = null; private dim: THREE.WebGLRenderTarget | null = null; private panel: THREE.Mesh;
  private oldEye = new THREE.Vector3(); private oldTurn = new THREE.Quaternion(); private oldSlope = new THREE.Vector2(); private seen = false;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3();
  /** Creux, rayons et lumière dans l'air : premiers à partir quand l'appareil peine. */
  rich = true;

  constructor(private renderer: THREE.WebGLRenderer, private samples: number, polished: boolean) {
    const t = this.target = new THREE.WebGLRenderTarget(4, 4, { samples, depthBuffer: true, stencilBuffer: false, resolveDepthBuffer: false, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
    // couleurs finies dès la scène, comme à l'écran : mêmes programmes, huit bits suffisent
    t.texture.colorSpace = THREE.SRGBColorSpace; t.texture.internalFormat = 'RGBA8'; (t as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
    this.pass = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: { uImage: { value: t.texture }, uSize: { value: new THREE.Vector2() }, uCrisp: { value: 0 } },
      vertexShader: 'out vec2 vAt; void main() { vAt = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: ENLARGE + PLAIN,
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    const mesh = this.panel = new THREE.Mesh(g, this.pass); mesh.frustumCulled = false; this.sheet.add(mesh);
    if (!polished || !samples || !renderer.capabilities.reversedDepthBuffer) return;
    // 24 bits, comme sans finition : plus fin, le tri des pixels cachés ralentit d'un tiers
    const depth = t.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType); depth.minFilter = depth.magFilter = THREE.NearestFilter; t.resolveDepthBuffer = true;
    this.dim = new THREE.WebGLRenderTarget(2, 2, { depthBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const shared = { uDepth: { value: depth }, uNearFar: { value: new THREE.Vector2() }, uSlope: { value: new THREE.Vector2() } }, vertexShader = this.pass.vertexShader, flat = { glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, toneMapped: false, vertexShader } as const;
    this.air = new THREE.ShaderMaterial({ ...flat, fragmentShader: AIR, uniforms: { ...shared, uSun: { value: new THREE.Vector4() }, uThick: { value: 0 }, uCreases: { value: 1 }, uToLight: { value: new THREE.Matrix4() }, uShade: { value: null }, uSunView: { value: new THREE.Vector3() } } });
    this.finish = new THREE.ShaderMaterial({ ...flat, fragmentShader: ENLARGE + FINISH, uniforms: { ...this.pass.uniforms, ...shared, uAir: { value: this.dim.texture }, uAirSize: { value: new THREE.Vector2() }, uFull: { value: true }, uLit: { value: true }, uBlur: { value: 0 }, uBack: { value: new THREE.Matrix3() }, uShift: { value: new THREE.Vector3() },
      uOldSlope: { value: new THREE.Vector2(1, 1) }, uBody: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Vector3() }, uCool: { value: new THREE.Vector3(1, 1, 1) }, uWarm: { value: new THREE.Vector3(1, 1, 1) }, uTone: { value: new THREE.Vector2(1, 0) } } });
  }

  /** `full` : finesse de l'écran ; `scale` : finesse du calcul. */
  resize(width: number, height: number, full: number, scale: number) {
    this.full = full; this.scale = Math.min(scale, full);
    // sans lissage à faire ni agrandissement, la scène va droit à l'écran
    this.renderer.setPixelRatio(full); this.renderer.setSize(width, height);
    const w = Math.max(1, Math.round(width * this.scale)), h = Math.max(1, Math.round(height * this.scale));
    if (this.direct) this.target.dispose(); else { this.target.setSize(w, h); this.pass.uniforms.uSize.value.set(w, h); if (this.dim) { const a = Math.ceil(w / 2), b = Math.ceil(h / 2); this.dim.setSize(a, b); this.finish!.uniforms.uAirSize.value.set(a, b); } }
    const ratio = this.scale / full; this.pass.uniforms.uCrisp.value = ratio > 0.99 ? 0 : THREE.MathUtils.lerp(0.85, 0.45, (ratio - 0.5) * 2);
  }
  /** Lissage des contours : moins de points par pixel quand l'appareil peine. */
  smooth(samples: number) { if (samples >= this.samples) return; this.samples = this.target.samples = samples; this.target.dispose(); }
  private get direct() { return !this.samples && this.scale > this.full * 0.99; }
  /** Taille d'un point de la scène par rapport à celui de l'écran. */
  get ratio() { return this.scale / this.full; }

  /** Prépare la finition pour cette vue ; `false` : image simple. */
  private develop(camera: THREE.PerspectiveCamera, lens: Lens) {
    const { finish, air, v, q, m } = this; if (!finish || !air) return false;
    const u = finish.uniforms, a = air.uniforms, half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom, slope = u.uSlope.value.set(half * camera.aspect, half) as THREE.Vector2; u.uNearFar.value.set(camera.near, camera.far);
    const eye = camera.position, turn = q.copy(camera.quaternion).invert(); u.uFull.value = this.rich;
    // vue précédente dans le repère de celle-ci ; un changement de plan n'est pas un mouvement
    const moved = eye.distanceTo(this.oldEye), swung = camera.quaternion.angleTo(this.oldTurn);
    u.uBlur.value = this.seen && lens.blur > 0 && lens.dt > 0 && moved < 6 && swung < 0.35 ? lens.blur * Math.min(1.5, 0.0095 / lens.dt) : 0;
    if (moved < 1e-4 && swung < 1e-4) u.uBlur.value = 0;
    const back = this.oldTurn.clone().invert(); m.makeRotationFromQuaternion(back.clone().multiply(camera.quaternion)); u.uBack.value.setFromMatrix4(m); u.uShift.value.copy(eye).sub(this.oldEye).applyQuaternion(back); u.uOldSlope.value.copy(this.seen ? this.oldSlope : slope);
    this.oldEye.copy(eye); this.oldTurn.copy(camera.quaternion); this.oldSlope.copy(slope); this.seen = true;
    v.copy(lens.body).sub(eye).applyQuaternion(turn); u.uBody.value.set(v.x, v.y, v.z, lens.clearance);
    const { gold, night, grey, clear, thick } = lens; v.copy(lens.sun).applyQuaternion(turn); a.uSunView.value.copy(v);
    const ahead = -v.z, near = ahead > 0.05 ? THREE.MathUtils.smoothstep(ahead, 0.05, 0.35) : 0, x = near ? v.x / ahead / slope.x * 0.5 + 0.5 : 0, y = near ? v.y / ahead / slope.y * 0.5 + 0.5 : 0;
    // assez près du cadre pour que ses rayons y entrent
    const out = Math.max(0, Math.abs(x - 0.5) - 0.5, Math.abs(y - 0.5) - 0.5); a.uSun.value.set(x, y, near * clear * Math.max(0, 1 - out * 2.2) * (0.5 + 0.15 * gold + 0.3 * thick) * (1 - night), camera.aspect);
    const dust = lens.shaded && lens.shadow.map?.depthTexture ? Math.min(0.7, 0.05 * gold + thick * 0.9) * clear : 0; a.uThick.value = dust > 0.02 ? dust : 0; u.uLit.value = a.uSun.value.z > 0 || a.uThick.value > 0;
    a.uShade.value = lens.shadow.map?.depthTexture ?? null; if (dust > 0.02 && a.uShade.value) a.uToLight.value.multiplyMatrices(lens.shadow.matrix, camera.matrixWorld);
    u.uGlow.value.set(lens.color.r, lens.color.g, lens.color.b);
    // couleurs du moment : matin et soir dorés, nuit bleue, temps gris plus éteint
    const day = 1 - night; u.uCool.value.set(1 - 0.02 * gold - 0.05 * night, 1 - 0.02 * gold, 1 + 0.05 * gold + 0.09 * night); u.uWarm.value.set(1 + 0.05 * gold * day, 1 + 0.005 * gold * day, 1 - 0.09 * gold * day); u.uTone.value.set(1.13 + 0.04 * gold * day - 0.12 * grey - 0.1 * night, 0.13 + 0.1 * night);
    return true;
  }
  private draw(material: THREE.ShaderMaterial) { this.panel.material = material; this.renderer.render(this.sheet, this.eye); }

  render(scene: THREE.Scene, camera: THREE.Camera, lens?: Lens) {
    const { renderer } = this;
    const { drawn } = this, count = () => { drawn.calls = renderer.info.render.calls; drawn.triangles = renderer.info.render.triangles; };
    if (this.direct) { renderer.render(scene, camera); count(); return; }
    renderer.setRenderTarget(this.target); renderer.render(scene, camera); renderer.setRenderTarget(null); count();
    const shadows = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
    if (lens && this.develop(camera as THREE.PerspectiveCamera, lens)) {
      if (this.rich) { renderer.setRenderTarget(this.dim); this.draw(this.air!); renderer.setRenderTarget(null); }
      this.draw(this.finish!);
    } else { this.seen = false; this.draw(this.pass); } renderer.shadowMap.autoUpdate = shadows;
  }
}
