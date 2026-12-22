import type { Loaded } from '../world/data';
import { DIFF_COLOR } from '../world/pistes';
import type { LiftRuntime } from '../world/lifts';

export const RESTAURANT = 'Chalet de Roche Rousse';

/** Plan des pistes : fond estompé du relief + pistes + remontées, rendu une fois dans un canvas. */
export class PisteMap {
  readonly base: HTMLCanvasElement;
  readonly size = 2048;
  readonly half: number;

  constructor(private L: Loaded, private lifts: LiftRuntime[]) {
    this.half = L.near.half;
    this.base = this.paint(this.size);
  }

  /** Dessine le fond : ombrage et arbres pour le plan, sol nu sans remontées pour la carte en relief. */
  paint(S: number, relief = false) {
    const { L, lifts } = this;
    const c = document.createElement('canvas'); c.width = c.height = S;
    const g = c.getContext('2d')!;
    const img = g.createImageData(S, S);
    const hf = L.near, n = hf.n, step = (n - 1) / S;
    const sx = Math.sin(2.4), sz = Math.cos(2.4);
    for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
      const x = Math.min(n - 2, Math.floor(i * step)), z = Math.min(n - 2, Math.floor(j * step));
      const h = hf.data[z * n + x], hx = hf.data[z * n + x + 1] - h, hz = hf.data[(z + 1) * n + x] - h;
      const shade = relief ? 0.93 : Math.max(0, Math.min(1, 0.72 + (hx * sx + hz * sz) * 0.08));
      const alt = Math.min(1, Math.max(0, (h - 1300) / 1600));
      const k = (j * S + i) * 4;
      img.data[k] = 205 * shade + 40 * alt; img.data[k + 1] = 218 * shade + 30 * alt; img.data[k + 2] = 235 * shade + 20;
      img.data[k + 3] = 255;
      // courbes de niveau tous les 100 m
      if (Math.floor(h / 100) !== Math.floor((h + hx) / 100) || Math.floor(h / 100) !== Math.floor((h + hz) / 100)) {
        img.data[k] *= 0.88; img.data[k + 1] *= 0.9; img.data[k + 2] *= 0.94;
      }
    }
    g.putImageData(img, 0, 0);
    g.scale(S / this.size, S / this.size);
    // forêts
    const t = L.trees; g.fillStyle = 'rgba(44,80,58,0.55)';
    for (let i = 0; !relief && i < t.length; i += 6 * 2) { const [px, pz] = this.px(t[i], t[i + 2]); g.fillRect(px - 1.4, pz - 1.4, 2.8, 2.8); }
    // bâtiments
    g.fillStyle = 'rgba(90,70,60,0.9)';
    for (const b of L.world.buildings) {
      g.beginPath(); b.pts.forEach(([x, z], k) => { const [px, pz] = this.px(x, z); if (k) g.lineTo(px, pz); else g.moveTo(px, pz); }); g.fill();
    }
    // pistes
    g.lineCap = 'round'; g.lineJoin = 'round';
    const order = [...L.world.pistes].sort((a, b) => a.difficulty - b.difficulty);
    for (const p of order) {
      g.strokeStyle = p.kind === 'connection' ? 'rgba(60,60,60,0.6)' : DIFF_COLOR[p.difficulty];
      g.lineWidth = p.kind === 'connection' ? 2 : 5;
      if (p.area) { g.fillStyle = DIFF_COLOR[p.difficulty] + '55'; }
      g.beginPath(); p.pts.forEach(([x, z], k) => { const [px, pz] = this.px(x, z); if (k) g.lineTo(px, pz); else g.moveTo(px, pz); });
      if (p.area) g.fill(); else g.stroke();
    }
    if (relief) return c;
    // remontées
    for (const l of lifts) {
      const pts = l.data.pts;
      g.strokeStyle = '#111'; g.lineWidth = 3; g.setLineDash(l.kind === 'drag' ? [10, 5] : []);
      g.beginPath(); pts.forEach(([x, , z], k) => { const [px, pz] = this.px(x, z); if (k) g.lineTo(px, pz); else g.moveTo(px, pz); }); g.stroke();
      g.setLineDash([]);
      for (const [x, , z] of [pts[0], pts[pts.length - 1]]) { const [px, pz] = this.px(x, z); g.fillStyle = '#111'; g.fillRect(px - 4, pz - 4, 8, 8); }
    }
    // restaurant d'altitude
    for (const p of L.world.pois) if (p.name === RESTAURANT) {
      const [px, pz] = this.px(p.x, p.z);
      g.fillStyle = '#ff5a1f'; g.strokeStyle = '#fff'; g.lineWidth = 3;
      g.beginPath(); g.arc(px, pz, 10, 0, 7); g.fill(); g.stroke();
      g.lineWidth = 2.2;
      g.beginPath(); g.moveTo(px - 3.2, pz - 5); g.lineTo(px - 3.2, pz + 5);
      g.moveTo(px - 5, pz - 5); g.lineTo(px - 5, pz - 1.5); g.lineTo(px - 1.4, pz - 1.5); g.lineTo(px - 1.4, pz - 5);
      g.moveTo(px + 3.4, pz + 5); g.lineTo(px + 3.4, pz - 5); g.lineTo(px + 1.6, pz - 1); g.lineTo(px + 3.4, pz + 0.4); g.stroke();
    }
    return c;
  }


  px(x: number, z: number): [number, number] { return [(x + this.half) / (2 * this.half) * this.size, (z + this.half) / (2 * this.half) * this.size]; }

  /** Amis à placer sur la mini-carte. */
  mates: () => { x: number; z: number; heading: number; color: string; name: string }[] = () => [];

  /** Mini-carte tournée selon le cap du joueur. */
  /** Tracé d'une piste, nord en haut ; `span` : largeur montrée (m). */
  outline(canvas: HTMLCanvasElement, pts: [number, number][], x: number, z: number, span: number, color: string) {
    const g = canvas.getContext('2d')!, W = canvas.width, H = canvas.height, scale = Math.min(W, H) / (span / (2 * this.half) * this.size), [cx, cy] = this.px(x, z);
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#dfe7f0'; g.fillRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.scale(scale, scale); g.translate(-cx, -cy); g.drawImage(this.base, 0, 0);
    const at = pts.map(p => this.px(p[0], p[1]));
    g.lineJoin = g.lineCap = 'round';
    for (const [c, w] of [['#ffffff', 11], [color, 6]] as const) { g.beginPath(); at.forEach(([a, b], i) => { if (i) g.lineTo(a, b); else g.moveTo(a, b); }); g.strokeStyle = c; g.lineWidth = w / scale; g.stroke(); }
    [at[0], at[at.length - 1]].forEach(([a, b], i) => { g.beginPath(); g.arc(a, b, 9 / scale, 0, 7); g.fillStyle = i ? '#0c1520' : '#ff5a1f'; g.fill(); g.strokeStyle = '#fff'; g.lineWidth = 3 / scale; g.stroke(); });
  }

  drawMini(ctx: CanvasRenderingContext2D, x: number, z: number, heading: number, zoomM = 700, hl?: { pts: [number, number][]; color: string }) {
    const W = ctx.canvas.width, H = ctx.canvas.height;
    ctx.save();
    ctx.clearRect(0, 0, W, H);
    ctx.beginPath(); ctx.arc(W / 2, H / 2, W / 2 - 2, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = '#dfe7f0'; ctx.fillRect(0, 0, W, H);
    const scale = W / (zoomM / (2 * this.half) * this.size);
    ctx.translate(W / 2, H / 2);
    ctx.rotate(Math.PI + heading);
    ctx.scale(scale, scale);
    const [px, pz] = this.px(x, z);
    ctx.drawImage(this.base, -px, -pz);
    // piste en cours : surlignée
    if (hl && hl.pts.length > 1) {
      ctx.translate(-px, -pz);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.beginPath();
      hl.pts.forEach(([hx, hz], i) => { const [a, b] = this.px(hx, hz); if (i) ctx.lineTo(a, b); else ctx.moveTo(a, b); });
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 9 / scale; ctx.stroke();
      ctx.strokeStyle = hl.color; ctx.lineWidth = 5 / scale; ctx.stroke();
    }
    ctx.restore();
    // amis : à leur place, ou ramenés au bord dans leur direction
    const turn = Math.PI + heading, unit = scale * this.size / (2 * this.half), reach = W / 2 - 15;
    for (const m of this.mates()) {
      const dx = (m.x - x) * unit, dz = (m.z - z) * unit, d = Math.hypot(dx, dz), k = d > reach ? reach / d : 1;
      ctx.save();
      ctx.translate(W / 2 + (dx * Math.cos(turn) - dz * Math.sin(turn)) * k, H / 2 + (dx * Math.sin(turn) + dz * Math.cos(turn)) * k);
      ctx.fillStyle = m.color; ctx.strokeStyle = '#0c1520'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, k < 1 ? 9 : 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#0c1520'; ctx.font = '700 14px "Barlow Condensed"'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(m.name[0].toUpperCase(), 0, 1);
      ctx.restore();
    }
    // flèche du joueur
    ctx.save(); ctx.translate(W / 2, H / 2);
    ctx.fillStyle = '#ff5a1f'; ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, -11); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
    // nord
    ctx.save(); ctx.translate(W / 2, H / 2); ctx.rotate(Math.PI + heading);
    ctx.fillStyle = '#fff'; ctx.font = '700 15px "Barlow Condensed"'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('N', 0, -(W / 2 - 14));
    ctx.restore();
  }
}
