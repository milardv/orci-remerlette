import * as THREE from 'three';
import type { Loaded } from './data';
import type { Atmosphere } from './sky';
import type { Terrain } from './terrain';
import { MountainShade } from './shade';
import { sunAt, uNight, uShadow, uShine } from './hour';
import { atLevel, LEVELS, NOON, SKIES, type Sky } from './meteo';
import { NOISE_GLSL, uGrit } from './noise';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const CLEAR = 0.000022, WHITE = 0.0125, BOX = 24, PUFFS = 6, MOON = new THREE.Vector3(0.42, 0.62, 0.66).normalize();
const hex = (h: number) => new THREE.Color(h);
const SUN = hex(0xfff0dc), LOW = hex(0xffa560), MOONLIT = hex(0x9db9ee);
const DOME = [hex(0xb4ceff), hex(0xe6ebf4)], DUSK = [hex(0xa9b4ea), hex(0xe2cfd2)], DARK = [hex(0x6f8fd0), hex(0x55699a)], DULL = [hex(0xdde4ee), hex(0xe4e8ee)];
const PEAK = hex(0xfafbfd), HAZE = hex(0xa9c3df), HAZE_LOW = hex(0xd8bfb4), HAZE_NIGHT = hex(0x101b30), MIST = hex(0xdde5ee), MIST_LOW = hex(0xe9d6c8), MIST_NIGHT = hex(0x1c2740), GREY = hex(0xb7c1ce);
interface Bank { x: number; y: number; z: number; r: number; tall: number; phase: number; }

/** Le temps et l'heure sur tout le domaine : lumière, ciel, brouillard selon l'altitude, bancs de brume, neige ou pluie. */
export class Ambience {
  readonly group = new THREE.Group();
  sky: Sky = SKIES.sun; hour = NOON;
  /** Jour blanc de la piste en cours, 0..1. */
  white = 0;
  /** Brouillard à l'endroit de la caméra, 0..1, et lumière du soleil restante, 0..1. */
  thick = 0; glare = 1;
  private now = { grey: 0, fog: [0, 0, 0], banks: 0, fall: 0, fresh: 0, wind: 2 };
  private shade: MountainShade; private wait = 0; private aimed = NOON; private noon: THREE.Vector3; private sun = new THREE.Vector3(); private t = 0;
  private banks: Bank[] = []; private puffs: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>; private sea: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private flakes: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>; private count: number;
  private blow = new THREE.Vector3(); private last = new THREE.Vector3(); private speed = new THREE.Vector3();
  private a = new THREE.Color(); private b = new THREE.Color();
  private mist = { value: new THREE.Color() };

