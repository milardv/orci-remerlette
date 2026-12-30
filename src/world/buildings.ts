import * as THREE from 'three';
import { EMBOSS_GLSL } from './shading';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Building, Loaded } from './data';
import { NOISE_GLSL, uGrit } from './noise';
import { uNight } from './hour';

function inPoly(pts: [number, number][], x: number, z: number) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    if ((pts[i][1] > z) !== (pts[j][1] > z) && x < (pts[j][0] - pts[i][0]) * (z - pts[i][1]) / (pts[j][1] - pts[i][1]) + pts[i][0]) inside = !inside;
  }
  return inside;
}

/** Rectangle englobant d'aire minimale (pour poser les toits à deux pans). */
function minRect(pts: [number, number][]) {
  let best = { area: Infinity, a: 0, cx: 0, cz: 0, w: 0, d: 0 };
  for (let i = 0; i < pts.length; i++) {
    const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
    const a = Math.atan2(z1 - z0, x1 - x0), c = Math.cos(a), s = Math.sin(a);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of pts) { const u = x * c + z * s, v = -x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const area = (u1 - u0) * (v1 - v0);
    if (area < best.area) {
      const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2;
      best = { area, a, cx: uc * c - vc * s, cz: uc * s + vc * c, w: u1 - u0, d: v1 - v0 };
    }
  }
  return best;
}

