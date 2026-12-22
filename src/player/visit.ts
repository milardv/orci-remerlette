import * as THREE from 'three';
import type { Audio } from '../audio';
import type { Input } from '../input';
import type { Avatar } from './avatar';
import { toLocal, toWorld, worldHeading, type Chalet } from '../world/chalet';

const { lerp, clamp, smoothstep } = THREE.MathUtils;
const UP = THREE.Object3D.DEFAULT_UP;
const SIPS = 7, POUR = 4.2;

export interface Ground {
  height(x: number, z: number): number;          // surface de la neige
  soft(x: number, z: number): number;            // épaisseur de neige meuble 0..1
  block(p: THREE.Vector3, r: number): void;      // arbres, rochers, autres bâtiments
  print(x: number, z: number, dx: number, dz: number): void;
}
export interface Prompt { title: string; sub: string; }

/** Le joueur à pied : marche, restaurant de Rocherousse, bière en terrasse. */
export class Visit {
  readonly pos = new THREE.Vector3();
  heading = 0;
  prompt: Prompt | null = null;
  message: { title: string; sub: string } | null = null;
  /** Le joueur vient de rechausser. */
  leaving = false;
  /** Reste de bière, 0..1. */
  level = 0;
  private speed = 0; private gait = 0;
  private seat: { p: THREE.Vector3; h: number; t: number } | null = null;
  private order = -1;                             // secondes depuis la commande
  private shown = 0; private holding = 0;
  private sip = -1;
  private camera = new THREE.Vector3();
  private aside = 0;                              // la caméra s'écarte pour montrer le serveur
  private fresh = true; private step = 0; private dim = 1; private time = 0;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private hand = new THREE.Vector3();

  constructor(private chalet: Chalet, private avatar: Avatar, private audio: Audio, private ground: Ground) {}

  get skis() { return this.chalet.ownSkis.position; }
  get seated() { return !!this.seat; }
  get inside() { return this.chalet.indoor(this.pos.x, this.pos.z); }

  /** On peut quitter ses skis autour du chalet. */
  near(p: THREE.Vector3) {
    const q = toLocal(p.x, p.z);
    return Math.hypot(q.x + 7, q.z - 16) < 30 || (Math.abs(q.x) < 34 && Math.abs(q.z) < 32);
  }

  start(p: THREE.Vector3, heading: number) {
    this.pos.copy(p); this.heading = heading;
    this.speed = 0; this.seat = null; this.order = -1; this.sip = -1; this.level = this.shown = this.holding = 0;
    this.leaving = false; this.fresh = true;
    // les skis restent plantés à côté, spatules en l'air
    const s = this.chalet.ownSkis;
    s.position.set(p.x + Math.cos(heading) * 0.9, 0, p.z - Math.sin(heading) * 0.9);
    s.position.y = this.ground.height(s.position.x, s.position.z);
    s.rotation.y = heading + Math.PI;
    s.visible = true;
    this.avatar.equipped = false;
    this.audio.clack();
  }

  stop() {
    this.chalet.ownSkis.visible = false;
    this.chalet.hero.visible = false;
    this.chalet.serving = 0;
    this.avatar.equipped = true;
    this.avatar.shade(1); this.dim = 1;
    this.seat = null; this.prompt = null;
  }

  private distance(x: number, z: number) { const p = toLocal(this.pos.x, this.pos.z); return Math.hypot(p.x - x, p.z - z); }

  update(dt: number, inp: Input) {
    this.time += dt;
    this.prompt = null; this.message = null;
    const { chalet } = this, act = inp.hit('lift');
    if (this.seat) this.sitting(dt, inp, act); else this.walking(dt, inp, act);
    this.pouring(dt);

    // gorgée
    if (this.level > 0 && this.order < 0 && this.sip < 0 && inp.hit('jump')) this.sip = 0;
    if (this.sip >= 0) {
      const before = this.sip; this.sip += dt / 2.1;
      if (before < 0.42 && this.sip >= 0.42) {
        this.audio.gulp(); this.level = Math.max(0, this.level - 1 / SIPS);
        if (this.level < 0.02) {
          this.level = 0;
          this.message = { title: 'Santé !', sub: this.seat ? 'Verre vide, le soleil est toujours là' : 'Verre vide, le bar est ouvert' };
        }
      }
      if (this.sip >= 1) this.sip = -1;
    }
    if (this.order < 0) this.shown += (this.level - this.shown) * (1 - Math.exp(-dt * 5));
    const carry = this.order < 0 && (this.level > 0 || this.sip >= 0);
    this.holding += ((carry ? 1 : 0) - this.holding) * (1 - Math.exp(-dt * 8));
    this.pose();
    this.glass();
    this.dim += ((this.inside ? 0.62 : 1) - this.dim) * (1 - Math.exp(-dt * 4)); this.avatar.shade(this.dim);
    const attended = this.order >= 0 || (!this.seat && this.distance(...chalet.plan.bar) < 2.2);
    chalet.serving += ((attended ? 1 : 0) - chalet.serving) * (1 - Math.exp(-dt * 4));
  }

