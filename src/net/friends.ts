import * as THREE from 'three';
import type { LiftRuntime, LiftSystem, Guest } from '../world/lifts';
import type { SnowTracks } from '../player/tracks';
import { Avatar } from '../player/avatar';
import { decode } from '../player/look';
import { buildOf, rigOf } from '../player/build';
import { Canopy } from '../player/canopy';
import { rideOf } from '../player/rides';
import { SledModel, sledParts } from '../player/sled';
import type { Player } from './party';

/** Couleurs de veste et de repère, dans l'ordre d'arrivée. */
export const COLORS = ['#ff5a1f', '#22b8ff', '#ffd021', '#8be04a', '#ff5fb3', '#a98bff', '#f4f7fa', '#19c9a3', '#ff9d9d', '#c7a26b'];
export const ACTIVITY = ['En piste', 'Sur une remontée', 'À pied', 'Aux commandes du drone', 'En l\'air', 'Par terre', 'Au restaurant', 'En motoneige de secours'];
const SKIS = 1, POLES = 2, LOOSE = 4, RIDE = 8, HOOK = 16, PAUSED = 32, WAITING = 64, AWAY = 128;
const FAST = 128;                 // sur l'octet de la place occupée : ligne accélérée
const BONES = 16, MOVING = 5, SIZE = 26 + BONES * 6 + MOVING * 6, LATE = 160;   // retard d'affichage (ms)

export interface Local {
  avatar: Avatar; pieces: THREE.Object3D[]; loose: boolean; activity: number; speed: number; paused: boolean; away: boolean;
  ride: { lift: number; s: number; slot: number; bar: number; waiting: boolean; fast: boolean; hook?: THREE.Vector3 } | null;
}

const packet = new Uint8Array(400), view = new DataView(packet.buffer);
const p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
const putQ = (o: number, v: THREE.Quaternion) => {
  const k = v.w < 0 ? -32767 : 32767;
  view.setInt16(o, v.x * k, true); view.setInt16(o + 2, v.y * k, true); view.setInt16(o + 4, v.z * k, true);
};
const getQ = (d: DataView, o: number) => {
  const x = d.getInt16(o, true) / 32767, y = d.getInt16(o + 2, true) / 32767, z = d.getInt16(o + 4, true) / 32767;
  return new THREE.Quaternion(x, y, z, Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z))).normalize();
};
const putP = (o: number, v: THREE.Vector3) => { view.setFloat32(o, v.x, true); view.setFloat32(o + 4, v.y, true); view.setFloat32(o + 8, v.z, true); };
const getP = (d: DataView, o: number) => new THREE.Vector3(d.getFloat32(o, true), d.getFloat32(o + 4, true), d.getFloat32(o + 8, true));
const finite = (v: THREE.Vector3) => Math.abs(v.x) < 6000 && Math.abs(v.y) < 6000 && Math.abs(v.z) < 6000;

/** Neige accumulée chez soi : retirée à l'envoi, ajoutée à la réception, car chacun règle la sienne. */
let heap: (x: number, z: number) => number = () => 0;
export function onHeap(f: typeof heap) { heap = f; }
const laid = new THREE.Vector3(), under = (v: THREE.Vector3) => laid.set(v.x, v.y - heap(v.x, v.z), v.z);

/** Attitude complète du joueur local : articulations, matériel et remontée. */
export function pack(l: Local): Uint8Array<ArrayBuffer> {
  const { avatar, ride } = l, worn = avatar.worn;
  view.setUint8(1, (worn.skis ? SKIS : 0) | (worn.poles ? POLES : 0) | (l.loose ? LOOSE : 0) | (ride ? RIDE : 0) | (ride?.hook ? HOOK : 0) | (l.paused ? PAUSED : 0) | (ride?.waiting ? WAITING : 0) | (l.away ? AWAY : 0));
  view.setUint32(2, performance.now() >>> 0, true);
  putP(6, ride ? avatar.root.position : under(avatar.root.position)); putQ(18, avatar.root.quaternion);
  view.setUint8(24, l.activity); view.setUint8(25, Math.min(255, l.speed * 3.6));
  let o = 26;
  for (const b of avatar.joints) { putQ(o, b.quaternion); o += 6; }
  for (const b of avatar.moving) { view.setInt16(o, b.position.x * 1000, true); view.setInt16(o + 2, b.position.y * 1000, true); view.setInt16(o + 4, b.position.z * 1000, true); o += 6; }
  if (l.loose) {
    view.setUint8(o++, l.pieces.reduce((m, g, i) => m | (g.visible ? 1 << i : 0), 0));
    for (const g of l.pieces) { g.matrix.decompose(p, q, s); putP(o, under(p)); putQ(o + 12, q); o += 18; }
  }
  if (ride) {
    view.setUint8(o, ride.lift); view.setUint8(o + 1, ride.slot | (ride.fast ? FAST : 0)); view.setFloat32(o + 2, ride.s, true); view.setUint8(o + 6, ride.bar * 255); o += 7;
    if (ride.hook) { putP(o, ride.hook); o += 12; }
  }
  return packet.subarray(0, o);
}