/** Matelas de neige d'un toit à deux pans : bords ronds, débord, léger creux au vent. */
function snowQuilt(L2: number, W2: number, h: number, seed: number) {
  const thick = 0.5 + 0.25 * seed, out = 0.14, V = Math.max(2, Math.min(6, Math.round(L2 * 0.3)));
  const pos: number[] = [], idx: number[] = [];
  const round = (d: number) => Math.sqrt(1 - (1 - Math.min(1, d / 0.6)) ** 2);
  const total = 2 * (L2 + out), along: number[] = [0, 0.1, 0.4];
  for (let k = 1; k < V; k++) along.push(0.4 + (total - 0.8) * k / V);
  along.push(total - 0.4, total - 0.1, total);
  const across = [-1, -0.98, -0.9, -0.45, -0.1, 0.1, 0.45, 0.9, 0.98, 1];
  for (const a of along) for (const u of across) {
    const x = u * (W2 + out), e = round(Math.min(W2 + out - Math.abs(x), a, total - a));
    const ridge = Math.sqrt(x * x + 0.5) - 0.5;
    const wave = 0.1 * Math.sin(a * 0.9 + seed * 20) * Math.cos(x * 0.8 + seed * 9);
    pos.push(x, h * (1 - (ridge * e + Math.abs(x) * (1 - e)) / W2) + e * (thick + wave) - (1 - e) * 0.06, a - L2 - out);
  }
  const n = across.length;
  for (let i = 0; i < along.length - 1; i++) for (let j = 0; j < n - 1; j++) { const a = i * n + j; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

function style(b: Building, area: number): number {
  if (b.light) return 3;                         // construction légère : bois brut
  if (b.roof > 0 && area < 260) return 0;        // chalet
  if (b.wall > 14 || area > 900) return 1;        // résidence de station
  return 2;                                       // soubassement pierre, étage bois
}

export class Buildings {
  readonly mesh = new THREE.Group();              // un maillage par secteur, écarté s'il est hors champ
  private grid = new Map<number, number[]>();
  private polys: { pts: [number, number][]; minx: number; maxx: number; minz: number; maxz: number; top: number; index: number }[] = [];

  constructor(L: Loaded, detailed: Set<number>) {
    const sectors = new Map<string, THREE.BufferGeometry[]>();
    let parts: THREE.BufferGeometry[] = [];
    const terminals = L.world.lifts.filter(l => l.occupancy > 1).flatMap(l => {
      const a = l.pts[0], b = l.pts[l.pts.length - 1];
      const dir = new THREE.Vector2(b[0] - a[0], b[2] - a[2]).normalize();
      return [a, b].flatMap(([x, , z]) => [-3, 0, 3].map(offset =>
        new THREE.Vector2(x - offset * dir.y, z + offset * dir.x)));
    });
    for (const [index,b] of L.world.buildings.entries()) {
      let pts = b.pts.slice();
      // sens anti-horaire vu du dessus (x est, z sud)
      let s = 0; for (let i = 0; i < pts.length; i++) { const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length]; s += x0 * z1 - x1 * z0; }
      if (s > 0) pts = pts.reverse();
      const area = Math.abs(s) / 2;
      if (!b.floors && area < 500 && terminals.some(p => inPoly(pts, p.x, p.y))) continue;
      const st = style(b, area);
      const top = b.ground + b.wall;
      // étages réels (BD TOPO) pour caler fenêtres et balcons
      // (la fiche IGN peut annoncer plus d'étages que la hauteur mesurée n'en permet : on garde 2,5 à 3,6 m par étage)
      let floors = b.floors && b.floors > 0 ? b.floors : Math.round(b.wall / 2.9);
      if (b.wall / Math.max(1, floors) < 2.5 || b.wall / Math.max(1, floors) > 3.6) floors = Math.round(b.wall / 2.9);
      floors = Math.max(1, floors);
      const fh = b.wall / floors;
      // matériaux des murs BD TOPO : 1er chiffre = rez-de-chaussée, 2e = étages (1 pierre, 3 béton, 5 enduit, 6 bois…)
      const mat = b.mat && /^\d\d$/.test(b.mat) ? +b.mat : 0;
      const shop = b.use === 'Commercial et services' ? 1 : 0;
      const info = [mat, shop, fh];
      let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
      for (const [x, z] of pts) { minx = Math.min(minx, x); maxx = Math.max(maxx, x); minz = Math.min(minz, z); maxz = Math.max(maxz, z); }
      const id = this.polys.length;
      this.polys.push({ pts, minx, maxx, minz, maxz, top: top + b.roof, index });
      for (let gx = Math.floor(minx / 25); gx <= Math.floor(maxx / 25); gx++) for (let gz = Math.floor(minz / 25); gz <= Math.floor(maxz / 25); gz++) {
        const k = ((gx + 1000) << 16) | (gz + 1000); let a = this.grid.get(k); if (!a) this.grid.set(k, a = []); a.push(id);
      }
      if (detailed.has(index)) continue;
      const sector = Math.floor(minx / 700) + ',' + Math.floor(minz / 700);
      if (!sectors.has(sector)) sectors.set(sector, []);
      parts = sectors.get(sector)!;
      const pos: number[] = [], uvw: number[] = [], sty: number[] = [], inf: number[] = [];
      const add = (geo: THREE.BufferGeometry, styleId: number) => {
        const n = geo.attributes.position.count;
        // v élevé : pas de neige « au pied du mur » sur balcons et toits
        const w = new Float32Array(n * 2); for (let i = 0; i < n; i++) w[i * 2 + 1] = 10;
        geo.setAttribute('aWall', new THREE.Float32BufferAttribute(w, 2));
        geo.setAttribute('aStyle', new THREE.Float32BufferAttribute(new Float32Array(n).fill(styleId), 1));
        const a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(info, i * 3);
        geo.setAttribute('aInfo', new THREE.Float32BufferAttribute(a, 3));
        if (geo.index) geo = geo.toNonIndexed();
        geo.deleteAttribute('uv');
        if (!geo.attributes.normal) geo.computeVertexNormals();
        parts.push(geo);
      };
      let u = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
        const len = Math.hypot(x1 - x0, z1 - z0);
        const quad = [[x0, b.base, z0, u, b.base - b.ground], [x1, b.base, z1, u + len, b.base - b.ground], [x1, top, z1, u + len, b.wall], [x0, top, z0, u, b.wall]];
        for (const k of [0, 2, 1, 0, 3, 2]) { const q = quad[k]; pos.push(q[0], q[1], q[2]); uvw.push(q[3], q[4]); sty.push(st); inf.push(...info); }
        u += len;
      }
      // balcons filants des résidences de station, sur les façades au soleil
      const resid = st === 1 && floors >= 3 && b.use !== 'Commercial et services' && !b.light;
      if (resid) {
        for (let i = 0; i < pts.length; i++) {
          const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
          const len = Math.hypot(x1 - x0, z1 - z0); if (len < 7) continue;
          const tx = (x1 - x0) / len, tz = (z1 - z0) / len;
          let nx = tz, nz = -tx;                     // normale extérieure (contour anti-horaire)
          const mx = (x0 + x1) / 2, mz = (z0 + z1) / 2;
          if (inPoly(pts, mx + nx * 0.5, mz + nz * 0.5)) { nx = -nx; nz = -nz; }
          if (nz < -0.35) continue;                  // pas de balcons au nord
          const yaw = Math.atan2(tx, tz);
          for (let f = 1; f < floors; f++) {
            const y = b.ground + f * fh - 0.12;
            const slab = new THREE.BoxGeometry(0.18, 0.2, len - 0.8).rotateY(yaw).translate(mx + nx * 0.75, y, mz + nz * 0.75);
            slab.scale(1, 1, 1);
            const s2 = new THREE.BoxGeometry(1.5, 0.2, len - 0.8).rotateY(yaw).translate(mx + nx * 0.75, y, mz + nz * 0.75);
            add(s2, 5);
            const rail = new THREE.BoxGeometry(0.06, 1.0, len - 0.8).rotateY(yaw).translate(mx + nx * 1.48, y + 0.6, mz + nz * 1.48);
            add(rail, 4);
            // séparations entre logements
            const nsep = Math.floor((len - 0.8) / 6.5);
            for (let k = 1; k <= nsep; k++) {
              const t = -((len - 0.8) / 2) + k * (len - 0.8) / (nsep + 1);
              const sep = new THREE.BoxGeometry(1.4, fh - 0.25, 0.08).rotateY(yaw).translate(mx + nx * 0.75 + tx * t, y + (fh - 0.25) / 2 + 0.1, mz + nz * 0.75 + tz * t);
              add(sep, 4);
            }
            void slab;
          }
        }
      }
      const walls = new THREE.BufferGeometry();
      walls.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      walls.setAttribute('aWall', new THREE.Float32BufferAttribute(uvw, 2));
      walls.setAttribute('aStyle', new THREE.Float32BufferAttribute(sty, 1));
      walls.setAttribute('aInfo', new THREE.Float32BufferAttribute(inf, 3));
      walls.computeVertexNormals();
      parts.push(walls);

      // toit
      let roof: THREE.BufferGeometry;
      const rr = b.roof > 0 ? minRect(pts) : null;
      // grands immeubles de station : toits plats enneigés ; les pans restent aux chalets et petits collectifs
      if (rr && Math.min(rr.w, rr.d) < 18) {
        const r = rr;
        const long = r.w >= r.d;
        const L2 = (long ? r.w : r.d) / 2 + 0.9, W2 = (long ? r.d : r.w) / 2 + 1.0;
        const h = Math.min(b.roof, W2 * 0.75, 5);
        const shape = new THREE.Shape([new THREE.Vector2(-W2, 0), new THREE.Vector2(W2, 0), new THREE.Vector2(0, h)]);
        roof = new THREE.ExtrudeGeometry(shape, { depth: L2 * 2, bevelEnabled: false });
        roof.translate(0, 0, -L2);
        // axe du faîtage = grand côté
        roof.rotateY(-(r.a + (long ? 0 : Math.PI / 2)) + Math.PI / 2);
        roof.translate(r.cx, top - 0.25, r.cz);
        roof = roof.toNonIndexed();
        roof.deleteAttribute('uv');
        const quilt = snowQuilt(L2, W2, h, (index * 0.618) % 1);
        quilt.rotateY(-(r.a + (long ? 0 : Math.PI / 2)) + Math.PI / 2).translate(r.cx, top - 0.25, r.cz);
        add(quilt, 10);
      } else {
        const contour = pts.map(([x, z]) => new THREE.Vector2(x, z));
        const tris = THREE.ShapeUtils.triangulateShape(contour, []);
        const p: number[] = [];
        for (const t of tris) for (const k of [t[0], t[2], t[1]]) p.push(pts[k][0], top + 0.35, pts[k][1]);
        roof = new THREE.BufferGeometry();
        roof.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        roof.computeVertexNormals();
        const slab = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z))),
          { depth: 0.25 + 0.2 * ((index * 0.618) % 1), bevelEnabled: true, bevelThickness: 0.24, bevelSize: 0.24, bevelOffset: -0.08, bevelSegments: 3 });
        add(slab.rotateX(-Math.PI / 2).translate(0, top + 0.2, 0), 10);
      }
      add(roof, 9);
    }
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.85 });
    const half = L.near.half;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uLightT = L.light; sh.uniforms.uNight = uNight; sh.uniforms.uHalf = { value: half }; sh.uniforms.uGrit = uGrit;
      sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute vec2 aWall; attribute float aStyle; attribute vec3 aInfo; varying vec2 vWall; varying float vStyle; varying vec3 vWP; varying vec3 vN; varying vec3 vInfo;
