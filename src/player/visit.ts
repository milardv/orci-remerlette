import * as THREE from 'three';
import type { Audio } from '../audio';
import type { Input } from '../input';
import type { Avatar } from './avatar';
import { rideOf } from './rides';
import type { Action } from '../settings';
import { buildOf } from './build';
import { ENOUGH, type Tipsy } from './tipsy';
import { Gear, type Rest, type Slope } from './gear';
import { BITES, FRIES, Snack } from '../world/snack';
import { toLocal, toWorld, worldHeading, type Chalet } from '../world/chalet';

const { lerp, clamp, smoothstep, smootherstep } = THREE.MathUtils;
const UP = THREE.Object3D.DEFAULT_UP;
const POUR = 4.2, FRY = 3.4;
/** Place debout devant le transat (m), puis durée des gestes : poser le sac, s'asseoir, se relever (s). */
const FRONT = 0.78, BAG = 1.05, SIT = 2.3, RISE = 1.9;
/** Durée d'une bouchée (s), instant où elle est prise, bouchées en tout. */
const BITE = { beer: { time: 2.5, at: 0.5, total: 7 }, fries: { time: 1.9, at: 0.6, total: FRIES }, panini: { time: 2.3, at: 0.46, total: BITES } };
export type Order = keyof typeof BITE;

export interface Ground extends Slope {
  soft(x: number, z: number): number;            // épaisseur de neige meuble 0..1
  block(p: THREE.Vector3, r: number): void;      // arbres, rochers, autres bâtiments
  print(x: number, z: number, dx: number, dz: number): void;
  solid(p: THREE.Vector3, r: number): boolean;   // murs que la caméra ne traverse pas
}
export interface Prompt { title: string; sub: string; key?: Action; alt?: Choice | Choice[]; }
interface Choice { key: Action; title: string; }

/** Chope pleine au bout du bras droit levé, pour la figure ivre. */
export function raiseMug(mug: THREE.Object3D, avatar: Avatar, k: number) {
  mug.visible = k > 0.12; if (!mug.visible) return;
  const [liquid, foam] = mug.children; liquid.visible = foam.visible = true; liquid.scale.set(1, 0.12, 1); liquid.position.y = 0.03; foam.position.y = 0.15; foam.scale.set(1, 1.2, 1);
  avatar.root.getWorldQuaternion(mug.quaternion); avatar.grip(0).decompose(mug.position, turned, size); mug.position.sub(size.set(-0.052, 0.07, 0.012).applyQuaternion(mug.quaternion));
}
const turned = new THREE.Quaternion(), size = new THREE.Vector3();

/** Le joueur à pied : marche, skis sur l'épaule, restaurant de Rocherousse, bière en terrasse. */
export class Visit {
  readonly pos = new THREE.Vector3();
  heading = 0;
  prompt: Prompt | null = null;
  message: { title: string; sub: string; drunk?: boolean } | null = null;
  /** Le joueur vient de rechausser. */
  leaving = false;
  /** Reste à boire ou à manger, 0..1, et de quoi il s'agit. */
  level = 0; item: Order = 'beer';
  private snack: Snack; private meal = new THREE.Group(); private chew = 0;
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private q2 = new THREE.Quaternion(); private side = new THREE.Vector3(); private fwd = new THREE.Vector3(); private rest = new THREE.Vector3(); private lips = new THREE.Vector3();
  private speed = 0; private gait = 0;
  private seat: { p: THREE.Vector3; h: number; t: number; stage: 'go' | 'bag' | 'sit' | 'rest' | 'rise' | 'take'; from: THREE.Vector3 } | null = null;
  private low = 0; private stoop = 0;               // 0 debout, 1 allongé dans le transat ; penché vers le sac
  private bag = new THREE.Group(); private bagLow = new THREE.Box3(); private bagOn = new THREE.Matrix4(); private bagAt = new THREE.Matrix4(); private bagPut = 0;
  private order = -1;                             // secondes depuis la commande
  private shown = 0; private holding = 0;
  private sip = -1;
  private camera = new THREE.Vector3();
  private savour = 0;                             // la caméra passe devant pour montrer le geste
  private aside = 0;                              // la caméra s'écarte pour montrer le serveur
  private front = 0; private near1 = 0;           // et se rapproche du transat
  private glide = false;                          // la caméra repart de sa place actuelle
  private fresh = true; private step = 0; private dim = 1; private time = 0;
  private probe = new THREE.Vector3();
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private hand = new THREE.Vector3();

