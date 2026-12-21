import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Loaded, Piste } from './data';

// difficulté OSM en France : novice = verte, easy = bleue, intermediate = rouge, advanced/expert = noire
export const DIFF_COLOR = ['#3fae49', '#1f6fd1', '#d8262b', '#151515', '#151515'];
export const DIFF_NAME = ['Verte', 'Bleue', 'Rouge', 'Noire', 'Noire'];
export const WIDTH = [38, 36, 32, 28, 22];
const halfW = (p: Piste) => (p.kind === 'connection' ? 14 : WIDTH[p.difficulty]) / 2;
const BORDER_W = 2.8;

interface Seg { ax: number; az: number; bx: number; bz: number; p: number; }

/** Balisage (jalons, panneaux) et recherche de la piste la plus proche. */
export class PisteNetwork {
  readonly group = new THREE.Group();
  private segs: Seg[] = [];
  private grid = new Map<number, number[]>();
  private areas: { piste: Piste; minX: number; maxX: number; minZ: number; maxZ: number }[] = [];
  readonly pistes: Piste[];
  readonly borders: THREE.Mesh;
  private borderMat: THREE.ShaderMaterial;

  constructor(L: Loaded) {
    this.pistes = L.world.pistes;
    const hf = L.near;
    const poles: { x: number; y: number; z: number; d: number }[] = [];
    const plates: { x: number; y: number; z: number; yaw: number; name: string }[] = [];
    const signs: { name: string; d: number; x: number; y: number; z: number; yaw: number }[] = [];
    const seenSign = new Set<string>();
    this.pistes.forEach((p, pi) => {
      if (p.area) {
        const xs = p.pts.map(point => point[0]), zs = p.pts.map(point => point[1]);
        this.areas.push({ piste: p, minX: Math.min(...xs), maxX: Math.max(...xs), minZ: Math.min(...zs), maxZ: Math.max(...zs) });
        return;
      }
      for (let i = 0; i < p.pts.length - 1; i++) {
        const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1];
        const id = this.segs.length;
        this.segs.push({ ax, az, bx, bz, p: pi });
        const minx = Math.min(ax, bx) - 40, maxx = Math.max(ax, bx) + 40, minz = Math.min(az, bz) - 40, maxz = Math.max(az, bz) + 40;
        for (let gx = Math.floor(minx / 50); gx <= Math.floor(maxx / 50); gx++) for (let gz = Math.floor(minz / 50); gz <= Math.floor(maxz / 50); gz++) {
          const k = ((gx + 500) << 16) | (gz + 500); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(id);
        }
      }
      if (p.kind !== 'downhill') return;
      // sens de descente : du point haut vers le point bas
      let pts = p.pts;
      if (hf.smooth(pts[0][0], pts[0][1]) < hf.smooth(pts[pts.length - 1][0], pts[pts.length - 1][1])) pts = pts.slice().reverse();
      const half = WIDTH[p.difficulty] / 2;
      let acc = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i], [bx, bz] = pts[i + 1];
        const len = Math.hypot(bx - ax, bz - az); if (len < 0.1) continue;
        const nx = -(bz - az) / len, nz = (bx - ax) / len;
        for (let s = (40 - acc % 40) % 40; s < len; s += 40) {
          const x = ax + (bx - ax) * s / len, z = az + (bz - az) * s / len;
          for (const side of [-1, 1]) { const px = x + nx * half * side, pz = z + nz * half * side; poles.push({ x: px, y: hf.height(px, pz), z: pz, d: p.difficulty }); }
          // plaque au nom de la piste tous les 200 m, sur le jalon de droite (vu en descendant)
          const along = acc + s;
          if (p.name && Math.round(along / 40) % 5 === 2) {
            const px = x - nx * half, pz = z - nz * half;
            plates.push({ x: px, y: hf.height(px, pz), z: pz, yaw: Math.atan2(ax - bx, az - bz), name: p.name });
          }
        }
        acc += len;
      }
      if (p.name && !seenSign.has(p.name)) {
        seenSign.add(p.name);
        const [ax, az] = pts[0], [bx, bz] = pts[1];
        const len = Math.hypot(bx - ax, bz - az) || 1;
        const x = ax + (-(bz - az) / len) * (half + 2), z = az + ((bx - ax) / len) * (half + 2);
        signs.push({ name: p.name, d: p.difficulty, x, y: hf.height(x, z), z, yaw: Math.atan2(ax - bx, az - bz) });
      }
    });

    // jalons : piquet bicolore, haut coloré selon la difficulté
    const poleGeo = new THREE.CylinderGeometry(0.035, 0.035, 2.2, 5).translate(0, 1.1, 0);
    const poleMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
    poleMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying float vH;\nvoid main() { vH = position.y;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying float vH;\nvoid main() {')
        .replace('#include <color_fragment>', '#include <color_fragment>\nif (vH < 1.45) diffuseColor.rgb = mod(floor(vH * 3.0), 2.0) < 1.0 ? vec3(0.95) : vec3(0.08);');
    };
    const im = new THREE.InstancedMesh(poleGeo, poleMat, poles.length);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    poles.forEach((p, i) => { m.makeTranslation(p.x, p.y - 0.2, p.z); im.setMatrixAt(i, m); im.setColorAt(i, c.set(DIFF_COLOR[p.d])); });
    im.castShadow = true;
    this.group.add(im);

    // plaques nominatives (atlas de noms)
    const names = [...new Set(plates.map(q => q.name))];
    if (names.length) {
      const CW = 512, CH = 128, cols = 4, rows = Math.ceil(names.length / cols);
      const cv = document.createElement('canvas'); cv.width = CW * cols; cv.height = THREE.MathUtils.ceilPowerOfTwo(CH * rows);
      const g = cv.getContext('2d')!;
      const diffOf = new Map<string, number>();
      for (const p of this.pistes) if (p.name && !diffOf.has(p.name)) diffOf.set(p.name, p.difficulty);
      names.forEach((n, i) => {
        const x = (i % cols) * CW, y = Math.floor(i / cols) * CH;
        g.fillStyle = '#ffffff'; g.fillRect(x, y, CW, CH);
        g.fillStyle = DIFF_COLOR[diffOf.get(n) ?? 1]; g.fillRect(x, y, 34, CH); g.fillRect(x + CW - 34, y, 34, CH);
        g.fillStyle = '#10151c'; g.font = '700 64px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText(n.toUpperCase(), x + CW / 2, y + CH / 2 + 4, CW - 90);
      });
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
      const front = new THREE.PlaneGeometry(1.1, 0.275).translate(0, 0, 0.045);
      const back = front.clone().rotateY(Math.PI);
      const geo = mergeGeometries([front, back])!;
      const cell = new Float32Array(plates.length * 2);
      plates.forEach((q, i) => { const k = names.indexOf(q.name); cell[i * 2] = (k % cols) / cols; cell[i * 2 + 1] = 1 - (Math.floor(k / cols) + 1) * CH / cv.height; });
      geo.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2));
      const pm = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 });
      const su = 1 / cols, sv = CH / cv.height;
      pm.onBeforeCompile = (sh) => {
        sh.vertexShader = sh.vertexShader.replace('void main() {', 'attribute vec2 aCell;\nvoid main() {')
          .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = aCell + uv * vec2(${su.toFixed(6)}, ${sv.toFixed(6)});`);
      };
      const plm = new THREE.InstancedMesh(geo, pm, plates.length);
      const q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), pos = new THREE.Vector3();
      plates.forEach((pl, i) => {
        q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, pl.yaw);
        m.compose(pos.set(pl.x, pl.y + 1.25, pl.z), q, one); plm.setMatrixAt(i, m);
      });
      plm.castShadow = true;
      this.group.add(plm);
    }

    // panneaux de départ de piste
    const postGeo = new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6).translate(0, 1.3, 0);
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.9 });
    for (const s of signs) {
      const cv = document.createElement('canvas'); cv.width = 512; cv.height = 128;
      const g = cv.getContext('2d')!;
      g.beginPath(); g.moveTo(4, 64); g.lineTo(66, 4); g.lineTo(508, 4); g.lineTo(508, 124); g.lineTo(66, 124); g.closePath();
      g.fillStyle = DIFF_COLOR[s.d]; g.fill();
      g.strokeStyle = '#fff'; g.lineWidth = 4; g.stroke();
      g.fillStyle = '#fff'; g.font = '700 52px "Barlow Condensed", sans-serif'; g.textBaseline = 'middle';
      g.fillText(s.name, 78, 66, 328);
      g.beginPath(); g.arc(457, 64, 34, 0, Math.PI * 2); g.fill();
      g.fillStyle = DIFF_COLOR[s.d]; g.font = 'bold 48px sans-serif'; g.fillText('↖', 436, 65);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.6), new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, roughness: 0.5, side: THREE.DoubleSide }));
      panel.position.set(0, 2.35, 0.06);
      const post = new THREE.Mesh(postGeo, postMat);
      const grp = new THREE.Group(); grp.add(post, panel); grp.position.set(s.x, s.y - 0.2, s.z); grp.rotation.y = s.yaw;
      post.castShadow = true; panel.castShadow = true;
      this.group.add(grp);
    }

    this.borderMat = new THREE.ShaderMaterial({
      uniforms: { uPlayer: { value: new THREE.Vector3() } },
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
      vertexShader: `attribute vec2 aUv; attribute vec3 aCol; attribute float aMask;
        varying vec2 vUv; varying vec3 vCol; varying float vMask; varying vec3 vWP;
        void main() { vUv = aUv; vCol = aCol; vMask = aMask; vWP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `uniform vec3 uPlayer; varying vec2 vUv; varying vec3 vCol; varying float vMask; varying vec3 vWP;
        void main() {
          float d = distance(vWP.xz, uPlayer.xz);
          float fade = smoothstep(190.0, 45.0, d) * vMask;
          float glow = pow(1.0 - vUv.x, 2.2) * 0.32;
          float line = smoothstep(0.17, 0.07, vUv.x);
          // fins tirets lumineux qui glissent vers l'aval, comme un balisage vivant
          float dash = 0.65 + 0.35 * smoothstep(0.35, 0.0, abs(fract(vUv.y / 9.0) - 0.5));
          float a = (glow + line * 0.75 * dash) * fade;
          if (a < 0.004) discard;
          gl_FragColor = vec4(mix(vCol, vec3(1.0), 0.12) * 1.35, a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.borders = new THREE.Mesh(this.buildBorders(hf), this.borderMat);
    this.borders.frustumCulled = false; this.borders.renderOrder = 2;
    this.group.add(this.borders);
  }

  /** Bordures lumineuses des pistes, visibles autour du joueur. */
  private buildBorders(hf: Loaded['near']) {
    const pos: number[] = [], uv: number[] = [], col: number[] = [], mask: number[] = [], idx: number[] = [];
    const c = new THREE.Color();
    this.pistes.forEach((p, pi) => {
      if (p.area || p.pts.length < 2) return;
      const half = halfW(p);
      c.set(DIFF_COLOR[p.difficulty]);
      if (p.kind === 'connection') c.set('#f4f7fa');
      // ré-échantillonnage tous les 3 m
      const sm: [number, number][] = [];
      for (let i = 0; i < p.pts.length - 1; i++) {
        const [ax, az] = p.pts[i], [bx, bz] = p.pts[i + 1], len = Math.hypot(bx - ax, bz - az);
        const n = Math.max(1, Math.ceil(len / 3));
        for (let k = 0; k < n; k++) sm.push([ax + (bx - ax) * k / n, az + (bz - az) * k / n]);
      }
      sm.push(p.pts[p.pts.length - 1]);
      if (sm.length < 2) return;
      for (const side of [-1, 1]) {
        const start = pos.length / 3;
        let along = 0;
        for (let i = 0; i < sm.length; i++) {
          const a = sm[Math.max(0, i - 1)], b = sm[Math.min(sm.length - 1, i + 1)];
          let tx = b[0] - a[0], tz = b[1] - a[1]; const tl = Math.hypot(tx, tz) || 1; tx /= tl; tz /= tl;
          const nx = -tz * side, nz = tx * side;
          if (i) along += Math.hypot(sm[i][0] - sm[i - 1][0], sm[i][1] - sm[i - 1][1]);
          const ox = sm[i][0] + nx * half, oz = sm[i][1] + nz * half;
          const ix = sm[i][0] + nx * (half - BORDER_W), iz = sm[i][1] + nz * (half - BORDER_W);
          // pas de bordure là où une autre piste prend le relais
          const covered = this.insideOther(ox, oz, pi) ? 0 : 1;
          pos.push(ox, hf.height(ox, oz) + 0.12, oz, ix, hf.height(ix, iz) + 0.12, iz);
          uv.push(0, along, 1, along);
          col.push(c.r, c.g, c.b, c.r, c.g, c.b);
          mask.push(covered, covered);
          if (i) { const k = start + i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
        }
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('aUv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('aCol', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('aMask', new THREE.Float32BufferAttribute(mask, 1));
    g.setIndex(idx);
    return g;
  }

  private areaAt(x: number, z: number) {
    for (const area of this.areas) {
      if (x < area.minX || x > area.maxX || z < area.minZ || z > area.maxZ) continue;
      const points = area.piste.pts;
      let inside = false;
      for (let index = 0, prev = points.length - 1; index < points.length; prev = index++) {
        const [ax, az] = points[prev], [bx, bz] = points[index];
        if ((az > z) !== (bz > z) && x < ax + (bx - ax) * (z - az) / (bz - az)) inside = !inside;
      }
      if (inside) return area.piste;
    }
    return null;
  }

  /** Le point est-il à l'intérieur d'une autre piste ? */
  private insideOther(x: number, z: number, self: number) {
    if (this.areaAt(x, z)) return true;
    const k = ((Math.floor(x / 50) + 500) << 16) | (Math.floor(z / 50) + 500);
    for (const id of this.grid.get(k) ?? []) {
      const s = this.segs[id]; if (s.p === self) continue;
      const p = this.pistes[s.p];
      if (p.area) continue;
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
      if (Math.hypot(x - s.ax - dx * t, z - s.az - dz * t) < halfW(p) - 1.5) return true;
    }
    return false;
  }

  grooming(x: number, z: number) {
    if (this.areaAt(x, z)) return 1;
    const ids = this.grid.get(((Math.floor(x / 50) + 500) << 16) | (Math.floor(z / 50) + 500));
    if (!ids) return 0;
    let coverage = 0;
    for (const id of ids) {
      const segment = this.segs[id], piste = this.pistes[segment.p];
      const dx = segment.bx - segment.ax, dz = segment.bz - segment.az;
      const rx = x - segment.ax, rz = z - segment.az;
      const along = THREE.MathUtils.clamp((rx * dx + rz * dz) / (dx * dx + dz * dz || 1), 0, 1);
      const edge = Math.hypot(rx - along * dx, rz - along * dz) - halfW(piste);
      coverage = Math.max(coverage, 1 - THREE.MathUtils.smoothstep(edge, -1, 2));
      if (coverage === 1) break;
    }
    return coverage;
  }

  update(player: THREE.Vector3, visible: boolean) {
    this.borders.visible = visible;
    this.borderMat.uniforms.uPlayer.value.copy(player);
  }

  /** Piste la plus proche (distance à l'axe) ; null si hors piste. */
  nearest(x: number, z: number): { piste: Piste; d: number } | null {
    const k = ((Math.floor(x / 50) + 500) << 16) | (Math.floor(z / 50) + 500);
    const ids = this.grid.get(k) ?? [];
    let best: Piste | null = null, bd = Infinity;
    for (const id of ids) {
      const s = this.segs[id];
      const dx = s.bx - s.ax, dz = s.bz - s.az, l2 = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - s.ax) * dx + (z - s.az) * dz) / l2));
      const d = Math.hypot(x - s.ax - dx * t, z - s.az - dz * t);
      const p = this.pistes[s.p];
      const lim = halfW(p);
      // privilégier les pistes nommées à distance égale
      const score = d - (p.name ? 3 : 0);
      if (d < lim && score < bd) { bd = score; best = p; }
    }
    if (best) return { piste: best, d: bd + (best.name ? 3 : 0) };
    const area = this.areaAt(x, z);
    return area ? { piste: area, d: 0 } : null;
  }
}