void main() { vWall = aWall; vStyle = aStyle; vWP = position; vN = normal; vInfo = aInfo;`);
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', `uniform sampler2D uLightT; uniform float uHalf, uNight; vec3 gLamp = vec3(0.0); varying vec2 vWall; varying float vStyle; varying vec3 vWP; varying vec3 vN; varying vec3 vInfo;
${NOISE_GLSL}
vec3 matCol(float m, vec2 uv, vec3 wood, vec3 stucco, vec3 stone) {
  if (m < 0.5) return vec3(-1.0);
  if (m < 1.5 || (m > 1.5 && m < 2.5)) return stone;
  if (m < 3.5) return vec3(0.66, 0.64, 0.6) * (0.88 + 0.12 * noise(uv * 1.5));   // béton
  if (m < 4.5) return vec3(0.62, 0.36, 0.26);                                     // brique
  if (m < 5.5) return stucco;                                                     // enduit
  if (m < 6.5) return wood;
  return stucco;
}
float gSun; float gRough; float gMetal; float gHigh;
${EMBOSS_GLSL}
// moellons en lits décalés : x teinte de la pierre, y distance au joint
vec2 blocks(vec2 uv) { vec2 b = uv * vec2(1.9, 3.6); b.x += hash12(vec2(floor(b.y), 0.0)); vec2 g = abs(fract(b + 0.5) - 0.5); return vec2(hash12(floor(b)), min(g.x, g.y * 1.6)); }
void main() {`)
        .replace('#include <map_fragment>', `
          gSun = texture(uLightT, (vWP.xz + uHalf) / (2.0 * uHalf)).r;
          gRough = 0.85; gMetal = 0.0; gHigh = 0.0;
          vec3 col;
          float st = floor(vStyle + 0.5);
          if (st > 9.5) {
            col = vec3(0.92, 0.945, 0.98) * (0.94 + 0.08 * noise(vWP.xz * 0.9 + vWP.y));
            gRough = 0.8;
          } else if (st > 8.0) {
            // toit enneigé, rive sombre
            float n = noise(vWP.xz * 0.7);
            col = vec3(0.93, 0.95, 0.98) * (0.95 + 0.05 * n);
            if (vN.y < 0.2) col = vec3(0.28, 0.2, 0.15);
            gRough = 0.7;
          } else {
            float u = vWall.x, v = vWall.y;
            float fh = max(2.4, vInfo.z);
            float fl = floor(v / fh), fv = fract(v / fh), fu = fract(u / 3.1);
            vec3 wood = vec3(0.48, 0.245, 0.095) * (0.8 + 0.32 * noise(vec2(u * 6.0, v * 0.4)));
            wood *= 0.92 + 0.08 * step(0.5, fract(u * 5.0));
            vec3 stucco = vec3(0.74, 0.68, 0.57) * (0.92 + 0.08 * noise(vec2(u, v) * 2.0));
            float px = fwidth(u) + fwidth(v), clear_ = 1.0 - smoothstep(0.05, 0.3, px); vec2 bl = blocks(vec2(u, v)); float joint = 1.0 - smoothstep(0.02, 0.06 + px, bl.y);
            vec3 stone = vec3(0.55, 0.52, 0.48) * (0.72 + 0.35 * noise(vec2(u * 2.5, v * 3.5)) + (0.36 * (bl.x - 0.5) + 0.18 * joint) * clear_);
            if (st < 0.5) col = fl < 1.0 ? stone : wood;
            else if (st < 1.5) col = fl > 0.0 && fv > 0.86 ? wood : stucco;
            else if (st < 2.5) col = fl < 1.0 ? stone : wood;
            else if (st < 3.5) col = wood * 0.85;
            else if (st < 4.5) {
              // garde-corps et séparations bois des balcons, lames verticales
              col = vec3(0.3, 0.19, 0.11) * (0.75 + 0.3 * step(0.3, fract(u * 7.0 + vWP.x * 0.0)));
              if (vN.y > 0.7) col = vec3(0.92, 0.94, 0.97);
            } else if (st < 5.5) {
              col = vec3(0.8, 0.8, 0.78);
              if (vN.y > 0.7) col = vec3(0.93, 0.95, 0.98);
            }
            // matériaux réels quand la BD TOPO les donne
            if (st < 2.5) {
              float m0 = floor(vInfo.x / 10.0), m1 = mod(vInfo.x, 10.0);
              vec3 c0 = matCol(m0, vec2(u, v), wood, stucco, stone);
              vec3 c1 = matCol(m1 > 0.5 ? m1 : m0, vec2(u, v), wood, stucco, stone);
              if (c0.x >= 0.0) col = fl < 1.0 ? c0 : c1;
            }
            // relief et poli de chaque matière, reconnue à sa couleur : bois en lames, pierre en lits, enduit taloché
            float near_ = 1.0 - smoothstep(22.0, 60.0, length(vViewPosition));
            float seam = 1.0 - smoothstep(0.03, 0.09 + px * 5.0, abs(fract(u * 5.0 + 0.5) - 0.5)), grain = noise(vec2(u * 46.0, v * 0.8));
            if (distance(col, wood) < 0.01 || st > 2.5) { gHigh = 0.003 * grain - 0.012 * seam; gRough = mix(0.86, 0.6, grain); col *= 1.0 - 0.35 * seam * clear_; }
            else if (distance(col, stone) < 0.01) { gHigh = near_ <= 0.0 ? 0.0 : 0.03 * smoothstep(0.0, 0.17, bl.y) + 0.012 * noise(vec2(u, v) * 9.0) + 0.006 * noise(vec2(u, v) * 26.0); gRough = 0.8 + 0.18 * bl.x; }
            else { gHigh = near_ <= 0.0 ? 0.0 : 0.0035 * noise(vec2(u, v) * 33.0) + 0.003 * noise(vec2(u, v) * 12.0); gRough = 0.93; }
            // fenêtres
            float win = step(0.3, fu) * step(fu, 0.72) * step(0.28, fv) * step(fv, 0.85) * step(0.0, v);
            // résidences : portes-fenêtres sur les balcons ; commerces : vitrines au rez-de-chaussée
            if (st > 0.5 && st < 1.5 && fl > 0.0) win = step(0.26, fu) * step(fu, 0.74) * step(0.06, fv) * step(fv, 0.84);
            if (vInfo.y > 0.5 && fl < 1.0) win = step(0.06, fu) * step(fu, 0.94) * step(0.08, fv) * step(fv, 0.82);
            if (st > 2.5) win = 0.0;
            float paneWidth = fwidth(u) / 3.1;
            if (win > 0.5) {
              vec3 sight = normalize(cameraPosition - vWP);
              float sky = smoothstep(-0.15, 0.22, reflect(-sight, normalize(vN)).y);
              float room = noise(vec2(floor(u / 3.1), fl) + floor(vWP.xz * 0.02));
              col = mix(vec3(0.055, 0.075, 0.105), vec3(0.23, 0.39, 0.55), sky);
              col = mix(col, vec3(0.66, 0.39, 0.17), smoothstep(0.73, 0.91, room) * (1.0 - sky * 0.65));
              col *= 0.66 + 0.34 * smoothstep(0.0, 0.09, 0.85 - fv);
              float mullion = 1.0 - smoothstep(0.007, 0.014 + paneWidth, abs(fu - 0.5));
              col = mix(col, wood * 0.45, mullion * (1.0 - smoothstep(30.0, 90.0, distance(cameraPosition, vWP))));
              if (uNight > 0.0) gLamp = vec3(1.0, 0.62, 0.28) * step(0.45, room) * (0.35 + 0.65 * room) * uNight * 0.9;
              gRough = 0.09; gMetal = 0.4; gHigh = -0.05;
            }
            // encadrement
            float fr = (step(0.27, fu) * step(fu, 0.75) * step(0.25, fv) * step(fv, 0.88)) - win;
            if (fr > 0.5) gHigh = 0.02, gRough = 0.6, col = st < 0.5 || st > 1.5 ? vec3(0.9, 0.88, 0.84) : vec3(0.25, 0.17, 0.11);
            if (win > 0.5 && vInfo.y > 0.5 && fl < 1.0) col = vec3(0.55, 0.45, 0.3) * (0.6 + 0.4 * fv);   // vitrine éclairée
            // neige au pied des murs
            col = mix(vec3(0.92, 0.94, 0.97), col, smoothstep(-0.2, 0.5, v));
          }
          diffuseColor.rgb = col;`)
        .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
          float near_ = 1.0 - smoothstep(22.0, 60.0, length(vViewPosition)); if (near_ > 0.0 && gHigh != 0.0) normal = emboss(normal, -vViewPosition, gHigh * near_);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMetal;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gLamp;')
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse *= gSun; reflectedLight.directSpecular *= gSun;');
    };
    for (const list of sectors.values()) {
      const small = (g: THREE.BufferGeometry) => { const s = g.attributes.aStyle.getX(0); return s === 4 || s === 5 || s === 10; };
      list.sort((a, b) => +small(a) - +small(b));
      const main = list.reduce((n, g) => n + (small(g) ? 0 : g.attributes.position.count), 0);
      const mesh = new THREE.Mesh(mergeGeometries(list, false)!, mat); mesh.geometry.userData.core = main;
      mesh.castShadow = mesh.receiveShadow = true;
      this.mesh.add(mesh);
    }
  }

  /** Repousse un point hors des bâtiments (sauf except, indice IGN). Renvoie la normale de sortie si collision. */
  collide(p: THREE.Vector3, r: number, except = -1): THREE.Vector3 | null {
    const k = ((Math.floor(p.x / 25) + 1000) << 16) | (Math.floor(p.z / 25) + 1000);
    const ids = this.grid.get(k); if (!ids) return null;
    for (const id of ids) {
      const b = this.polys[id];
      if (b.index === except) continue;
      if (p.x < b.minx - r || p.x > b.maxx + r || p.z < b.minz - r || p.z > b.maxz + r || p.y > b.top) continue;
      // point dans le polygone ?
      let inside = false; const pts = b.pts;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        if ((pts[i][1] > p.z) !== (pts[j][1] > p.z) && p.x < (pts[j][0] - pts[i][0]) * (p.z - pts[i][1]) / (pts[j][1] - pts[i][1]) + pts[i][0]) inside = !inside;
      }
      // arête la plus proche
      let best = Infinity, nx = 0, nz = 0, cx = 0, cz = 0;
      for (let i = 0; i < pts.length; i++) {
        const [x0, z0] = pts[i], [x1, z1] = pts[(i + 1) % pts.length];
        const dx = x1 - x0, dz = z1 - z0, l2 = dx * dx + dz * dz || 1;
        const t = Math.max(0, Math.min(1, ((p.x - x0) * dx + (p.z - z0) * dz) / l2));
        const qx = x0 + dx * t, qz = z0 + dz * t, d = Math.hypot(p.x - qx, p.z - qz);
        if (d < best) { best = d; cx = qx; cz = qz; }
      }
      if (!inside && best > r) continue;
      nx = p.x - cx; nz = p.z - cz; const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      if (inside) { nx = -nx; nz = -nz; }
      p.x = cx + nx * r; p.z = cz + nz * r;
      return new THREE.Vector3(nx, 0, nz);
    }
    return null;
  }
}
