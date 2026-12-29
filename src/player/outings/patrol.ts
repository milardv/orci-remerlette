import * as THREE from 'three';
import type { Input } from '../../input';
import { Course } from '../../world/courses';
import type { Avatar } from '../avatar';
import { Beacon, gear, nf, Outing, type Skis, type Terrain } from './outing';

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const RUN = 'Les Bouquetins', OPEN = 9, FROM = 8.25, RATE = 45 / 60 / 270, REACH = 5.5;
type Kind = 'stake' | 'net' | 'snow' | 'sign';
interface Stop { kind: Kind; s: number; side: number; title: string; act: string; doing: string; time: number; }
/** Tournée d'ouverture, du haut vers le bas : place le long de la piste et côté (m). */
const STOPS: Stop[] = [
  { kind: 'stake', s: 0.1, side: 0.7, title: 'Jalon couché par le vent', act: 'Replanter le jalon', doing: 'Encore un coup', time: 2.2 },
  { kind: 'net', s: 0.3, side: -0.72, title: 'Filet affaissé', act: 'Relever le filet', doing: 'Tends bien les piquets', time: 2.8 },
  { kind: 'snow', s: 0.52, side: 0.25, title: 'Sonde de neige', act: 'Sonder le manteau', doing: 'Lecture en cours', time: 2.4 },
  { kind: 'stake', s: 0.74, side: -0.7, title: 'Jalon arraché', act: 'Replanter le jalon', doing: 'Encore un coup', time: 2.2 },
  { kind: 'sign', s: 0.965, side: 0.45, title: 'Panneau d\'ouverture', act: 'Ouvrir la piste', doing: 'On retourne le panneau', time: 1.8 },
];
interface Job extends Stop { x: number; z: number; h: number; done: number; node: THREE.Group; move: (k: number) => void; }

