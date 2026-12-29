import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TITINE, type Look } from './look';
import { TitineMotion } from './titine';
import { buildOf, shoulders, type Build } from './build';
import { material, pieces, reshape } from './wardrobe';
import { Mount, mounted } from './rides';

export interface Pose {
  crouch: number;      // 0 debout .. 1 recroquevillé
  lean: number;        // inclinaison latérale (rad), > 0 vers la droite
  tuck: number;        // position de recherche de vitesse
  pole: number;        // 0..1 planté de bâton (virage)
  polePhase?: number;  // cycle de poussée simultanée 0..1, absent ou < 0 au repos
  air?: number;        // 0..1 en vol : bras écartés pour l'équilibre
  spin?: number;
  flip?: number;
  grab?: number;       // figures tenues, 0..1
  eagle?: number;
  daffy?: number;
  superman?: number;
  velo?: number;
  poulet?: number;
  sieste?: number;
  crawl?: number;
  tail?: number;
  truck?: number;
  croise?: number;
  shifty?: number;
  laid?: number;       // 0..1 corps étendu, bras en croix
  side?: number;       // sens de la rotation : 1 vers la gauche, -1 vers la droite
  load?: number;       // 0..1 ramassé avant l'appel, mains basses derrière les hanches
  coil?: number;       // buste armé avant une rotation (rad), à l'opposé du sens de la figure
  toss?: number;       // 0..1 bras lancés vers le haut à la détente
  whip?: number;       // 0..1 bras fouettés dans le sens de la rotation
  spot?: number;       // 0..1 corps ouvert, la réception est en vue
  absorb?: number;     // 0..1 choc de la réception encaissé
  lead?: number;       // avance du regard sur le corps (rad), > 0 vers la gauche
  nod?: number;        // tête relevée (< 0) ou menton rentré (> 0) (rad)
  stride?: number;
  step?: number;       // cycle des pas glissés 0..1, négatif au repos
  sit?: number;
  pilot?: boolean;
  gait?: number;       // marche : phase du pas (rad)
  pace?: number;       // marche : amplitude 0..1
  settle?: number;     // transat : 0 debout devant, 0,55 assis au bord, 1 allongé
  stoop?: number;      // penché pour poser ou reprendre le sac 0..1
  hold?: number;       // 0..1 un verre dans la main droite
  twist?: number;      // rotation du buste par rapport aux skis (rad)
  look?: number;       // 0..1 regard par-dessus l'épaule droite
  rise?: number;       // assis : 0..1 se redresse pour attraper la barre
  rest?: number;       // assis : 0..1 skis posés sur le repose-pieds
  dodge?: number;      // assis : 0..1 jambes repliées sous le siège
  sip?: number;        // 0..1 main portée à la bouche
  cheers?: number;     // 0..1 chope levée au bout du bras droit
  joy?: number;        // 0..1 bras lancés au ciel, de joie
  reel?: number;       // 0..1 bras écartés, équilibre incertain
  gaze?: number;       // regard par rapport aux skis (rad), > 0 vers la gauche
  wedge?: number;      // 0..1 chasse-neige
  spread?: number;     // 0..1 appui large en dérapage
  speed?: number;         // m/s sur la piste
  verticalSpeed?: number; // vitesse verticale du skieur, en m/s
  shake?: number;      // tremblement des skis (m)
  cross?: number;      // dévers à rattraper pour rester d'aplomb (rad), > 0 vers la droite
  along?: number;      // idem dans l'axe des skis, > 0 vers l'avant
  /** Mains aux poignées d'une voile : prise, traction de la droite et de la gauche. */
  handles?: { k: number; right: number; left: number };
  mode: 'ski' | 'chair' | 'drag' | 'walk' | 'lounge';
  t: number;
}

export interface Stance {
  hip: THREE.Vector3; fwd: number; twist: number; side: number;
  feet: { p: THREE.Vector3; q: THREE.Quaternion }[];   // droite puis gauche, repère du skieur
}
export interface Loose { skis: THREE.Group[]; poles: THREE.Group[]; }

const THIGH = 0.46, SHIN = 0.46, ARM = 0.3;
const X = new THREE.Vector3(1, 0, 0);

export class Avatar {
  readonly body = new THREE.Group();
  private bank: THREE.Bone;
  private pelvis: THREE.Bone;
  private torso: THREE.Bone;
  private head: THREE.Bone;
  private suit = new THREE.Group(); private pack = new THREE.Group(); private boots = new THREE.Group();
  private skis = new THREE.Group(); private poles = new THREE.Group();
  private hands: THREE.Bone[] = [];
  private skeleton: THREE.Skeleton;
  private dark = { value: 1 };
  private lent: Loose[] = [];
  look!: Look;
  private legs: { hip: THREE.Bone; knee: THREE.Bone; foot: THREE.Bone; x: number }[] = [];
  private arms: { sh: THREE.Bone; el: THREE.Bone; pole: THREE.Bone }[] = [];
  private tips: THREE.Vector3[] = [];      // pointe de chaque bâton, repère du gant

