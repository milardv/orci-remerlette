import * as THREE from 'three';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const MOST = 34, OVER = 0.06;          // éclats de neige à la fois ; débord du cadre, pour qu'il puisse bouger

interface Drop { x: number; y: number; r: number; life: number; age: number; melt: number; turn: number; }
export interface Wear {
  on: boolean; speed: number; powder: number; skid: number; airborne: boolean;
  /** Soleil à l'écran (-1..1), et sa présence dans le champ 0..1. */
  sun: { x: number; y: number; k: number };
  /** Vitesse de rotation de la tête (rad/s). */
  yaw: number; pitch: number;
  /** Enfoncement de la tête à la réception (m). */
  drop: number;
}

/** Masque de ski porté par le joueur : cadre en mousse, écran teinté, neige qui s'y colle et buée à l'arrêt. */
export class Goggles {
  private frame = document.createElement('canvas'); private specks = document.createElement('canvas');
  private glare = document.createElement('i'); private mist = document.createElement('i');
  private drops: Drop[] = []; private c = this.specks.getContext('2d')!;
  private on = false; private fog = 0; private sx = 0; private sy = 0; private warm = 0; private lens = ''; private size = ''; private wait = 0; private owed = 0;
  private flake: HTMLCanvasElement | null = null;

  constructor(private box: HTMLElement) {
    this.glare.className = 'glare'; this.mist.className = 'mist';
    box.append(this.mist, this.specks, this.glare, this.frame);
  }

  /** Paquet de neige reçu en pleine face, 0..1. */
  splash(force: number) { if (this.on) for (let i = Math.round(force * 16); i > 0; i--) this.stick(0.6 + force); }

  private stick(big = 1) {
    if (this.drops.length >= MOST) return;
    // surtout en bas et sur les bords, là où la neige remonte des spatules
    const a = Math.random() * Math.PI * 2, d = 0.35 + 0.6 * Math.sqrt(Math.random());
    this.drops.push({ x: 0.5 + Math.cos(a) * d * 0.5, y: 0.56 + Math.sin(a) * d * 0.44, r: (0.006 + 0.016 * Math.random() ** 2) * big, age: 0, life: 1.1 + Math.random() * 2.4, melt: 0.35 + Math.random() * 0.4, turn: Math.random() * 6 });
  }

  update(dt: number, w: Wear, lens: string) {
    if (w.on !== this.on) { this.on = w.on; this.box.classList.toggle('on', w.on); if (!w.on) { this.drops.length = 0; this.fog = 0; } }
    if (!w.on) return;
    if (lens !== this.lens || this.size !== `${innerWidth}x${innerHeight}`) this.draw(lens);

    // la mousse épouse le visage : elle suit la tête avec un léger retard
    const k = 1 - Math.exp(-dt * 9);
    this.sx += (clamp(w.yaw * 5, -16, 16) - this.sx) * k; this.sy += (clamp(-w.pitch * 5 - w.drop * 190, -20, 20) - this.sy) * k;
    this.frame.style.transform = `translate3d(${this.sx.toFixed(1)}px, ${this.sy.toFixed(1)}px, 0)`;

    // buée : elle monte à l'arrêt après l'effort, l'air la chasse dès qu'on repart
    this.warm = clamp(this.warm + dt * (w.speed > 6 ? 0.08 : -0.02), 0, 1);
    const goal = this.warm * (1 - smoothstep(w.speed, 0.8, 4));
    this.fog += (goal - this.fog) * (1 - Math.exp(-dt * (goal > this.fog ? 0.22 : 1.6)));
    this.mist.style.opacity = (this.fog * 0.85).toFixed(3);

    // reflet du soleil sur l'écran, à l'opposé de sa position
    this.glare.style.opacity = (w.sun.k * 0.75).toFixed(3);
    this.glare.style.transform = `translate3d(${(w.sun.x * 34).toFixed(1)}vw, ${(-w.sun.y * 26).toFixed(1)}vh, 0) rotate(${(w.sun.x * 9).toFixed(1)}deg)`;

    this.owed += dt * smoothstep(w.speed, 5, 18) * (w.airborne ? 0 : 5.5 * w.powder + 7 * w.skid);
    for (; this.owed >= 1; this.owed--) this.stick();
    // vingt images par seconde suffisent pour de la neige qui fond
    this.wait += dt; if (this.wait < 0.05) return;
    this.melt(this.wait, w.speed); this.wait = 0;
  }