/** Pisteur d'un jour : ouvrir une piste avant les premiers clients. */
export class Patrol extends Outing {
  readonly id = 'patrol'; readonly gate; private course: Course; private jobs: Job[] = []; private beacon: Beacon; private i = 0; private k = 0; private busy = false; private hour_ = FROM; private falls = 0; private down = false; private knocks = 0; private me = { x: 0, z: 0, h: 0 }; private hand = new THREE.Vector3(); private hint_ = new THREE.Vector3();
  constructor(w: Terrain) { super(w); this.hour = 8.45; this.quiet = this.skis = true; const r = w.runs.find(r => r.name === RUN) ?? w.runs[0]; this.course = new Course(r.name, r.difficulty, r.half, r.pts, 0); const a = this.course.at(10); this.gate = { x: a.x, z: a.z, h: Math.atan2(a.dx, a.dz) }; this.beacon = new Beacon(w, 3.4); }
  protected async build() {
    const k = await gear(), { w } = this; this.group.add(this.beacon.group);
    for (const stop of STOPS) {
      const a = this.course.at(this.course.length * stop.s), h = Math.atan2(a.dx, a.dz); let x = a.x, z = a.z; for (let t = 0; t < 8; t++) { const u = this.course.half * stop.side * (1 - t * 0.12); x = a.x + a.dz * u; z = a.z - a.dx * u; if (w.clear(x, z, 1.2)) break; }
      const node = new THREE.Group(); node.position.set(x, w.height(x, z), z); node.rotation.y = h; this.group.add(node); this.jobs.push({ ...stop, x, z, h, done: 0, node, move: this.prop(stop.kind, node, k) });
    }
  }
  /** Objet à remettre en état ; rend la fonction qui l'anime de 0 à 1. */
  private prop(kind: Kind, node: THREE.Group, k: Record<string, THREE.Object3D>) {
    const mat = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra }), add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = node) => { const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true; to.add(o); return o; };
    if (kind === 'stake') { const o = k.Jalon.clone(true); node.add(o); return (t: number) => { const up = smoothstep(t, 0, 0.35); o.rotation.set((1 - up) * 1.45, 0.4, (1 - up) * 0.3); o.position.y = lerp(0.12, lerp(0.02, -0.38, Math.floor(clamp((t - 0.35) / 0.65, 0, 1) * 3) / 3), up); }; }
    if (kind === 'net') {
      const c = document.createElement('canvas'); c.width = c.height = 64; const p = c.getContext('2d')!; p.strokeStyle = '#ff6a1a'; p.lineWidth = 9; p.strokeRect(0, 0, 64, 64); p.beginPath(); p.moveTo(32, 0); p.lineTo(32, 64); p.moveTo(0, 32); p.lineTo(64, 32); p.stroke(); const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(36, 6);
      const fall = new THREE.Group(); node.add(fall); add(new THREE.PlaneGeometry(9, 1.35, 24, 4).rotateY(Math.PI / 2).translate(0, 0.75, 0), new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.4, transparent: false, side: THREE.DoubleSide, roughness: 0.8 }), fall); for (const z of [-4.5, -1.5, 1.5, 4.5]) add(new THREE.CylinderGeometry(0.022, 0.022, 1.9, 8).translate(0, 0.75, z), mat(0xf2c230), fall);
      return (t: number) => { fall.rotation.z = lerp(1.32, 0, smoothstep(t, 0.05, 0.9)); };
    }
    if (kind === 'snow') {
      const rod = new THREE.Group(); node.add(rod); for (let i = 0; i < 12; i++) add(new THREE.CylinderGeometry(0.014, 0.014, 0.2, 8).translate(0, 0.1 + i * 0.2, 0), mat(i % 2 ? 0xd2321e : 0xf4f4f0, { metalness: 0.2 }), rod); add(new THREE.BoxGeometry(0.9, 0.34, 0.6).translate(0.95, 0.12, 0), mat(0xe8eef6, { roughness: 0.95 })); return (t: number) => { rod.position.y = -1.15 * smoothstep(t, 0.1, 0.7); };
    }
    const face = (title: string, sub: string, color: string) => { const c = document.createElement('canvas'); c.width = 512; c.height = 288; const p = c.getContext('2d')!; p.fillStyle = color; p.fillRect(0, 0, 512, 288); p.strokeStyle = '#fff'; p.lineWidth = 8; p.strokeRect(16, 16, 480, 256); p.fillStyle = '#fff'; p.textAlign = 'center'; p.font = '700 92px "Barlow Condensed", sans-serif'; p.fillText(title, 256, 138); p.font = '600 46px "Barlow Condensed", sans-serif'; p.fillText(sub, 256, 214); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return mat(0xffffff, { map: t }); };
    for (const x of [-0.72, 0.72]) add(new THREE.CylinderGeometry(0.045, 0.045, 2.1, 10).translate(x, 0.95, 0), mat(0x6b4a2e)); const board = new THREE.Group(); board.position.y = 1.55; node.add(board); const edge = mat(0x2a2f36), open = face('PISTE OUVERTE', 'Les Bouquetins', '#1f8a4c'), shut = face('PISTE FERMÉE', 'Danger, travaux', '#c22a1e');
    // on arrive d'en haut : la face visible regarde l'amont
    add(new THREE.BoxGeometry(1.36, 0.76, 0.05), [edge, edge, edge, edge, open, shut] as unknown as THREE.Material, board); return (t: number) => { board.rotation.x = Math.PI * smoothstep(t, 0.15, 0.85); board.rotation.z = Math.PI * +(t > 0.5); };
  }
  protected begin() { this.i = this.k = this.falls = this.knocks = 0; this.busy = this.down = false; this.hour_ = FROM; for (const j of this.jobs) { j.done = 0; j.move(0); } this.beacon.set(this.jobs[0]); }
  get exit() { return { ...this.me }; }
  private get time() { const m = Math.floor(this.hour_ * 60 + 1e-4); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}`; }

  update(dt: number, inp: Input, _rider: Avatar, sk: Skis) {
    this.t += dt; const { w } = this, job = this.jobs[this.i]; this.me.x = sk.pos.x; this.me.z = sk.pos.z; this.me.h = sk.heading; this.ask = null; if (sk.fallen > 0 && !this.down) this.falls++; this.down = sk.fallen > 0; this.beacon.update(sk.pos);
    if (!job) { this.status = null; return; } this.hour_ += RATE * dt; const d = Math.hypot(job.x - sk.pos.x, job.z - sk.pos.z), here = d < REACH && sk.fallen <= 0;
    if (this.busy) {
      if (!here) { this.busy = false; w.toast('Trop loin', 'Reste à côté pour finir'); }
      else { this.k = Math.min(1, this.k + dt / job.time); job.move(this.k); const beat = job.kind === 'sign' ? 1 : 3, knock = Math.floor(this.k * beat + 0.15); if (knock > this.knocks) { this.knocks = knock; w.play('stake', 0.8, 0.94 + 0.05 * knock); w.puff(this.hand.set(job.x, job.node.position.y + 0.1, job.z), 6); }
        if (this.k >= 1) this.next(job); }
    } else if (here && sk.speed < 3) { this.ask = { title: job.act, key: 'lift' }; if (inp.hit('lift')) { this.busy = true; this.k = this.knocks = 0; sk.vel.set(0, 0, 0); sk.speed = 0; } }
    if (this.busy) { sk.speed *= Math.exp(-dt * 8); sk.vel.multiplyScalar(Math.exp(-dt * 8)); }
    const left = this.jobs.length - this.i, late = this.hour_ > OPEN; this.status = this.i >= this.jobs.length ? null : { title: job.title, sub: this.busy ? job.doing : here ? sk.speed < 3 ? job.act : 'Arrête-toi à côté' : `${this.time} · ${nf(d)} m · ${left} ${left > 1 ? 'tâches' : 'tâche'}`, gauge: this.busy ? 'Travail' : 'Avant 9 h', k: this.busy ? this.k : clamp((OPEN - this.hour_) / (OPEN - FROM), 0, 1), low: !this.busy && (late || OPEN - this.hour_ < 0.12), to: here ? null : { x: job.x, z: job.z } };
  }
  private next(job: Job) {
    const { w } = this; job.done = 1; this.busy = false; this.i++; const told: Record<Kind, [string, string]> = { stake: ['Jalon replanté', 'Le bord de piste se voit de loin'], net: ['Filet tendu', 'Prêt à retenir un skieur'], snow: ['32 cm de fraîche, 148 au total', 'Manteau stable, on peut ouvrir'], sign: ['Piste ouverte', 'Les premiers clients arrivent'] }; w.toast(...told[job.kind]); const after = this.jobs[this.i]; this.beacon.set(after ?? null); if (after) { w.play('gate', 0.5); return; }
    w.play('cheer', 0.7); const early = this.hour_ <= OPEN, at = this.time; this.result = { title: `Ouverte à ${at}`, note: `${this.jobs.length} tâches sur ${nf(this.course.length)} m de piste`, mark: this.hour_, less: true, shown: at, stars: [{ on: true, label: 'Tout en ordre' }, { on: early, label: 'Avant 9 h' }, { on: !this.falls, label: 'Sans tomber' }] };
  }
  /** Pendant le travail, les mains vont à l'ouvrage. */
  late(_dt: number, rider: Avatar, limp: boolean) {
    const job = this.jobs[this.i]; rider.worn = { skis: true, poles: !this.busy }; if (!this.busy || limp || !job) return; rider.root.updateMatrixWorld(true); const p = rider.root.position, dx = job.x - p.x, dz = job.z - p.z, l = Math.hypot(dx, dz) || 1, beat = Math.abs(Math.sin(this.k * Math.PI * 3)), y = job.kind === 'sign' ? 1.5 : 1 + 0.25 * beat; for (const i of [0, 1]) rider.reach(i, this.hand.set(p.x + dx / l * 0.5 + dz / l * (i ? 0.12 : -0.12), p.y + y * rider.tall, p.z + dz / l * 0.5 - dx / l * (i ? 0.12 : -0.12)), 1, this.hint_.set(i ? 0.7 : -0.7, -0.5, -0.3));
  }
}
