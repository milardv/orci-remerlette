import type { Loaded, Piste, Building } from '../world/data';
import { DIFF_COLOR } from '../world/pistes';
import type { LiftRuntime } from '../world/lifts';

export const RESTAURANT = 'Chalet de Roche Rousse';

type Ctx = CanvasRenderingContext2D;
interface Box { x0: number; z0: number; x1: number; z1: number; }

const INK = '#0c1520', BLOCK = 160; // côté d'une case de forêt (m)

function trace(g: Ctx, pts: readonly (readonly number[])[], z = 1) {
  g.beginPath(); pts.forEach((p, i) => { if (i) g.lineTo(p[0], p[z]); else g.moveTo(p[0], p[z]); });
}

function box(pts: readonly (readonly number[])[], z = 1): Box {
  const b = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (const p of pts) { b.x0 = Math.min(b.x0, p[0]); b.x1 = Math.max(b.x1, p[0]); b.z0 = Math.min(b.z0, p[z]); b.z1 = Math.max(b.z1, p[z]); }
  return b;
}

/** Ce que le joueur voit du domaine : 0 rien, 1 à découvrir, 2 acquis. */
export interface Access { key: string; lift: (name: string) => boolean; run: (p: Piste) => 0 | 1 | 2; }

/** Plan des pistes : relief ombré préparé une fois, tracés redessinés à l'échelle demandée pour rester nets. */
export class PisteMap {
  readonly half: number;
  private ground: HTMLCanvasElement;
  private forest = new Map<number, number[]>();
  private pistes: { p: Piste; box: Box }[];
  private lines: { l: LiftRuntime; box: Box }[];
  private houses: { b: Building; box: Box }[];
  private food?: { x: number; z: number };
  /** Morceau de plan autour du joueur, gardé tant qu'il n'en approche pas le bord. */
  private patch = document.createElement('canvas');
  private at = { x: 0, z: 0, zoom: 0, px: 0, key: '' };
  private drawn = { key: '', x: 0, z: 0, heading: 0 };
  private css = 0;
  /** Plan limité à ce qui est ouvert ; rien : tout est montré. */
  access: Access | null = null;

  constructor(private L: Loaded, lifts: LiftRuntime[]) {
    this.half = L.near.half;
    this.ground = this.shade(1536);
    this.pistes = [...L.world.pistes].sort((a, b) => +(b.kind === 'connection') - +(a.kind === 'connection') || a.difficulty - b.difficulty).map(p => ({ p, box: box(p.pts) }));
    this.lines = lifts.map(l => ({ l, box: box(l.data.pts, 2) }));
    this.houses = L.world.buildings.map(b => ({ b, box: box(b.pts) }));
    this.food = L.world.pois.find(p => p.name === RESTAURANT);
    const t = L.trees;
    for (let i = 0; i < t.length; i += 6) {
      const k = this.cell(t[i], t[i + 2]); let list = this.forest.get(k); if (!list) this.forest.set(k, list = []);
      list.push(t[i], t[i + 2]);
    }
  }

  private cell(x: number, z: number) { return Math.floor((z + this.half) / BLOCK) * 1000 + Math.floor((x + this.half) / BLOCK); }