  private melt(dt: number, speed: number) {
    const { c, specks: { width: W, height: H } } = this, flake = this.flake ??= sprite();
    c.clearRect(0, 0, W, H);
    this.drops = this.drops.filter(d => (d.age += dt) < d.life);
    for (const d of this.drops) {
      const wet = smoothstep(d.age, d.melt, d.melt + 0.5), left = 1 - smoothstep(d.age, d.life * 0.55, d.life), blow = wet * smoothstep(speed, 3, 25) * dt;
      // fondue, la goutte file vers le bord, poussée par le vent
      d.x += (d.x - 0.5) * blow * 0.9; d.y += ((d.y - 0.45) * blow * 0.9) + wet * dt * 0.012;
      const x = d.x * W, y = d.y * H, r = d.r * W;
      c.globalAlpha = left * (1 - 0.86 * wet);
      c.save(); c.translate(x, y); c.rotate(d.turn); c.drawImage(flake, -r * 1.7, -r * 1.7, r * 3.4, r * 3.4); c.restore();
      if (wet < 0.05) continue;
      c.globalAlpha = left * wet * 0.55;
      const g = c.createRadialGradient(x - r * 0.25, y + r * 0.3, r * 0.1, x, y, r * 0.8);
      g.addColorStop(0, 'rgba(255,255,255,.75)'); g.addColorStop(0.55, 'rgba(210,228,240,.16)'); g.addColorStop(0.9, 'rgba(20,34,50,.5)'); g.addColorStop(1, 'rgba(20,34,50,0)');
      c.fillStyle = g; c.beginPath(); c.arc(x, y, r * 0.8, 0, 7); c.fill();
    }
    c.globalAlpha = 1;
  }

  /** Contour intérieur du cadre : écran large, encoche du nez. */
  private rim(W: number, H: number, inset: number) {
    const p = new Path2D(), tall = H > W, m = Math.min(W, H), x0 = m * (tall ? 0.02 : 0.028) + inset, y0 = m * 0.026 + inset, x1 = W - x0, y1 = H - m * 0.022 - inset, mid = W / 2;
    const r = Math.min((x1 - x0) * 0.17, (y1 - y0) * 0.42), nose = Math.min(W * 0.11, H * 0.22), rise = m * 0.085;
    p.moveTo(mid, y0 - m * 0.012);
    p.bezierCurveTo(lerp(mid, x1, 0.5), y0 - m * 0.012, x1 - r * 0.9, y0, x1 - r * 0.42, y0 + r * 0.24);
    p.bezierCurveTo(x1 + m * 0.004, y0 + r * 0.55, x1, lerp(y0, y1, 0.42), x1, lerp(y0, y1, 0.5));
    p.bezierCurveTo(x1, y1 - r * 0.55, x1 - r * 0.35, y1, x1 - r * 1.15, y1);
    p.bezierCurveTo(lerp(mid + nose, x1, 0.3), y1, mid + nose * 1.02, y1 - rise * 0.12, mid + nose * 0.62, y1 - rise * 0.62);
    p.bezierCurveTo(mid + nose * 0.34, y1 - rise * 1.04, mid - nose * 0.34, y1 - rise * 1.04, mid - nose * 0.62, y1 - rise * 0.62);
    p.bezierCurveTo(mid - nose * 1.02, y1 - rise * 0.12, lerp(mid - nose, x0, 0.3), y1, x0 + r * 1.15, y1);
    p.bezierCurveTo(x0 + r * 0.35, y1, x0, y1 - r * 0.55, x0, lerp(y0, y1, 0.5));
    p.bezierCurveTo(x0, lerp(y0, y1, 0.42), x0 - m * 0.004, y0 + r * 0.55, x0 + r * 0.42, y0 + r * 0.24);
    p.bezierCurveTo(x0 + r * 0.9, y0, lerp(mid, x0, 0.5), y0 - m * 0.012, mid, y0 - m * 0.012);
    p.closePath();
    return p;
  }

