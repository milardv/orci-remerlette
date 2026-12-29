import * as THREE from 'three';
import type { Input } from '../../input';
import { Course } from '../../world/courses';
import type { Avatar } from '../avatar';
import { clockOf, gear, Glide, guest, lay, nf, Outing, recline, type Terrain, UP, Wake } from './outing';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const GAP = 1.13, OVER = 1.3, RUN = 'Mézelle', HANDS = [new THREE.Vector3(-0.31, 0.24, 0), new THREE.Vector3(0.31, 0.24, 0)];
interface Sledge { model: THREE.Object3D; who: Avatar | null; w: number; v: number; lost: boolean; joy: number; hold: number; at: THREE.Vector3; h: number; seed: number; }

/** Train de luges à la queue leu leu : la tête choisit la trace, la queue encaisse les coups de fouet. */
export class Snake extends Outing {
  readonly id = 'snake'; readonly gate; private course: Course; private glide: Glide; private wake = new Wake(0.25, 200); private train: Sledge[] = []; private me = 0; private s = 0; private phase: 'wait' | 'run' | 'stop' | 'done' = 'wait';
  private top = 0; private kept = 0; private falls = 0; private out = 0; private worst = 0; private down = 0; private mark = 0; private clock = 0; private laugh = 0; private spot = { x: 0, z: 0 }; private n = new THREE.Vector3(); private last = 0;
  constructor(w: Terrain) {
    super(w); this.hour = 17.45; this.quiet = true; const r = w.runs.find(r => r.name === RUN) ?? w.runs[0]; this.course = new Course(r.name, r.difficulty, r.half, r.pts, 0); const p = this.course.at(16); this.gate = { x: p.x, z: p.z, h: Math.atan2(p.dx, p.dz) };
    this.glide = new Glide(w, { friction: 0.045, drag: 0.0108, turn: 0.85, grip: 5.6, radius: 0.5 });
  }
  protected async build() {
    const k = await gear(), n = this.w.light ? 6 : 10;
    for (let i = 0; i < n; i++) { const model = k.Luge.clone(true); this.group.add(model); this.train.push({ model, who: null, w: 0, v: 0, lost: false, joy: 0, hold: 0, at: new THREE.Vector3(), h: 0, seed: Math.random() * 9 }); }
    for (let i = 0; i < n - 1; i++) { const a = guest(i + 20); a.root.visible = false; this.group.add(a.root); this.guests.push(a); if (i > 3) a.root.traverse(o => { o.castShadow = false; }); }
  }
  private guests: Avatar[] = [];
  protected begin() {
    const { train, gate, w } = this; this.me = this.option === 1 ? train.length - 1 : 0; let g = 0; train.forEach((t, i) => { t.who = i === this.me ? null : this.guests[g++]; t.w = t.v = t.joy = t.hold = 0; t.lost = false; }); for (const a of this.guests) a.root.visible = true;
    this.glide.place(gate.x, gate.z, gate.h); this.glide.heading = gate.h; this.wake.reset(gate.x, gate.z, gate.h, GAP * train.length + 6); this.wake.forget();
    this.phase = 'wait'; this.s = 16; this.top = this.falls = this.out = this.worst = this.down = this.mark = this.clock = 0; this.kept = train.length - 1; this.laugh = 3; w.play('giggle', 0.5, 1, 0, 0.6);
  }
  get hint() { return []; }

