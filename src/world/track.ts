import * as THREE from 'three';
import { LINE, type Course } from './courses';

const ACCENT = 0xff5a1f, WIDE = 3.2, EVERY = 48;

/** Trajet d'une course sur la neige : chevrons au sol, fanions, panneaux de virage, arches de départ et d'arrivée. */
export class Track {
  readonly group = new THREE.Group();
  private uniforms = { uTime: { value: 0 }, uAt: { value: 0 } };
  private owned: (THREE.BufferGeometry | THREE.Material | THREE.Texture)[] = [];

  constructor(private ground: (x: number, z: number) => number) { this.group.visible = false; }

  /** `at` : avancement du joueur (m). */
  update(dt: number, at: number) { this.uniforms.uTime.value += dt; this.uniforms.uAt.value = at; }

  hide() { this.group.visible = false; this.group.clear(); for (const o of this.owned) o.dispose(); this.owned = []; }

  /** `gate` : portique au départ ; sans lui, seule la ligne est tracée. */
  show(c: Course, gate = true) {
    this.hide();
    this.chevrons(c); this.flags(c); this.bends(c);
    this.arch(c, LINE, 'DÉPART', false, gate); this.arch(c, c.finish, 'ARRIVÉE', true);
    this.group.visible = true;
  }

  private own<T extends THREE.BufferGeometry | THREE.Material | THREE.Texture>(o: T) { this.owned.push(o); return o; }

