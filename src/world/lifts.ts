import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeightField, Lift, Loaded } from './data';

export type LiftKind = 'chair' | 'gondola' | 'drag' | 'carpet';

export function liftKind(t: string): LiftKind {
  if (t === 'chair_lift') return 'chair';
  if (t === 'mixed_lift' || t === 'gondola') return 'gondola';
  if (t === 'magic_carpet') return 'carpet';
  return 'drag';
}

export const LIFT_LABEL: Record<string, string> = {
  chair_lift: 'Télésiège', mixed_lift: 'Télémix', gondola: 'Télécabine', drag_lift: 'Téléski', 't-bar': 'Téléski',
  platter: 'Téléski', rope_tow: 'Fil-neige', magic_carpet: 'Tapis',
};

/** Trajet paramétré par l'abscisse curviligne. */
export class Path {
  readonly pts: THREE.Vector3[];
  readonly cum: number[] = [0];
  readonly length: number;
  constructor(pts: THREE.Vector3[]) {
    this.pts = pts;
    for (let i = 1; i < pts.length; i++) this.cum.push(this.cum[i - 1] + pts[i].distanceTo(pts[i - 1]));
    this.length = this.cum[this.cum.length - 1];
  }
  at(s: number, out = new THREE.Vector3(), dir?: THREE.Vector3) {
    s = Math.max(0, Math.min(this.length, s));
    let i = 1; while (i < this.cum.length - 1 && this.cum[i] < s) i++;
    const a = this.pts[i - 1], b = this.pts[i], t = (s - this.cum[i - 1]) / Math.max(1e-6, this.cum[i] - this.cum[i - 1]);
    out.lerpVectors(a, b, t);
    if (dir) dir.subVectors(b, a).normalize();
    return out;
  }
}

export interface LiftRuntime {
  data: Lift;
  kind: LiftKind;
  label: string;
  /** ligne montante (câble ou trace au sol) */
  up: Path;
  down: Path;
  /** points d'embarquement et de débarquement au sol */
  board: THREE.Vector3;
  exit: THREE.Vector3;
  exitDir: THREE.Vector3;
  spacing: number;
  carriers: number;
  phase: number;
  clock: number;
  mult: number;
  mesh?: THREE.InstancedMesh;
  mesh2?: THREE.InstancedMesh;
  /** garde-corps des sièges, animés */
  bars?: THREE.InstancedMesh;
  /** abscisse d'embarquement sur la montée */
  sBoard: number;
  right: THREE.Vector3;
}

function chairGeometry(seats: number): THREE.BufferGeometry {
  const w = seats * 0.55;
  const parts = [
    new THREE.CylinderGeometry(0.04, 0.04, 2.3, 5).translate(0, -1.15, 0),            // suspente
    new THREE.BoxGeometry(0.08, 0.08, 0.6).translate(0, -2.3, -0.25),
    new THREE.BoxGeometry(w, 0.08, 0.55).translate(0, -2.35, 0.05),                    // assise
    new THREE.BoxGeometry(w, 0.6, 0.06).translate(0, -2.0, -0.24).rotateX(-0.1),       // dossier
    new THREE.BoxGeometry(0.2, 0.25, 0.4).translate(0, 0, 0),                          // pince
  ].map(g => g.toNonIndexed());
  return mergeGeometries(parts)!;
}

/** Garde-corps + repose-pieds, autour du pivot situé au-dessus du dossier. */
const BAR_PIVOT = new THREE.Vector3(0, -1.55, -0.2);
function barGeometry(seats: number): THREE.BufferGeometry {
  const w = seats * 0.55;
  const parts = [
    new THREE.BoxGeometry(w, 0.045, 0.045).translate(0, -0.2, 0.65),
    new THREE.BoxGeometry(0.04, 0.04, 0.72).rotateX(0.3).translate(-w / 2, -0.1, 0.32),
    new THREE.BoxGeometry(0.04, 0.04, 0.72).rotateX(0.3).translate(w / 2, -0.1, 0.32),
    new THREE.BoxGeometry(0.04, 1.1, 0.04).translate(-w * 0.2, -0.75, 0.65),
    new THREE.BoxGeometry(0.04, 1.1, 0.04).translate(w * 0.2, -0.75, 0.65),
    new THREE.BoxGeometry(w * 0.8, 0.04, 0.28).translate(0, -1.3, 0.65),
  ].map(g => g.toNonIndexed());
  return mergeGeometries(parts)!;
}