  update(dt: number, inp: Input, rider: Avatar) {
    this.t += dt; const { glide: g, course, train, w } = this, lead = this.me === 0, on = this.phase === 'run'; let steer = 0, brake = 0, pull = 0;
    if (this.phase === 'wait') { brake = 1; this.ask = { title: lead ? 'Donner le départ' : 'Je suis bien accroché', key: 'lift' }; if (this.t > 0.4 && (inp.hit('lift') || inp.hit('jump') || inp.push)) { this.phase = 'run'; this.ask = null; w.play('giggle', 0.6); } }
    else if (on) {
      this.clock += dt; const near = course.project(g.pos.x, g.pos.z, this.s - 30, this.s + 40); if (near.d < course.half + 30) this.s = Math.max(this.s, near.s);
      if (lead) { steer = inp.steer; brake = inp.brake ? 0.75 : 0; pull = (inp.push || inp.tuck) && g.speed < 4 ? 1.6 : 0; }
      else {
        // la tête dessine de grands virages, de plus en plus joueurs
        const look = course.at(this.s + 9 + g.speed * 0.8), side = Math.sin(this.s / 13) * Math.min(course.half * 0.6, 3.5 + this.s * 0.012), x = look.x + look.dz * side, z = look.z - look.dx * side, turn = Math.atan2(x - g.pos.x, z - g.pos.z) - g.heading;
        steer = clamp(-Math.atan2(Math.sin(turn), Math.cos(turn)) * 2.4, -1, 1); brake = g.speed > 13 ? 0.5 : 0; pull = g.speed < 4 ? 1.6 : 0;
      }
      if (near.d > course.half + 1.5) this.out += dt;
      if (this.down > 0) { brake = 1.4; pull = 0; if ((this.down -= dt) <= 0) { const m = train[this.me]; m.w = m.v = 0; m.lost = false; w.toast('Raccroché', 'Ils t\'ont attendu'); } }
      if (this.s > course.length - 26) this.phase = 'stop';
    } else brake = 1.3;
    g.update(dt, { steer, brake, pull }); this.speed = g.speed; this.top = Math.max(this.top, g.speed); this.heading = g.heading; this.wake.push(g.pos.x, g.pos.z);
    if (g.hit > 2.5) { w.shake(Math.min(1, g.hit / 8)); w.play('slam', Math.min(0.8, g.hit * 0.1)); for (const t of train) t.v += (Math.random() - 0.5) * g.hit * 0.5; }
    train.forEach((t, i) => this.follow(dt, t, i, i === this.me ? rider : t.who!, i === this.me && !lead ? inp.steer : 0));
    const mine = train[this.me]; this.pos.copy(mine.at); this.vel.copy(g.vel); this.last = damp(this.last, Math.abs(g.rate) * g.speed, 6, dt);
    if (this.phase === 'stop' && g.speed < 0.4) this.finish(lead);
    // traces des patins et rires
    this.mark += g.speed * dt; if (this.mark > 0.5) { this.mark = 0; const s = Math.sin(g.heading), c = Math.cos(g.heading); for (const k of [-0.2, 0.2]) w.stamp(g.pos.x + c * k, g.pos.z - s * k, s, c, 0.5, 0.05, 0.9, 0.2); }
    if ((this.laugh -= dt * smoothstep(g.speed, 3, 12) * (1 + this.last * 0.4)) <= 0) { this.laugh = 4 + Math.random() * 5; w.play('giggle', 0.45, 0.95 + Math.random() * 0.15, (Math.random() - 0.5) * 0.8); }
    this.noise.glide = Math.min(1, g.speed / 12); this.noise.scrape = Math.min(0.7, brake * 0.5 * smoothstep(g.speed, 0.5, 5) + this.last * 0.05);
    const swing = Math.abs(mine.w) / OVER, tail = Math.max(...train.map(t => t.lost ? 0 : Math.abs(t.w))) / OVER, f = this.frame; f.at.copy(mine.at); f.yaw = lead ? g.heading : mine.h; f.dist = lead ? 5 + train.length * 0.85 : 5.6; f.tilt = (lead ? 0.5 : 0.32) - Math.atan(g.grade) * 0.7; f.up = 0.7; f.ahead = 3 + g.speed * 0.2; f.fov = 12 * Math.min(1, g.speed / 14);
    this.status = this.phase === 'done' ? null : lead ? { title: `${this.kept} passagers`, sub: `${nf(Math.max(0, course.length - 26 - this.s))} m · ne les perds pas en route`, gauge: 'Fouet', k: Math.min(1, tail), low: tail > 0.72 } : { title: this.down > 0 ? 'Décroché !' : 'Dernière luge', sub: `${nf(Math.max(0, course.length - 26 - this.s))} m · penche-toi contre le coup de fouet`, gauge: 'Fouet', k: Math.min(1, swing), low: swing > 0.72 };
  }