  readonly gear: Gear;
  private walkTo: { then: 'on' | 'take' } | null = null;   // retour auprès des skis plantés
  private warned = 0;

  constructor(private chalet: Chalet, private avatar: Avatar, private audio: Audio, private ground: Ground, private tipsy: Tipsy) {
    this.gear = new Gear(avatar, audio, ground); this.snack = new Snack(this.meal); this.bag.matrixAutoUpdate = false; this.bag.visible = false; chalet.hero.parent?.add(this.meal, this.bag); this.meal.visible = false;
  }

  get seated() { return !!this.seat; }
  get inside() { return this.chalet.indoor(this.pos.x, this.pos.z); }

  /** On peut quitter ses skis autour du chalet. */
  near(p: THREE.Vector3) {
    const q = toLocal(p.x, p.z);
    return Math.hypot(q.x + 7, q.z - 16) < 30 || (Math.abs(q.x) < 34 && Math.abs(q.z) < 32);
  }

  /** À pied, skis sur l'épaule ; ou depuis les skis, en déchaussant. */
  start(p: THREE.Vector3, heading: number, off?: Rest) {
    this.pos.copy(p); this.heading = heading;
    this.speed = 0; this.unseat(); this.order = -1; this.sip = -1; this.level = this.shown = this.holding = 0;
    this.leaving = false; this.fresh = true; this.walkTo = null;
    this.glide = !!off;
    if (off) this.gear.takeOff(p, heading, off);
    else { this.pos.y = this.ground.height(p.x, p.z); this.gear.shoulder(); }
  }

  /** La place de poser les skis à côté (`side` : -1 à droite, 1 à gauche) ? */
  room(p: THREE.Vector3, heading: number, side: number) {
    const q = Gear.beside(p, heading, side * 0.45, this.b), x = q.x, z = q.z;
    if (this.chalet.floorAt(x, z) !== null) return false;
    this.ground.block(q, 0.35);
    return Math.hypot(q.x - x, q.z - z) < 0.05;
  }

  stop() {
    this.gear.hide(); this.walkTo = null;
    this.chalet.hero.visible = this.meal.visible = false;
    this.chalet.serving = 0;
    this.avatar.shade(1); this.dim = 1;
    this.unseat(); this.prompt = null;
  }

  private distance(x: number, z: number) { const p = toLocal(this.pos.x, this.pos.z); return Math.hypot(p.x - x, p.z - z); }

  update(dt: number, inp: Input) {
    this.time += dt;
    this.prompt = null; this.message = null; this.warned -= dt;
    const { chalet, gear } = this, act = inp.hit('lift');
    if (gear.busy) { this.handling(dt, inp); return; }
    if (this.walkTo) this.returning(dt);
    else if (this.seat) this.sitting(dt, inp, act); else this.walking(dt, inp, act);
    if (gear.busy) { this.handling(0, inp); return; }
    this.pouring(dt);

    // gorgée
    if (this.level > 0 && this.order < 0 && this.sip < 0 && (!this.seat || this.seat.stage === 'rest') && inp.hit('jump')) this.sip = 0;
    if (this.sip >= 0) {
      const before = this.sip, { time, at, total } = BITE[this.item]; this.sip += dt / time;
      if (before < at && this.sip >= at) {
        if (this.item === 'beer') this.audio.gulp(); else { this.audio.crunch(); this.chew = 1.5; } this.level = Math.max(0, this.level - 1 / total);
        if (this.level < 0.02) {
          this.level = 0;
          this.message = this.item === 'beer' ? this.young ? { title: 'Bien frais !', sub: 'Jus de pomme terminé' } : { title: 'Santé !', sub: 'Verre vide', drunk: true } : { title: 'Un délice', sub: this.item === 'fries' ? 'Barquette vide, il ne reste que le sel' : 'Plus une miette' };
        }
      }
      if (this.sip >= 1) this.sip = -1;
    }
    if (this.order < 0) this.shown += (this.level - this.shown) * (1 - Math.exp(-dt * 5));
    const carry = this.order < 0 && (this.level > 0 || this.sip >= 0);
    this.holding += ((carry ? 1 : 0) - this.holding) * (1 - Math.exp(-dt * 8));
    this.chew = Math.max(0, this.chew - dt);
    this.pose(); this.stow();
    this.serve();
    this.dim += ((this.inside ? 0.62 : 1) - this.dim) * (1 - Math.exp(-dt * 4)); this.avatar.shade(this.dim);
    const attended = this.order >= 0 || (!this.seat && this.distance(...chalet.plan.bar) < 2.2);
    chalet.serving += ((attended ? 1 : 0) - chalet.serving) * (1 - Math.exp(-dt * 4));
  }

