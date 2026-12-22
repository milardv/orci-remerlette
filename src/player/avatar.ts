import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface Pose {
  crouch: number;      // 0 debout .. 1 recroquevillé
  lean: number;        // inclinaison latérale (rad), > 0 vers la droite
  tuck: number;        // position de recherche de vitesse
  pole: number;        // 0..1 planté de bâton (virage)
  polePhase?: number;  // cycle de poussée simultanée 0..1, absent ou < 0 au repos
  air?: number;        // 0..1 en vol : bras écartés pour l'équilibre
  spin?: number;
  flip?: number;
  stride?: number;
  sit?: number;
  pilot?: boolean;
  gait?: number;       // marche : phase du pas (rad)
  pace?: number;       // marche : amplitude 0..1
  hold?: number;       // 0..1 un verre dans la main droite
  sip?: number;        // 0..1 main portée à la bouche
  mode: 'ski' | 'chair' | 'drag' | 'fallen' | 'walk' | 'lounge';
  t: number;
}

const THIGH = 0.46, SHIN = 0.46;

export class Avatar {
  readonly body = new THREE.Group();
  private bank: THREE.Bone;
  private pelvis: THREE.Bone;
  private torso: THREE.Bone;
  private head: THREE.Bone;
  private poles: THREE.Object3D;
  private skis: THREE.Object3D;
  private pack: THREE.Object3D;
  private tints = new Map<THREE.MeshStandardMaterial, THREE.Color>();
  private legs: { hip: THREE.Bone; knee: THREE.Bone; foot: THREE.Bone; x: number }[] = [];
  private arms: { sh: THREE.Bone; el: THREE.Bone; pole: THREE.Bone }[] = [];

  static async load() {
    const model = await new GLTFLoader().loadAsync('data/skier.glb');
    return new Avatar(model.scene);
  }

  private constructor(readonly root: THREE.Group) {
    const node = (name: string) => {
      const object = root.getObjectByName(name);
      if (!object) throw new Error(`Skieur : élément manquant (${name})`);
      return object;
    };
    const joint = (name: string) => {
      const object = node(name);
      if (!(object instanceof THREE.Bone)) throw new Error(`Skieur : os invalide (${name})`);
      return object;
    };
    this.bank = joint('Bank');
    this.pelvis = joint('Pelvis');
    this.torso = joint('Spine');
    this.head = joint('Helmet');
    this.poles = node('Poles');
    this.skis = node('Skis');
    this.pack = node('Pack');
    this.body.add(node('Suit'), this.pack, this.poles);
    root.add(this.body);
    for (const side of ['Right', 'Left']) {
      const hip = joint('Hip' + side);
      this.legs.push({ hip, knee: joint('Knee' + side), foot: joint('Boot' + side), x: hip.position.x });
      this.arms.push({ sh: joint('Shoulder' + side), el: joint('Elbow' + side), pole: joint('Grip' + side) });
    }
    root.traverse(object => {
      if (object instanceof THREE.SkinnedMesh) {
        object.castShadow = true;
        object.frustumCulled = false;
        for (const m of [object.material].flat() as THREE.MeshStandardMaterial[]) this.tints.set(m, m.color.clone());
      }
    });
  }

  /** Skis aux pieds et sac au dos, ou laissés dehors. */
  set equipped(on: boolean) { this.skis.visible = this.pack.visible = on; }

  /** Assombrit le personnage dans une pièce. */
  shade(k: number) { for (const [m, c] of this.tints) m.color.copy(c).multiplyScalar(k); }

  launchHand(out: THREE.Vector3) { return this.arms[0].pole.getWorldPosition(out); }

  eyePose(position: THREE.Vector3, orientation: THREE.Quaternion) {
    this.head.localToWorld(position.set(0, -0.006, 0.128));
    this.head.getWorldQuaternion(orientation);
  }