  private draw(lens: string) {
    this.lens = lens; this.size = `${innerWidth}x${innerHeight}`;
    // net au pixel ou non, une mousse à deux centimètres de l'œil est floue : une image réduite suffit
    const q = Math.min(1, 1100 / Math.max(innerWidth, innerHeight)), w = Math.round(innerWidth * q), h = Math.round(innerHeight * q), ox = Math.round(w * OVER), oy = Math.round(h * OVER);
    this.specks.width = Math.round(w * 0.75); this.specks.height = Math.round(h * 0.75);
    this.frame.width = w + 2 * ox; this.frame.height = h + 2 * oy;
    const c = this.frame.getContext('2d')!, m = Math.min(w, h), tint = new THREE.Color(lens), rgb = (k: number, a: number) => `rgba(${[tint.r, tint.g, tint.b].map(v => Math.round(255 * clamp(Math.sqrt(v) * k, 0, 1))).join()},${a})`;
    c.translate(ox, oy);
    const open = this.rim(w, h, 0), all = new Path2D(); all.rect(-ox, -oy, w + 2 * ox, h + 2 * oy); all.addPath(open);
    // écran : dense en haut, plus clair vers la neige, et les bords s'assombrissent
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, rgb(0.75, 0.26)); sky.addColorStop(0.34, rgb(0.95, 0.12)); sky.addColorStop(0.7, rgb(1.1, 0.05)); sky.addColorStop(1, rgb(1, 0.13));
    c.fillStyle = sky; c.fill(open);
    c.save(); c.clip(open);
    // tranche de l'écran : liseré irisé puis ombre portée de la monture
    for (let i = 40; i > 0; i--) { c.lineWidth = m * 0.0036 * i; c.strokeStyle = `rgba(6,9,14,${(0.012 + 0.0011 * (40 - i)).toFixed(4)})`; c.stroke(open); }
    // la lumière du haut accroche la tranche, le bas reste dans l'ombre du visage
    const lit = c.createLinearGradient(0, 0, w * 0.25, h);
    lit.addColorStop(0, rgb(1.3, 0.5)); lit.addColorStop(0.22, rgb(1.2, 0.2)); lit.addColorStop(0.6, rgb(1.1, 0.05)); lit.addColorStop(1, rgb(1.2, 0.22));
    for (const [wide, inset] of [[0.011, 0.007], [0.006, 0.007], [0.0025, 0.0125]]) { c.lineWidth = m * wide; c.strokeStyle = lit; c.stroke(this.rim(w, h, m * inset)); }
    c.restore();
    // mousse : trois épaisseurs, la plus proche du visage est la plus sombre
    c.fillStyle = '#07090c'; c.fill(all, 'evenodd');
    c.save(); c.clip(all, 'evenodd');
    for (let i = 12; i > 0; i--) { c.lineWidth = m * 0.008 * i; c.strokeStyle = `rgba(${52 + i},${58 + i},${66 + i},.075)`; c.stroke(open); }
    c.lineWidth = m * 0.005; c.strokeStyle = 'rgba(150,164,178,.32)'; c.stroke(open);
    c.restore();
    // bord flou
    for (let i = 5; i > 0; i--) { c.lineWidth = m * 0.003 * i; c.strokeStyle = 'rgba(8,11,15,.2)'; c.stroke(open); }
    Object.assign(this.frame.style, { left: `${-OVER * 100}%`, top: `${-OVER * 100}%`, width: `${100 + 200 * OVER}%`, height: `${100 + 200 * OVER}%` });
  }
}

/** Petit paquet de neige écrasé : cœur opaque, bord irrégulier. */
function sprite() {
  const cv = document.createElement('canvas'); cv.width = cv.height = 64; const c = cv.getContext('2d')!;
  for (let i = 0; i < 42; i++) {
    const a = i * 2.4, d = 21 * Math.sqrt(i / 42) * (0.75 + 0.5 * Math.abs(Math.sin(i * 12.9))), x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d, r = 11 - 7 * (i / 42), g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(246,250,253,.6)'); g.addColorStop(1, 'rgba(246,250,253,0)'); c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  return cv;
}