  /** Une luge suit la trace de la précédente ; plus elle est loin, plus elle part au large dans les virages. */
  private follow(dt: number, t: Sledge, i: number, who: Avatar, lean: number) {
    const { w, wake, spot, glide: g } = this, d = i * GAP + 0.01, a = wake.at(d + 1.6, spot) && Math.atan2(wake.dir.x, wake.dir.z), { x, z } = wake.at(d, spot), h = Math.atan2(wake.dir.x, wake.dir.z), bend = Math.atan2(Math.sin(h - a), Math.cos(h - a)) / 1.6, far = (i / this.train.length) ** 1.15, v = g.speed;
    if (!(t.lost && who !== null && i !== this.me)) this.w.normal(x, z, this.n, 1);
    t.v += (-bend * v * v * 1.9 * far - t.w * 5.2 - t.v * 1.7 - lean * 5.2 * Math.min(1, v / 5)) * dt; t.w = clamp(t.w + t.v * dt, -2, 2); if (i === 0) t.w = t.v = 0; if (i === this.me) this.worst = Math.max(this.worst, Math.abs(t.w));
    const X = x + Math.cos(h) * t.w, Z = z - Math.sin(h) * t.w; t.at.set(X, w.height(X, Z), Z); t.h = h - clamp(t.v * 0.05, -0.3, 0.3); t.model.position.copy(t.at); lay(t.model.quaternion, this.n, t.h, clamp(-t.w * 0.16, -0.3, 0.3));
    const wild = Math.abs(t.w) > OVER;
    if (wild && !t.lost && this.phase === 'run') {
      t.lost = true; w.shake(i === this.me ? 0.8 : 0.2); w.play('slam', 0.5, 1.1); w.puff(t.at, 24);
      if (i === this.me) { this.down = 2.6; this.falls++; w.toast('Décroché', 'Le train freine pour t\'attendre'); w.play('giggle', 0.7); }
      else { this.kept--; w.toast('Passager perdu', this.kept ? `Il en reste ${this.kept}` : 'Tu es seul sur ta luge'); this.left.set(who, t.at.clone().addScaledVector(this.n, 0.05)); t.hold = t.h; }
    }
    if (t.lost && i !== this.me) { const p = this.left.get(who)!; who.root.position.copy(p); who.root.rotation.set(0, t.hold + 0.6, 0); recline(who, this.t, { hip: 0.2, back: -0.1, foot: [0.24, 0.06, 0.62], fwd: 0.05, joy: 0.6 + 0.4 * Math.sin(this.t * 2 + t.seed) }); return; }
    who.root.position.copy(t.at); who.root.quaternion.copy(t.model.quaternion); if (t.lost) { who.root.quaternion.multiply(ROLL.setFromAxisAngle(FWD, Math.sin(Math.min(1, this.down / 1.6) * Math.PI) * 1.3)); }
    const glee = i !== this.me && v > 7 && Math.abs(t.w) < 0.3 && Math.sin(this.t * 0.7 + t.seed) > 0.75 ? 1 : 0; t.joy = damp(t.joy, glee, 5, dt); const bob = 0.02 * Math.sin(this.t * 17 + i) * Math.min(1, v / 9);
    recline(who, this.t + t.seed, { hip: 0.27 + bob, back: -0.2, foot: [0.19, i ? 0.3 : 0.27, 0.66], fwd: lerp(-0.12, 0.1, Math.min(1, v / 14)), lean: clamp(t.w * 0.45 + g.rate * v * 0.05 + lean * 0.25, -0.6, 0.6), twist: 0, joy: t.joy, hands: HANDS, into: t.model });
  }
  private left = new Map<Avatar, THREE.Vector3>();

  private finish(lead: boolean) {
    this.phase = 'done'; const all = this.train.length - 1, kmh = this.top * 3.6; this.w.play('cheer', 0.8);
    const stars = lead ? [{ on: this.kept === all, label: 'Train complet' }, { on: kmh >= 44, label: '44 km/h' }, { on: this.out < 1.5, label: 'Dans la piste' }] : [{ on: !this.falls, label: 'Jamais lâché' }, { on: this.worst < 0.95, label: 'Bien calé' }, { on: this.falls < 2, label: 'Du premier coup' }];
    this.result = { title: lead ? `${this.kept} sur ${all}` : this.falls ? `Lâché ${this.falls} fois` : 'Bien accroché', note: `${nf(this.course.length / 1000, 1)} km en ${clockOf(this.clock)}, ${nf(kmh)} km/h en pointe`, stars, mark: (lead ? this.kept : all - this.falls) * 1000 - this.clock, shown: lead ? `${this.kept} sur ${all}, ${clockOf(this.clock)}` : clockOf(this.clock) };
  }
  eye(pos: THREE.Vector3, quat: THREE.Quaternion) { const t = this.train[this.me]; if (!t) return false; quat.copy(t.model.quaternion); pos.copy(t.at).add(this.n.set(0, 0.95, -0.12).applyQuaternion(quat)); quat.multiply(ROLL.setFromAxisAngle(SIDE, 0.12)); return true; }
}
const ROLL = new THREE.Quaternion(), FWD = new THREE.Vector3(0, 0, 1), SIDE = new THREE.Vector3(1, 0, 0); void UP;