function cabinGeometry(): THREE.BufferGeometry {
  const parts = [
    new THREE.CylinderGeometry(0.04, 0.04, 1.6, 5).translate(0, -0.8, 0),
    new THREE.BoxGeometry(1.7, 2.1, 1.9).translate(0, -2.7, 0),
    new THREE.BoxGeometry(0.2, 0.25, 0.4),
  ].map(g => g.toNonIndexed());
  return mergeGeometries(parts)!;
}

function dragGeometry(): THREE.BufferGeometry {
  const parts = [
    new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6).translate(0, -0.25, 0),   // enrouleur
    new THREE.CylinderGeometry(0.015, 0.015, 3.4, 4).translate(0, -2.2, 0),  // perche
    new THREE.CylinderGeometry(0.09, 0.09, 0.05, 10).rotateX(Math.PI / 2).translate(0, -3.95, 0), // assiette
  ].map(g => g.toNonIndexed());
  return mergeGeometries(parts)!;
}

export class LiftSystem {
  readonly group = new THREE.Group();
  readonly lifts: LiftRuntime[] = [];
  private tmp = new THREE.Vector3(); private dir = new THREE.Vector3(); private m = new THREE.Matrix4();
  private q = new THREE.Quaternion(); private s = new THREE.Vector3(1, 1, 1);
  private mb = new THREE.Matrix4(); private mr = new THREE.Matrix4();
  time = 0;

