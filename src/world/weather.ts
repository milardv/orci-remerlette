import * as THREE from 'three';
import type { Run } from './courses';
import type { Atmosphere } from './sky';
import type { Ambience } from './ambience';
import type { Effects } from '../player/effects';
import type { Skier } from '../player/skier';
import type { Condition } from '../player/story';

const { clamp, damp, smoothstep } = THREE.MathUtils;
/** Annonce de la rafale, puis sa durée (s). */
const WARN = 1.2, BLOW = 2.3;
interface Patch { x: number; z: number; dx: number; dz: number; long: number; wide: number; }

/** Conditions du jour, sur une piste à la fois : plaques de glace, jour blanc, rafales de côté. */
export class Weather {
  readonly group = new THREE.Group();
  kind: Condition | null = null; run = '';
  /** Rafale : de quel côté elle pousse (1 vers la gauche du skieur), et sa force ; `warn` pendant l'annonce. */
  side = 1; gust = 0; warn = false;
  private power = 0; private clock = 4; private patches: Patch[] = []; private last: Patch | null = null;
  private drift = new THREE.Vector3(); private at = new THREE.Vector3();
  private ice: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(private air: Ambience, atmo: Atmosphere, private fx: Effects, private ground: (x: number, z: number) => number) {
    this.ice = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uSun: { value: atmo.sunDir }, uSky: { value: atmo.dome.color } },
      vertexShader: `varying vec2 vUv; varying vec3 vW; varying float vD;
        void main() { vUv = uv; vW = position; vec4 p = modelViewMatrix * vec4(position, 1.0); vD = -p.z; p.xyz *= 1.0 - 0.02 * smoothstep(8.0, 120.0, vD); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform vec3 uSun, uSky; varying vec2 vUv; varying vec3 vW; varying float vD;
        void main() {
          float r = length(vUv) + 0.09 * sin(vW.x * 1.3 + vW.z * 0.7) + 0.06 * sin(vW.z * 2.1 - vW.x * 0.9), a = 1.0 - smoothstep(0.72, 1.0, r);
          if (a < 0.01) discard;
          vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (n.y < 0.0) n = -n;
          // ondes figées et rayures de carres : la plaque n'est pas un miroir parfait
          n = normalize(n + (1.0 - smoothstep(20.0, 70.0, vD)) * vec3(0.035 * sin(vW.x * 5.1 + 2.0 * sin(vW.z * 3.3)), 0.0, 0.035 * sin(vW.z * 4.3 + 2.0 * sin(vW.x * 2.9))));
          vec3 eye = normalize(cameraPosition - vW), ray = reflect(-eye, n);
          float veins = 0.5 + 0.5 * sin(vW.x * 2.3 + sin(vW.z * 1.7) * 1.6 + vW.z * 0.6), rim = pow(1.0 - max(dot(n, eye), 0.0), 3.0), glint = pow(max(dot(ray, uSun), 0.0), 160.0) * 1.4 + 0.25 * pow(max(dot(ray, uSun), 0.0), 18.0);
          vec3 c = mix(vec3(0.19, 0.42, 0.60), vec3(0.42, 0.66, 0.80), veins * 0.55);
          // le ciel s'y reflète, de plus en plus quand le regard rase la glace
          vec3 sky = mix(vec3(0.5, 0.7, 0.86), uSky * vec3(0.5, 0.72, 0.95), smoothstep(0.0, 0.5, ray.y)); c = mix(c, sky, clamp(0.06 + rim * 0.6, 0.0, 0.5)) + glint * vec3(1.0, 0.94, 0.82);
          gl_FragColor = vec4(c, a * (0.62 + 0.2 * veins) * (1.0 - smoothstep(180.0, 260.0, vD)));
          #include <colorspace_fragment>
        }`,
    }));
    this.ice.renderOrder = 1; this.ice.frustumCulled = false; this.ice.visible = false; this.group.add(this.ice);
  }

  /** Piste suivie et ce qui l'attend ; `null` : temps clair. */
  set(run: Run | null, kind: Condition | null) {
    if (!run || !kind) { this.run = ''; if (this.kind === 'ice') this.power = 0; this.leave = true; return; }
    this.leave = false; if (this.run === run.name && this.kind === kind) return;
    if (this.kind !== kind) this.power = 0; this.run = run.name; this.kind = kind; this.clock = 5; this.gust = 0; this.warn = false; if (kind === 'ice') this.freeze(run); else this.patches = [];
    this.ice.visible = kind === 'ice';
  }
  private leave = true;
  /** Rend le beau temps d'un coup, au changement d'endroit. */
  clear() { this.set(null, null); this.power = 0; this.kind = null; this.ice.visible = false; this.patches = []; this.gust = 0; this.warn = false; this.light(); }

  /** Plaques en travers de la piste, jamais sur toute la largeur : il reste toujours un passage. */
  private freeze(run: Run) {
    const { pts, half, name } = run, pos: number[] = [], uv: number[] = [], idx: number[] = []; let seed = 0; for (const c of name) seed = (seed * 31 + c.charCodeAt(0)) >>> 0;
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }; this.patches = []; let s = 0, next = 70;
    for (let i = 2; i < pts.length - 3; i++) {
      s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (s < next) continue; next = s + 55 + rand() * 55;
      const [ax, az] = pts[i - 2], [bx, bz] = pts[i + 2], d = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / d, dz = (bz - az) / d, wide = half * (0.36 + rand() * 0.2), long = 8 + rand() * 6, off = (half - wide) * (rand() * 2 - 1) * 0.9;
      const x = pts[i][0] + dz * off, z = pts[i][1] - dx * off, base = pos.length / 3; this.patches.push({ x, z, dx, dz, long, wide });
      for (let r = 0; r <= 8; r++) for (let c = 0; c <= 6; c++) {
        const u = c / 3 - 1, v = r / 4 - 1, X = x + dz * u * wide + dx * v * long, Z = z - dx * u * wide + dz * v * long;
        pos.push(X, this.ground(X, Z) + 0.04, Z); uv.push(u, v); if (r && c) { const k = base + r * 7 + c; idx.push(k - 8, k - 1, k - 7, k - 7, k - 1, k); }
      }
    }
    this.ice.geometry.dispose(); const g = this.ice.geometry = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  }

  /** Glace sous les skis, 0..1. */
  slick(x: number, z: number) {
    const within = (p: Patch) => { const ox = x - p.x, oz = z - p.z, u = (ox * p.dz - oz * p.dx) / p.wide, v = (ox * p.dx + oz * p.dz) / p.long; return 1 - smoothstep(Math.hypot(u, v), 0.75, 1); };
    if (this.last) { const k = within(this.last); if (k > 0) return k; }
    for (const p of this.patches) if (Math.abs(p.x - x) < 20 && Math.abs(p.z - z) < 20) { const k = within(p); if (k > 0) { this.last = p; return k; } }
    return 0;
  }

  update(dt: number, sk: Skier, eye: THREE.Vector3, strong: number) {
    if (!this.kind) return;
    this.power = clamp(this.power + (this.leave ? -dt / 2.5 : dt / 3), 0, 1); if (this.leave && !this.power) { this.clear(); return; }
    if (this.kind === 'mist') this.light(); else if (this.kind === 'gale') this.blow(dt, sk, eye, strong);
  }

  private light() {
    const k = this.kind === 'mist' ? this.power : 0; this.air.white = k * k * (3 - 2 * k);
  }

  /** Annonce, puis pousse les skis de côté : il faut contrer, ou se ramasser pour offrir moins de prise. */
  private blow(dt: number, sk: Skier, eye: THREE.Vector3, strong: number) {
    this.clock -= dt; const rider = !this.leave && sk.fallen <= 0;
    if (this.clock < -BLOW || !rider) { this.clock = 4.5 + Math.random() * 4.5; this.warn = false; }
    else if (this.clock < WARN && this.clock > 0 && !this.warn && sk.speed > 6) { this.warn = true; this.side = Math.random() < 0.5 ? -1 : 1; }
    // à l'arrêt, le vent attend
    else if (this.clock < WARN && !this.warn) this.clock = WARN;
    const on = rider && this.warn && this.clock <= 0; this.gust = damp(this.gust, on ? Math.sin(Math.PI * clamp(-this.clock / BLOW, 0, 1)) ** 0.5 : 0, 7, dt);
    if (this.gust < 0.02 && !this.warn) return;
    const h = sk.speed > 1 ? Math.atan2(sk.vel.x, sk.vel.z) : sk.heading, px = Math.cos(h) * this.side, pz = -Math.sin(h) * this.side, push = this.gust * strong * this.power;
    if (sk.airborne) { sk.vel.x += px * 3.2 * push * dt; sk.vel.z += pz * 3.2 * push * dt; }
    else if (sk.speed > 4) {
      const a = 0.34 * push * (1 - 0.45 * sk.tuckAmt) * this.side * dt, c = Math.cos(a), s = Math.sin(a), { x, z } = sk.vel; sk.heading += a; sk.vel.x = x * c + z * s; sk.vel.z = z * c - x * s;
    }
    const n = (this.warn ? 1 : 0) + Math.round(this.gust * 4); this.drift.set(px * (7 + 9 * this.gust), 0.3, pz * (7 + 9 * this.gust));
    for (let i = 0; i < n; i++) {
      const f = 4 + Math.random() * 26, l = (Math.random() * 2 - 1.5) * 12; this.at.set(eye.x + Math.sin(h) * f + px * l, 0, eye.z + Math.cos(h) * f + pz * l); this.at.y = this.ground(this.at.x, this.at.z) + 0.1 + Math.random() ** 2 * 2; this.fx.blown(this.at, this.drift);
    }
  }
}