export interface Snap {
  at: number; flags: number; pos: THREE.Vector3; rot: THREE.Quaternion; activity: number; speed: number; bones: THREE.Quaternion[]; places: THREE.Vector3[];
  shown: number; pieces: { p: THREE.Vector3; q: THREE.Quaternion }[]; lift: number; slot: number; fast: boolean; s: number; bar: number; hook: THREE.Vector3 | null;
}

export function unpack(d: DataView): Snap | null {
  try {
    const flags = d.getUint8(1), pos = getP(d, 6);
    if (d.byteLength < SIZE || !finite(pos)) return null;
    if (!(flags & RIDE)) pos.y += heap(pos.x, pos.z);
    let o = 26;
    const bones = Array.from({ length: BONES }, () => { const v = getQ(d, o); o += 6; return v; });
    const places = Array.from({ length: MOVING }, () => { const v = new THREE.Vector3(d.getInt16(o, true), d.getInt16(o + 2, true), d.getInt16(o + 4, true)).multiplyScalar(0.001); o += 6; return v; });
    let shown = 0; const pieces: Snap['pieces'] = [];
    if (flags & LOOSE) {
      shown = d.getUint8(o++);
      for (let i = 0; i < 4; i++) { pieces.push({ p: getP(d, o), q: getQ(d, o + 12) }); o += 18; }
      if (!pieces.every(k => finite(k.p))) return null;
      for (const k of pieces) k.p.y += heap(k.p.x, k.p.z);
    }
    const snap: Snap = { at: d.getUint32(2, true), flags, pos, rot: getQ(d, 18), activity: d.getUint8(24), speed: d.getUint8(25), bones, places, shown, pieces, lift: -1, slot: 0, fast: false, s: 0, bar: 0, hook: null };
    if (flags & RIDE) {
      snap.lift = d.getUint8(o); snap.slot = d.getUint8(o + 1) & 127; snap.fast = d.getUint8(o + 1) >= FAST; snap.s = d.getFloat32(o + 2, true); snap.bar = d.getUint8(o + 6) / 255;
      if (!Number.isFinite(snap.s)) return null;
      if (flags & HOOK) { snap.hook = getP(d, o + 7); if (!finite(snap.hook)) return null; }
    }
    return snap;
  } catch { return null; }      // trame tronquée
}

/** Attitude entre deux trames : articulations et matériel lâché. */
export function wear(avatar: Avatar, pieces: THREE.Object3D[], a: Snap, b: Snap, k: number, loose: boolean, shift = ZERO, lap = false) {
  const c = k < 0.5 ? a : b;
  avatar.worn = { skis: !!(c.flags & SKIS), poles: !!(c.flags & POLES) };
  avatar.joints.forEach((bone, i) => bone.quaternion.slerpQuaternions(a.bones[i], b.bones[i], k));
  avatar.moving.forEach((bone, i) => bone.position.lerpVectors(a.places[i], b.places[i], k));
  avatar.mount?.trim(lap);
  if (loose) pieces.forEach((g, i) => {
    const u = a.pieces[i] ?? c.pieces[i], v = b.pieces[i] ?? c.pieces[i];
    g.visible = !!(c.shown & 1 << i);
    g.matrix.compose(s.lerpVectors(u.p, v.p, k).add(shift), q.slerpQuaternions(u.q, v.q, k), new THREE.Vector3(1, 1, 1));
    g.matrixWorldNeedsUpdate = true;
  });
}
const ZERO = new THREE.Vector3();
export const dropped = (c: Snap) => !!(c.flags & LOOSE);