  constructor(L: Loaded) {
    const hf = L.near;
    const steel = new THREE.MeshStandardMaterial({ color: 0x8a9096, roughness: 0.45, metalness: 0.7 });
    const yellow = new THREE.MeshStandardMaterial({ color: 0x2c3b52, roughness: 0.5, metalness: 0.3 });
    const cabinMat = new THREE.MeshStandardMaterial({ color: 0xd9dde3, roughness: 0.3, metalness: 0.4 });
    const stationMat = new THREE.MeshStandardMaterial({ color: 0x5b6672, roughness: 0.7 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0xeef2f7, roughness: 0.7 });
    const cableMat = new THREE.LineBasicMaterial({ color: 0x1b1d20, transparent: true });
    // les câbles s'effacent avec la distance (une ligne fait toujours 1 pixel)
    cableMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= clamp(120.0 / length(vViewPosition), 0.0, 0.85);\n#include <opaque_fragment>');
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vViewPosition;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\nvViewPosition = -mvPosition.xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vViewPosition;\nvoid main() {');
    };
    const pylonParts: THREE.BufferGeometry[] = [];
    const stationParts: THREE.BufferGeometry[] = [], roofParts: THREE.BufferGeometry[] = [];
    const cablePts: number[] = [];

    for (const d of L.world.lifts) {
      const kind = liftKind(d.type);
      const label = LIFT_LABEL[d.type] ?? 'Remontée';
      // sommets du tracé, en ajoutant des pylônes sur les longues portées
      const base = d.pts.map(p => new THREE.Vector3(p[0], p[1], p[2]));
      const span = kind === 'drag' ? 70 : kind === 'carpet' ? 1e9 : 130;
      const nodes: THREE.Vector3[] = [base[0]];
      for (let i = 1; i < base.length; i++) {
        const a = base[i - 1], b = base[i], n = Math.max(1, Math.ceil(a.distanceTo(b) / span));
        for (let k = 1; k <= n; k++) nodes.push(new THREE.Vector3().lerpVectors(a, b, k / n));
      }
      for (const p of nodes) p.y = hf.smooth(p.x, p.z);
      const fwd = new THREE.Vector3().subVectors(nodes[nodes.length - 1], nodes[0]).setY(0).normalize();
      const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
      const half = kind === 'chair' ? (d.occupancy >= 6 ? 3.2 : 2.6) : kind === 'gondola' ? 3.0 : kind === 'drag' ? 0 : 0;
      const hCable = kind === 'chair' ? 8.5 : kind === 'gondola' ? 11 : kind === 'drag' ? 4.7 : 0.35;
      // en gare, le siège passe à hauteur d'assise (câble ~2,9 m au-dessus de la neige)
      const hStation = kind === 'chair' || kind === 'gondola' ? 2.9 : kind === 'drag' ? 4.6 : 0.35;

      let up: Path, down: Path, board: THREE.Vector3, exit: THREE.Vector3;
      const exitDir = fwd.clone();
      if (kind === 'chair' || kind === 'gondola') {
        // le câble passe sur les pylônes, plus bas aux gares
        const top = nodes.map((p, i) => p.clone().setY(p.y + (i === 0 || i === nodes.length - 1 ? hStation : hCable)));
        // densifier avec une légère flèche entre pylônes
        const dense = (side: number) => {
          const out: THREE.Vector3[] = [];
          for (let i = 0; i < top.length - 1; i++) {
            const a = top[i], b = top[i + 1];
            for (let k = 0; k < 8; k++) {
              const t = k / 8; const p = new THREE.Vector3().lerpVectors(a, b, t);
              p.y -= Math.sin(t * Math.PI) * a.distanceTo(b) * 0.012;
              out.push(p.addScaledVector(right, side));
            }
          }
          out.push(top[top.length - 1].clone().addScaledVector(right, side));
          // garde au sol : faible en gare, 5,8 m en ligne
          let acc = 0; const tot = out.reduce((a, p, i) => i ? a + p.distanceTo(out[i - 1]) : 0, 0);
          out.forEach((p, i) => {
            if (i) acc += p.distanceTo(out[i - 1]);
            const dEnd = Math.min(acc, tot - acc);
            const clr = 2.9 + 2.9 * THREE.MathUtils.smoothstep(dEnd, 8, 40);
            p.y = Math.max(p.y, hf.smooth(p.x, p.z) + clr);
          });
          return out;
        };
        up = new Path(dense(half));
        down = new Path(dense(-half).reverse());
        board = up.at(6);
        exit = up.at(up.length - 7).addScaledVector(fwd, 4).addScaledVector(right, 4);
        for (const p of nodes.slice(1, -1)) {
          // pylône tubulaire + palonnier
          const h = hCable + 0.6;
          const t = new THREE.CylinderGeometry(0.28, 0.42, h, 8).translate(p.x, p.y + h / 2, p.z);
          const bar = new THREE.BoxGeometry(half * 2 + 1.2, 0.35, 0.5);
          bar.rotateY(Math.atan2(-right.z, right.x)).translate(p.x, p.y + h, p.z);
          pylonParts.push(t.toNonIndexed(), bar.toNonIndexed());
        }
      } else {
        // téléski / tapis : on suit le sol
        const track: THREE.Vector3[] = [];
        const total = nodes.reduce((acc, p, i) => i ? acc + p.distanceTo(nodes[i - 1]) : 0, 0);
        const n = Math.max(2, Math.ceil(total / 4));
        const pth = new Path(nodes);
        for (let i = 0; i <= n; i++) { const p = pth.at(pth.length * i / n); p.y = hf.height(p.x, p.z); track.push(p); }
        up = new Path(track);
        const cab = nodes.map((p, i) => p.clone().setY(p.y + (i === 0 || i === nodes.length - 1 ? hStation : hCable)));
        down = new Path(cab.slice().reverse().map(p => p.clone().addScaledVector(right, -1.6)));
        board = up.at(2.5);
        exit = nodes[nodes.length - 1].clone().addScaledVector(fwd, 4).addScaledVector(right, 4);
        if (kind === 'drag') {
          for (const p of nodes.slice(1, -1)) {
            const h = hCable + 0.4;
            pylonParts.push(new THREE.CylinderGeometry(0.16, 0.26, h, 6).translate(p.x, p.y + h / 2, p.z).toNonIndexed());
            const arm = new THREE.BoxGeometry(2.4, 0.2, 0.25); arm.rotateY(Math.atan2(-right.z, right.x)).translate(p.x + right.x * 0.6, p.y + h, p.z + right.z * 0.6);
            pylonParts.push(arm.toNonIndexed());
          }
          // câble montant (au-dessus de la trace) et descendant
          const upC = cab.map(p => p.clone());
          for (let i = 0; i < upC.length - 1; i++) cablePts.push(upC[i].x, upC[i].y, upC[i].z, upC[i + 1].x, upC[i + 1].y, upC[i + 1].z);
        }
      }
      exit.y = hf.height(exit.x, exit.z);
      board.y = hf.height(board.x, board.z);

      if (kind !== 'carpet') {
        for (const pth of [up, down]) {
          if (kind === 'drag' && pth === up) continue;
          for (let i = 0; i < pth.pts.length - 1; i++) { const a = pth.pts[i], b = pth.pts[i + 1]; cablePts.push(a.x, a.y, a.z, b.x, b.y, b.z); }
        }
        // gares
        for (const [p, isTop] of [[nodes[0], false], [nodes[nodes.length - 1], true]] as const) {
          const w = half * 2 + 4, l = kind === 'drag' ? 3 : 9, h = kind === 'drag' ? 3 : 4.2;
          const box = new THREE.BoxGeometry(w, h, l);
          const ang = Math.atan2(fwd.x, fwd.z);
          const off = kind === 'drag' ? 0.3 : 0.62;
          const sx = p.x - fwd.x * (isTop ? -l * off : l * off), sz = p.z - fwd.z * (isTop ? -l * off : l * off);
          box.rotateY(ang).translate(sx, p.y + h / 2 - 0.5, sz);
          stationParts.push(box.toNonIndexed());
          const roof = new THREE.BoxGeometry(w + 1, 0.5, l + 1.4); roof.rotateY(ang).translate(sx, p.y + h - 0.2, sz);
          roofParts.push(roof.toNonIndexed());
          if (kind !== 'drag') {
            const wheel = new THREE.CylinderGeometry(half + 0.3, half + 0.3, 0.4, 24).translate(p.x, p.y + hStation + 0.3, p.z);
            pylonParts.push(wheel.toNonIndexed());
          }
        }
      } else {
        // tapis : bande sombre au sol
        for (let i = 0; i < up.pts.length - 1; i++) {
          const a = up.pts[i], b = up.pts[i + 1], len = a.distanceTo(b);
          const box = new THREE.BoxGeometry(1.2, 0.3, len + 0.1);
          box.rotateX(-Math.atan2(b.y - a.y, Math.hypot(b.x - a.x, b.z - a.z))).rotateY(Math.atan2(b.x - a.x, b.z - a.z)).translate((a.x + b.x) / 2, (a.y + b.y) / 2 + 0.1, (a.z + b.z) / 2);
          stationParts.push(box.toNonIndexed());
        }
      }

      const spacing = kind === 'chair' ? (d.speed > 3 ? 36 : 14) : kind === 'gondola' ? 40 : kind === 'drag' ? 13 : 1e9;
      const loop = up.length + down.length;
      const carriers = kind === 'carpet' ? 0 : Math.floor(loop / spacing);
      const rt: LiftRuntime = { data: d, kind, label, up, down, board, exit, exitDir, spacing: loop / Math.max(1, carriers), carriers, phase: Math.random() * 100, clock: 0, mult: 1, sBoard: kind === 'drag' ? 2.5 : 6, right };
      if (carriers > 0) {
        if (kind === 'chair') rt.mesh = new THREE.InstancedMesh(chairGeometry(d.occupancy), yellow, carriers);
        else if (kind === 'gondola') {
          // Télémix : alternance cabines / sièges
          const nc = Math.ceil(carriers / 3);
          rt.mesh2 = new THREE.InstancedMesh(cabinGeometry(), cabinMat, nc);
          rt.mesh = new THREE.InstancedMesh(chairGeometry(6), yellow, carriers - nc);
          rt.bars = new THREE.InstancedMesh(barGeometry(6), steel, carriers - nc);
        } else rt.mesh = new THREE.InstancedMesh(dragGeometry(), steel, carriers);
        if (kind === 'chair') rt.bars = new THREE.InstancedMesh(barGeometry(d.occupancy), steel, carriers);
        for (const m of [rt.mesh, rt.mesh2, rt.bars]) if (m) { m.castShadow = false; m.frustumCulled = false; this.group.add(m); }
      }
      this.lifts.push(rt);
    }
    const pyl = new THREE.Mesh(mergeGeometries(pylonParts)!, steel); pyl.castShadow = true; pyl.receiveShadow = true;
    const st = new THREE.Mesh(mergeGeometries(stationParts)!, stationMat); st.castShadow = true; st.receiveShadow = true;
    const rf = new THREE.Mesh(mergeGeometries(roofParts)!, roofMat); rf.castShadow = true;
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3));
    this.group.add(pyl, st, rf, new THREE.LineSegments(cg, cableMat));
  }

  /** Position d'un véhicule sur la boucle (montée puis descente). */
  carrierAt(l: LiftRuntime, s: number, out: THREE.Vector3, dir: THREE.Vector3) {
    const loop = l.up.length + l.down.length;
    s = ((s % loop) + loop) % loop;
    if (s < l.up.length) return l.up.at(s, out, dir);
    return l.down.at(s - l.up.length, out, dir);
  }

  update(dt: number, focus: THREE.Vector3) {
    this.time += dt;
    for (const l of this.lifts) {
      l.clock += dt * l.mult;
      if (!l.mesh) continue;
      const near = l.board.distanceTo(focus) < 3500 || l.exit.distanceTo(focus) < 3500;
      if (!near && this.time > 0.5) continue;
      const loop = l.up.length + l.down.length;
      let i1 = 0, i2 = 0;
      for (let i = 0; i < l.carriers; i++) {
        const s = this.carrierS(l, i);
        this.carrierAt(l, s, this.tmp, this.dir);
        if (l.kind === 'drag') {
          // perches : en haut sur le câble retour, sur la montée elles sont tirées au-dessus de la trace
          const sm = ((s % loop) + loop) % loop;
          if (sm < l.up.length) this.tmp.y += 4.3;
        }
        const yaw = Math.atan2(this.dir.x, this.dir.z);
        this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
        this.m.compose(this.tmp, this.q, this.s);
        if (l.mesh2 && i % 3 === 0 && i1 < l.mesh2.count) l.mesh2.setMatrixAt(i1++, this.m);
        else if (i2 < l.mesh.count) {
          if (l.bars) {
            // garde-corps levé en gare, baissé en ligne
            const sm = ((s % loop) + loop) % loop;
            const dSt = sm < l.up.length ? Math.min(sm, l.up.length - sm) : Math.min(sm - l.up.length, loop - sm);
            const ang = -1.75 * (1 - THREE.MathUtils.smoothstep(dSt, 10, 22));
            this.mb.copy(this.m).multiply(this.mr.makeTranslation(BAR_PIVOT.x, BAR_PIVOT.y, BAR_PIVOT.z)).multiply(this.mr.makeRotationX(ang));
            l.bars.setMatrixAt(i2, this.mb);
          }
          l.mesh.setMatrixAt(i2++, this.m);
        }
      }
      l.mesh.instanceMatrix.needsUpdate = true;
      if (l.mesh2) l.mesh2.instanceMatrix.needsUpdate = true;
      if (l.bars) l.bars.instanceMatrix.needsUpdate = true;
    }
  }

  /** Abscisse (non bornée) du véhicule n° i sur la boucle. */
  carrierS(l: LiftRuntime, i: number) { return l.phase + l.clock * l.data.speed + i * l.spacing; }
  loopLen(l: LiftRuntime) { return l.up.length + l.down.length; }
  /** Prochain siège (ou perche) qui passera à l'embarquement dans au moins minT secondes. */
  nextCarrier(l: LiftRuntime, minT: number): { idx: number; t: number } {
    const loop = this.loopLen(l);
    let best = { idx: 0, t: Infinity };
    for (let i = 0; i < l.carriers; i++) {
      if (l.mesh2 && i % 3 === 0) continue;            // Télémix : cabines ignorées, on prend un siège
      const sm = ((this.carrierS(l, i) % loop) + loop) % loop;
      const t = (((l.sBoard - sm) % loop) + loop) % loop / l.data.speed;
      if (t >= minT && t < best.t) best = { idx: i, t };
    }
    return best;
  }
  /** Avance tous les véhicules pour que le n° i soit à l'abscisse s. */
  setCarrier(l: LiftRuntime, i: number, s: number) { l.phase += s - this.carrierS(l, i); }

  nearestBoarding(p: THREE.Vector3, maxD = 14): LiftRuntime | null {
    let best: LiftRuntime | null = null, bd = maxD;
    for (const l of this.lifts) { const d = Math.hypot(l.board.x - p.x, l.board.z - p.z); if (d < bd) { bd = d; best = l; } }
    return best;
  }

  /** Pylônes et gares, pour les collisions (approximatif). */
  pylonHit(p: THREE.Vector3, hf: HeightField): boolean {
    void hf;
    for (const l of this.lifts) {
      if (l.kind !== 'chair' && l.kind !== 'gondola') continue;
      const pts = l.data.pts;
      for (let i = 1; i < pts.length - 1; i++) {
        const dx = pts[i][0] - p.x, dz = pts[i][2] - p.z;
        if (dx * dx + dz * dz < 0.7 * 0.7) return true;
      }
    }
    return false;
  }
}