  /** Neige éclairée du nord-ouest, ombres bleutées. */
  private shade(S: number) {
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d')!, img = g.createImageData(S, S), d = img.data, hf = this.L.near, m = 2 * this.half / S, e = 7;
    for (let j = 0, k = 0; j < S; j++) for (let i = 0; i < S; i++, k += 4) {
      const x = (i + 0.5) * m - this.half, z = (j + 0.5) * m - this.half;
      const hx = (hf.height(x + e, z) - hf.height(x - e, z)) / (2 * e), hz = (hf.height(x, z + e) - hf.height(x, z - e)) / (2 * e);
      const lit = (0.8 + 0.42 * hx + 0.42 * hz) / Math.sqrt(1 + hx * hx + hz * hz), t = Math.max(0, Math.min(1, (lit - 0.3) / 0.62));
      d[k] = 156 + 90 * t; d[k + 1] = 178 + 71 * t; d[k + 2] = 208 + 45 * t; d[k + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  /** Habillage du sol de la carte en relief : bâtiments et courbes de niveau. */
  paint(S: number) {
    const { L } = this, c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d')!, img = g.createImageData(S, S), hf = L.near, n = hf.n, step = (n - 1) / S, shade = 0.93;
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = Math.min(n - 2, Math.floor(i * step)), z = Math.min(n - 2, Math.floor(j * step));
      const h = hf.data[z * n + x], hx = hf.data[z * n + x + 1] - h, hz = hf.data[(z + 1) * n + x] - h;
      const alt = Math.min(1, Math.max(0, (h - 1300) / 1600)), k = (j * S + i) * 4;
      img.data[k] = 205 * shade + 40 * alt; img.data[k + 1] = 218 * shade + 30 * alt; img.data[k + 2] = 235 * shade + 20;
      img.data[k + 3] = 255;
      // courbes de niveau tous les 100 m
      if (Math.floor(h / 100) !== Math.floor((h + hx) / 100) || Math.floor(h / 100) !== Math.floor((h + hz) / 100)) {
        img.data[k] *= 0.88; img.data[k + 1] *= 0.9; img.data[k + 2] *= 0.94;
      }
    }
    g.putImageData(img, 0, 0);
    const u = 2 * this.half / 2048; // épaisseurs données pour un plan de 2048 px
    g.scale(S / (2 * this.half), S / (2 * this.half)); g.translate(this.half, this.half);
    g.fillStyle = 'rgba(90,70,60,0.9)';
    for (const b of L.world.buildings) { trace(g, b.pts); g.fill(); }
    return c;
  }

  /** Pistes de la carte en relief, sur fond transparent : pleines une fois acquises, en pointillés tant qu'elles restent à descendre. */
  trails(c: HTMLCanvasElement, without: string[] = []) {
    const g = c.getContext('2d')!, S = c.width, u = 2 * this.half / 2048, { access } = this;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, S, S); g.setLineDash([]);
    g.scale(S / (2 * this.half), S / (2 * this.half)); g.translate(this.half, this.half); g.lineCap = 'round'; g.lineJoin = 'round';
    const all = this.L.world.pistes.map(p => ({ p, state: access ? access.run(p) : 2 })).filter(o => o.state && !without.includes(o.p.name ?? '')).sort((a, b) => a.p.difficulty - b.p.difficulty);
    if (access) for (const { p, state } of all) if (state === 2 && !p.area && p.kind !== 'connection') { trace(g, p.pts); g.strokeStyle = '#fff'; g.lineWidth = 8.5 * u; g.stroke(); }
    for (const { p, state } of all) {
      const link = p.kind === 'connection', todo = state === 1 && !link;
      g.strokeStyle = link ? 'rgba(60,60,60,0.6)' : DIFF_COLOR[p.difficulty]; g.lineWidth = (link ? 2 : todo ? 3.6 : 5) * u;
      trace(g, p.pts);
      if (p.area) { g.fillStyle = DIFF_COLOR[p.difficulty] + '55'; g.fill(); continue; }
      g.setLineDash(todo ? [9 * u, 8 * u] : []); g.stroke();
    }
    g.setLineDash([]);
  }

  /** Dessine le plan centré sur (x, z), nord en haut : `ppm` pixels par mètre, `k` épaisseur des traits. */
  private draw(g: Ctx, W: number, H: number, x: number, z: number, ppm: number, k: number) {
    const u = k / ppm, rx = W / 2 / ppm, rz = H / 2 / ppm, v: Box = { x0: x - rx, x1: x + rx, z0: z - rz, z1: z + rz };
    const seen = (b: Box, pad = 20) => b.x1 > v.x0 - pad && b.x0 < v.x1 + pad && b.z1 > v.z0 - pad && b.z0 < v.z1 + pad;
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#dfe8f2'; g.fillRect(0, 0, W, H);
    g.setTransform(ppm, 0, 0, ppm, W / 2 - x * ppm, H / 2 - z * ppm);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.lineCap = g.lineJoin = 'round';
    g.drawImage(this.ground, -this.half, -this.half, 2 * this.half, 2 * this.half);
    this.contours(g, v, u);
    // forêt : les couronnes se rejoignent en massifs
    const r = Math.max(5, 1.3 * u), N = Math.ceil(2 * this.half / BLOCK) - 1, clip = (a: number) => Math.max(0, Math.min(N, Math.floor((a + this.half) / BLOCK)));
    g.beginPath();
    for (let j = clip(v.z0); j <= clip(v.z1); j++) for (let i = clip(v.x0); i <= clip(v.x1); i++) {
      const t = this.forest.get(j * 1000 + i); if (!t) continue;
      for (let n = 0; n < t.length; n += 2) { g.moveTo(t[n] + r, t[n + 1]); g.arc(t[n], t[n + 1], r, 0, 7); }
    }
    g.fillStyle = 'rgba(112,156,130,0.55)'; g.fill();
    // bâtiments
    g.fillStyle = '#9a8578'; g.strokeStyle = '#6d5b51'; g.lineWidth = 0.7 * u;
    for (const { b, box } of this.houses) if (seen(box)) { trace(g, b.pts); g.closePath(); g.fill(); g.stroke(); }
    // pistes : liseré blanc d'abord, pour que les croisements restent lisibles
    const { access } = this, runs = this.pistes.filter(o => seen(o.box) && (!access || access.run(o.p))), dashed = (p: Piste) => access?.run(p) === 1 && p.kind !== 'connection';
    for (const { p } of runs) if (p.area) { trace(g, p.pts); g.fillStyle = DIFF_COLOR[p.difficulty] + '40'; g.fill(); }
    for (const { p } of runs) if (!p.area && p.kind !== 'connection' && !dashed(p)) { trace(g, p.pts); g.strokeStyle = '#fff'; g.lineWidth = 6.6 * u; g.stroke(); }
    for (const { p } of runs) {
      if (p.area) continue;
      const link = p.kind === 'connection';
      trace(g, p.pts); g.strokeStyle = link ? '#6c7a8c' : DIFF_COLOR[p.difficulty]; g.lineWidth = (link ? 1.3 : 3.8) * u;
      g.setLineDash(link ? [3 * u, 3.5 * u] : dashed(p) ? [8 * u, 6.5 * u] : []); g.stroke(); g.setLineDash([]);
    }
    // remontées : câble fin, une pastille à chaque gare
    const lines = this.lines.filter(o => seen(o.box) && (!access || access.lift(o.l.data.name)));
    for (const { l } of lines) {
      trace(g, l.data.pts, 2); g.strokeStyle = 'rgba(255,255,255,0.75)'; g.lineWidth = 3.4 * u; g.stroke();
      g.strokeStyle = '#33404f'; g.lineWidth = 1.5 * u; g.setLineDash(l.kind === 'drag' ? [5 * u, 3.6 * u] : []); g.stroke(); g.setLineDash([]);
    }
    g.fillStyle = '#fff'; g.strokeStyle = '#33404f'; g.lineWidth = 1.7 * u;
    for (const { l } of lines) for (const p of [l.data.pts[0], l.data.pts[l.data.pts.length - 1]]) { g.beginPath(); g.arc(p[0], p[2], 3 * u, 0, 7); g.fill(); g.stroke(); }
  }

  /** Courbes de niveau tous les 25 m, plus marquées tous les 100 m. */
  private contours(g: Ctx, v: Box, u: number) {
    const s = Math.max(12, (v.x1 - v.x0) / 90), x0 = Math.floor(v.x0 / s) * s, z0 = Math.floor(v.z0 / s) * s, w = Math.ceil((v.x1 - x0) / s) + 1, d = Math.ceil((v.z1 - z0) / s) + 1;
    const h = new Float32Array(w * d);
    for (let j = 0; j < d; j++) for (let i = 0; i < w; i++) h[j * w + i] = this.L.near.height(x0 + i * s, z0 + j * s);
    const thin = new Path2D(), bold = new Path2D(), cut: number[] = [];
    for (let j = 0; j < d - 1; j++) for (let i = 0; i < w - 1; i++) {
      const a = h[j * w + i], b = h[j * w + i + 1], c = h[(j + 1) * w + i + 1], e = h[(j + 1) * w + i], x = x0 + i * s, z = z0 + j * s;
      for (let l = Math.ceil(Math.min(a, b, c, e) / 25) * 25; l < Math.max(a, b, c, e); l += 25) {
        cut.length = 0;
        if (a < l !== b < l) cut.push(x + (l - a) / (b - a) * s, z);
        if (b < l !== c < l) cut.push(x + s, z + (l - b) / (c - b) * s);
        if (e < l !== c < l) cut.push(x + (l - e) / (c - e) * s, z + s);
        if (a < l !== e < l) cut.push(x, z + (l - a) / (e - a) * s);
        const path = l % 100 ? thin : bold;
        for (let n = 0; n + 3 < cut.length; n += 4) { path.moveTo(cut[n], cut[n + 1]); path.lineTo(cut[n + 2], cut[n + 3]); }
      }
    }
    g.lineWidth = 0.7 * u; g.strokeStyle = 'rgba(62,92,132,0.16)'; g.stroke(thin);
    g.lineWidth = 0.9 * u; g.strokeStyle = 'rgba(62,92,132,0.34)'; g.stroke(bold);
  }

  /** Couverts du restaurant d'altitude, toujours droits. */
  private cutlery(g: Ctx, x: number, y: number, k: number) {
    g.save(); g.translate(x, y); g.scale(k, k); g.lineCap = g.lineJoin = 'round';
    g.fillStyle = '#ff5a1f'; g.strokeStyle = '#fff'; g.lineWidth = 1.8;
    g.beginPath(); g.arc(0, 0, 8.5, 0, 7); g.fill(); g.stroke();
    g.lineWidth = 1.5; g.beginPath(); g.moveTo(-2.6, -4.2); g.lineTo(-2.6, 4.2);
    g.moveTo(-4.2, -4.2); g.lineTo(-4.2, -1.3); g.lineTo(-1, -1.3); g.lineTo(-1, -4.2);
    g.moveTo(2.8, 4.2); g.lineTo(2.8, -4.2); g.lineTo(1.4, -0.8); g.lineTo(2.8, 0.4); g.stroke();
    g.restore();
  }

  /** Amis à placer sur la mini-carte. */
  mates: () => { x: number; z: number; heading: number; color: string; name: string }[] = () => [];

  /** Tracé d'une piste, nord en haut ; `span` : largeur montrée (m). */
  outline(canvas: HTMLCanvasElement, pts: [number, number][], x: number, z: number, span: number, color: string) {
    const g = canvas.getContext('2d')!, W = canvas.width, H = canvas.height, ppm = Math.min(W, H) / span, k = 1.5, u = k / ppm;
    this.draw(g, W, H, x, z, ppm, k);
    for (const [c, w] of [['#ffffff', 9], [color, 5.4]] as const) { trace(g, pts); g.strokeStyle = c; g.lineWidth = w * u; g.stroke(); }
    [pts[0], pts[pts.length - 1]].forEach(([a, b], i) => { g.beginPath(); g.arc(a, b, 6 * u, 0, 7); g.fillStyle = i ? INK : '#ff5a1f'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 2 * u; g.stroke(); });
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.food) this.cutlery(g, W / 2 + (this.food.x - x) * ppm, H / 2 + (this.food.z - z) * ppm, k);
  }