/** Un ami : son skieur, son matériel, sa place sur les remontées. */
export class Friend {
  readonly avatar: Avatar;
  readonly pos = new THREE.Vector3();
  heading = 0; activity = 0; speed = 0; paused = false;
  /** a déjà donné sa position, et n'est pas au menu */
  present = false;
  lift: LiftRuntime | null = null;
  guest: Guest | null = null;
  gone = 0;
  /** Siège qu'on partage avec lui, -1 sinon : il y reste accroché même si ses positions arrivent en retard. */
  seat = -1;
  readonly gear = new THREE.Group();
  private pieces: THREE.Object3D[];
  private snaps: Snap[] = [];
  private offset = Infinity; private heard = 0; private idx = -1;
  private mark = new THREE.Vector3(1e9, 0, 0);
  private sled: SledModel | null = null; private asked = false; private under = new THREE.Vector3();

  constructor(public player: Player, scene: THREE.Scene) {
    this.avatar = new Avatar(decode(player.look), player.look ? undefined : new THREE.Color(COLORS[player.color]));
    const loose = this.avatar.loose();
    this.pieces = [...loose.skis, ...loose.poles];
    this.gear.add(...this.pieces); this.gear.visible = this.avatar.root.visible = false;
    scene.add(this.avatar.root, this.gear);
  }

  /** Poids avec le matériel (kg). */
  get mass() { return buildOf(this.avatar.look).mass; }

  /** Nouvelle tenue reçue. */
  dress() { this.avatar.dress(decode(this.player.look), this.player.look ? undefined : new THREE.Color(COLORS[this.player.color])); this.canopy?.dress(this.avatar.look); }

  receive(d: DataView) {
    const snap = unpack(d); if (!snap) return;
    const now = performance.now(), lag = now - snap.at;
    // l'autre horloge est calée sur la trame arrivée le plus vite ; la dérive est rattrapée lentement
    this.offset = Math.abs(lag - this.offset) > 3000 ? lag : Math.min(lag, this.offset + 0.4);
    snap.at += this.offset; this.heard = now;
    const last = this.snaps[this.snaps.length - 1];
    if (last && snap.at <= last.at) return;
    this.snaps.push(snap); if (this.snaps.length > 12) this.snaps.shift();
  }

  /** Dernière place connue sur une remontée, sans le retard d'affichage. */
  get riding() {
    const c = this.snaps[this.snaps.length - 1];
    return c && c.flags & RIDE && !(c.flags & AWAY) && performance.now() - this.heard < 3000 ? { lift: c.lift, s: c.s, slot: c.slot, fast: c.fast, waiting: !!(c.flags & WAITING) } : null;
  }

  update(focus: THREE.Vector3, lifts: LiftSystem, tracks: SnowTracks) {
    const t = performance.now() - LATE, list = this.snaps;
    this.guest = null;
    while (list.length > 2 && list[1].at <= t) list.shift();
    const a = list[0]; if (!a) return;
    const b = list[1] ?? a, jump = a.pos.distanceToSquared(b.pos) > 60 ** 2;
    const k = b === a ? 0 : jump ? Number(t >= b.at) : THREE.MathUtils.clamp((t - a.at) / (b.at - a.at), 0, 1), c = k < 0.5 ? a : b;
    this.present = !(c.flags & AWAY); this.paused = !!(c.flags & PAUSED) || performance.now() - this.heard > 3000;
    this.activity = Math.min(c.activity, ACTIVITY.length - 1); this.speed = c.speed;
    const { avatar } = this, root = avatar.root;
    root.position.lerpVectors(a.pos, b.pos, k); root.quaternion.slerpQuaternions(a.rot, b.rot, k);
    s.set(0, 0, 1).applyQuaternion(root.quaternion); this.heading = Math.atan2(s.x, s.z);

    // sièges et perches : on s'accroche au véhicule qui passe ici au même endroit
    this.lift = lifts.lifts[c.lift] ?? null;
    const shift = p.set(0, 0, 0);
    let hook: THREE.Vector3 | undefined;
    if (this.lift && this.present && this.lift.carriers) {
      const l = this.lift, along = a.lift === b.lift && lifts.gap(l, a.s, b.s) < 40 ? a.s + (b.s - a.s) * k : c.s;
      const near = lifts.closest(l, along), waiting = !!(c.flags & WAITING);
      this.idx = near.idx >= 0 && near.gap < (near.idx === this.idx ? 4 : 2.6) ? near.idx : -1;
      if (this.seat >= 0 && !waiting) this.idx = this.seat;
      let at = along;
      if (this.idx >= 0 && !waiting) {
        at = lifts.carrierS(l, this.idx);
        const from = new THREE.Vector3();
        lifts.carrierAt(l, at, shift, s); lifts.carrierAt(l, along, from, s); shift.sub(from);
      }
      if (c.hook) hook = (a.hook && b.hook ? a.hook.clone().lerp(b.hook, k) : c.hook.clone()).add(shift);
      this.guest = { lift: l, idx: this.idx, s: at, slot: c.slot, waiting, hook, bar: hook ? undefined : a.bar + (b.bar - a.bar) * k };
    } else this.idx = -1;
    root.position.add(shift);
    this.pos.copy(root.position);

    const far = this.pos.distanceToSquared(focus) > 1500 ** 2;
    root.visible = this.present && !far;
    this.gear.visible = root.visible && !!(c.flags & LOOSE);
    this.patrol(root.visible && c.activity === 7);
    if (!root.visible) { this.soar(false); return; }
    wear(avatar, this.pieces, a, b, k, this.gear.visible, shift, !!(c.flags & RIDE) && !(c.flags & (HOOK | WAITING)));
    // skis aux pieds sans bâtons : sa voile est dépliée
    this.soar(!!rideOf(avatar.look).sail && !!(c.flags & SKIS) && !(c.flags & (POLES | RIDE | LOOSE)) && (c.activity === 0 || c.activity === 4));
    // ses skis marquent aussi la neige
    if (c.flags & SKIS && (this.activity === 0 || hook) && this.pos.distanceToSquared(focus) < 45 ** 2) {
      const step = this.pos.distanceTo(this.mark);
      if (step > 0.5) {
        const dx = Math.sin(this.heading), dz = Math.cos(this.heading);
        const { prints, wide } = rigOf(avatar.look);
        if (step < 6) for (const side of prints) tracks.stamp(this.pos.x + dz * side, this.pos.z - dx * side, dx, dz, 0.9, 0.06 + wide, 0.9, 0.35);
        this.mark.copy(this.pos);
      }
    }
  }