  // angles des bras dans le repère du monde (autour de l'axe latéral), lissés
  private armW = -0.35; private foreW = -1.1; private poleW = 0.35; private lastT = 0;

  /** Pose des articulations (cinématique inverse simple pour les jambes). */
  pose(p: Pose) {
    const ski = p.mode === 'ski';
    const walk = p.mode === 'walk', lounge = p.mode === 'lounge';
    const pace = walk ? p.pace ?? 0 : 0, gait = p.gait ?? 0;
    const dt = Math.min(0.1, Math.max(0, p.t - this.lastT)); this.lastT = p.t;
    const tuck = ski ? p.tuck : 0;
    const dp = ski && p.polePhase !== undefined && p.polePhase >= 0 ? p.polePhase % 1 : -1;
    const sm = THREE.MathUtils.smootherstep;
    // flexion du buste pendant la poussée
    const push = dp >= 0 ? Math.sin(Math.PI * THREE.MathUtils.clamp((dp - 0.28) / 0.55, 0, 1)) : 0;
    const spin = p.spin ?? 0, flip = p.flip ?? 0;
    const gathered = Math.max(spin * 0.7, flip);
    const c = ski ? THREE.MathUtils.clamp(p.crouch * (1 - tuck) + tuck * 0.9 + push * 0.2 + gathered * 0.43, 0, 1) : 0;
    this.root.visible = true;
    this.body.visible = true;
    // jambes : hanche au-dessus des pieds, genoux vers l'avant
    const stride = ski ? p.stride ?? 0 : 0;
    const sit = p.mode === 'chair' ? p.sit ?? 1 : 0;
    const flex = p.mode === 'chair' ? 0.35 : p.mode === 'drag' ? p.crouch : walk ? 0.03 + 0.07 * pace * (1 + Math.cos(gait * 2)) / 2 : c;
    const hipH = lounge ? 0.42 : THREE.MathUtils.lerp(0.98 - flex * 0.44 - 0.035 * stride ** 2, 0.61, sit);
    const hipZ = lounge ? 0.04 : walk ? 0 : THREE.MathUtils.lerp(-0.05 - flex * 0.16, 0.085, sit);
    // inclinaison vers l'intérieur du virage (le +x local est à gauche du skieur vu de dos)
    const bank = ski || p.mode === 'drag' ? p.lean * (1 - (p.air ?? 0)) : 0;
    const stagger = stride * 0.24 - bank * 0.095 + spin * 0.23;
    const skiLift = 0.16 * flip + 0.09 * spin;
    this.bank.rotation.set(0, 0, bank * 0.72);
    this.pelvis.position.set(0, hipH, hipZ);
    for (const leg of this.legs) {
      leg.hip.position.set(leg.x, hipH, hipZ);
      const phase = gait + (leg.x > 0 ? Math.PI : 0);
      const raise = pace * 0.13 * Math.max(0, Math.cos(phase));
      const footY = 0.1 + skiLift + raise;
      leg.foot.rotation.set(lounge ? -0.28 : -flip * 0.21 + pace * 0.24 * Math.max(0, Math.cos(phase - 0.9)), -Math.sign(leg.x) * spin * 0.22, bank * 0.8);
      const angle = this.bank.rotation.z;
      const dx = leg.x * (Math.cos(angle) - 1) + footY * Math.sin(angle);
      const down = hipH + leg.x * Math.sin(angle) - footY * Math.cos(angle);
      const advance = lounge ? 0.83 : Math.sign(leg.x) * stagger + THIGH * sit + pace * 0.32 * Math.sin(phase);
      const dy = Math.hypot(dx, down), dz = advance - hipZ;
      const d = Math.min(THIGH + SHIN - 0.001, Math.hypot(dy, dz));
      const a = Math.acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d));
      const base = Math.atan2(dz, dy);
      leg.hip.rotation.set(-(base + a), 0, Math.atan2(dx, down), 'ZXY');
      const k = Math.acos((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN));
      leg.knee.rotation.set(Math.PI - k, 0, 0);
      leg.foot.position.set(leg.x, skiLift + raise, advance);
    }
    // buste : droit debout, couché en œuf, plié pendant la poussée ; angulation (le haut du corps reste plus vertical)
    const fwd = lounge ? -0.56 : walk ? 0.05 + 0.05 * pace : p.mode === 'chair' ? 0.32 - 0.21 * sit : p.mode === 'drag' ? 0.12 : 0.1 + c * 0.35 + tuck * 0.75 + push * 0.55;
    this.torso.rotation.set(fwd + flip * 0.38, bank * 0.22 + spin * 0.48, -bank * 0.4 - spin * 0.18);
    this.head.rotation.set(-fwd * 0.85 + flip * 0.15 - (p.sip ?? 0) * 0.22, -bank * 0.38 + spin * 0.44, -bank * 0.23);
    // bras : angles cibles dans le monde
    let aW: number, fW: number, pW: number, spread = 0.25;
    if (walk || lounge) { aW = lounge ? -0.25 : -0.04; fW = lounge ? -1.25 : -0.3 - 0.35 * pace; pW = 0; spread = lounge ? 0.2 : 0.12; }
    else if (p.mode === 'chair') { aW = -0.65; fW = -1.55; pW = -0.35; spread = 0.1; }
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
    spread = THREE.MathUtils.lerp(spread, 0.16, gathered);
    aW -= flip * 0.48;
    fW -= flip * 0.37;
    const k = 1 - Math.exp(-dt * (dp >= 0 ? 30 : 12));
    this.armW += (aW - this.armW) * k; this.foreW += (fW - this.foreW) * k; this.poleW += (pW - this.poleW) * k;
    const t = p.t;
    this.poles.visible = !p.pilot && !walk && !lounge;
    for (const [i, arm] of this.arms.entries()) {
      const side = i === 0 ? -1 : 1;
      const sw = ski && dp < 0 ? Math.sin(t * 3 + i * Math.PI) * 0.04 * (1 - tuck) : 0;
      // en virage, le bras intérieur s'abaisse un peu
      const reach = side * (stride * 0.45 + bank * 0.24 + spin * 0.64);
      arm.sh.rotation.set(this.armW - fwd + sw + reach, 0, side * spread - bank * 0.14);
      arm.el.rotation.set(this.foreW - this.armW - flip * 0.24, side * spin * 0.35, 0);
      arm.pole.rotation.set(this.poleW - this.foreW - reach * 0.65, 0, side * 0.08);
      if (walk) arm.sh.rotation.x += side * Math.sin(gait) * 0.5 * pace;
      const hold = i === 0 ? p.hold ?? 0 : 0;
      if (hold > 0) {
        const sip = p.sip ?? 0, mix = THREE.MathUtils.lerp;
        const upper = mix(-0.35, -0.78, sip), fore = mix(lounge ? -1.5 : -1.7, -2.95, sip);
        arm.sh.rotation.x = mix(arm.sh.rotation.x, upper - fwd, hold);
        arm.sh.rotation.z = mix(arm.sh.rotation.z, 0.05 + 0.1 * sip, hold);
        arm.el.rotation.x = mix(arm.el.rotation.x, fore - upper, hold);
        arm.el.rotation.z = -0.42 * sip * hold;
        arm.pole.rotation.x = mix(arm.pole.rotation.x, -fore - 1.4, hold);
      } else arm.el.rotation.z = 0;
      if (p.pilot) {
        arm.sh.rotation.set(i === 0 ? -1.12 : -0.5, 0, side * 0.16);
        arm.el.rotation.x = i === 0 ? -0.65 : -1.35;
      }
    }
    if (p.mode === 'fallen') {
      this.bank.rotation.set(-1.35, 0, 0.3); this.pelvis.position.set(0, 0.3, -0.6);
    }
  }
}