  /** Bande posée sur la neige entre deux distances du tracé. */
  private strip(c: Course, from: number, to: number, step: number, half: number, across: number) {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [], rows = Math.max(1, Math.ceil((to - from) / step));
    for (let i = 0; i <= rows; i++) {
      const s = from + (to - from) * i / rows, p = c.at(s);
      for (let j = 0; j <= across; j++) {
        const l = (j / across * 2 - 1) * half, x = p.x + p.dz * l, z = p.z - p.dx * l;
        pos.push(x, this.ground(x, z) + 0.05, z); uv.push(j / across, s);
        if (i && j) { const k = i * (across + 1) + j; idx.push(k - across - 2, k - across - 1, k - 1, k - 1, k - across - 1, k); }
      }
    }
    const geo = this.own(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
    return geo;
  }

  /** Matière au ras du sol, légèrement tirée vers la caméra : le relief lointain, simplifié, ne la cache pas. */
  private decal(color: string) {
    return this.own(new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...this.uniforms, uColor: { value: new THREE.Color(ACCENT) } },
      vertexShader: `varying vec2 vUv; varying float vD;
        void main() { vUv = uv; vec4 p = modelViewMatrix * vec4(position, 1.0); vD = -p.z; p.xyz *= 1.0 - 0.022 * smoothstep(8.0, 120.0, vD); gl_Position = projectionMatrix * p; }`,
      fragmentShader: `uniform float uTime, uAt; uniform vec3 uColor; varying vec2 vUv; varying float vD; void main() { ${color} }`,
    }));
  }

  private chevrons(c: Course) {
    const mesh = new THREE.Mesh(this.strip(c, LINE + 6, c.finish - 4, 2, WIDE / 2, 4), this.decal(`
      float side = abs(vUv.x - 0.5) * 2.0, wave = (vUv.y + side * 1.5 - uTime * 4.0) / 8.0, k = fract(wave), w = fwidth(wave);
      float a = smoothstep(0.0, w, k) * (1.0 - smoothstep(0.17, 0.17 + w, k));
      a = mix(a, 0.2, smoothstep(0.35, 0.9, w)) * (1.0 - smoothstep(0.92, 1.0, side));
      float ahead = vUv.y - uAt;
      a *= smoothstep(1.0, 9.0, ahead) * (1.0 - smoothstep(170.0, 260.0, ahead));
      if (a < 0.01) discard;
      gl_FragColor = vec4(uColor, a * 0.88);
      #include <colorspace_fragment>`));
    mesh.renderOrder = 1; mesh.frustumCulled = false;
    this.group.add(mesh);
  }

  /** Fanions des deux côtés, aux limites de la piste. */
  private flags(c: Course) {
    const n = Math.floor((c.finish - LINE - 20) / EVERY), at = new THREE.Matrix4();
    const pole = new THREE.InstancedMesh(this.own(new THREE.CylinderGeometry(0.035, 0.04, 2.9, 6).translate(0, 1.2, 0)), this.own(new THREE.MeshStandardMaterial({ color: 0xf4f7fa, roughness: 0.6 })), n * 2);
    const cloth = new THREE.InstancedMesh(this.own(new THREE.BoxGeometry(0.72, 1.15, 0.03).translate(0.39, 2, 0)), this.own(new THREE.MeshStandardMaterial({ color: ACCENT, roughness: 0.8, emissive: ACCENT, emissiveIntensity: 0.25 })), n * 2);
    for (let i = 0; i < n * 2; i++) {
      const side = i % 2 ? 1 : -1, p = c.at(LINE + 20 + Math.floor(i / 2) * EVERY), x = p.x + p.dz * side * c.half, z = p.z - p.dx * side * c.half;
      at.makeRotationY(Math.atan2(p.dx, p.dz) + (side > 0 ? 0 : Math.PI)).setPosition(x, this.ground(x, z), z);
      pole.setMatrixAt(i, at); cloth.setMatrixAt(i, at);
    }
    pole.castShadow = cloth.castShadow = true;
    this.group.add(pole, cloth);
  }

  /** Panneaux fléchés à l'extérieur des virages marqués. */
  private bends(c: Course) {
    const boards = [-1, 1].map(turn => this.own(new THREE.MeshBasicMaterial({ map: this.own(this.sign(256, 128, g => {
      g.fillStyle = '#0c1520'; g.fillRect(0, 0, 256, 128); g.strokeStyle = '#ff5a1f'; g.lineWidth = 20; g.lineJoin = 'miter';
      for (const x of [64, 128, 192]) { g.beginPath(); g.moveTo(x - turn * 20, 24); g.lineTo(x + turn * 20, 64); g.lineTo(x - turn * 20, 104); g.stroke(); }
    })), toneMapped: false })));
    const plate = this.own(new THREE.PlaneGeometry(2.6, 1.3)), leg = this.own(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6)), wood = this.own(new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.8 }));
    for (let s = LINE + 60; s < c.finish - 40; s += 12) {
      const a = c.at(s - 22), b = c.at(s + 22), turn = Math.atan2(a.dx * b.dz - a.dz * b.dx, a.dx * b.dx + a.dz * b.dz);
      if (Math.abs(turn) < 0.55) continue;
      // positif : le cap va vers la droite du skieur
      const right = turn > 0 ? 1 : -1, p = c.at(s + 8), x = p.x + p.dz * right * (c.half + 1.6), z = p.z - p.dx * right * (c.half + 1.6), y = this.ground(x, z);
      const board = new THREE.Mesh(plate, boards[right > 0 ? 1 : 0]);
      board.position.set(x, y + 1.9, z); board.rotation.y = Math.atan2(-a.dx, -a.dz); board.updateMatrix();
      this.group.add(board);
      for (const l of [-1, 1]) { const post = new THREE.Mesh(leg, wood); post.position.set(l * 1.1, -0.9, -0.06); board.add(post); }
      s += 60;
    }
  }

  private sign(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; draw(cv.getContext('2d')!);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    return tex;
  }

  private arch(c: Course, s: number, text: string, checkered: boolean, raised = true) {
    const p = c.at(s), half = Math.min(c.half - 1, 11), yaw = Math.atan2(p.dx, p.dz), arch = new THREE.Group();
    const ends = [-1, 1].map(l => { const x = p.x + p.dz * l * half, z = p.z - p.dx * l * half; return this.ground(x, z); });
    const mid = this.ground(p.x, p.z), top = Math.max(mid, ...ends) + 5;
    const skin = this.own(new THREE.MeshStandardMaterial({ color: checkered ? 0x0c1520 : ACCENT, roughness: 0.55 }));
    ends.forEach((y, i) => {
      const h = top - y + 1, post = new THREE.Mesh(this.own(new THREE.CapsuleGeometry(0.42, h - 0.84, 6, 14)), skin);
      post.position.set((i ? 1 : -1) * half, y - 0.6 + h / 2 - mid, 0); post.castShadow = true; arch.add(post);
    });
    const ratio = 1024 / 96, tall = half * 2 / ratio;
    const face = this.own(new THREE.MeshBasicMaterial({ toneMapped: false, map: this.own(this.sign(1024, 96, g => {
      g.fillStyle = checkered ? '#0c1520' : '#ff5a1f'; g.fillRect(0, 0, 1024, 96);
      if (checkered) for (let x = 0; x < 1024; x += 24) for (let y = 0; y < 96; y += 24) if (Math.abs(x - 500) > 240 && (x + y) / 24 % 2 === 0) { g.fillStyle = '#fff'; g.fillRect(x, y, 24, 24); }
      g.fillStyle = checkered ? '#fff' : '#160a04'; g.font = '800 88px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 512, 54);
    })) }));
    const plain = skin, banner = new THREE.Mesh(this.own(new THREE.BoxGeometry(half * 2, tall, 0.5)), [plain, plain, plain, plain, face, face]);
    banner.position.y = top - mid - tall / 2; banner.castShadow = true; arch.add(banner);
    arch.position.set(p.x, mid, p.z); arch.rotation.y = yaw;
    if (raised) this.group.add(arch);
    const deep = checkered ? 2.4 : 0.5, line = new THREE.Mesh(this.strip(c, s - deep / 2, s + deep / 2, 0.6, half, 24), this.decal(checkered
      ? `float k = mod(floor(vUv.x * ${Math.round(half * 2 / 0.6)}.0) + floor((vUv.y - ${(s - deep / 2).toFixed(3)}) / 0.6), 2.0); gl_FragColor = vec4(vec3(mix(0.02, 0.95, k)), 0.95);`
      : 'gl_FragColor = vec4(uColor, 0.9);\n#include <colorspace_fragment>'));
    line.renderOrder = 1; this.group.add(line);
  }
}
