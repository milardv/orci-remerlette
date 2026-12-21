import * as THREE from 'three';

export interface Pose {
  crouch: number;      // 0 debout .. 1 recroquevillé
  lean: number;        // inclinaison latérale (rad), > 0 vers la droite
  tuck: number;        // position de recherche de vitesse
  pole: number;        // 0..1 planté de bâton (virage)
  polePhase?: number;  // cycle de poussée simultanée 0..1, absent ou < 0 au repos
  air?: number;        // 0..1 en vol : bras écartés pour l'équilibre
  mode: 'ski' | 'chair' | 'drag' | 'fallen';
  t: number;
}

const THIGH = 0.46, SHIN = 0.46;

function mat(color: number, rough = 0.7, metal = 0) { return new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }); }

/** Skieur procédural articulé : combinaison, casque, masque, bâtons, skis. */
export class Avatar {
  readonly root = new THREE.Group();     // aux pieds, orienté selon le cap et la pente
  private body = new THREE.Group();      // bascule latérale
  private pelvis = new THREE.Group();
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private legs: { hip: THREE.Group; knee: THREE.Group; foot: THREE.Group; x: number }[] = [];
  private arms: { sh: THREE.Group; el: THREE.Group; pole: THREE.Group; x: number }[] = [];
  private skis: THREE.Group[] = [];

