import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeightField } from './data';
import type { LiftRuntime, LiftSystem } from './lifts';

const { smoothstep: ss, lerp, clamp, euclideanModulo: mod } = THREE.MathUtils;
const ROWS = 4, STEP = 1.55, PACE = 2.1;      // rangs visibles, écart entre deux rangs (m), vitesse à laquelle on avance (m/s)
const LANE = 0.8;                            // largeur d'un couloir (m)

interface Lane {
  lift: LiftRuntime; spot: THREE.Vector3;
  /** Direction de la file, en s'éloignant de l'embarquement. */
  x: number; z: number;
  ahead: number;                             // cap de la remontée
  gate: number; lanes: number; go: number;   // bornes à forfait (m), couloirs, délai pour gagner l'embarquement (s)
  first: number;                             // premier couloir dans les listes d'instances
  rows: Map<number, { s: number; born: number }>;
}
export interface Row { idx: number; s: number; size: number; }

/** Files d'attente : chaque rang correspond au siège ou à la perche qu'il prendra. */
export class Queues {
  readonly group = new THREE.Group();
  private lanes = new Map<LiftRuntime, Lane>();
  private arms: THREE.InstancedMesh; private lamps: THREE.InstancedMesh;
  private open: number[] = [];
  private solids: { x: number; z: number; trunk: number }[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);
  private red = new THREE.Color(0xff3a24); private green = new THREE.Color(0x37ff7a);
  private time = 0;
  /** Siège ou perche attendu par le joueur : il compte dans la file même s'il était vide. */
  mine: { lift: LiftRuntime; idx: number } | null = null;