  /** Chausse, déchausse, skis plantés ou repris : le geste mène, le joueur attend. */
  private handling(dt: number, inp: Input) {
    const { gear } = this;
    const done = gear.update(dt * (inp.fast ? 2.5 : 1), this.time);
    this.pos.copy(this.avatar.root.position);
    const kind = this.avatar.mount?.ride.id, clips = !kind || kind === 'snowboard';
    this.prompt = { title: '', sub: gear.move === 'on' || done === 'on' ? clips ? 'Chausse en cours' : 'Tu prends place' : gear.move === 'off' ? clips ? 'Déchausse en cours' : 'Tu mets pied à terre' : '' };
    if (!this.prompt.sub) this.prompt = null;
    if (!done) return;
    if (done === 'on') { this.leaving = true; return; }
    this.pos.copy(gear.stand); this.speed = 0;
    const { the, id } = rideOf(this.avatar.look), ski = id === 'ski';
    if (done === 'off') this.message = gear.rest === 'planted' ? { title: 'À pied', sub: ski ? 'Tes skis restent plantés ici' : `Tu laisses ${the} ici` } : { title: 'À pied', sub: ski ? 'Skis sur l\'épaule' : `Tu portes ${the}` };
  }

  private returning(dt: number) {
    const { pos, gear } = this, dx = gear.stand.x - pos.x, dz = gear.stand.z - pos.z, d = Math.hypot(dx, dz);
    const near = d < 0.06, aim = near ? gear.heading : Math.atan2(dx, dz);
    const turn = Math.atan2(Math.sin(aim - this.heading), Math.cos(aim - this.heading));
    this.heading += turn * (1 - Math.exp(-dt * 9));
    this.speed = near ? 0 : Math.min(1.9, 0.5 + d * 3);
    const move = Math.min(d, this.speed * dt);
    if (d > 0) { pos.x += dx / d * move; pos.z += dz / d * move; }
    pos.y += (this.ground.height(pos.x, pos.z) - pos.y) * (1 - Math.exp(-dt * 14));
    this.gait += move * 4.3; this.footfall(false);
    if (!near || Math.abs(turn) > 0.04) return;
    const { then } = this.walkTo!; this.walkTo = null; this.heading = gear.heading; this.speed = 0;
    if (then === 'on') gear.putOn(gear.stand.clone(), gear.heading); else gear.take();
  }

  private footfall(wood: boolean) {
    const step = Math.floor(this.gait / Math.PI);
    if (step === this.step) return;
    this.step = step;
    if (wood) { this.audio.step(); return; }
    this.audio.play('boot-snow', 0.32 + Math.random() * 0.1, 0.88 + Math.random() * 0.24);
    const s = step % 2 ? 0.12 : -0.12, dx = Math.sin(this.heading), dz = Math.cos(this.heading);
    this.ground.print(this.pos.x + dz * s, this.pos.z - dx * s, dx, dz);
  }

