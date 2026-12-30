import * as THREE from 'three';
import { TOUCH } from '../ui/touch';
import { resend } from '../world/tiles';
import type { HeightField } from '../world/data';
import type { Skier } from './skier';
import type { SnowTracks } from './tracks';

const N = 4200;
const TRACK = 700;
const AIR = 700, AIR_BOX = 36;
const DUST = TOUCH ? 350 : 900, DUST_BOX = 18;

function sprite() {
  // bouffée déchirée : amas de petites taches, plus dense au centre
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 90; i++) {
    const a = i * 2.39996, d = 46 * Math.sqrt(i / 90), x = 64 + Math.cos(a) * d + 5 * Math.sin(i * 7.1), y = 64 + Math.sin(a) * d + 5 * Math.cos(i * 3.7), r = 6 + 13 * (0.5 + 0.5 * Math.sin(i * 12.9));
    const gr = g.createRadialGradient(x, y, 0, x, y, r), k = 0.32 * (1 - d / 62);
    gr.addColorStop(0, `rgba(255,255,255,${k})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  }
  return new THREE.CanvasTexture(c);
}

/** Gerbes de neige sous les skis et traces laissées dans la neige. */
/** Matériau non éclairé : compenser l'exposition. */
const PLAIN = new THREE.Color(1.24, 1.27, 1.33);

export class Effects {
  private pos = new Float32Array(N * 3);
  private vel = new Float32Array(N * 3);
  private life = new Float32Array(N);
  private grain = new Float32Array(N).fill(1);        // taille de chaque flocon
  private geo = new THREE.BufferGeometry();
  private next = 0;
  private trackGeo = new THREE.BufferGeometry();
  private samples: { l: THREE.Vector3; r: THREE.Vector3; side: THREE.Vector3; a: number; width: number; start: boolean }[] = [];
  private spray = 0;
  private landing = false;
  private fan = 0;
  /** Hauteur des skis dans la couche de neige (m). */
  layer = 0;
  private lastSample = new THREE.Vector3(1e9, 0, 0);
  private printed = new THREE.Vector3(1e9, 0, 0); private printedHeading = 0;
  private tmp = new THREE.Vector3(); private side = new THREE.Vector3();
  // cristaux de neige en suspension autour de la caméra, étirés par la vitesse
  private airP = new Float32Array(AIR * 3);
  private airGeo = new THREE.BufferGeometry();
  private airMat: THREE.LineBasicMaterial;

  private snowMat: THREE.PointsMaterial;
  /** Grains à la bonne taille quand la scène est calculée moins fine que l'écran. */
  fine(ratio: number) { this.snowMat.size = 0.3 * ratio; }
  /** Clarté du moment : la neige soulevée ne brille pas la nuit. */
  shine(k: number) { this.snowMat.color.setRGB(PLAIN.r * k, PLAIN.g * k, PLAIN.b * k); if (this.dye === 'neige-or') this.snowMat.color.setRGB(1.6 * k, k, 0.16 * k); this.airMat.color.setScalar(1.5 * k); }
  /** Couleur de la neige soulevée : récompense choisie, vide pour de la neige. */
  dye = ''; private arc = { value: 0 };

  constructor(scene: THREE.Scene, private hf: HeightField, private tracks: SnowTracks) {
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.life, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('grain', new THREE.BufferAttribute(this.grain, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.PointsMaterial({ size: 0.3, map: sprite(), transparent: true, depthWrite: false, sizeAttenuation: true });
    mat.color.copy(PLAIN); this.snowMat = mat;
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute float alpha, grain; varying float vA, vG, vR, vBack; uniform vec3 uSun; uniform float uLit;\nvoid main() { vBack = pow(max(dot(normalize(position - cameraPosition), uSun), 0.0), 5.0) * uLit; vA = alpha; vG = grain; vR = float(gl_VertexID) * 2.4;')
        .replace('gl_PointSize = size;', 'gl_PointSize = size * grain * (0.6 + (1.0 - vA) * 1.6);');
      sh.uniforms.uArc = this.arc; sh.uniforms.uSun = this.toSun; sh.uniforms.uLit = this.lit;
      // arc-en-ciel : la teinte avance d'un flocon au suivant
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'uniform float uArc; varying float vA, vG, vR, vBack;\nvoid main() {')
        .replace('#include <color_fragment>', '#include <color_fragment>\nif (uArc > 0.5) diffuseColor.rgb *= mix(vec3(0.12), vec3(1.25), clamp(abs(fract(vR * 0.0028 + vec3(0.0, 0.667, 0.333)) * 6.0 - 3.0) - 1.0, 0.0, 1.0));')
        // chaque bouffée tourne différemment ; les grains fins sont nets, les nuages translucides
        .replace('#include <map_particle_fragment>', `vec2 pc = gl_PointCoord - 0.5; float cr = cos(vR), sr = sin(vR);
          float puffA = texture2D(map, vec2(pc.x * cr - pc.y * sr, pc.x * sr + pc.y * cr) + 0.5).a;
          diffuseColor.a *= vG < 0.5 ? smoothstep(0.5, 0.1, length(pc)) * 0.9 : puffA * mix(0.95, 0.62, smoothstep(0.8, 3.2, vG));`)
        // mottes et creux du nuage dans l'ombre : sans cela, blanc sur blanc, la gerbe disparaît
        .replace('#include <opaque_fragment>', `float shade = fract(vR * 0.2575); vec2 lit = gl_PointCoord - 0.5;
          outgoingLight *= mix(vec3(0.4, 0.51, 0.72), vec3(1.0), clamp(shade * 1.1 - lit.y * 1.1 + vBack, 0.0, 1.0));
          // face au soleil, la poudre s'allume de l'intérieur
          outgoingLight += vec3(1.0, 0.86, 0.64) * vBack * 0.9;
          #include <opaque_fragment>`)
        .replace('#include <premultiplied_alpha_fragment>', 'gl_FragColor.a *= clamp(vA * 1.6, 0.0, 1.0);\n#include <premultiplied_alpha_fragment>');
    };
    const pts = new THREE.Points(this.geo, mat); pts.frustumCulled = false;
    scene.add(pts);

    const tp = new Float32Array(TRACK * 2 * 2 * 3), ta = new Float32Array(TRACK * 2 * 2);
    this.trackGeo.setAttribute('position', new THREE.BufferAttribute(tp, 3).setUsage(THREE.DynamicDrawUsage));
    this.trackGeo.setAttribute('alpha', new THREE.BufferAttribute(ta, 1).setUsage(THREE.DynamicDrawUsage));
    this.trackGeo.setIndex(new THREE.BufferAttribute(new Uint16Array((TRACK - 1) * 12), 1).setUsage(THREE.DynamicDrawUsage));
    this.trackGeo.setDrawRange(0, 0);
    const tm = new THREE.MeshBasicMaterial({ color: 0x7796bc, side: THREE.DoubleSide, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    tm.onBeforeCompile = (sh) => {
      // près du joueur, la neige est vraiment creusée (SnowTracks) : le ruban ne sert qu'au loin
      sh.uniforms.uTrackC = { value: tracks.center };
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'uniform vec2 uTrackC; attribute float alpha; varying float vA, vEdge;\nvoid main() { vec2 away = abs(position.xz - uTrackC); vA = alpha * smoothstep(38.0, 46.0, max(away.x, away.y)); vEdge = float(gl_VertexID % 2);');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vA, vEdge;\nvoid main() {')
        .replace('#include <opaque_fragment>', `
          float rim = abs(vEdge * 2.0 - 1.0);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.4), smoothstep(0.48, 0.8, rim));
          diffuseColor.a = vA * 0.48 * (1.0 - smoothstep(0.8, 1.0, rim));
          #include <opaque_fragment>`);
    };
    const tr = new THREE.Mesh(this.trackGeo, tm); tr.frustumCulled = false; tr.renderOrder = 1;
    scene.add(tr);

    for (let i = 0; i < AIR * 3; i++) this.airP[i] = (Math.random() - 0.5) * AIR_BOX;
    this.airGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(AIR * 6), 3).setUsage(THREE.DynamicDrawUsage));
    this.airMat = new THREE.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false });
    this.airMat.color.setScalar(1.5);
    const air = new THREE.LineSegments(this.airGeo, this.airMat); air.frustumCulled = false; air.renderOrder = 2;
    scene.add(air);

    // poussière de diamant : cristaux qui scintillent dans l'air froid, surtout vers le soleil ; tout se passe sur la carte graphique
    const g = new THREE.BufferGeometry(), seeds = new Float32Array(DUST * 3).map(() => Math.random() * DUST_BOX); g.setAttribute('position', new THREE.BufferAttribute(seeds, 3));
    this.dust = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uEye: { value: new THREE.Vector3() }, uT: { value: 0 }, uK: { value: 0 }, uSun: this.toSun, uTall: { value: 720 } },
      vertexShader: `uniform vec3 uEye, uSun; uniform float uT, uK, uTall; varying float vA;
        void main() {
          float id = float(gl_VertexID); vec3 p = position + vec3(0.35 * uT + 0.5 * sin(uT * 0.4 + id), -0.22 * uT, 0.18 * uT + 0.4 * sin(uT * 0.33 + id * 1.7));
          vec3 off = mod(p - uEye, ${DUST_BOX.toFixed(1)}) - ${(DUST_BOX / 2).toFixed(1)}; vec4 view = viewMatrix * vec4(uEye + off, 1.0); float d = length(off);
          // chaque cristal tourne sur lui-même et n'accroche la lumière qu'un instant
          float turn = sin(uT * (1.3 + fract(id * 0.618) * 3.4) + id * 2.4), flash = pow(max(turn, 0.0), 14.0), toward = 0.5 + 0.5 * dot(off / max(d, 0.01), uSun);
          vA = uK * flash * (0.12 + 0.88 * toward * toward * toward) * smoothstep(0.5, 1.6, d) * (1.0 - smoothstep(${(DUST_BOX * 0.34).toFixed(1)}, ${(DUST_BOX / 2).toFixed(1)}, d));
          gl_Position = projectionMatrix * view; gl_PointSize = vA < 0.02 ? 0.0 : clamp(uTall * 0.02 / d, 1.6, 7.0) * (uTall / 900.0 + 0.4);
        }`,
      fragmentShader: `varying float vA; void main() { vec2 p = gl_PointCoord - 0.5; float r = length(p), ray = max(0.0, 1.0 - 26.0 * abs(p.x * p.y) - 1.9 * r); gl_FragColor = vec4(vec3(1.0, 0.97, 0.9) * vA * (smoothstep(0.5, 0.0, r) * 0.6 + ray * 0.6), 1.0); }`,
    })); this.dust.frustumCulled = false; this.dust.renderOrder = 34; this.dust.visible = false; scene.add(this.dust);
  }

  private dust: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>; private toSun = { value: new THREE.Vector3(0, 1, 0) }; private lit = { value: 1 };
  /** Lumière du soleil sur la neige en l'air. */
  sparkle(camera: THREE.Camera, sun: THREE.Vector3, mood: { clear: number; gold: number; thick: number }, inside: boolean, tall: number) {
    this.toSun.value.copy(sun); this.lit.value = mood.clear; const u = this.dust.material.uniforms, k = inside ? 0 : mood.clear * (0.55 + 0.45 * mood.gold); this.dust.visible = k > 0.03; if (!this.dust.visible) return;
    u.uEye.value.copy(camera.position); u.uT.value = performance.now() / 1000 % 3600; u.uK.value = k; u.uTall.value = tall;
  }

  private flying = true;
  private emit(p: THREE.Vector3, v: THREE.Vector3, grain = 1, life = 0.6 + Math.random() * 0.6) {
    const i = this.next; this.next = (this.next + 1) % N;
    this.pos[i * 3] = p.x; this.pos[i * 3 + 1] = p.y; this.pos[i * 3 + 2] = p.z;
    this.vel[i * 3] = v.x; this.vel[i * 3 + 1] = v.y; this.vel[i * 3 + 2] = v.z;
    this.life[i] = life; this.grain[i] = grain;
  }

  /** Choc d'un corps dans la neige : mottes projetées et nuage qui retombe. */
  blast(p: THREE.Vector3, flow: THREE.Vector3, force: number, count = Math.round(30 + 190 * force)) {
    const at = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28, cloud = Math.random() < 0.42, out = (0.6 + Math.random() * 3.6) * (0.4 + force);
      at.set(p.x + Math.cos(a) * 0.3 * Math.random(), 0, p.z + Math.sin(a) * 0.3 * Math.random()); at.y = this.hf.height(at.x, at.z) + 0.06;
      v.copy(flow).multiplyScalar(cloud ? 0.3 + Math.random() * 0.25 : 0.35 + Math.random() * 0.75); v.y = Math.max(0, v.y) * 0.3;
      v.x += Math.cos(a) * out; v.z += Math.sin(a) * out; v.y += (cloud ? 0.8 : 1.4) + Math.random() * (1.4 + 4.6 * force);
      this.emit(at, v, cloud ? 2.4 + Math.random() * 2.6 * force : 0.08 + Math.random() * 0.4, cloud ? 0.9 + Math.random() * 0.9 : 0.8 + Math.random() * 0.6);
    }
  }

  /** Neige arrachée par le vent. */
  blown(p: THREE.Vector3, v: THREE.Vector3) { this.emit(p, v, 0.5 + Math.random() * 1.6, 0.5 + Math.random() * 0.5); }
  /** Petite bouffée de neige au ras du sol. */
  puff(p: THREE.Vector3, count: number) {
    const at = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const a = Math.random() * 6.28, along = Math.random();
      at.set(p.x + Math.cos(a) * 0.25 * along, p.y + 0.04, p.z + Math.sin(a) * 0.25 * along);
      this.emit(at, v.set(Math.cos(a) * (0.4 + Math.random()), 0.5 + Math.random() * 0.9, Math.sin(a) * (0.4 + Math.random())));
    }
  }

  update(dt: number, sk: Skier, active: boolean) {
    this.arc.value = this.dye === 'neige-arc' ? 1 : 0; if (this.dye === 'neige-or') this.snowMat.color.setRGB(1.6, 1.0, 0.16); else this.snowMat.color.copy(PLAIN);
    // gerbes
    const burst = active && sk.landed > 0 && !this.landing;
    this.landing = sk.landed > 0;
    if (burst || (active && !sk.airborne && sk.fallen <= 0 && sk.speed > (sk.skid > 0.2 ? 1 : 2.4))) {
      const f = sk.forward(this.tmp);
      const side = this.side.set(f.z, 0, -f.x);   // droite
      this.spray += (sk.speed * (5 + sk.powder * 22) + sk.skid * 160 + sk.carveLoad * 300) * dt;
      const rate = Math.floor(this.spray);
      this.spray -= rate;
      const count = rate + (burst ? Math.round(45 + 110 * sk.impact) : 0);
      for (let k = 0; k < count; k++) {
        const outward = Math.random() < 0.5 - sk.edge * 0.42 - THREE.MathUtils.clamp(sk.slip / 3, -1, 1) * sk.skid * 0.45 ? 1 : -1;
        const base = new THREE.Vector3().copy(sk.pos).addScaledVector(f, burst ? Math.random() * 1.6 - 0.8 : -0.7 + Math.random() * 0.4).addScaledVector(side, outward * 0.12);
        base.y = this.hf.height(base.x, base.z) + this.layer + 0.05;
        const v = new THREE.Vector3().copy(sk.vel).multiplyScalar(0.35 + Math.random() * 0.3)
          .addScaledVector(side, outward * (1 + sk.skid * 4 + sk.powder * 2 + (burst ? 5 : 0)) * Math.random())
          .add(new THREE.Vector3((Math.random() - 0.5) * 1.2, 0.8 + Math.random() * (1.5 + sk.powder * 2.5), (Math.random() - 0.5) * 1.2));
        if (burst) v.y += sk.impact * 3;
        // surtout des grains projetés, et un voile de poudre qui traîne derrière
        const veil = Math.random() < 0.34;
        if (veil) v.multiplyScalar(0.7); else v.y *= 1.25;
        this.emit(base, v, veil ? 1.1 + Math.random() * (1.2 + sk.skid * 2.2 + sk.powder * 1.4) : 0.06 + 0.13 * Math.random() ** 2, veil ? 0.5 + Math.random() * 0.7 : 0.35 + Math.random() * 0.55);
      }
    }
    if (active && !sk.airborne && sk.fallen <= 0) this.skid(dt, sk);
    let alive = false;
    for (let i = 0; i < N; i++) {
      if (this.life[i] <= 0) continue;
      alive = true; this.life[i] -= dt;
      this.vel[i * 3 + 1] -= 6 * dt;
      const drag = 1 - 2.2 * dt;
      this.vel[i * 3] *= drag; this.vel[i * 3 + 1] *= drag; this.vel[i * 3 + 2] *= drag;
      this.pos[i * 3] += this.vel[i * 3] * dt; this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt; this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      if (this.life[i] <= 0) this.pos[i * 3 + 1] = -1e4;
    }
    // rien en l'air, ni à l'image d'avant : rien à renvoyer
    if (alive || this.flying) for (const name of ['position', 'alpha', 'grain']) this.geo.attributes[name].needsUpdate = true;
    this.flying = alive;

    this.print(sk, active, burst);

    // traces
    const separation = sk.pos.distanceTo(this.lastSample);
    if (active && !sk.airborne && sk.fallen <= 0 && separation > (TOUCH ? 0.9 : 0.3)) {
      this.lastSample.copy(sk.pos);
      const f = sk.forward(this.tmp).clone();
      const side = new THREE.Vector3(f.z, 0, -f.x);
      const { prints, wide } = sk.rig, gap = prints.length > 1 ? prints[1] : wide * 0.6;
      const l = sk.pos.clone().addScaledVector(side, -gap), r = sk.pos.clone().addScaledVector(side, gap);
      l.y = this.hf.height(l.x, l.z) + 0.02; r.y = this.hf.height(r.x, r.z) + 0.02;
      this.samples.push({ l, r, side, a: 0.57 + sk.powder * 0.35 + sk.carveLoad * 0.22, width: 0.07 + wide * 0.5 + sk.powder * 0.045 + sk.skid * 0.1, start: separation > 3 });
      if (this.samples.length > TRACK) this.samples.shift();
      this.rebuildTracks();
    } else if (!active || sk.airborne || sk.fallen > 0) {
      this.lastSample.set(1e9, 0, 0);
    }
  }

  /** Dérapage : les carres raclent sur toute la longueur des skis et jettent la neige du côté où l'on glisse. */
  private skid(dt: number, sk: Skier) {
    const pace = Math.min(18, sk.speed), force = sk.skid * THREE.MathUtils.smoothstep(sk.speed, 1.2, 7);
    if (force < 0.06) { this.fan = 0; return; }
    this.fan += force * pace * (120 + 50 * sk.powder) * dt;
    const count = Math.floor(this.fan); this.fan -= count;
    const f = sk.forward(this.tmp), left = sk.slip > 0 ? 1 : -1, sx = -f.z * -left, sz = f.x * -left;
    const at = new THREE.Vector3(), v = new THREE.Vector3();
    for (let i = 0; i < count; i++) {
      const along = (Math.random() - 0.5) * 1.75, kind = Math.random(), veil = kind < 0.3, clod = kind > 0.86, wide = 0.12 + Math.random() * 0.14;
      at.set(sk.pos.x + f.x * along + sx * wide, 0, sk.pos.z + f.z * along + sz * wide);
      at.y = this.hf.height(at.x, at.z) + this.layer + 0.04;
      v.copy(sk.vel).multiplyScalar(veil ? 0.35 + Math.random() * 0.4 : 0.75 + Math.random() * 0.55);
      const out = (0.8 + Math.random() * 3.6) * force;
      v.x += sx * out + (Math.random() - 0.5) * 0.9; v.z += sz * out + (Math.random() - 0.5) * 0.9;
      v.y += (veil ? 0.5 : 0.9) + Math.random() ** 1.3 * (1.2 + pace * 0.44) * force;
      this.emit(at, v, veil ? 1.4 + Math.random() * (1.4 + 2 * force) : clod ? 0.3 + Math.random() * 0.18 : 0.12 + Math.random() * 0.18, veil ? 0.6 + Math.random() * 0.8 : 0.4 + Math.random() * 0.6);
    }
  }

  /** Empreintes des skis (ou du corps après une chute) dans la couche de neige. */
  private print(sk: Skier, active: boolean, burst: boolean) {
    if (!active || sk.airborne) { this.printed.x = 1e9; return; }
    const dx = sk.pos.x - this.printed.x, dz = sk.pos.z - this.printed.z, moved = Math.hypot(dx, dz);
    if (moved < 0.2 && Math.abs(sk.heading - this.printedHeading) < 0.06 && !burst) return;
    const f = sk.forward(this.tmp), rx = f.z, rz = -f.x;
    if (sk.fallen > 0) { if (sk.clearance < 0.5) this.tracks.stamp(sk.pos.x, sk.pos.z, f.x, f.z, 0.75, 0.34, 0.75, 0.9); }
    else {
      // en dérapage, les skis balaient la neige de côté entre deux empreintes
      const sweep = moved < 3 ? dx * rx + dz * rz : 0;
      const width = 0.045 + sk.rig.wide + sk.powder * 0.035 + Math.abs(sweep) / 2 + (burst ? 0.08 + sk.impact * 0.12 : 0);
      const berm = Math.min(1, 0.45 + sk.skid * 0.6 + sk.carveLoad * 0.4);
      for (const side of sk.rig.prints)
        this.tracks.stamp(sk.pos.x + rx * (side - sweep / 2) + f.x * 0.12, sk.pos.z + rz * (side - sweep / 2) + f.z * 0.12, f.x, f.z, 1, width, sk.press, berm);
    }
    this.printed.copy(sk.pos); this.printedHeading = sk.heading;
  }

  /** Cristaux en l'air : fixes dans le monde, ils défilent et s'étirent avec la vitesse. */
  updateAir(dt: number, cam: THREE.Vector3, vel: THREE.Vector3, intensity: number) {
    const speed = vel.length();
    const show = THREE.MathUtils.smoothstep(speed, 6, 22) * intensity;
    this.airMat.opacity = 0.5 * show;
    if (show <= 0.001) return;
    const out = this.airGeo.attributes.position.array as Float32Array;
    const h = AIR_BOX / 2, stretch = 0.045 * Math.min(1.5, intensity);
    for (let i = 0; i < AIR; i++) {
      const k = i * 3;
      // légère chute et dérive du vent
      this.airP[k] += 0.4 * dt; this.airP[k + 1] -= 0.25 * dt;
      for (let a = 0; a < 3; a++) {
        const c = a === 0 ? cam.x : a === 1 ? cam.y : cam.z;
        let x = this.airP[k + a] - c;
        x = ((x + h) % AIR_BOX + AIR_BOX) % AIR_BOX - h;
        this.airP[k + a] = c + x;
      }
      out[k * 2] = this.airP[k]; out[k * 2 + 1] = this.airP[k + 1]; out[k * 2 + 2] = this.airP[k + 2];
      out[k * 2 + 3] = this.airP[k] - vel.x * stretch; out[k * 2 + 4] = this.airP[k + 1] - vel.y * stretch; out[k * 2 + 5] = this.airP[k + 2] - vel.z * stretch;
    }
    this.airGeo.attributes.position.needsUpdate = true;
  }

  private rebuildTracks() {
    const p = this.trackGeo.attributes.position.array as Float32Array;
    const a = this.trackGeo.attributes.alpha.array as Float32Array;
    const n = this.samples.length;
    const indices = this.trackGeo.index!;
    let count = 0;
    for (let s = 0; s < 2; s++) for (let i = 0; i < n; i++) {
      const sm = this.samples[i], c = s ? sm.r : sm.l, w = sm.width;
      const k = (s * TRACK + i) * 2;
      p[k * 3] = c.x - sm.side.x * w; p[k * 3 + 1] = c.y; p[k * 3 + 2] = c.z - sm.side.z * w;
      p[k * 3 + 3] = c.x + sm.side.x * w; p[k * 3 + 4] = c.y; p[k * 3 + 5] = c.z + sm.side.z * w;
      if (i > 0 && !sm.start) {
        indices.array[count++] = k - 2;
        indices.array[count++] = k;
        indices.array[count++] = k - 1;
        indices.array[count++] = k - 1;
        indices.array[count++] = k;
        indices.array[count++] = k + 1;
      }
      const fade = Math.min(1, (TRACK - n + i) / 60) * sm.a;
      a[k] = fade; a[k + 1] = fade;
    }
    resend(indices, count);
    this.trackGeo.setDrawRange(0, count);
    this.trackGeo.attributes.position.needsUpdate = true;
    this.trackGeo.attributes.alpha.needsUpdate = true;
  }
}