  constructor(private hf: HeightField, private lifts: LiftSystem, blocked: (x: number, z: number) => boolean) {
    const parts: THREE.BufferGeometry[] = [], paint = (g: THREE.BufferGeometry, hex: number) => {
      const c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([c.r, c.g, c.b], i * 3);
      g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g;
    };
    let total = 0;
    // passages à laisser libres : traces des téléskis et tapis, sièges qui frôlent la neige près des gares
    const ways: { x: number; z: number; r: number; l: LiftRuntime }[] = [], v = new THREE.Vector3();
    for (const l of lifts.lifts) {
      const low = l.kind === 'drag' || l.kind === 'carpet', wide = l.kind === 'drag' ? 1 : l.kind === 'carpet' ? 1.2 : l.data.occupancy * 0.28 + 0.4;
      for (const line of [l.up, l.down]) for (let s = 0; s <= line.length; s += 1) {
        line.at(s, v);
        if (!low && v.y - 2.9 - hf.height(v.x, v.z) > 2.3) continue;
        ways.push({ x: v.x, z: v.z, r: wide, l });
      }
      for (let d = 1; d < 9; d++) ways.push({ x: l.exit.x + l.exitDir.x * d, z: l.exit.z + l.exitDir.z * d, r: wide + 0.6, l });
    }
    // files déjà placées, avec leurs bornes et leur perchman
    const taken: { x: number; z: number; r: number }[] = [];
    for (const lift of lifts.lifts) {
      if (lift.kind === 'carpet') continue;
      const drag = lift.kind === 'drag', spot = lift.up.at(lift.sBoard, new THREE.Vector3()), f = lift.exitDir, r = lift.right, gate = drag ? 3.6 : 4.8;
      if (drag) spot.addScaledVector(r, -0.36);
      spot.y = hf.height(spot.x, spot.z);
      // la file arrive par le côté le plus dégagé et le plus plat ; la poulie de retour occupe l'arrière des télésièges
      let best = { cost: Infinity, x: 0, z: 0 };
      const near = <T extends { x: number; z: number }>(list: T[]) => list.filter(w => Math.hypot(w.x - spot.x, w.z - spot.z) < 26), lines = near(ways), others = near(taken);
      for (let deg = -170; deg <= 180; deg += 10) {
        if (Math.abs(deg) < 60) continue;
        const a = deg * Math.PI / 180, x = f.x * Math.cos(a) + r.x * Math.sin(a), z = f.z * Math.cos(a) + r.z * Math.sin(a), half = drag ? 0.7 : lift.data.occupancy * LANE / 2;
        let cost = Math.abs(Math.abs(deg) - 120) / 40 + (deg < 0 ? 2.5 : 0) + (deg === 180 ? (drag ? 1.5 : 4) : 0);
        for (let d = 2; d < 13; d++) for (const w of [-half, 0, half]) if (blocked(spot.x + x * d - z * w, spot.z + z * d + x * w)) cost += 1.2;
        // même les derniers arrivés ne doivent pas attendre sur le passage d'une remontée
        for (let d = 3; d < 17; d++) {
          const px = spot.x + x * d, pz = spot.z + z * d, k = d < 13 ? 6 : 2;
          if (lines.some(w => (w.l !== lift || d > 4) && Math.hypot(w.x - px, w.z - pz) < w.r + half + 0.35)) cost += k;
          if (others.some(w => Math.hypot(w.x - px, w.z - pz) < w.r + half + 0.5)) cost += k;
        }
        for (const d of [5, 9, 13]) cost += Math.abs(hf.smooth(spot.x + x * d, spot.z + z * d) - spot.y) * 0.5;
        if (cost < best.cost) best = { cost, x, z };
      }
      const lanes = drag ? 1 : lift.data.occupancy;
      for (let d = -2; d < 15; d++) taken.push({ x: spot.x + best.x * d, z: spot.z + best.z * d, r: drag ? 0.7 : lanes * LANE / 2 });
      const lane: Lane = { lift, spot, x: best.x, z: best.z, ahead: Math.atan2(f.x, f.z), gate, lanes, go: (gate + 0.9) / PACE + 0.5, first: total, rows: new Map() };
      this.lanes.set(lift, lane); total += lanes;

      // bornes, lecteurs de forfait et cordons
      const yaw = Math.atan2(best.x, best.z), put = (g: THREE.BufferGeometry, hex: number, s: number, w: number, y: number) => {
        const x = spot.x + best.x * s + best.z * w, z = spot.z + best.z * s - best.x * w;
        parts.push(paint(g, hex).rotateY(yaw).translate(x, hf.height(x, z) + y, z));
        return [x, z] as const;
      };
      for (let i = 0; i <= lanes; i++) {
        const w = (i - lanes / 2) * (drag ? 1 : LANE);
        const [x, z] = put(new THREE.BoxGeometry(0.17, 1.12, 0.62), 0x24303c, gate, w, 0.56);
        put(new THREE.BoxGeometry(0.2, 0.09, 0.68), 0xff6a1f, gate, w, 1.16);
        put(new THREE.BoxGeometry(0.19, 0.3, 0.24), 0xe8edf1, gate + 0.2, w, 0.86);
        this.solids.push({ x, z, trunk: 0.14 });
      }
      const half = lanes * (drag ? 1 : LANE) / 2 + 0.12, posts = 5;
      for (const side of [-1, 1]) for (let i = 0; i < posts; i++) {
        const s = gate + 0.75 + i * 1.7;
        put(new THREE.CylinderGeometry(0.03, 0.03, 1.25, 6), 0xd8402a, s, side * half, 0.5);
        if (i === posts - 1) continue;
        const at = (k: number) => { const x = spot.x + best.x * k + best.z * side * half, z = spot.z + best.z * k - best.x * side * half; return new THREE.Vector3(x, hf.height(x, z) + 0.95, z); };
        const a = at(s), b = at(s + 1.7), len = a.distanceTo(b);
        parts.push(paint(new THREE.BoxGeometry(0.035, 0.05, len), 0x2f74c8).applyMatrix4(new THREE.Matrix4().compose(a.clone().add(b).multiplyScalar(0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), b.clone().sub(a).normalize()), this.one)));
      }
    }
    const fixed = new THREE.Mesh(mergeGeometries(parts.map(g => g.index ? g.toNonIndexed() : g))!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }));
    fixed.castShadow = fixed.receiveShadow = true;
    this.arms = new THREE.InstancedMesh(new THREE.BoxGeometry(0.6, 0.06, 0.04).translate(0.3, 0, 0), new THREE.MeshStandardMaterial({ color: 0xc9d2d9, roughness: 0.35, metalness: 0.5 }), total);
    this.lamps = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.1, 0.03), new THREE.MeshBasicMaterial(), total);
    this.open = new Array(total).fill(0);
    for (const mesh of [this.arms, this.lamps]) { mesh.frustumCulled = false; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); }
    for (const lane of this.lanes.values()) this.show(lane);
    this.group.add(fixed, this.arms, this.lamps);
  }

  /** Bras et voyant de chaque couloir. */
  private show(lane: Lane) {
    const wide = lane.lanes === 1 ? 1 : LANE, yaw = Math.atan2(lane.x, lane.z);
    for (let i = 0; i < lane.lanes; i++) {
      const w = (i - lane.lanes / 2) * wide + 0.09, k = this.open[lane.first + i], at = (s: number, side: number, y: number) => {
        const x = lane.spot.x + lane.x * s + lane.z * side, z = lane.spot.z + lane.z * s - lane.x * side; return this.p.set(x, this.hf.height(x, z) + y, z);
      };
      this.arms.setMatrixAt(lane.first + i, this.m.compose(at(lane.gate - 0.1, w, 0.88), this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw + 1.5 * k), this.one));
      this.lamps.setMatrixAt(lane.first + i, this.m.compose(at(lane.gate + 0.34, w - 0.09, 1.0), this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw), this.one));
      this.lamps.setColorAt(lane.first + i, k > 0.25 ? this.green : this.red);
    }
    this.arms.instanceMatrix.needsUpdate = this.lamps.instanceMatrix.needsUpdate = this.lamps.instanceColor!.needsUpdate = true;
  }

  has(l: LiftRuntime) { return this.lanes.has(l); }
  /** Temps avant le passage du véhicule à l'embarquement (s). */
  private eta(l: LiftRuntime, i: number) { return mod(l.sBoard - this.lifts.carrierS(l, i), this.lifts.loopLen(l)) / l.data.speed; }
  /** Délai à demander pour qu'il y ait du monde devant ; `first` : on passe en tête. */
  delay(l: LiftRuntime, first: boolean) { const { go } = this.lanes.get(l)!; return first ? go : go + (l.kind === 'drag' ? 1.9 : l.mesh2 ? 0.4 : 1) * l.spacing / l.data.speed; }
  goTime(l: LiftRuntime) { return this.lanes.get(l)!.go; }
  gateAt(l: LiftRuntime) { return this.lanes.get(l)!.gate; }
  /** Rang d'un véhicule : combien de groupes passent encore avant lui. */
  ahead(l: LiftRuntime, idx: number) {
    const go = this.lanes.get(l)!.go, t = this.eta(l, idx); let n = 0;
    for (let i = 0; i < l.carriers; i++) if (i !== idx && this.used(l, i)) { const e = this.eta(l, i); if (e >= go && e < t) n++; }
    return n;
  }
  private used(l: LiftRuntime, i: number) { return this.lifts.rides(l, i) > 0 || this.lifts.held(l, i) || (this.mine?.lift === l && this.mine.idx === i); }
  /** Avancement du groupe qui prendra ce véhicule (m avant l'embarquement). */
  progress(l: LiftRuntime, idx: number) { return this.lanes.get(l)!.rows.get(idx)?.s ?? this.target(l, idx); }
  /** Arrivée directement à son rang, sans remonter la file depuis le bout. */
  join(l: LiftRuntime, idx: number) { const { rows } = this.lanes.get(l)!; if (rows.size) rows.set(idx, { s: this.target(l, idx), born: -9 }); return this.progress(l, idx); }
  private target(l: LiftRuntime, idx: number) { const lane = this.lanes.get(l)!; return this.eta(l, idx) < lane.go ? 0 : lane.gate + 0.9 + this.ahead(l, idx) * STEP; }
  /** Groupe envoyé directement aux bornes. */
  hurry(l: LiftRuntime, idx: number) { const lane = this.lanes.get(l)!; lane.rows.clear(); lane.rows.set(idx, { s: lane.gate + 0.9, born: -9 }); }

  /** Place dans la file, `shift` vers la gauche du skieur ; renvoie son cap. */
  place(l: LiftRuntime, s: number, shift: number, out: THREE.Vector3) {
    const lane = this.lanes.get(l)!, k = 1 - ss(s, 0.1, 3), inward = Math.atan2(-lane.x, -lane.z), r = l.right, wide = lane.lanes === 1 ? 0 : LANE / 0.55;
    const lx = lerp(-lane.z * wide, -r.x, k) * shift, lz = lerp(lane.x * wide, -r.z, k) * shift;
    out.set(lane.spot.x + lane.x * s + lx, 0, lane.spot.z + lane.z * s + lz); out.y = this.hf.height(out.x, out.z);
    const d = lane.ahead - inward; return inward + Math.atan2(Math.sin(d), Math.cos(d)) * k;
  }

  /** Fait avancer les files proches. */
  update(dt: number, focus: THREE.Vector3) {
    this.time += dt;
    for (const lane of this.lanes.values()) {
      const { lift: l, rows } = lane;
      if (l.board.distanceToSquared(focus) > 150 ** 2) { rows.clear(); continue; }
      const seen = new Set<number>(), fresh = rows.size === 0, next: { i: number; e: number }[] = [];
      // au-delà de quelques rangs, personne n'est dessiné : inutile d'examiner toute la ligne
      const soon = lane.go + (ROWS + 1) * 6 * l.spacing / l.data.speed;
      for (let i = 0; i < l.carriers; i++) { const e = this.eta(l, i); if ((e < soon || this.mine?.idx === i) && this.used(l, i)) next.push({ i, e }); }
      next.sort((a, b) => a.e - b.e);
      let ahead = 0;
      for (const { i, e } of next) {
        const own = this.mine?.lift === l && this.mine.idx === i;
        const rank = e < lane.go ? -1 : ahead++;
        if (rank > ROWS && !own) continue;
        const goal = rank < 0 ? 0 : lane.gate + 0.9 + rank * STEP; seen.add(i);
        const row = rows.get(i);
        if (!row) { rows.set(i, { s: fresh || rank < 0 ? goal : goal + 5, born: fresh ? -9 : this.time }); continue; }
        row.s += clamp(goal - row.s, -PACE * Math.max(1, l.mult) * dt, PACE * dt);
      }
      for (const i of rows.keys()) if (!seen.has(i)) rows.delete(i);
      // un couloir s'ouvre au passage d'un forfait valable
      const passing = [...rows.values()].some(r => r.s < lane.gate + 0.75 && r.s > lane.gate - 0.95);
      for (let i = lane.first; i < lane.first + lane.lanes; i++) this.open[i] += ((passing ? 1 : 0) - this.open[i]) * (1 - Math.exp(-dt * 11));
      this.show(lane);
    }
  }

  /** Groupes visibles d'une file. */
  *rows(l: LiftRuntime): Generator<Row> {
    for (const [idx, r] of this.lanes.get(l)?.rows ?? []) yield { idx, s: r.s, size: ss(this.time - r.born, 0, 0.4) };
  }

  /** Poste du perchman : en face de la file, ou à droite de la trace d'un téléski, tourné vers l'embarquement. */
  post(l: LiftRuntime, out: THREE.Vector3) {
    const lane = this.lanes.get(l)!, d = lane.lanes * 0.28 + 1.15, f = l.exitDir;
    if (l.kind === 'drag') {
      const r = l.right, k = lane.x * f.x + lane.z * f.z > 0 ? -0.5 : 0.6;
      out.set(lane.spot.x + r.x * 1.45 + f.x * k, 0, lane.spot.z + r.z * 1.45 + f.z * k);
    } else out.set(lane.spot.x - lane.x * d + f.x * 0.5, 0, lane.spot.z - lane.z * d + f.z * 0.5);
    out.y = this.hf.height(out.x, out.z);
    return lane.spot;
  }
  /** Prochaine arrivée d'un véhicule occupé (s). */
  soon(l: LiftRuntime) { let t = Infinity; for (let i = 0; i < l.carriers; i++) if (this.used(l, i)) t = Math.min(t, this.eta(l, i)); return t; }

  hit(x: number, z: number, r: number) {
    for (const s of this.solids) { const d = Math.hypot(s.x - x, s.z - z); if (d < s.trunk + r) return { ...s, d }; }
    return null;
  }
}