  private canopy: Canopy | null = null; private hung = new THREE.Vector3(0, 1, 0); private filled = 0; private clock = 0;
  /** Sa voile de speed riding : elle se gonfle en montant de derrière lui. */
  private soar(on: boolean) {
    const now = performance.now() / 1000, dt = Math.min(0.1, now - this.clock); this.clock = now;
    if (!on) { if (this.canopy) { this.canopy.group.visible = false; this.filled = 0; } return; }
    const { avatar } = this, root = avatar.root; if (!this.canopy) { this.canopy = new Canopy(avatar.look); root.parent?.add(this.canopy.group); }
    const fly = this.activity === 4, ahead = new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion), up = new THREE.Vector3(0, 1, 0);
    this.filled = THREE.MathUtils.clamp(this.filled + dt * 1.15, 0, 1);
    if (fly) up.applyQuaternion(root.quaternion); else { const back = THREE.MathUtils.lerp(0.62, 0.2, THREE.MathUtils.smoothstep(this.filled, 0.1, 0.8)); up.multiplyScalar(Math.cos(back)).addScaledVector(ahead, -Math.sin(back)); }
    this.hung.lerp(up, 1 - Math.exp(-dt * 7)); if (this.hung.lengthSq() < 0.05) this.hung.copy(up); this.hung.normalize(); root.updateMatrixWorld(true);
    this.canopy.group.visible = true; this.canopy.update(now, { straps: [0, 1].map(i => avatar.strap(i, new THREE.Vector3())), hands: [0, 1].map(i => new THREE.Vector3().setFromMatrixPosition(avatar.grip(i))), up: this.hung, forward: ahead, fill: this.filled, left: 0, right: 0 }, fly ? undefined : () => root.position.y);
  }

  /** Sa motoneige de secours, posée sous lui. */
  private patrol(on: boolean) {
    if (on && !this.sled && !this.asked) { this.asked = true; sledParts().then(p => { this.sled = new SledModel(p); this.avatar.root.parent?.add(this.sled.group); }).catch(() => { this.asked = false; }); }
    const s = this.sled; if (!s) return; s.group.visible = on; if (!on) return;
    const { root } = this.avatar, step = this.under.distanceTo(root.position); s.group.position.copy(root.position); s.group.quaternion.copy(root.quaternion); if (step < 5) s.roll(step); this.under.copy(root.position); s.flash(true, performance.now() / 1000);
  }

  dispose() {
    this.sled?.group.removeFromParent(); this.canopy?.dispose();
    this.avatar.root.removeFromParent(); this.gear.removeFromParent();
    this.avatar.dispose();
  }
}