  /** Mini-carte tournée selon le cap du joueur ; `zoomM` : diamètre montré (m). */
  drawMini(ctx: Ctx, x: number, z: number, heading: number, zoomM = 700, hl?: { pts: [number, number][]; color: string }) {
    const cv = ctx.canvas;
    if (!this.css) { this.css = cv.clientWidth; new ResizeObserver(() => { this.css = cv.clientWidth; }).observe(cv); }
    if (!this.css) return;
    // taille réelle en pixels de l'écran, sinon le navigateur étire et floute
    const D = this.css, dpr = Math.min(3, Math.max(1, devicePixelRatio)), px = Math.round(D * dpr);
    if (cv.width !== px || cv.height !== px) cv.width = cv.height = px;
    const small = D < 150, k = small ? 0.72 : Math.min(1, 0.55 + D / 510); if (small) zoomM *= 0.75;
    const ppm = D / zoomM, turn = Math.PI + heading, R = D / 2, cos = Math.cos(turn), sin = Math.sin(turn);
    // rien n'a bougé d'un demi-pixel : l'image reste bonne
    const was = this.drawn, mates = this.mates(), key = `${this.access?.key} ${px} ${zoomM} ${hl?.color}${hl?.pts.length}${mates.map(m => `${m.color}${Math.round(m.x * ppm * 2)},${Math.round(m.z * ppm * 2)}`)}`;
    if (was.key === key && Math.hypot(x - was.x, z - was.z) * ppm * dpr < 0.4 && Math.abs(heading - was.heading) * R * dpr < 0.6) return;
    this.drawn = { key, x, z, heading };
    const a = this.at, slack = zoomM * 0.25;
    const seen = this.access?.key ?? '';
    if (a.key !== seen || a.zoom !== zoomM || a.px !== px || Math.abs(x - a.x) > slack || Math.abs(z - a.z) > slack) {
      this.at = { x, z, zoom: zoomM, px, key: seen }; this.patch.width = this.patch.height = Math.round(px * 1.5 * 1.25);
      this.draw(this.patch.getContext('2d')!, this.patch.width, this.patch.width, x, z, ppm * dpr * 1.25, k * dpr * 1.25);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, D, D);
    ctx.save(); ctx.beginPath(); ctx.arc(R, R, R, 0, 7); ctx.clip();
    ctx.translate(R, R); ctx.rotate(turn); ctx.scale(ppm, ppm); ctx.translate(-x, -z);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    const w = zoomM * 1.5; ctx.drawImage(this.patch, this.at.x - w / 2, this.at.z - w / 2, w, w);
    // piste en cours : surlignée
    if (hl && hl.pts.length > 1) {
      ctx.lineJoin = ctx.lineCap = 'round'; trace(ctx, hl.pts);
      ctx.strokeStyle = 'rgba(12,21,32,0.25)'; ctx.lineWidth = 11 * k / ppm; ctx.stroke();
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 9 * k / ppm; ctx.stroke();
      ctx.strokeStyle = hl.color; ctx.lineWidth = 5.4 * k / ppm; ctx.stroke();
    }
    ctx.restore();
    ctx.save(); ctx.translate(R, R);
    const place = (px: number, pz: number) => { const dx = (px - x) * ppm, dz = (pz - z) * ppm; return [dx * cos - dz * sin, dx * sin + dz * cos] as const; };
    if (this.food) { const [fx, fy] = place(this.food.x, this.food.z); if (Math.hypot(fx, fy) < R - 8 * k) this.cutlery(ctx, fx, fy, k); }
    // regard du joueur
    const beam = ctx.createRadialGradient(0, 0, 0, 0, 0, 58 * k); beam.addColorStop(0, 'rgba(255,90,31,0.42)'); beam.addColorStop(1, 'rgba(255,90,31,0)');
    ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, 58 * k, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5); ctx.fill();
    // nord, sur le bord
    const rim = R - 11 * k; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(sin * rim, -cos * rim, 9 * k, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `700 ${14 * k}px "Barlow Condensed"`; ctx.fillText('N', sin * rim, -cos * rim + 0.5);
    // amis : à leur place, ou ramenés au bord dans leur direction
    for (const m of mates) {
      const [mx, my] = place(m.x, m.z), d = Math.hypot(mx, my), s = d > rim ? rim / d : 1, r = (s < 1 ? 8.5 : 9.5) * Math.max(k, 0.8);
      ctx.fillStyle = m.color; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2 * k;
      ctx.beginPath(); ctx.arc(mx * s, my * s, r, 0, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK; ctx.font = `700 ${r * 1.45}px "Barlow Condensed"`; ctx.fillText(m.name[0].toUpperCase(), mx * s, my * s + 0.5);
    }
    // flèche du joueur
    ctx.scale(k, k); ctx.fillStyle = '#ff5a1f'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2.4; ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(12,21,32,0.45)'; ctx.shadowBlur = 5 * dpr;
    ctx.beginPath(); ctx.moveTo(0, -13); ctx.lineTo(9, 10); ctx.lineTo(0, 5); ctx.lineTo(-9, 10); ctx.closePath(); ctx.stroke(); ctx.shadowBlur = 0; ctx.fill();
    ctx.restore();
  }
}