  constructor(jacket = 0xe2432a) {
    const jacketM = mat(jacket, 0.65), pantsM = mat(0x1d2433, 0.8), helmetM = mat(0xf2f2f2, 0.35, 0.1);
    const goggleM = new THREE.MeshStandardMaterial({ color: 0xff8a1c, roughness: 0.05, metalness: 0.9 });
    const bootM = mat(0x2a2f38, 0.4), skiM = mat(0xf4f4f4, 0.35), skiTop = mat(0x1d5fd1, 0.3), poleM = mat(0x9aa3ad, 0.3, 0.8), gloveM = mat(0x16181c, 0.8);
    const cast = (o: THREE.Object3D) => { o.traverse(c => { (c as THREE.Mesh).castShadow = true; }); return o; };

    // skis avec spatule relevée
    for (const x of [-0.12, 0.12]) {
      const g = new THREE.Group();
      const shape = new THREE.BoxGeometry(0.085, 0.025, 1.7, 1, 1, 12);
      const pos = shape.attributes.position;
      for (let i = 0; i < pos.count; i++) {
        const z = pos.getZ(i);
        if (z > 0.6) pos.setY(i, pos.getY(i) + (z - 0.6) ** 2 * 0.9);
        if (z < -0.75) pos.setY(i, pos.getY(i) + (-0.75 - z) ** 2 * 0.6);
      }
      shape.computeVertexNormals();
      const ski = new THREE.Mesh(shape, skiM); ski.position.set(0, 0.012, 0.08);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.006, 1.1), skiTop); top.position.set(0, 0.028, 0.0);
      g.add(ski, top); g.position.x = x; this.skis.push(g); this.root.add(g);
    }

    this.root.add(this.body);
    for (const x of [-0.12, 0.12]) {
      const hip = new THREE.Group(), knee = new THREE.Group(), foot = new THREE.Group();
      const thigh = new THREE.Mesh(new THREE.CapsuleGeometry(0.085, THIGH - 0.1, 4, 8), pantsM); thigh.position.y = -THIGH / 2;
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, SHIN - 0.12, 4, 8), pantsM); shin.position.y = -SHIN / 2;
      const boot = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.2, 0.32), bootM); boot.position.set(0, 0.08, 0.03);
      hip.add(thigh, knee); knee.position.y = -THIGH; knee.add(shin); foot.add(boot);
      this.body.add(hip); this.root.add(foot); foot.position.x = x;
      this.legs.push({ hip, knee, foot, x });
    }
    this.body.add(this.pelvis);
    const pelvisM = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.12, 4, 8).rotateZ(Math.PI / 2), pantsM);
    this.pelvis.add(pelvisM, this.torso);
    const chest = new THREE.Mesh(new THREE.CapsuleGeometry(0.19, 0.34, 4, 10), jacketM); chest.position.y = 0.3; chest.scale.set(1.05, 1, 0.8);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.12, 0.1, 10), jacketM); collar.position.y = 0.58;
    this.torso.add(chest, collar, this.head);
    this.head.position.y = 0.72;
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.135, 16, 12), helmetM); helmet.scale.set(1, 1.05, 1.15);
    const goggle = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.07, 16, 1, true, -1.1, 2.2), goggleM); goggle.rotation.y = Math.PI / 2 + Math.PI / 2; goggle.position.set(0, -0.01, 0.025);
    goggle.rotation.set(0, 0, 0);
    const gog = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.065, 0.05), goggleM); gog.position.set(0, -0.005, 0.135);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 10), mat(0xe9b38f, 0.6)); face.position.set(0, -0.07, 0.06);
    this.head.add(helmet, gog, face);
    for (const x of [-0.24, 0.24]) {
      const sh = new THREE.Group(), el = new THREE.Group(), pole = new THREE.Group();
      sh.position.set(x, 0.5, 0);
      const up = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.22, 4, 8), jacketM); up.position.y = -0.15;
      const fo = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.2, 4, 8), jacketM); fo.position.y = -0.14;
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), gloveM); hand.position.y = -0.3;
      el.position.y = -0.3; el.add(fo, pole); pole.position.y = -0.3; pole.add(hand);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.009, 1.2, 5), poleM); stick.position.y = -0.55;
      const basket = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.01, 8), mat(0x111111)); basket.position.y = -1.08;
      pole.add(stick, basket);
      sh.add(up, el); this.torso.add(sh);
      this.arms.push({ sh, el, pole, x });
    }
    cast(this.root);
  }

  // angles des bras dans le repère du monde (autour de l'axe latéral), lissés
  private armW = -0.35; private foreW = -1.1; private poleW = 0.35; private lastT = 0;

  /** Pose des articulations (cinématique inverse simple pour les jambes). */
  pose(p: Pose) {
    const ski = p.mode === 'ski';
    const dt = Math.min(0.1, Math.max(0, p.t - this.lastT)); this.lastT = p.t;
    const tuck = ski ? p.tuck : 0;
    const dp = ski && p.polePhase !== undefined && p.polePhase >= 0 ? p.polePhase % 1 : -1;
    const sm = THREE.MathUtils.smootherstep;
    // flexion du buste pendant la poussée
    const push = dp >= 0 ? Math.sin(Math.PI * THREE.MathUtils.clamp((dp - 0.28) / 0.55, 0, 1)) : 0;
    const c = ski ? THREE.MathUtils.clamp(p.crouch * (1 - tuck) + tuck * 0.9 + push * 0.2, 0, 1) : 0;
    this.root.visible = true;
    // jambes : hanche au-dessus des pieds, genoux vers l'avant
    const hipH = p.mode === 'chair' ? 0.5 : 0.98 - c * 0.44;
    const hipZ = -0.05 - c * 0.16;
    // inclinaison vers l'intérieur du virage (le +x local est à gauche du skieur vu de dos)
    this.body.rotation.set(0, 0, ski ? p.lean : 0);
    this.pelvis.position.set(0, hipH, hipZ);
    for (const leg of this.legs) {
      leg.hip.position.set(leg.x, hipH, hipZ);
      const footY = 0.1;
      if (p.mode === 'chair') {
        leg.hip.rotation.set(-Math.PI / 2, 0, 0); leg.knee.rotation.set(Math.PI / 2 - 0.1, 0, 0);
        leg.foot.position.set(leg.x, 0.03 + 0, THIGH);
        continue;
      }
      const dy = hipH - footY, dz = -hipZ;
      const d = Math.min(THIGH + SHIN - 0.001, Math.hypot(dy, dz));
      const a = Math.acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d));
      const base = Math.atan2(dz, dy);
      leg.hip.rotation.set(-(base + a), 0, 0);
      const k = Math.acos((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN));
      leg.knee.rotation.set(Math.PI - k, 0, 0);
      leg.foot.position.set(leg.x, 0, 0);
    }
    // buste : droit debout, couché en œuf, plié pendant la poussée ; angulation (le haut du corps reste plus vertical)
    const fwd = p.mode === 'chair' ? -0.15 : p.mode === 'drag' ? 0.12 : 0.1 + c * 0.35 + tuck * 0.75 + push * 0.55;
    this.torso.rotation.set(fwd, 0, ski ? -p.lean * 0.2 : 0);
    this.head.rotation.set(-fwd * 0.85, 0, ski ? p.lean * 0.2 : 0);
    // bras : angles cibles dans le monde
    let aW: number, fW: number, pW: number, spread = 0.25;
    if (p.mode === 'chair') { aW = -0.65; fW = -1.55; pW = -0.35; spread = 0.1; }
    else if (p.mode === 'drag') { aW = -0.8; fW = -1.4; pW = 0.8; spread = 0.35; }
    else if (dp >= 0) {
      // poussée simultanée : bras lancés devant (0-0,3), plantés puis poussés loin derrière (0,3-0,8), relâchés (0,8-1)
      if (dp < 0.3) { const e = sm(dp / 0.3, 0, 1); aW = THREE.MathUtils.lerp(0.45, -1.15, e); fW = THREE.MathUtils.lerp(0.5, -1.45, e); pW = THREE.MathUtils.lerp(1.0, 0.3, e); }
      else if (dp < 0.8) { const e = sm((dp - 0.3) / 0.5, 0, 1); aW = THREE.MathUtils.lerp(-1.15, 0.65, e); fW = THREE.MathUtils.lerp(-1.45, 0.7, e); pW = THREE.MathUtils.lerp(0.3, 1.15, e); }
      else { const e = (dp - 0.8) / 0.2; aW = THREE.MathUtils.lerp(0.65, 0.45, e); fW = THREE.MathUtils.lerp(0.7, 0.5, e); pW = THREE.MathUtils.lerp(1.15, 1.0, e); }
      spread = 0.2;
    } else {
      const plant = p.pole;
      const nA = -0.3 - plant * 0.3, nF = -1.05 - plant * 0.2, nP = 0.4 - plant * 0.65;
      // œuf : mains devant le visage, bâtons sous les bras, pointes vers l'arrière
      aW = THREE.MathUtils.lerp(nA, -0.75, tuck); fW = THREE.MathUtils.lerp(nF, -1.75, tuck); pW = THREE.MathUtils.lerp(nP, 1.42, tuck);
      spread = THREE.MathUtils.lerp(0.25, 0.08, tuck);
    }
    const air = ski ? p.air ?? 0 : 0;
    if (air > 0) { aW = THREE.MathUtils.lerp(aW, -0.55, air); fW = THREE.MathUtils.lerp(fW, -0.9, air); pW = THREE.MathUtils.lerp(pW, 0.9, air); spread = THREE.MathUtils.lerp(spread, 0.85, air); }
    const k = 1 - Math.exp(-dt * (dp >= 0 ? 30 : 12));
    this.armW += (aW - this.armW) * k; this.foreW += (fW - this.foreW) * k; this.poleW += (pW - this.poleW) * k;
    const t = p.t;
    for (const [i, arm] of this.arms.entries()) {
      const side = i === 0 ? -1 : 1;
      const sw = ski && dp < 0 ? Math.sin(t * 3 + i * Math.PI) * 0.04 * (1 - tuck) : 0;
      // en virage, le bras intérieur s'abaisse un peu
      const inside = ski ? (side > 0 ? 1 : -1) * p.lean * 0.15 : 0;
      arm.sh.rotation.set(this.armW - fwd + sw, 0, -side * spread + inside);
      arm.el.rotation.set(this.foreW - this.armW, 0, 0);
      arm.pole.rotation.set(this.poleW - this.foreW, 0, side * 0.08);
    }
    // skis : prise de carre visible, côté intérieur du virage
    for (const s of this.skis) s.rotation.set(0, 0, ski ? p.lean * 0.8 : 0);
    if (p.mode === 'fallen') {
      this.body.rotation.set(-1.35, 0, 0.3); this.pelvis.position.set(0, 0.3, -0.6);
    }
  }
}