  private walking(dt: number, inp: Input, act: boolean) {
    const { chalet, pos } = this;
    const busy = this.order >= 0;
    const want = busy ? 0 : ((inp.push ? 1 : 0) - (inp.brake ? 0.55 : 0)) * (inp.tuck ? 3.6 : 1.9);
    if (!busy) this.heading -= inp.steer * dt * 2.5;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * 9));
    const floor = chalet.floorAt(pos.x, pos.z);
    const drag = floor === null ? 1 - 0.45 * this.ground.soft(pos.x, pos.z) : 1;
    const move = this.speed * drag * dt, dx = Math.sin(this.heading), dz = Math.cos(this.heading);
    const from = this.a.copy(pos);
    pos.x += dx * move; pos.z += dz * move;
    chalet.push(pos, 0.27);
    if (floor === null) this.ground.block(pos, 0.3);
    const y = chalet.floorAt(pos.x, pos.z) ?? this.ground.height(pos.x, pos.z);
    pos.y = this.fresh ? y : pos.y + (y - pos.y) * (1 - Math.exp(-dt * 14));
    // le pas suit la distance réellement parcourue
    this.gait += Math.hypot(pos.x - from.x, pos.z - from.z) * Math.sign(this.speed || 1) * 4.3;
    const step = Math.floor(this.gait / Math.PI);
    if (step !== this.step) {
      this.step = step;
      this.audio.step(floor === null ? 'neige' : 'bois');
      if (floor === null) { const s = step % 2 ? 0.12 : -0.12; this.ground.print(pos.x + dz * s, pos.z - dx * s, dx, dz); }
    }
    if (busy) return;

    const skiD = Math.hypot(pos.x - this.skis.x, pos.z - this.skis.z);
    if (skiD < 2.4) {
      this.prompt = { title: 'Rechausser les skis', sub: 'et repartir sur la piste' };
      if (act) this.leaving = true;
      return;
    }
    if (this.level <= 0 && this.sip < 0 && this.distance(...chalet.plan.bar) < 1.7) {
      this.prompt = { title: 'Commander une bière', sub: 'Pression, servie au comptoir' };
      if (act) { this.order = this.shown = 0; this.heading = worldHeading(-Math.PI / 2); this.speed = 0; this.audio.clink(); }
      return;
    }
    let seat: [number, number, number] | null = null, best = 1.9;
    for (const s of chalet.plan.seats) { const d = this.distance(s[0], s[1]); if (d < best) { best = d; seat = s; } }
    if (seat) {
      this.prompt = { title: 'S\'asseoir face au soleil', sub: this.level > 0 ? 'Transat libre, bière en main' : 'Transat libre' };
      if (act) { this.seat = { p: toWorld(seat[0] + 0.17, 0.03, seat[1]), h: worldHeading(seat[2]), t: 0 }; this.speed = 0; }
      return;
    }
    if (this.level > 0) this.prompt = { title: '', sub: this.inside ? 'Terrasse au sud, transats libres face au soleil' : 'Un transat libre t\'attend au soleil' };
    else if (skiD < 9) this.prompt = { title: '', sub: 'Entrée sous le pignon de gauche, bar à l\'intérieur' };
  }

  private sitting(dt: number, inp: Input, act: boolean) {
    const s = this.seat!;
    s.t = Math.min(1, s.t + dt * 1.6);
    this.pos.lerp(s.p, 1 - Math.exp(-dt * 7));
    this.heading += Math.atan2(Math.sin(s.h - this.heading), Math.cos(s.h - this.heading)) * (1 - Math.exp(-dt * 7));
    if (s.t < 1) return;
    this.prompt = { title: 'Se lever', sub: this.level > 0 ? '' : 'Autre bière au comptoir' };
    if (act || inp.push) {
      this.seat = null;
      const p = toLocal(s.p.x, s.p.z);
      toWorld(p.x - 1.1, 0, p.z, this.pos);
    }
  }

  /** Le serveur tire la bière puis pose le verre sur le comptoir. */
  private pouring(dt: number) {
    if (this.order < 0) return;
    const before = this.order; this.order += dt;
    if (before < 0.7 && this.order >= 0.7) this.audio.pour(POUR - 1.3);
    if (before < POUR + 0.5 && this.order >= POUR + 0.5) this.audio.clink();
    this.shown = smoothstep(this.order, 0.8, POUR - 0.4);
    if (this.order > POUR + 1) {
      this.order = -1; this.level = 1;
      this.message = { title: 'Et voilà !', sub: 'À boire en terrasse, au soleil' };
    } else this.prompt = { title: '', sub: 'Le serveur tire ta bière…' };
  }

  private glass() {
    const { hero, liquid, foam } = this.chalet;
    hero.visible = this.order >= 0 || this.holding > 0.05;
    if (!hero.visible) return;
    const n = this.shown;
    liquid.visible = foam.visible = n > 0.015;
    liquid.scale.set(0.9 + 0.1 * n, Math.max(0.001, n * 0.12), 0.9 + 0.1 * n);
    liquid.position.y = 0.03;
    foam.position.y = 0.03 + n * 0.12;
    foam.scale.set(0.82 + 0.18 * n, 0.5 + 0.7 * n, 0.82 + 0.18 * n);
    if (this.order >= 0) {
      const slide = smoothstep(this.order, POUR - 0.2, POUR + 0.5);
      toWorld(lerp(-8.5, -7.95, slide), 1.115 + Math.sin(slide * Math.PI) * 0.1, lerp(-3, -2.8, slide), hero.position);
      hero.rotation.set(0, 0, 0);
      return;
    }
    this.avatar.root.updateWorldMatrix(true, true);
    this.avatar.launchHand(this.hand);
    const tip = this.lift();
    const f = this.a.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    hero.position.copy(this.hand).addScaledVector(f, 0.05 * (1 - tip)).addScaledVector(UP, -0.05);
    hero.quaternion.setFromAxisAngle(this.b.set(-f.z, 0, f.x), tip * (0.75 + 0.6 * (1 - n)));
  }

  private lift() { return this.sip < 0 ? 0 : smoothstep(this.sip, 0, 0.3) * (1 - smoothstep(this.sip, 0.66, 0.95)); }

  private pose() {
    const root = this.avatar.root;
    root.position.copy(this.pos); root.position.y -= 0.045;
    root.quaternion.setFromAxisAngle(UP, this.heading);
    this.avatar.pose({
      mode: this.seat ? 'lounge' : 'walk', gait: this.gait, pace: clamp(Math.abs(this.speed) / 2.1, 0, 1.25),
      hold: this.holding, sip: this.lift(), crouch: 0, lean: 0, tuck: 0, pole: 0, t: this.time,
    });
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
    this.aside += ((this.order >= 0 ? 0.6 : 0) - this.aside) * (1 - Math.exp(-dt * 3));
    const a = this.heading + yaw + (this.seat ? 0.5 : this.aside);
    const el = clamp((this.seat || room ? 0.2 : 0.3) + pitch, -0.25, 1.35);
    const dist = (this.seat ? 2.5 : room ? 2.3 : 3.7) * clamp(zoom, 0.6, 2);
    const head = this.a.copy(this.pos); head.y += this.seat ? 0.95 : 1.5;
    const want = this.b.set(head.x - Math.sin(a) * Math.cos(el) * dist, head.y + Math.sin(el) * dist, head.z - Math.cos(a) * Math.cos(el) * dist);
    want.lerpVectors(head, want, Math.max(0.12, this.chalet.clear(head, want) - 0.03));
    want.y = Math.max(want.y, (this.chalet.floorAt(want.x, want.z) ?? this.ground.height(want.x, want.z)) + 0.35);
    if (this.chalet.indoor(want.x, want.z)) want.y = Math.min(want.y, this.pos.y + 2.55);
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * 9);
    this.fresh = false;
    cam.position.copy(this.camera.lerp(want, k));
    // cadrage décalé : le verre et la vue restent dégagés
    head.addScaledVector(this.b.set(-Math.cos(a), 0, Math.sin(a)), this.seat ? 0.55 : 0.32);
    head.addScaledVector(this.b.set(Math.sin(a), 0, Math.cos(a)), 1.2);
    head.y -= this.seat ? 0.02 : 0.12;
    cam.lookAt(head);
  }
}