  static async load(look: Look) {
    const loader = new GLTFLoader();
    const [model, titine] = await Promise.all([loader.loadAsync('data/skier.glb'),
      loader.loadAsync('data/titine.glb').catch(e => { console.warn('Titine indisponible', e); return null; })]);
    Avatar.model = model.scene;
    Avatar.parts.clear();
    for (const scene of [Avatar.model, titine?.scene]) scene?.traverse(o => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      const name = o.parent === scene ? o.name : o.parent!.name;
      Avatar.parts.set(name, [...Avatar.parts.get(name) ?? [], o]);
      o.geometry.setAttribute('rest', o.geometry.attributes.position);
    });
    return new Avatar(look);
  }

  static get hasTitine() { return Avatar.parts.has('Titine'); }
  private motion?: TitineMotion;
  private static model: THREE.Group;
  private static parts = new Map<string, THREE.SkinnedMesh[]>();
  readonly root = new THREE.Group();
  /** Échelle du corps et de son matériel. */
  tall = 1;
  private build!: Build;

  /** Articulations, dans un ordre fixe ; celles de `moving` changent aussi de place. */
  get joints() { return [this.bank, this.pelvis, this.torso, this.head, ...this.arms.flatMap(a => [a.sh, a.el, a.pole]), ...this.legs.flatMap(l => [l.hip, l.knee, l.foot])]; }
  get moving() { return [this.pelvis, ...this.legs.flatMap(l => [l.hip, l.foot])]; }
  get worn() { return { skis: this.skis.visible, poles: this.poles.visible }; }
  set worn(v: { skis: boolean; poles: boolean }) { this.skis.visible = v.skis; this.poles.visible = v.poles; if (this.mount) this.mount.engine.visible = v.skis; }

  /** Engin choisi à la place des skis. */
  mount: Mount | null = null;
  /** Rappelé quand la tenue change après coup, une fois l'engin chargé. */
  onFit: () => void = () => { };
  /** Repère du monde de l'engin ; à skis, celui de chaque chaussure. */
  deck(i: number) { return this.mount ? this.frame(this.bank) : this.boot(i); }
  /** Repère du monde d'une articulation, sans l'échelle du corps. */
  private frame(b: THREE.Bone) { b.updateWorldMatrix(true, false); return this.tall === 1 ? b.matrixWorld : this.frames[b.id] = (this.frames[b.id] ?? new THREE.Matrix4()).copy(b.matrixWorld).scale(this.d.setScalar(1 / this.tall)); }
  private frames: Record<number, THREE.Matrix4> = {};

  /** `own` : couleur de veste imposée, pour un joueur sans tenue choisie. */
  constructor(look: Look, own?: THREE.Color) {
    const source = [...Avatar.parts.values()][0][0].skeleton, bones = source.bones.map(b => { const c = new THREE.Bone(); c.name = b.name; c.position.copy(b.position); return c; });
    source.bones.forEach((b, i) => { const p = source.bones.indexOf(b.parent as THREE.Bone); (p < 0 ? this.root : bones[p]).add(bones[i]); });
    this.skeleton = new THREE.Skeleton(bones, source.boneInverses);
    const joint = (name: string) => {
      const bone = bones.find(b => b.name === name);
      if (!bone) throw new Error(`Skieur : os manquant (${name})`);
      return bone;
    };
    this.bank = joint('Bank'); this.pelvis = joint('Pelvis'); this.torso = joint('Spine'); this.head = joint('Helmet');
    this.body.add(this.suit, this.pack, this.poles);
    this.root.add(this.body, this.boots, this.skis);
    for (const side of ['Right', 'Left']) {
      const hip = joint('Hip' + side), pole = joint('Grip' + side), hand = joint('Hand' + side);
      this.legs.push({ hip, knee: joint('Knee' + side), foot: joint('Boot' + side), x: hip.position.x });
      this.arms.push({ sh: joint('Shoulder' + side), el: joint('Elbow' + side), pole });
      this.hands.push(hand);
      // le poing suit le bâton qu'il tient ; sinon il prolonge l'avant-bras
      hand.updateMatrix = () => {
        hand.rotation.x = this.poles.visible ? THREE.MathUtils.clamp(2 * Math.atan2(pole.quaternion.x, pole.quaternion.w) - Math.PI / 2, -0.75, 0.75) : 0.12;
        THREE.Object3D.prototype.updateMatrix.call(hand);
      };
    }
    this.dress(look, own);
  }

  /** Change de tenue sans toucher à la pose. */
  dress(look: Look, own?: THREE.Color) {
    if (look.body === TITINE && !Avatar.hasTitine) look = { ...look, body: 1 };
    if (look.body === TITINE) this.motion ??= new TitineMotion(this.skeleton, Avatar.parts.get('Titine')![0].skeleton);
    else if (this.motion) { this.motion.dispose(); this.motion = undefined; }
    this.look = look; this.fit(buildOf(look));
    const wear = pieces(mounted(look) ? { ...look, boots: 2 } : look), made = new Map<string, THREE.Material>();
    const fill = (group: THREE.Group, names: string[]) => {
      for (const o of group.children) ((o.userData.seen ?? (o as THREE.Mesh).material) as THREE.Material).dispose();
      group.clear();
      for (const name of names) for (const from of Avatar.parts.get(name) ?? []) {
        const kind = (from.material as THREE.Material).name;
        if (!made.has(kind)) made.set(kind, material(kind, look, this.dark, own));
        const mesh = new THREE.SkinnedMesh(reshape(from.geometry, kind, name, look), made.get(kind)!);
        mesh.bind(name === 'Titine' || name === 'HairWaves' ? this.motion!.skeleton : this.skeleton, new THREE.Matrix4());
        mesh.castShadow = true; mesh.frustumCulled = false; mesh.name = name;
        group.add(mesh);
      }
    };
    fill(this.suit, wear.suit); fill(this.pack, wear.pack); fill(this.boots, wear.boots); this.mount?.dispose(); this.mount = null;
    if (mounted(look)) { this.mount = new Mount(this, look, this.dark, () => { for (const l of this.lent) this.fillLoose(l); this.onFit(); }); this.mount.engine.visible = this.skis.visible; }
    fill(this.skis, mounted(look) ? [] : wear.skis); fill(this.poles, mounted(look) ? [] : wear.poles);
    this.tips.length = 0; if (this.within) this.hollow();
    for (const l of this.lent) this.fillLoose(l);
  }

  /** Taille, tête et carrure de la personne. */
  private fit(b: Build) {
    this.build = b; this.tall = b.tall; this.root.scale.setScalar(b.tall); this.head.scale.setScalar(b.head);
    this.head.position.y = 0.72 - 0.022 * b.child;
    this.arms.forEach((a, i) => { a.sh.position.x = (i ? 1 : -1) * (0.19 + shoulders(b)); });
  }

  /** Points d'une pièce figés dans l'attitude du moment, pour les figurants. */
  freeze(part: string) {
    this.root.updateMatrixWorld(true); this.skeleton.update();
    const v = new THREE.Vector3();
    return Avatar.parts.get(part)!.map(from => {
      const mesh = new THREE.SkinnedMesh(from.geometry); mesh.bind(this.skeleton, new THREE.Matrix4());
      const p = from.geometry.attributes.position, out = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) mesh.applyBoneTransform(i, v.fromBufferAttribute(p, i)).toArray(out, i * 3);
      return { kind: (from.material as THREE.Material).name, geometry: from.geometry, points: out };
    });
  }

  dispose() {
    for (const g of [this.suit, this.pack, this.boots, this.skis, this.poles]) for (const o of g.children) ((o as THREE.Mesh).material as THREE.Material).dispose();
    this.motion?.dispose(); this.skeleton.dispose();
  }

  /** Point de chaque bâton le plus loin du gant. */
  private findTips() {
    const p = new THREE.Vector3();
    this.tips = this.arms.map(({ pole }) => {
      const far = new THREE.Vector3();
      this.poles.traverse(o => {
        if (!(o instanceof THREE.SkinnedMesh)) return;
        const bone = o.skeleton.bones.findIndex(b => b.name === pole.name), at = o.geometry.attributes.position, skin = o.geometry.attributes.skinIndex;
        for (let i = 0; i < at.count; i++) {
          if (skin.getX(i) !== bone) continue;
          p.fromBufferAttribute(at, i).applyMatrix4(o.bindMatrix).applyMatrix4(o.skeleton.boneInverses[bone]);
          if (p.lengthSq() > far.lengthSq()) far.copy(p);
        }
      });
      return far;
    });
  }

  /** Pose la pointe d'un bâton (0 droite, 1 gauche) sur un point du monde : le bras suit. */
  plant(i: number, tip: THREE.Vector3, weight: number) {
    if (weight <= 0.001 || this.mount) return;
    if (!this.tips.length) this.findTips();
    const { pole } = this.arms[i], rest = this.tips[i], hand = this.p, to = this.d;
    pole.updateWorldMatrix(true, false);
    hand.setFromMatrixPosition(pole.matrixWorld);
    this.reach(i, hand.addScaledVector(to.copy(tip).sub(hand).normalize(), hand.distanceTo(tip) - rest.length() * this.tall), weight, this.elbow.set(i === 0 ? -0.6 : 0.6, -0.55, -0.55));
    pole.updateWorldMatrix(true, false);
    to.copy(tip).sub(hand.setFromMatrixPosition(pole.matrixWorld)).normalize();
    pole.parent!.getWorldQuaternion(this.q1).invert();
    pole.quaternion.slerp(this.q0.setFromUnitVectors(this.w.copy(rest).normalize(), to.applyQuaternion(this.q1)), weight);
  }
  /** Pointe d'un bâton dans le monde. */
  tip(i: number, out: THREE.Vector3) { if (this.mount) return out.setFromMatrixPosition(this.grip(i)); if (!this.tips.length) this.findTips(); this.arms[i].pole.updateWorldMatrix(true, false); return this.arms[i].pole.localToWorld(out.copy(this.tips[i])); }
  private p = new THREE.Vector3(); private d = new THREE.Vector3(); private elbow = new THREE.Vector3(); private q1 = new THREE.Quaternion();

  /** Skis aux pieds ; sinon ils sont portés, posés ou plantés à part. */
  set equipped(on: boolean) { this.skis.visible = this.held = on; if (this.mount) this.mount.engine.visible = on; }
  private held = true;
  /** Un bâton par gant ; sinon ils sont tenus à part. */
  set poled(on: boolean) { this.held = on; }
  /** Point entre les cuisses, où se loge la rondelle du téléski. */
  seat(out: THREE.Vector3) { this.pelvis.updateWorldMatrix(true, false); return this.pelvis.localToWorld(out.set(0, -0.2, -0.03)); }

  /** Copies rigides des skis et des bâtons (droite puis gauche), dans le repère de la chaussure ou du gant ; elles suivent les changements de tenue. */
  loose(): Loose {
    const make = () => [0, 1].map(() => { const g = new THREE.Group(); g.matrixAutoUpdate = false; return g; }), out: Loose = { skis: make(), poles: make() };
    this.lent.push(out); this.fillLoose(out);
    return out;
  }

  /** Copie rigide du sac, dans le repère du buste ; `low` : son point le plus bas. */
  bag(out: THREE.Group) { this.rigid(this.pack, [out], ['Spine']); const box = new THREE.Box3(); for (const o of out.children as THREE.Mesh[]) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox!.clone().applyMatrix4(o.matrix)); } return box; }
  /** Le buste, pour y accrocher le sac. */
  get back() { return this.frame(this.torso); }

  private fillLoose(out: Loose) {
    if (this.mount) { for (const g of [...out.skis, ...out.poles]) { for (const o of g.children) if (!o.userData.engine) (o as THREE.Mesh).geometry.dispose(); g.clear(); } this.mount.copy(out.skis[0]); for (const o of out.skis[0].children) o.userData.engine = true; return; }
    if (out.skis[0].children[0]?.userData.engine) out.skis[0].clear();
    this.rigid(this.skis, out.skis, ['BootRight', 'BootLeft']); this.rigid(this.poles, out.poles, ['GripRight', 'GripLeft']);
  }

  private rigid(source: THREE.Group, groups: THREE.Group[], bones: string[]) {
    groups.forEach((group, side) => {
      for (const o of group.children) (o as THREE.Mesh).geometry.dispose();
      group.clear();
      const bone = this.skeleton.bones.findIndex(b => b.name === bones[side]);
      for (const o of source.children as THREE.SkinnedMesh[]) {
        const g = o.geometry.toNonIndexed(), skin = g.attributes.skinIndex, keep: number[] = [];
        for (let i = 0; i < skin.count; i++) if (skin.getX(i) === bone) keep.push(i);
        if (!keep.length) continue;
        const geo = new THREE.BufferGeometry();
        for (const key of ['position', 'normal', 'color', 'rest']) {
          const from = g.attributes[key], data = new Float32Array(keep.length * from.itemSize);
          keep.forEach((v, i) => { for (let c = 0; c < from.itemSize; c++) data[i * from.itemSize + c] = from.getComponent(v, c); });
          geo.setAttribute(key, new THREE.BufferAttribute(data, from.itemSize));
        }
        // positions laissées au repos : les motifs s'y repèrent
        const mesh = new THREE.Mesh(geo, o.material); mesh.castShadow = true; mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false; mesh.matrix.makeScale(this.tall, this.tall, this.tall).multiply(this.skeleton.boneInverses[bone]);
        group.add(mesh);
      }
    });
  }

  /** Jambes et buste imposés (chausse et déchausse), par-dessus la pose en cours ; pieds en mètres, bassin à l'échelle du corps. */
  stance(o: Stance) {
    this.mount?.rest();
    this.bank.rotation.set(0, 0, 0);
    this.pelvis.position.copy(o.hip);
    this.legs.forEach((leg, i) => {
      const { q } = o.feet[i], p = this.w.copy(o.feet[i].p).divideScalar(this.tall);
      leg.foot.position.copy(p); leg.foot.quaternion.copy(q);
      const ankle = this.v.set(0, 0.1, 0).applyQuaternion(q).add(p);
      leg.hip.position.set(o.hip.x + leg.x, o.hip.y, o.hip.z);
      this.bend(leg, ankle.x - leg.hip.position.x, o.hip.y - ankle.y, ankle.z - o.hip.z);
    });
    this.torso.rotation.set(o.fwd, o.twist, o.side, 'YXZ');
    this.head.rotation.set(-o.fwd * 0.35, 0, -o.side * 0.5);
  }

  private bend(leg: { hip: THREE.Bone; knee: THREE.Bone }, dx: number, down: number, dz: number) {
    const dy = Math.hypot(dx, down), d = Math.min(THIGH + SHIN - 0.001, Math.max(0.16, Math.hypot(dy, dz)));
    const a = Math.acos((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d));
    leg.hip.rotation.set(-(Math.atan2(dz, dy) + a), 0, Math.atan2(dx, down), 'ZXY');
    leg.knee.rotation.set(Math.PI - Math.acos((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN)), 0, 0);
  }

  private v = new THREE.Vector3(); private w = new THREE.Vector3(); private n = new THREE.Vector3(); private h = new THREE.Vector3();
  private m0 = new THREE.Matrix4(); private m1 = new THREE.Matrix4(); private q0 = new THREE.Quaternion();

  /** Amène une main (0 droite, 1 gauche) vers un point du monde. `hint` : direction du coude, repère du buste. */
  reach(i: number, target: THREE.Vector3, weight = 1, hint?: THREE.Vector3) {
    if (weight <= 0.001) return;
    const { sh, el } = this.arms[i], side = i === 0 ? -1 : 1;
    this.torso.updateWorldMatrix(true, false);
    const to = this.torso.worldToLocal(this.v.copy(target)).sub(sh.position);
    const d = THREE.MathUtils.clamp(to.length(), 0.12, 2 * ARM - 0.004), flex = Math.PI - Math.acos(1 - d * d / (2 * ARM * ARM));
    to.normalize();
    const basis = (m: THREE.Matrix4, u: THREE.Vector3, e: THREE.Vector3) => {
      e.addScaledVector(u, -e.dot(u)).normalize();
      return m.makeBasis(u, e, this.n.crossVectors(u, e));
    };
    // bras plié au repos (coude vers le bas), puis tourné pour viser la cible
    this.w.set(0, -1 - Math.cos(flex), Math.sin(flex)).normalize();
    basis(this.m0, this.w, this.h.set(0, -1, 0.0001));
    const rest = this.m0.transpose();
    basis(this.m1, to, hint ? this.h.copy(hint) : this.h.set(side * 0.35, -0.7, -0.6));
    this.q0.setFromRotationMatrix(this.m1.multiply(rest));
    sh.quaternion.slerp(this.q0, weight);
    el.quaternion.slerp(this.q0.setFromAxisAngle(X, -flex), weight);
  }

  /** Bras levés vers les commandes ; tirer les ramène aux hanches. */
  private steer({ k, right, left }: NonNullable<Pose['handles']>) {
    if (k > 0.5) this.poles.visible = false;
    this.torso.updateWorldMatrix(true, false);
    for (const i of [0, 1]) { const s = this.arms[i].sh.position, side = i ? 1 : -1, pull = i ? left : right; this.reach(i, this.torso.localToWorld(this.d.set(s.x + side * (0.1 + 0.06 * pull), s.y + 0.27 - 0.56 * pull, s.z + (this.within ? 0.4 : 0.22) - 0.08 * pull)), k, this.elbow.set(side * 0.9, -0.5, -0.25)); }
  }
  /** Attache d'une voile à l'épaule, dans le monde. */
  strap(i: number, out: THREE.Vector3) { const s = this.arms[i].sh.position; this.torso.updateWorldMatrix(true, false); return this.torso.localToWorld(out.set(s.x * 0.85, s.y - 0.02, s.z + 0.07)); }

  /** Tend un bras vers le ciel ; `out` : écart sur le côté, `ahead` : vers l'avant (m). */
  private raise(i: number, k: number, out: number, ahead: number) {
    this.torso.updateWorldMatrix(true, false); const s = this.arms[i].sh.position;
    this.reach(i, this.torso.localToWorld(this.d.set(s.x + (i ? out : -out), s.y + 0.5, s.z + ahead)), k);
  }

  /** Repère du monde d'un gant (0 droite, 1 gauche). */
  grip(i: number) { return this.frame(this.arms[i].pole); }
  /** Repère du monde d'une chaussure (0 droite, 1 gauche). */
  boot(i: number) { return this.frame(this.legs[i].foot); }
  /** Repère du monde du buste (origine aux hanches). */
  get chest() { return this.frame(this.torso); }

  /** Assombrit le personnage dans une pièce. */
  shade(k: number) { this.dark.value = k; }

  launchHand(out: THREE.Vector3) { return this.arms[0].pole.getWorldPosition(out); }

  /** Lèvres, dans le repère du monde. */
  mouth(out: THREE.Vector3) { this.head.updateWorldMatrix(true, false); return this.head.localToWorld(out.set(0, -0.082, 0.118)); }

  eyePose(position: THREE.Vector3, orientation: THREE.Quaternion) {
    this.head.localToWorld(position.set(0, -0.006, 0.128));
    this.head.getWorldQuaternion(orientation);
  }

  // angles des bras dans le repère du monde (autour de l'axe latéral), lissés
  private static ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  private within = false;
  /** Vu de l'intérieur : la tête ne se dessine plus, mais garde son ombre. */
  set first(on: boolean) {
    if (on === this.within) return;
    this.within = on; this.hollow();
  }
  private hollow() {
    for (const o of [...this.suit.children, ...this.pack.children] as THREE.Mesh[]) {
      const seen = o.userData.seen ??= o.material; o.material = this.within ? Avatar.ghost : seen;
    }
  }

  private armW = [-0.35, -0.35]; private foreW = [-1.1, -1.1]; private poleW = [0.35, 0.35]; private lastT = 0;
  private spreadW = [0.25, 0.25];

  /** Attitude du moment ; un engin a les siennes. */
  pose(p: Pose) {
    this.articulate(p); if (p.handles && p.handles.k > 0) this.steer(p.handles);
    // le bâton pend à la dragonne pendant que la main tient la chope
    if (p.cheers) { this.raise(0, p.cheers, 0.02, 0); const { rotation: r } = this.arms[0].pole; r.x = THREE.MathUtils.lerp(r.x, 2.75, p.cheers); }
    if (p.joy) { const wave = 0.16 * Math.sin(p.t * 11); if (!p.hold) this.raise(0, p.joy, 0.22 + wave, 0.06); this.raise(1, p.joy, 0.22 - wave, 0.06); }
    this.motion?.update(p, this.pelvis, this.torso);
  }

  private articulate(p: Pose) {
    const m = this.mount; if (!m) { this.figure(p); return; }
    if (p.mode === 'ski' || p.mode === 'drag') { this.root.visible = this.body.visible = this.pack.visible = true; this.poles.visible = false; m.pose(p); return; }
    m.rest(); this.figure(p); if (p.mode === 'chair') m.chair(p);
  }

  /** Pose des articulations (cinématique inverse simple pour les jambes). */
  private figure(p: Pose) {
    const ski = p.mode === 'ski';
    const walk = p.mode === 'walk', lounge = p.mode === 'lounge';
    // s'asseoir : le bassin descend vers le bord, puis le dos bascule et les jambes s'étendent
    const settle = lounge ? p.settle ?? 1 : 0, down1 = THREE.MathUtils.smootherstep(settle, 0, 0.62), back1 = THREE.MathUtils.smootherstep(settle, 0.5, 1), bow = Math.sin(Math.PI * down1), stoop = lounge ? p.stoop ?? 0 : 0;
    const pace = walk ? p.pace ?? 0 : 0, gait = p.gait ?? 0;
    const dt = Math.min(0.1, Math.max(0, p.t - this.lastT)); this.lastT = p.t;
    const tuck = ski ? p.tuck : 0;
    const dp = ski && p.polePhase !== undefined && p.polePhase >= 0 ? p.polePhase % 1 : -1;
    const sm = THREE.MathUtils.smootherstep;
    // flexion du buste pendant la poussée
    const push = dp >= 0 ? Math.sin(Math.PI * THREE.MathUtils.clamp((dp - 0.28) / 0.55, 0, 1)) : 0;
    const spin = p.spin ?? 0, flip = p.flip ?? 0;
    const grab = p.grab ?? 0, eagle = p.eagle ?? 0, daffy = p.daffy ?? 0, superman = p.superman ?? 0;
    const tail = p.tail ?? 0, truck = p.truck ?? 0, croise = p.croise ?? 0, shifty = p.shifty ?? 0, laid = p.laid ?? 0;
    const load = p.load ?? 0, coil = p.coil ?? 0, toss = p.toss ?? 0, whip = p.whip ?? 0, spot = p.spot ?? 0, absorb = p.absorb ?? 0, way = p.side ?? 1;
    const velo = p.velo ?? 0, poulet = p.poulet ?? 0, sieste = p.sieste ?? 0, crawl = p.crawl ?? 0, turn = p.t * 9;
    const open = Math.max(eagle, daffy, superman, sieste, crawl, laid, shifty * 0.8);
    const gathered = Math.max(spin * 0.7, flip) * (1 - open);
    let c = ski ? THREE.MathUtils.clamp(p.crouch * (1 - tuck) + tuck * 0.9 + push * 0.2 + gathered * 0.43, 0, 1) : 0;
    c = THREE.MathUtils.lerp(c * (1 - open), 0.34, Math.max(grab, velo * 0.8, poulet * 1.3));
    c = THREE.MathUtils.lerp(c, truck > croise ? 0.42 : 0.3, Math.max(tail, truck, croise)) * (1 - 0.55 * toss);
    this.root.visible = true;
    this.body.visible = true;
    // jambes : hanche au-dessus des pieds, genoux vers l'avant
    const stride = ski ? p.stride ?? 0 : 0;
    const sit = p.mode === 'chair' ? p.sit ?? 1 : 0, rise = (p.rise ?? 0) * sit, rest = (p.rest ?? 0) * sit, dodge = (p.dodge ?? 0) * sit;
    const flex = p.mode === 'chair' ? 0.35 : p.mode === 'drag' ? p.crouch : walk ? 0.03 + 0.07 * pace * (1 + Math.cos(gait * 2)) / 2 : c;
    const hipH = (lounge ? THREE.MathUtils.lerp(THREE.MathUtils.lerp(0.967, 0.56, down1), 0.42, back1) - 0.12 * stoop : THREE.MathUtils.lerp(0.98 - flex * 0.44 - 0.035 * stride ** 2, 0.61, sit) + 0.13 * rise) - 0.13 * Math.abs(Math.sin(p.cross ?? 0));
    const hipZ = (lounge ? 0.04 * back1 - 0.1 * stoop : walk ? 0 : THREE.MathUtils.lerp(-0.05 - flex * 0.16, 0.085, sit)) + hipH * Math.sin(p.along ?? 0) * 0.8;
    // inclinaison vers l'intérieur du virage (le +x local est à gauche du skieur vu de dos)
    const bank = ski || p.mode === 'drag' ? p.lean * (1 - (p.air ?? 0)) : 0;
    // en dévers le corps reste d'aplomb : la jambe amont se plie, le ski amont avance, le buste penche un peu vers l'aval
    const cross = p.cross ?? 0, along = p.along ?? 0, roll = THREE.MathUtils.clamp(bank * 0.72 + cross, -1.05, 1.05);
    const wedge = p.wedge ?? 0, wide = p.spread ?? 0, shake = p.shake ?? 0;
    // le ski intérieur avance, le bassin entre dans le virage
    const stagger = stride * 0.24 - bank * 0.13 - cross * 0.17 + way * spin * 0.23 + way * whip * 0.1, shift = ski ? -bank * 0.075 : 0;
    const skiLift = (0.16 * flip + 0.09 * spin) * (1 - Math.max(open, grab)) + 0.4 * grab + 0.34 * tail + 0.42 * truck + 0.3 * croise + 0.12 * shifty + 0.08 * whip + 0.2 * eagle + 0.2 * daffy + 0.05 * superman + 0.035 * rest - 0.1 * dodge;
    this.bank.rotation.set(0, 0, roll);
    this.pelvis.position.set(shift, hipH, hipZ);
    for (const leg of this.legs) {
      leg.hip.position.set(leg.x + shift, hipH, hipZ);
      const phase = gait + (leg.x > 0 ? Math.PI : 0);
      const pedal = turn + (leg.x > 0 ? Math.PI : 0), kick = Math.sin(p.t * 15 + (leg.x > 0 ? Math.PI : 0));
      const raise = pace * 0.13 * Math.max(0, Math.cos(phase)) + velo * (0.24 + 0.2 * Math.sin(pedal)) + poulet * 0.12;
      const s = Math.sign(leg.x), stretch = leg.x * (3.5 * eagle - 0.25 * grab + 1.7 * wedge + 0.35 * wide + 0.55 * spot - 0.5 * laid + 0.4 * absorb - 1.1 * croise);
      const lift = skiLift + raise + shake * s, footY = 0.1 + lift;
      const pitch = (lounge ? -0.28 * back1 : -flip * 0.21 + pace * 0.24 * Math.max(0, Math.cos(phase - 0.9))) - s * daffy * 0.95 + velo * 0.35 * Math.cos(pedal) + (superman + crawl) * 0.55 + crawl * 0.25 * kick - grab * 0.12 + dodge * 0.35 - toss * 0.2 + spot * 0.1 + tail * 0.78 - truck * 0.62 - croise * 0.34 + laid * 0.16;
      leg.foot.rotation.set(pitch, s * (0.4 * eagle - spin * 0.22 * (1 - grab) * (1 - croise) - 0.2 * grab - 0.3 * wedge - 0.62 * croise) - way * shifty * 1.05 + way * whip * 0.12, THREE.MathUtils.clamp(bank * 0.8 + cross * 0.3, -0.85, 0.85) + s * (0.5 * eagle + 0.2 * wedge) - way * whip * 0.2 + way * shifty * 0.25);
      const angle = this.bank.rotation.z;
      const dx = leg.x * (Math.cos(angle) - 1) + footY * Math.sin(angle) + stretch - shift;
      const down = hipH + leg.x * Math.sin(angle) - footY * Math.cos(angle) + 0.1 * (1 - Math.cos(pitch));
      const advance = (lounge ? 0.5 * down1 + 0.33 * back1 : s * stagger + THIGH * sit + pace * 0.32 * Math.sin(phase)) + s * daffy * 0.62 + velo * (0.12 + 0.3 * Math.cos(pedal)) + crawl * 0.16 * kick + sieste * (leg.x > 0 ? 0.16 : 0) - (superman + crawl) * 0.22 + 0.16 * grab + 0.08 * rest - 0.2 * dodge - 0.3 * tail + 0.26 * truck + 0.12 * croise + s * 0.07 * croise - 0.12 * laid;
      this.bend(leg, dx, down, advance - hipZ + (daffy + superman) * 0.1 * Math.sin(pitch));
      leg.foot.position.set(leg.x + stretch, lift, advance);
    }
    // buste : droit debout, couché en œuf, plié pendant la poussée ; angulation (le haut du corps reste plus vertical)
    const fwd = lounge ? 0.05 + 0.5 * bow + 0.8 * stoop - 0.61 * back1 : walk ? 0.05 + 0.05 * pace : p.mode === 'chair' ? 0.32 - 0.21 * sit - 0.12 * rise : p.mode === 'drag' ? -0.02 + p.crouch * 0.45 : 0.1 + c * 0.35 + tuck * 0.75 + push * 0.55;
    const turned = p.twist ?? 0, lead = p.lead ?? 0;
    this.torso.rotation.set(fwd + along * 0.8 + Math.abs(ski ? turned : 0) * 0.16 + flip * 0.38 * (1 - open) + grab * 0.62 - superman * 0.25 + load * 0.3 - toss * 0.26 + truck * 0.62 - tail * 0.16 - laid * 0.34 - spot * 0.1 + absorb * 0.24,
      (ski ? 0 : bank * 0.22) + way * spin * 0.2 * (1 - grab) + lead * 0.42 * (1 - grab) + grab * 0.35 + way * shifty * 0.62 + coil + turned - 0.55 * (p.look ?? 0),
      -bank * (ski ? 0.54 : 0.4) - cross * 0.16 - way * spin * 0.18 - way * whip * 0.16 + tail * 0.3, ski && spin + grab === 0 ? 'YXZ' : 'XYZ');
    // le regard devance le corps : par-dessus l'épaule en vrille, au-delà du front en salto
    this.head.rotation.set(-fwd * 0.85 + flip * 0.15 - (p.sip ?? 0) * 0.22 + (p.nod ?? 0) - load * 0.24 - truck * 0.4 + laid * 0.1, (p.gaze === undefined ? -bank * 0.38 : p.gaze - turned) + lead * 0.72 - coil * 0.75 - way * shifty * 0.35 - 0.75 * (p.look ?? 0), -bank * 0.23 - way * whip * 0.12);
    // bras : angles cibles dans le monde
    let aW: number, fW: number, pW: number, spread = 0.25;
    if (walk || lounge) { aW = lounge ? -0.04 - 0.21 * back1 + 0.55 * bow : -0.04; fW = lounge ? -0.3 - 0.95 * back1 + 0.5 * bow : -0.3 - 0.35 * pace; pW = 0; spread = lounge ? 0.12 + 0.08 * back1 + 0.12 * bow : 0.12; }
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
    aW -= flip * 0.48 * (1 - open);
    fW -= flip * 0.37 * (1 - open);
    if (open + grab + velo + poulet > 0) {
      const to = (k: number, a: number, f: number, w: number, s: number) => {
        aW = THREE.MathUtils.lerp(aW, a, k); fW = THREE.MathUtils.lerp(fW, f, k); pW = THREE.MathUtils.lerp(pW, w, k); spread = THREE.MathUtils.lerp(spread, s, k);
      };
      to(grab, -0.5, -0.9, 0.6, 1.5); to(eagle, -0.15, -0.35, 0.3, 1.85); to(daffy, -0.3, -0.7, 0.4, 0.75); to(superman, -2.75, -2.9, -0.5, 0.3);
      to(velo, -0.75, -1.35, 0.5, 0.3); to(poulet, 0.15, -2.1, 1.6, 1.15); to(sieste, -2.7, -5.1, -2.6, 0.75); to(crawl, -1.5, -1.7, 0.2, 0.3);
    }
    // le geste lancé va vite, le retour au calme prend son temps
    const k = 1 - Math.exp(-dt * (dp >= 0 ? 30 : 12 + 14 * Math.max(whip, toss)));
    for (const i of [0, 1]) {
      let a = aW, f = fW, w = pW, s = spread;
      const to = (g: number, ...[ta, tf, tw, ts]: number[]) => { if (g > 0) { const { lerp } = THREE.MathUtils; a = lerp(a, ta, g); f = lerp(f, tf, g); w = lerp(w, tw, g); s = lerp(s, ts, g); } };
      // `ahead` : bras du côté où l'on tourne ; il ouvre la voie, l'autre traverse devant la poitrine
      const ahead = (i === 0 ? -1 : 1) === way, arm = 1 - Math.max(open, grab);
      if (ski) {
        // vu du masque, les gants restent hauts et devant, dans le bas de l'image
        if (this.within) to((1 - tuck) * 0.9, -0.82, -1.78, 0.62, 0.62);
        to(p.reel ?? 0, -0.3, -0.62 - 0.3 * Math.sin(p.t * 2.1 + i * 2), 0.55, 1.2 + 0.35 * Math.sin(p.t * 1.7 + i * 2.6));
        to(load, 0.62, -0.12, 1.2, 0.34); to(toss, -1.5, -2.05, 0.35, 0.5);
        to(absorb * 0.8, -0.55, -0.8, 0.75, 0.85);
        to(spin * arm, ...(ahead ? [-0.15, -1.7, 1.35, 0.32] : [-0.8, -1.95, 1.3, -0.12]));
        to(whip * arm, ...(ahead ? [0.55, -0.75, 0.95, 1.05] : [-1.45, -1.95, 0.7, -0.22]));
        // sous le masque, les bras groupés restent sous le menton
        if (this.within) { to(spin * arm, ...(ahead ? [0.05, -1.1, 1, 0.5] : [-0.2, -1.25, 1.1, 0.1])); to(whip * arm, ...(ahead ? [0.45, -0.6, 0.9, 1] : [-0.6, -1.3, 0.8, -0.05])); }
        to(spot * arm * 0.9, -0.4, -1.0, 0.55, ahead ? 0.72 : 0.98);
        to(laid, -0.35, -0.5, 0.35, 1.62); to(croise, -0.3, -0.62, 0.2, ahead ? 1.5 : 1.15);
        to(shifty, -0.45, -0.75, 0.5, 1.2); to(tail, ...(i ? [-1.9, -2.2, 0.3, 1.0] : [0.5, 0.1, 0.8, 0.4])); to(truck, -1.1, -1.35, 0.9, 0.1);
      }
      this.armW[i] += (a - this.armW[i]) * k; this.foreW[i] += (f - this.foreW[i]) * k; this.poleW[i] += (w - this.poleW[i]) * k;
      this.spreadW[i] = ski ? this.spreadW[i] + (s - this.spreadW[i]) * Math.min(1, k * 1.4) : s;
    }
    const t = p.t;
    this.poles.visible = this.held && !p.pilot && !walk && !lounge;
    this.pack.visible = !lounge;
    for (const [i, arm] of this.arms.entries()) {
      const side = i === 0 ? -1 : 1;
      const sw = ski && dp < 0 ? Math.sin(t * 3 + i * Math.PI) * 0.04 * (1 - tuck) : 0;
      // en virage, le bras intérieur s'abaisse un peu
      const reach = side * (stride * 0.45 + bank * 0.24 + daffy * 0.75), armW = this.armW[i], foreW = this.foreW[i];
      arm.sh.rotation.set(armW - fwd + sw + reach, 0, side * (this.spreadW[i] + 0.17 * this.build.fat) - bank * 0.14 + cross * 0.16);
      arm.el.rotation.set(foreW - armW - flip * 0.24, 0, 0);
      arm.pole.rotation.set(this.poleW[i] - foreW - reach * 0.65, 0, side * 0.08);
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
    // ailes qui battent, moulinets du nageur
    if (poulet > 0) { const flap = Math.sin(p.t * 17); for (const [i, arm] of this.arms.entries()) arm.sh.rotation.z += (i ? 1 : -1) * 0.5 * flap * poulet; this.head.rotation.x += 0.28 * flap * poulet; }
    if (crawl > 0) for (const [i, arm] of this.arms.entries()) {
      arm.sh.rotation.x = THREE.MathUtils.lerp(arm.sh.rotation.x, -(p.t * 7 + i * Math.PI) % (Math.PI * 2), crawl); arm.el.rotation.x = THREE.MathUtils.lerp(arm.el.rotation.x, -0.35, crawl);
    }
    // main droite sur la carre du ski gauche, devant la chaussure
    if (grab > 0) {
      const foot = this.legs[1].foot; foot.updateWorldMatrix(true, false);
      this.reach(0, foot.localToWorld(this.w.set(0.02, 0.03, 0.42)), grab);
    }
    // main droite sur le talon du ski droit, coude vers l'extérieur
    if (tail > 0) { const { foot } = this.legs[0]; foot.updateWorldMatrix(true, false); this.reach(0, foot.localToWorld(this.w.set(-0.03, 0.03, -0.56)), tail, this.elbow.set(-0.8, 0.1, -0.6)); }
    // une main sur chaque spatule, comme sur un grand volant
    if (truck > 0) for (const i of [0, 1]) { const { foot } = this.legs[i]; foot.updateWorldMatrix(true, false); this.reach(i, foot.localToWorld(this.w.set(i ? 0.03 : -0.03, 0.04, 0.6)), truck); }
  }
}