  private walking(dt: number, inp: Input, act: boolean) {
    const { chalet, pos } = this;
    const busy = this.order >= 0;
    const want = busy ? 0 : ((inp.push ? 1 : 0) - (inp.brake ? 0.55 : 0)) * (inp.tuck ? 3.6 : 1.9);
    const { tipsy } = this, moving = Math.min(1, Math.abs(this.speed));
    if (!busy) this.heading -= (inp.steer * 2.5 + moving * (0.75 * tipsy.k * tipsy.wander + 1.5 * tipsy.lurch)) * dt;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * 9));
    const floor = chalet.floorAt(pos.x, pos.z);
    const drag = floor === null ? 1 - 0.45 * this.ground.soft(pos.x, pos.z) : 1;
    const move = this.speed * drag * (1 + 0.35 * tipsy.k * Math.sin(tipsy.t * 1.7)) * dt, reel = (tipsy.k * 0.35 * Math.cos(tipsy.t * 1.15) * moving + 0.9 * tipsy.lurch) * dt, dx = Math.sin(this.heading), dz = Math.cos(this.heading);
    const from = this.a.copy(pos);
    // on titube : le corps part de côté et les pieds rattrapent
    pos.x += dx * move - dz * reel; pos.z += dz * move + dx * reel;
    chalet.push(pos, 0.27);
    if (floor === null) this.ground.block(pos, 0.3);
    const loaded = this.gear.rest === 'shoulder';
    if (loaded && chalet.floorAt(pos.x, pos.z) !== null) {
      pos.x = from.x; pos.z = from.z; this.speed = 0;
      if (this.warned <= 0) { this.warned = 4; this.message = { title: 'Pas de matériel sur la terrasse', sub: 'Pose-le dehors avant d\'entrer' }; }
    }
    const y = chalet.floorAt(pos.x, pos.z) ?? this.ground.height(pos.x, pos.z);
    pos.y = this.fresh ? y : pos.y + (y - pos.y) * (1 - Math.exp(-dt * 14));
    // le pas suit la distance réellement parcourue
    this.gait += Math.hypot(pos.x - from.x, pos.z - from.z) * Math.sign(this.speed || 1) * 4.3;
    this.footfall(floor !== null);
    if (busy) return;

    const { gear } = this, wear = act || inp.hit('skis');
    if (loaded) {
      this.prompt = { title: rideOf(this.avatar.look).on, sub: '', key: 'skis', alt: { key: 'jump', title: this.avatar.mount ? 'Le poser' : 'Les planter' } };
      if (!wear && !inp.hit('jump')) return;
      if (!this.room(pos, this.heading, -1)) this.message = { title: 'Pas la place ici', sub: 'Avance un peu, à l\'écart des obstacles' };
      else if (wear) gear.putOn(pos, this.heading); else gear.plant(pos, this.heading);
      return;
    }
    const skiD = Math.hypot(pos.x - gear.planted.x, pos.z - gear.planted.z);
    if (skiD < 2.4) {
      this.prompt = { title: rideOf(this.avatar.look).on, sub: '', key: 'skis', alt: this.level > 0 ? undefined : { key: 'jump', title: this.avatar.mount ? 'Le reprendre' : 'Sur l\'épaule' } };
      const take = this.level <= 0 && inp.hit('jump');
      if (wear || take) { this.walkTo = { then: wear ? 'on' : 'take' }; this.level = 0; this.sip = -1; }
      return;
    }
    if (this.level <= 0 && this.sip < 0 && this.distance(...chalet.plan.bar) < 1.7) {
      this.prompt = { title: this.young ? 'Jus de pomme' : this.tipsy.glasses ? 'Une autre bière' : 'Bière', sub: this.tipsy.glasses ? `${this.tipsy.glasses} verre${this.tipsy.glasses > 1 ? 's' : ''} sur ${ENOUGH}` : '', alt: [{ key: 'jump', title: 'Frites' }, { key: 'skis', title: 'Panini' }] };
      const want: Order | null = act ? 'beer' : inp.hit('jump') ? 'fries' : inp.hit('skis') ? 'panini' : null;
      if (want === 'beer' && this.tipsy.glasses >= ENOUGH) { this.message = { title: 'Le serveur dit non', sub: 'Cinq verres, ça suffit. Des frites plutôt ?' }; return; }
      if (want) { this.item = want; this.order = this.shown = 0; this.heading = worldHeading(-Math.PI / 2); this.speed = 0; this.audio.clink(); }
      return;
    }
    let seat: [number, number, number] | null = null, best = 1.9;
    for (const s of chalet.plan.seats) { const d = this.distance(s[0], s[1]); if (d < best) { best = d; seat = s; } }
    if (seat) {
      this.prompt = { title: 'S\'asseoir face au soleil', sub: this.level > 0 ? 'Transat libre, à déguster au soleil' : 'Transat libre' };
      if (act) { this.seat = { p: toWorld(seat[0] + 0.17, 0.03, seat[1]), h: worldHeading(seat[2]), t: 0, stage: 'go', from: pos.clone() }; this.speed = 0; this.sip = -1; }
      return;
    }
    if (this.level > 0) this.prompt = { title: '', sub: this.inside ? 'Terrasse au sud, transats libres face au soleil' : 'Un transat libre t\'attend au soleil' };
    else if (skiD < 9 && this.near(pos)) this.prompt = { title: '', sub: 'Entrée sous le pignon de gauche, bar à l\'intérieur' };
  }

  private sitting(dt: number, inp: Input, act: boolean) {
    const s = this.seat!, { pos } = this, fx = Math.sin(s.h), fz = Math.cos(s.h), next = (stage: typeof s.stage) => { s.stage = stage; s.t = 0; };
    const turn = (to: number, k: number) => { const d = Math.atan2(Math.sin(to - this.heading), Math.cos(to - this.heading)); this.heading += d * (1 - Math.exp(-dt * k)); return Math.abs(d); };
    dt *= inp.fast ? 2.2 : 1; s.t += dt;
    if (s.stage === 'go') {
      // contourne le transat, s'arrête devant, dos tourné
      const ox = pos.x - s.p.x, oz = pos.z - s.p.z, ahead = ox * fx + oz * fz, lat = ox * fz - oz * fx, way = lat < 0 ? -1 : 1, clear = ahead > 0.66, wide = Math.abs(lat) > 0.62;
      const [l, a] = clear ? [0, FRONT] : wide ? [way * 0.72, FRONT] : [way * 0.74, Math.min(ahead, -0.7)], dx = s.p.x + fx * a + fz * l - pos.x, dz = s.p.z + fz * a - fx * l - pos.z, d = Math.hypot(dx, dz), near = clear && d < 0.05;
      const go = near ? 0 : Math.min(d, Math.min(1.5, 0.4 + 3 * d) * dt), off = near ? turn(s.h, 7) : turn(d > 0.3 ? Math.atan2(dx, dz) : s.h, 9); this.speed = near ? 0 : Math.min(1.5, 0.4 + 3 * d);
      if (d > 0) { pos.x += dx / d * go; pos.z += dz / d * go; } pos.y += (s.p.y - pos.y) * (1 - Math.exp(-dt * 12)); this.gait += go * 4.3; this.footfall(true);
      if ((near && off < 0.05) || s.t > 6) { this.speed = 0; this.heading = s.h; next('bag'); this.bagLow = this.avatar.bag(this.bag); this.bagPut = 0; }
      return;
    }
    this.heading = s.h;
    if (s.stage === 'bag' || s.stage === 'take') {
      const k = clamp(s.t / BAG, 0, 1); this.stoop = Math.sin(Math.PI * k) ** 1.5; this.bagPut = s.stage === 'bag' ? smoothstep(k, 0.05, 0.62) : 1 - smoothstep(k, 0.38, 0.95);
      if (k === 1) { this.stoop = 0; if (s.stage === 'bag') next('sit'); else { this.unseat(); return; } }
    } else if (s.stage !== 'rest') {
      const k = clamp(s.t / (s.stage === 'sit' ? SIT : RISE), 0, 1); this.low = s.stage === 'sit' ? k : 1 - k;
      if (s.stage === 'sit' && s.t - dt < SIT * 0.5 && s.t >= SIT * 0.5) this.audio.step();
      if (k === 1) next(s.stage === 'sit' ? 'rest' : 'take');
    }
    // les pieds ne bougent pas : c'est le bassin qui recule vers la toile
    const slide = FRONT - 0.5 * smootherstep(this.low, 0, 0.62) - (FRONT - 0.5) * smootherstep(this.low, 0.5, 1); pos.set(s.p.x + fx * slide, s.p.y, s.p.z + fz * slide);
    if (s.stage !== 'rest') return;
    this.prompt = { title: 'Se lever', sub: this.level > 0 ? '' : 'Le comptoir est à l\'intérieur' };
    if (act || inp.push) {
      this.sip = -1; next('rise');
    }
  }

  private unseat() { this.seat = null; this.low = this.stoop = 0; this.bag.visible = false; }

  /** Le sac passe de l'épaule au plancher, à côté du transat ; la main gauche le tient. */
  private stow() {
    const s = this.seat, on = !!s && s.stage !== 'go'; this.bag.visible = on; if (!on) return;
    const { avatar, bagPut: k, bagLow: { min, max } } = this, fx = Math.sin(s.h), fz = Math.cos(s.h), lat = 0.6, ahead = 0.42, p = this.a, v = this.b;
    this.bagOn.copy(avatar.back); this.bagOn.decompose(p, this.q, v);
    this.q2.setFromAxisAngle(UP, s.h + 2.7); this.rest.set(s.p.x + fx * ahead + fz * lat, s.p.y - 0.045 - min.y, s.p.z + fz * ahead - fx * lat).add(this.side.set(0, 0, -(min.z + max.z) / 2).applyQuaternion(this.q2));
    p.lerp(this.rest, k); p.x += fz * 0.22 * Math.sin(Math.PI * k); p.z -= fx * 0.22 * Math.sin(Math.PI * k); this.bag.matrix.compose(p, this.q.slerp(this.q2, k), v.set(1, 1, 1)); this.bag.matrixWorldNeedsUpdate = true;
    const w = this.stoop > 0.05 && (this.holding < 0.05 || this.item === 'beer') ? smoothstep(this.stoop, 0.05, 0.4) : 0;
    if (w > 0) avatar.reach(1, this.hand.set(0, max.y - 0.03, (min.z + max.z) / 2).applyMatrix4(this.bag.matrix), w, this.b.set(0.7, -0.5, -0.4));
  }

  /** Le serveur tire la bière puis pose le verre sur le comptoir. */
  private pouring(dt: number) {
    if (this.order < 0) return;
    const before = this.order; this.order += dt;
    if (this.item !== 'beer') {
      if (!before) this.audio.sizzle(FRY - 0.8);
      if (before < FRY && this.order >= FRY) this.audio.step();
      this.shown = 1;
      if (this.order > FRY + 0.9) { this.order = -1; this.level = 1; this.message = { title: 'Bon appétit !', sub: this.item === 'fries' ? 'Bien dorées, à manger en terrasse' : 'Tout juste sorti du gril' }; }
      else this.prompt = { title: '', sub: this.item === 'fries' ? 'Tes frites sortent du bain…' : 'Ton panini grille…' };
      return;
    }
    if (before < 0.7 && this.order >= 0.7) this.audio.pour(POUR - 1.3);
    if (before < POUR + 0.5 && this.order >= POUR + 0.5) this.audio.clink();
    this.shown = smoothstep(this.order, 0.8, POUR - 0.4);
    if (this.order > POUR + 1) {
      this.order = -1; this.level = 1;
      this.message = { title: 'Et voilà !', sub: 'À boire en terrasse, au soleil' };
    } else this.prompt = { title: '', sub: this.young ? 'Le serveur sert ton jus de pomme…' : 'Le serveur tire ta bière…' };
  }

  /** Pose le verre ou l'assiette dans la main, puis plie le bras pour que le geste finisse aux lèvres. */
  private serve() {
    const { hero, liquid, foam } = this.chalet, { item, meal } = this, out = this.order >= 0 || this.holding > 0.05;
    hero.visible = out && item === 'beer'; meal.visible = out && item !== 'beer'; if (!out) return;
    if (item === 'beer') {
      const n = this.shown;
      liquid.visible = foam.visible = n > 0.015;
      liquid.scale.set(0.9 + 0.1 * n, Math.max(0.001, n * 0.12), 0.9 + 0.1 * n);
      liquid.position.y = 0.03;
      foam.position.y = 0.03 + n * 0.12;
      foam.scale.set(0.82 + 0.18 * n, 0.5 + 0.7 * n, 0.82 + 0.18 * n);
    } else this.snack.show(item, this.order >= 0 ? 1 : this.level);
    if (this.order >= 0) {
      const ready = item === 'beer' ? POUR : FRY, slide = smoothstep(this.order, ready - 0.2, ready + 0.5), on = item === 'beer' ? hero : meal;
      on.visible = item === 'beer' || this.order > ready - 0.2;
      toWorld(lerp(-8.5, -7.95, slide), 1.115 + (item === 'panini' ? 0.03 : 0) + Math.sin(slide * Math.PI) * 0.1, lerp(-3, -2.8, slide), on.position);
      on.quaternion.setFromAxisAngle(UP, item === 'beer' ? 0 : this.heading + Math.PI / 2);
      this.snack.tray.position.set(0, 0, 0); this.snack.panini.position.set(0, 0, 0); this.snack.panini.quaternion.identity();
      return;
    }
    const { avatar, holding: w } = this, { side, fwd, rest, lips } = this;
    avatar.root.updateWorldMatrix(true, true);
    fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading)); side.set(-fwd.z, 0, fwd.x);          // droite du skieur
    const yaw = this.q2.setFromAxisAngle(UP, this.heading), bob = 0.008 * Math.sin(this.gait * 2) * Math.min(1, Math.abs(this.speed)); avatar.mouth(lips);
    // place au repos, devant la poitrine, repérée depuis la bouche : elle suit la posture debout comme allongée
    const rests = (x: number, y: number, z: number) => rest.copy(lips).addScaledVector(side, x).addScaledVector(fwd, z).addScaledVector(UP, y + bob);
    const k = this.lift(), arc = Math.sin(Math.PI * k);
    if (item === 'beer') {
      rests(0.15, lerp(-0.44, -0.32, this.low), lerp(0.17, 0.33, this.low));
      // plus le verre est vide, plus il faut le lever
      const tilt = k * k * lerp(0.6, 0.42, this.low) + smoothstep(k, 0.75, 1) * 0.62 * (1 - this.level), q = hero.quaternion.setFromAxisAngle(side, tilt).multiply(yaw);
      // le bord du verre, côté visage, vient se poser sur la lèvre
      this.a.set(0, 0.163, -0.038).applyQuaternion(q); lips.sub(this.a).addScaledVector(fwd, 0.004);
      hero.position.lerpVectors(rest, lips, k).addScaledVector(fwd, 0.05 * arc).addScaledVector(side, 0.02 * arc);
      this.hand.set(-0.052, 0.07, 0.012).applyQuaternion(q).add(hero.position); avatar.reach(0, this.hand, w, this.b.set(-0.55, -0.75, -0.1));
      return;
    }
    meal.position.set(0, 0, 0); meal.quaternion.identity();
    if (item === 'panini') {
      const { panini } = this.snack, tip = this.snack.tip(this.level);
      rests(0.03, lerp(-0.36, -0.28, this.low), lerp(0.2, 0.36, this.low));
      // l'avant du panini regarde la bouche, un peu relevé vers elle
      const q = panini.quaternion.setFromAxisAngle(side, lerp(-0.15, -0.32, k)).multiply(this.q.setFromAxisAngle(UP, this.heading + Math.PI + lerp(0.5, 0.06, k)));
      this.a.set(0, 0, tip - 0.016).applyQuaternion(q); lips.sub(this.a);
      panini.position.lerpVectors(rest, lips, k).addScaledVector(fwd, 0.04 * arc);
      this.hand.set(0.05, -0.012, -0.06).applyQuaternion(q).add(panini.position); avatar.reach(0, this.hand, w, this.b.set(-0.6, -0.7, -0.1));
      this.hand.set(-0.05, -0.012, -0.045).applyQuaternion(q).add(panini.position); avatar.reach(1, this.hand, w, this.b.set(0.6, -0.7, -0.1));
      return;
    }
    // barquette dans la main gauche ; la droite pioche, porte à la bouche, redescend
    const { tray, fry } = this.snack, s = this.sip < 0 ? 0 : this.sip, dip = smoothstep(s, 0, 0.18) * (1 - smoothstep(s, 0.2, 0.34)), up = smoothstep(s, 0.24, 0.56) * (1 - smoothstep(s, 0.66, 0.95));
    rests(-0.05, lerp(-0.38, -0.3, this.low), lerp(0.2, 0.36, this.low)); tray.position.copy(rest); tray.quaternion.copy(yaw).multiply(this.q.setFromAxisAngle(this.a.set(1, 0, 0), -0.12));
    this.hand.set(0.03, -0.028, 0).applyQuaternion(tray.quaternion).add(tray.position); avatar.reach(1, this.hand, w, this.b.set(0.6, -0.75, -0.1));
    const pinch = rests(0.15, lerp(-0.36, -0.28, this.low), lerp(0.17, 0.33, this.low)); this.a.copy(tray.position).addScaledVector(UP, 0.135).addScaledVector(side, 0.03); pinch.lerp(this.a, dip);
    this.a.copy(lips).addScaledVector(fwd, 0.085).addScaledVector(UP, -0.045).addScaledVector(side, 0.02); pinch.lerp(this.a, up); avatar.reach(0, pinch, w, this.b.set(-0.7, -0.6, -0.1));
    fry.visible = s > 0.2 && s < BITE.fries.at;
    if (fry.visible) {
      // tenue par un bout, l'autre vers les lèvres
      this.b.copy(lips).sub(pinch).normalize().lerp(UP, 1 - up).normalize(); fry.quaternion.setFromUnitVectors(UP, this.b); fry.position.copy(pinch).addScaledVector(this.b, 0.062);
    }
  }

  /** Un enfant est servi sans alcool. */
  private get young() { return buildOf(this.avatar.look).child > 0; }
  private lift() { if (this.sip < 0) return 0; const { at } = BITE[this.item]; return smoothstep(this.sip, 0, at - 0.12) * (1 - smoothstep(this.sip, at + 0.14, 0.97)); }

  private pose() {
    const root = this.avatar.root;
    root.position.copy(this.pos); root.position.y -= 0.045;
    root.quaternion.setFromAxisAngle(UP, this.heading);
    const { tipsy } = this; if (tipsy.k && this.low < 1) { root.rotateZ(tipsy.roll * (1 - this.low)); root.rotateX(tipsy.pitch * (1 - this.low)); root.rotateY(0.5 * tipsy.joy * Math.sin(tipsy.t * 9) * (1 - this.low)); }
    this.avatar.pose({
      mode: this.seat && this.seat.stage !== 'go' ? 'lounge' : 'walk', settle: this.low, stoop: this.stoop, gait: this.gait, pace: clamp(Math.abs(this.speed) / 2.1, 0, 1.25),
      hold: this.holding, sip: this.item === 'beer' ? this.lift() * (0.7 + 0.9 * (1 - this.level)) : 0, nod: tipsy.nod * (1 - this.lift()) + (this.chew > 0 ? 0.03 * Math.sin(this.chew * 17) * Math.min(1, this.chew * 2) : 0), crouch: 0, lean: 0, tuck: 0, pole: 0, t: this.time, joy: this.sip < 0 && this.order < 0 ? tipsy.joy : 0,
    });
    this.gear.carry(this.gait);
  }

  /** Caméra à l'épaule, serrée à l'intérieur, qui ne traverse pas les murs. */
  view(cam: THREE.PerspectiveCamera, dt: number, yaw: number, pitch: number, zoom: number, first: boolean) {
    this.avatar.body.visible = !first;
    if (first) {
      this.avatar.eyePose(cam.position, cam.quaternion);
      cam.quaternion.setFromAxisAngle(UP, this.heading + Math.PI + yaw);
      cam.rotateX(-pitch - 0.04);
      cam.position.addScaledVector(this.a.set(Math.sin(this.heading), 0, Math.cos(this.heading)), 0.08);
      this.fresh = true;
      return;
    }
    const room = this.inside;
    this.near1 += ((this.seat ? 1 : 0) - this.near1) * (1 - Math.exp(-dt * 2.5));
    const show = this.gear.move === 'on' || this.gear.move === 'off';
    this.aside += ((this.order >= 0 ? 0.6 : show ? 1.15 : 0) - this.aside) * (1 - Math.exp(-dt * 3));
    if (this.sip >= 0) this.savour = 2.2;
    this.savour = Math.abs(this.speed) > 0.3 ? 0 : Math.max(0, this.savour - dt);
    this.front += ((this.savour > 0 ? 1 : 0) - this.front) * (1 - Math.exp(-dt * 3.2));
    const a = this.heading + yaw + lerp(lerp(this.aside, 0.5, this.near1), -2.05, this.front);
    const el = clamp((this.seat || room ? 0.2 : 0.3) + pitch, -0.25, 1.35);
    const dist = lerp(lerp(room ? 2.3 : 3.7, lerp(3, 2.5, this.low), this.near1), 1.75, this.front) * clamp(zoom, 0.6, 2);
    const head = this.a.copy(this.pos); head.y += lerp(1.5, 0.95, smootherstep(this.low, 0, 1));
    const want = this.b.set(head.x - Math.sin(a) * Math.cos(el) * dist, head.y + Math.sin(el) * dist, head.z - Math.cos(a) * Math.cos(el) * dist);
    want.lerpVectors(head, want, Math.max(0.12, this.chalet.clear(head, want) - 0.03));
    if (!room) for (let t = 0.15; t <= 1; t += 0.085) if (this.ground.solid(this.probe.lerpVectors(head, want, t), 0.4)) { want.lerpVectors(head, want, Math.max(0.12, t - 0.12)); break; }
    want.y = Math.max(want.y, (this.chalet.floorAt(want.x, want.z) ?? this.ground.height(want.x, want.z)) + 0.35);
    if (this.chalet.indoor(want.x, want.z)) want.y = Math.min(want.y, this.pos.y + 2.55);
    if (this.glide) { this.glide = this.fresh = false; this.camera.copy(cam.position); }
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 9);
    this.fresh = false;
    cam.position.copy(this.camera.lerp(want, k));
    // cadrage décalé : le verre et la vue restent dégagés
    head.addScaledVector(this.b.set(-Math.cos(a), 0, Math.sin(a)), lerp(0.32, 0.55, this.low));
    head.addScaledVector(this.b.set(Math.sin(a), 0, Math.cos(a)), 1.2 * (1 - this.front));
    head.y -= lerp(0.12, 0.02, this.low);
    cam.lookAt(head);
  }
}