  constructor(private scene: THREE.Scene, private atmo: Atmosphere, private terrain: Terrain, private L: Loaded, renderer: THREE.WebGLRenderer, quality: number) {
    this.shade = new MountainShade(L, renderer, !quality); this.noon = atmo.sunDir.clone(); this.sun.copy(this.noon);
    const height = { uHeight: terrain.uniforms.uHeight, uHalf: { value: L.near.half }, uGrit, uMist: this.mist, uK: { value: 0 }, uT: { value: 0 } };
    const ground = `uniform sampler2D uHeight; uniform float uHalf, uK, uT; uniform vec3 uMist; varying vec3 vW;
      ${NOISE_GLSL}
      float ground(vec2 p) { if (max(abs(p.x), abs(p.y)) > uHalf) return -1e4; vec2 g = (p + uHalf) / (2.0 * uHalf) * float(textureSize(uHeight, 0).x - 1); return texelFetch(uHeight, ivec2(g), 0).r; }`;
    // bancs : bouffées tournées vers l'œil, fondues là où elles touchent la neige
    const quad = new THREE.PlaneGeometry(2, 2), most = 18 * PUFFS;
    this.puffs = new THREE.InstancedMesh(quad, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: height,
      vertexShader: `varying vec3 vW; varying vec2 vP; varying float vFade, vSeed;
        void main() {
          vec3 c = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz; vec2 size = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz)); vP = position.xy; vSeed = instanceMatrix[2].x;
          vec3 to = cameraPosition - c; vec3 side = normalize(vec3(to.z, 0.0, -to.x)), up = normalize(cross(normalize(to), side)); if (up.y < 0.0) up = -up;
          vW = c + side * position.x * size.x + up * position.y * size.y; vFade = smoothstep(size.x * 0.7, size.x * 1.7, length(to));
          gl_Position = vFade <= 0.0 ? vec4(0.0, 0.0, -2.0, 1.0) : projectionMatrix * viewMatrix * vec4(vW, 1.0);
        }`,
      fragmentShader: `${ground} varying vec2 vP; varying float vFade, vSeed;
        void main() {
          float r = length(vP); if (r > 1.0) discard;
          float n = fbm(vP * 1.7 + vSeed * 9.0 + uT * 0.012), a = smoothstep(1.0, 0.15, r + 0.55 * (n - 0.5)) * vFade * uK * 0.62 * smoothstep(0.0, 26.0, vW.y - ground(vW.xz));
          if (a < 0.004) discard;
          gl_FragColor = vec4(uMist * (0.93 + 0.12 * n), a);
          #include <colorspace_fragment>
        }`,
    }), most);
    this.puffs.frustumCulled = false; this.puffs.renderOrder = 32; this.puffs.count = 0; this.puffs.visible = false;
    // mer de nuages vue d'en haut
    this.sea = new THREE.Mesh(new THREE.CircleGeometry(42000, 64).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { ...height, uK: { value: 0 }, uHaze: { value: new THREE.Color() }, uLit: { value: new THREE.Color() }, uSunDir: { value: atmo.sunDir } },
      vertexShader: 'varying vec3 vW; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${ground} uniform vec3 uHaze, uLit, uSunDir;
        void main() {
          vec2 p = vW.xz * 0.0011 + uT * 0.0016; float far = distance(cameraPosition, vW), n = fbm(p) * 0.65 + 0.35 * fbm(p * 3.7 + 4.0), m = fbm(p + uSunDir.xz * 0.14) * 0.65 + 0.35 * fbm((p + uSunDir.xz * 0.05) * 3.7 + 4.0);
          float soft = 1.0 + 3.0 * n, a = uK * smoothstep(-8.0, 70.0 * soft, vW.y - ground(vW.xz) + 45.0 * (n - 0.5)) * smoothstep(20.0, 240.0, cameraPosition.y - vW.y + 0.05 * far);
          if (a < 0.004) discard;
          vec3 c = mix(uMist * 0.86, uLit, clamp(0.5 + 3.4 * (n - m), 0.0, 1.0)); c = mix(c, uHaze, 1.0 - exp(-far * 0.000034));
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
    }));
    this.sea.frustumCulled = false; this.sea.renderOrder = 31; this.sea.visible = false;
    // flocons et gouttes : une boîte qui suit la caméra, étirés selon la vitesse apparente
    this.count = [3200, 9000, 12000][quality]; const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(this.count * 4).map(() => Math.random());
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = 0;
    this.flakes = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { uOff: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uRain: { value: 0 }, uPix: { value: 0.001 }, uT: height.uT, uTone: { value: new THREE.Color() }, uClose: { value: 0.7 } },
      vertexShader: `attribute vec4 aSeed; uniform vec3 uOff, uVel; uniform float uRain, uPix, uT, uClose; varying vec2 vP; varying float vA;
        void main() {
          vec3 at = aSeed.xyz * ${BOX.toFixed(1)} + uOff * (0.75 + 0.5 * aSeed.w); at.xz += (1.0 - uRain) * 0.45 * vec2(sin(uT * 1.3 + aSeed.w * 40.0), cos(uT * 1.1 + aSeed.x * 40.0));
          at = mod(at - cameraPosition, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
          vec3 a = (viewMatrix * vec4(at, 0.0)).xyz, b = (viewMatrix * vec4(at + uVel * mix(0.016, 0.03, uRain), 0.0)).xyz; float d = length(at);
          float wide = max(mix(0.011 + 0.014 * aSeed.w * aSeed.w, 0.0035, uRain), -a.z * uPix * 0.8);
          vec2 run = b.xy / max(0.1, -b.z) - a.xy / max(0.1, -a.z); run = length(run) > 1e-5 ? normalize(run) : vec2(0.0, 1.0);
          vec3 v = mix(a, b, position.y); v.xy += vec2(-run.y, run.x) * position.x * wide + run * (position.y * 2.0 - 1.0) * wide;
          vP = vec2(position.x, position.y); vA = smoothstep(uClose, uClose + 1.2, d) * smoothstep(${(BOX / 2).toFixed(1)}, ${(BOX / 3).toFixed(1)}, d) * mix(0.9, 0.34, uRain);
          gl_Position = a.z > -0.3 || b.z > -0.3 ? vec4(0.0, 0.0, -2.0, 1.0) : projectionMatrix * vec4(v, 1.0);
        }`,
      fragmentShader: `uniform vec3 uTone; varying vec2 vP; varying float vA;
        void main() { gl_FragColor = vec4(uTone, vA * smoothstep(1.0, 0.25, length(vec2(vP.x, vP.y * 2.0 - 1.0))));
          #include <colorspace_fragment>
        }`,
    }));
    this.flakes.frustumCulled = false; this.flakes.renderOrder = 33; this.flakes.visible = false;
    this.group.add(this.puffs, this.sea, this.flakes); this.light(0);
  }

  /** Temps et heure voulus ; `sharp` : sans transition. */
  set(sky: Sky, hour: number, sharp = false) {
    const moved = hour !== this.hour, other = sky !== this.sky; this.sky = sky; this.hour = hour;
    if (other) { if (sky.banks > 0) this.scatter(sky); const a = THREE.MathUtils.degToRad(sky.from); this.blow.set(-Math.sin(a), 0, Math.cos(a)); }
    if (moved) { this.place(); this.wait = sharp ? 0 : 0.25; }
    if (moved || other) this.painted = sharp ? 0 : 0.4;
    if (sharp) { const { now } = this; now.grey = sky.grey; now.fog = [...sky.fog]; now.banks = sky.banks; now.fall = sky.fall; now.fresh = sky.fresh; now.wind = sky.wind; }
  }
  private painted = -1;

  /** Le soleil, ou la lune une fois la nuit tombée. */
  private place() {
    if (Math.abs(this.hour - NOON) < 0.01) this.sun.copy(this.noon); else sunAt(this.hour, this.sun);
    this.atmo.sunDir.copy(this.sun.y > -0.09 ? this.sun : MOON); if (this.atmo.sunDir.y < 0.02) { this.atmo.sunDir.y = 0.02; this.atmo.sunDir.normalize(); }
  }

  /** Bancs posés au hasard près des pistes, là où l'air est humide. */
  private scatter(sky: Sky) {
    const { L } = this, runs = L.world.pistes, damp_ = (y: number) => 0.25 + atLevel(sky.fog, y), most = Math.round(6 + 12 * sky.banks); this.banks = [];
    for (let tries = 0; tries < 400 && this.banks.length < most; tries++) {
      const pts = runs[Math.floor(Math.random() * runs.length)].pts, p = pts[Math.floor(Math.random() * pts.length)], x = p[0] + (Math.random() - 0.5) * 160, z = p[p.length - 1] + (Math.random() - 0.5) * 160, y = L.near.height(x, z), r = 130 + Math.random() * 130;
      if (Math.random() > damp_(y) || this.banks.some(b => Math.hypot(b.x - x, b.z - z) < (b.r + r) * 0.8)) continue;
      this.banks.push({ x, y, z, r, tall: 45 + Math.random() * 40, phase: Math.random() * 7 });
    }
    const m = new THREE.Matrix4(); let n = 0;
    for (const b of this.banks) for (let i = 0; i < PUFFS; i++) {
      const a = i / PUFFS * 6.28 + b.phase, d = i ? b.r * (0.35 + 0.3 * Math.random()) : 0, w = b.r * (0.55 + 0.3 * Math.random()), x = b.x + Math.cos(a) * d, z = b.z + Math.sin(a) * d;
      m.makeScale(w, b.tall * (0.8 + 0.5 * Math.random()), 1).setPosition(x, L.near.height(x, z) + b.tall * 0.42, z); m.elements[8] = Math.random(); this.puffs.setMatrixAt(n++, m);
    }
    this.puffs.count = n; this.puffs.instanceMatrix.needsUpdate = true;
  }

  /** Épaisseur du brouillard en un point, 0..1. */
  private at(p: THREE.Vector3) {
    let k = atLevel(this.now.fog, p.y - 12);
    if (this.now.banks > 0.02) for (const b of this.banks) {
      const d = Math.hypot((p.x - b.x) / b.r, (p.z - b.z) / b.r, Math.max(0, p.y - b.y) / (b.tall * 1.5)); if (d < 1.15) k = Math.max(k, 0.84 * this.now.banks * (1 - smoothstep(d, 0.35, 1.15)));
    }
    return Math.max(k, this.now.fall * 0.42);
  }

  /** `roof` : à l'abri, rien ne tombe ; `cabin` : dégagement autour de l'œil. */
  update(dt: number, camera: THREE.PerspectiveCamera, roof: boolean, cabin: boolean, tall: number) {
    const { now, sky } = this, eye = camera.position; this.t += dt;
    const go = (a: number, b: number) => Math.abs(a - b) < 0.002 ? b : damp(a, b, 0.9, dt);
    now.grey = go(now.grey, sky.grey); now.fog = now.fog.map((v, i) => go(v, sky.fog[i])); now.banks = go(now.banks, sky.banks); now.fall = go(now.fall, sky.fall); now.fresh = go(now.fresh, sky.fresh); now.wind = go(now.wind, sky.wind);
    const want = this.at(eye); this.thick = Math.abs(this.thick - want) < 0.001 ? want : damp(this.thick, want, 1.6, dt);
    if (this.wait > 0) this.wait -= dt;
    if (this.wait <= 0 && this.aimed !== this.hour) { this.aimed = this.hour; this.shade.aim(Math.abs(this.hour - NOON) < 0.01 ? null : this.atmo.sunDir, this.terrain.uniforms.uHeight.value as THREE.Texture); }
    this.shade.update();
    this.light(this.white);
    if (this.painted >= 0 && (this.painted -= dt) < 0) { this.painted = -1; this.atmo.clouds.paint(sky.cover, sky.high, this.sun); }
    this.terrain.uniforms.uFresh.value = now.fresh;
    this.shift(eye);
    this.pour(dt, camera, roof, cabin, tall);
  }

  private shift(eye: THREE.Vector3) {
    const { now, puffs, sea, t } = this, k = now.banks * (1 - smoothstep(this.thick, 0.55, 0.85)); puffs.visible = k > 0.02 && this.banks.length > 0; puffs.material.uniforms.uK.value = k; puffs.material.uniforms.uT.value = t;
    // surface de la mer : là où le brouillard passe la moitié
    const [low, , high] = now.fog, deep = smoothstep(low, 0.45, 0.8) * (1 - smoothstep(high, 0.2, 0.5)); let top: number = LEVELS[0]; if (deep > 0) while (top < LEVELS[2] && atLevel(now.fog, top) > 0.5) top += 20;
    sea.visible = deep > 0.01 && eye.y > top - 30; sea.position.set(eye.x, top, eye.z); sea.material.uniforms.uK.value = deep * 0.97; sea.material.uniforms.uT.value = t;
  }

  private pour(dt: number, camera: THREE.PerspectiveCamera, roof: boolean, cabin: boolean, tall: number) {
    const { flakes, now, blow, sky } = this, u = flakes.material.uniforms, eye = camera.position, n = roof || now.fall < 0.01 ? 0 : Math.round(this.count * Math.min(1, 0.1 + now.fall * 1.1)); flakes.visible = n > 8; flakes.geometry.instanceCount = n;
    const jump = this.last.distanceTo(eye) > 40; this.speed.subVectors(eye, this.last).divideScalar(Math.max(dt, 0.001)); this.last.copy(eye); if (jump || dt <= 0) this.speed.set(0, 0, 0);
    if (!flakes.visible) return;
    const rain = eye.y < sky.line ? 1 : 0, w = now.wind * (1 + 0.35 * Math.sin(this.t * 0.7) * Math.sin(this.t * 0.31)), fall = this.fall.set(blow.x * w * 0.75, rain ? -8.5 : -1.35, blow.z * w * 0.75);
    u.uRain.value = rain; (u.uOff.value as THREE.Vector3).addScaledVector(fall, dt); u.uVel.value.subVectors(fall, this.speed); u.uPix.value = 2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / tall; u.uClose.value = cabin ? 2.4 : 0.7;
    // les grands décalages perdraient leur précision
    const off = u.uOff.value as THREE.Vector3; if (off.length() > 6000) off.set(0, 0, 0);
    (u.uTone.value as THREE.Color).copy(this.mist.value).multiplyScalar(rain ? 0.8 : 1.35);
  }
  private fall = new THREE.Vector3();

  /** Compose la lumière : heure, couche de nuages, brouillard. */
  private light(white: number) {
    const { atmo, now, a, b } = this, fog = this.scene.fog as THREE.FogExp2, e = this.sun.y, day = smoothstep(e, -0.17, 0.08), gold = (1 - smoothstep(e, 0.08, 0.42)) * smoothstep(e, -0.14, 0.02), night = 1 - smoothstep(e, -0.2, -0.05), k = Math.max(white, this.thick), g = now.grey;
    const up = smoothstep(e, -0.03, 0.17), shine = night > 0 && e < -0.09 ? 1.15 * night : 4.3 * up * lerp(1, 0.8, gold);
    this.glare = up * (1 - 0.95 * g) * (1 - k);
    atmo.sun.color.copy(e < -0.09 ? MOONLIT : a.lerpColors(SUN, LOW, gold)); atmo.sun.intensity = shine * (1 - lerp(0.94, 0.6, night) * g) * (1 - 0.7 * k);
    for (const i of [0, 1]) { const c = i ? atmo.dome.groundColor : atmo.dome.color; c.copy(DARK[i]).lerp(a.lerpColors(DOME[i], DUSK[i], gold), day).lerp(a.copy(DULL[i]).lerp(DARK[i], 1 - day), Math.max(g, k * 0.8)); }
    atmo.dome.intensity = lerp(0.72, lerp(1.7, 1.5, gold), day) * (1 + 0.8 * g) * (1 + 0.35 * k * (1 + g * day));
    a.copy(HAZE_NIGHT).lerp(b.lerpColors(HAZE, HAZE_LOW, gold * 0.7), day).lerp(b.copy(HAZE_NIGHT).lerp(GREY, day), g);
    this.mist.value.copy(MIST_NIGHT).lerp(b.lerpColors(MIST, MIST_LOW, gold * (1 - g)), day);
    this.mist.value.multiplyScalar(1 - (0.12 + 0.1 * now.fall) * g * day);
    const f = k, clear = CLEAR * (1 + 2.2 * g);
    fog.density = f > 0 ? clear * (WHITE / clear) ** f : clear; fog.color.lerpColors(a, this.mist.value, smoothstep(f, 0, 0.7));
    atmo.veil(smoothstep(f, 0.1, 0.72), fog.color); atmo.dress(this.sun, day, gold, night, g, b.copy(HAZE_NIGHT).lerp(GREY, day), a);
    const u = this.sea.material.uniforms; (u.uHaze.value as THREE.Color).copy(a); (u.uLit.value as THREE.Color).copy(b.copy(MIST_NIGHT).multiplyScalar(1.5)).lerp(b.copy(PEAK).lerp(LOW, gold * 0.6), day);
    const lit = atmo.dome.intensity / 1.7; uShadow.value.copy(atmo.dome.color).multiplyScalar(lit); uShadow.value.r /= DOME[0].r; uShadow.value.g /= DOME[0].g; uShadow.value.b /= DOME[0].b;
    uShine.value.copy(atmo.sun.color).multiplyScalar(atmo.sun.intensity / 4.3); uShine.value.r /= SUN.r; uShine.value.g /= SUN.g; uShine.value.b /= SUN.b;
    uNight.value = 1 - smoothstep(e, -0.08, 0.12);
    const m = this.mood; m.clear = this.glare; m.thick = clamp(k * 0.8 + 0.3 * now.fall, 0, 1); m.gold = gold; m.night = night; m.grey = g;
    this.level = clamp(0.35 * lit + 0.65 * Math.max(up * (1 - 0.35 * Math.max(g, k * 0.5)), 0.25 * lit), 0.08, 1);
  }
  /** Lumière du moment, pour la finition de l'image : soleil visible, air chargé, or du soir, nuit, gris. */
  readonly mood = { clear: 1, thick: 0, gold: 0, night: 0, grey: 0 };
  /** Clarté de la neige soulevée, 0..1. */
  level = 1;
}
