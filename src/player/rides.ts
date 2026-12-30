import * as THREE from 'three';
import { reflective } from '../world/gleam';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { PALETTE, type Look } from './look';
import type { StyleSlot } from './figures';
import type { Avatar, Pose } from './avatar';

const { lerp, clamp, smoothstep: ss } = THREE.MathUtils;

/** Comportement sur la neige ; les nombres multiplient ceux des skis, sauf mention contraire. */
export interface Rig {
  poles: boolean;
  sidecut: number;             // rayon de taille (m)
  edge: number; roll: number;  // prise de carre : angle atteint, rapidité
  hold: number; pivot: number; brake: number;
  drag: number; glide: number; // traînée de l'air, frottement ajouté
  float: number;               // poudreuse : ce qu'elle retient
  pop: number; soft: number;   // détente, tolérance à la réception
  push: number;                // élan donné au pied ou à la main
  kick?: boolean;              // un seul pied pousse : une impulsion par cycle, puis on glisse
  mass: number; tire: number;  // poids avec le matériel (kg), essoufflement
  prints: number[]; wide: number;   // traces : écarts à l'axe, demi-largeur ajoutée (m)
}
export interface Ride {
  id: 'ski' | 'snowboard' | 'snowscoot' | 'yooner' | 'airboard' | 'speedriding'; name: string; note: string; model: string; rig: Rig;
  /** Vitesse, maniabilité, sauts, poudreuse : 1 à 5, pour l'écran de choix. */
  marks: [number, number, number, number];
  the: string; on: string; off: string; low: number;   // ce que la caméra perd en hauteur (m)
  sail?: boolean;              // des skis et une voile, à la place des bâtons quand elle est dépliée
  figures: Partial<Record<StyleSlot, string>>;
}
const SKI: Rig = { poles: true, sidecut: 15, edge: 1, roll: 1, hold: 1, pivot: 1, brake: 1, drag: 1, glide: 0, float: 1, pop: 1, soft: 1, push: 1, mass: 82, tire: 1, prints: [-0.12, 0.12], wide: 0 };
export const RIDES: Ride[] = [
  { id: 'ski', name: 'Skis', note: 'Deux skis, deux bâtons. Le plus polyvalent.', model: '', rig: SKI, marks: [4, 3, 3, 3], the: 'les skis', on: 'Chausser les skis', off: 'Déchausser les skis', low: 0, figures: {} },
  { id: 'snowboard', name: 'Snowboard', note: 'De profil, sur une carre ou l\'autre. Flotte dans la poudreuse.', model: 'Snowboard', marks: [3, 3, 4, 5], the: 'le snowboard', on: 'Chausser le snowboard', off: 'Déchausser le snowboard', low: 0,
    rig: { ...SKI, poles: false, sidecut: 9, roll: 0.78, drag: 1.02, glide: 0.002, float: 0.42, pop: 1.14, soft: 1.1, push: 0.85, kick: true, prints: [0], wide: 0.085 }, figures: { grab: 'Indy', eagle: 'Nose grab', daffy: 'Tail grab', superman: 'Method' } },
  { id: 'snowscoot', name: 'Snowscoot', note: 'Un BMX sur deux planches. Vif, taillé pour sauter.', model: 'Snowscoot', marks: [3, 4, 5, 3], the: 'le snowscoot', on: 'Monter sur le snowscoot', off: 'Descendre du snowscoot', low: 0,
    rig: { ...SKI, poles: false, sidecut: 7.5, roll: 1.12, pivot: 1.35, drag: 1.0, glide: 0.004, float: 0.8, pop: 1.3, soft: 1.3, push: 1.1, prints: [0], wide: 0.075 }, figures: { grab: 'No hand', eagle: 'No foot', daffy: 'Can-can', superman: 'Superman seat' } },
  { id: 'yooner', name: 'Yooner', note: 'Un paret moderne, assis à vingt centimètres de la neige.', model: 'Yooner', marks: [3, 5, 1, 1], the: 'le yooner', on: 'S\'asseoir sur le yooner', off: 'Se lever du yooner', low: 0.5,
    rig: { ...SKI, poles: false, sidecut: 5.5, roll: 1.3, hold: 0.94, pivot: 1.7, brake: 1.12, drag: 0.8, glide: 0.013, float: 1.7, pop: 0.72, soft: 1.12, push: 0.8, prints: [0], wide: 0.012 }, figures: { grab: 'Main au patin', eagle: 'Grand écart', daffy: 'Pédalo', superman: 'La planche' } },
  { id: 'airboard', name: 'Airboard', note: 'À plat ventre, la tête en avant, sur coussin d\'air.', model: 'Airboard', marks: [5, 2, 2, 4], the: 'l\'airboard', on: 'S\'allonger sur l\'airboard', off: 'Se relever de l\'airboard', low: 0.85,
    rig: { ...SKI, poles: false, sidecut: 13, edge: 0.92, roll: 0.86, hold: 0.86, pivot: 0.9, brake: 0.82, drag: 0.62, glide: 0.009, float: 0.5, pop: 0.8, soft: 1.55, push: 0.75, prints: [0], wide: 0.2 }, figures: { grab: 'Sans les mains', eagle: 'Étoile de mer', daffy: 'Battements', superman: 'Bras tendus' } },
  { id: 'speedriding', name: 'Speed riding', note: 'Des skis et une petite voile : tire sur les poignées et tu décolles.', model: '', rig: SKI, marks: [4, 3, 5, 4], the: 'les skis', on: 'Chausser les skis', off: 'Déchausser les skis', low: 0, sail: true, figures: {} },
];
export const rideOf = (l: Look) => RIDES[l.ride ?? 0] ?? RIDES[0];
/** Un engin prend la place des skis ; le speed riding les garde aux pieds. */
export const mounted = (l: Look) => !!rideOf(l).model;

// ------------------------------------------------------------ modèles
let models: Map<string, THREE.Object3D> | null = null, loading: Promise<void> | null = null;
/** Les engins ne se chargent qu'au premier choix ; `then` est rappelé une fois prêts. */
function fetchModels(then: () => void) {
  loading ??= new GLTFLoader().loadAsync('data/engins.glb').then(g => { models = new Map(RIDES.filter(r => r.model).map(r => [r.model, g.scene.getObjectByName(r.model)!])); });
  loading.then(then, e => { loading = null; console.warn('Engins indisponibles', e); });
}
const tint = (m: THREE.MeshStandardMaterial, l: Look, shade: THREE.IUniform<number>) => {
  const c = m.clone(), a = new THREE.Color(PALETTE[l.ski1 ?? 6]), b = new THREE.Color(PALETTE[l.ski2 ?? 11]), art = m.name.startsWith('Decor');
  if (m.name === 'Couleur1') c.color.copy(a); if (m.name === 'Couleur2') c.color.copy(b);
  if (c.map) { c.map.anisotropy = 8; c.map.colorSpace = THREE.NoColorSpace; }
  c.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, { uShade: shade, uA: { value: a }, uB: { value: b } });
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uShade; uniform vec3 uA, uB;')
      .replace('#include <map_fragment>', art ? 'vec3 art = texture2D(map, vMapUv).rgb; diffuseColor.rgb = uA * art.r + uB * art.g + vec3(.88) * art.b + vec3(.018);' : '#include <map_fragment>')
      .replace('#include <opaque_fragment>', 'outgoingLight *= uShade;\n#include <opaque_fragment>');
  };
  c.customProgramCacheKey = () => art ? 'engin-decor' : 'engin'; reflective(c); return c;
};

/** Réglages de chaque engin : porté à pied, tenu par la main droite, hauteur d'appui quand il se penche. */
const CARRY: Record<string, { p: [number, number, number]; e: [number, number, number]; hand: [number, number, number]; stuck?: boolean; ground?: boolean }> = {
  snowboard: { p: [-0.31, 0.98, 0.06], e: [0.1, 0.04, Math.PI / 2 - 0.12], hand: [-0.13, 0.02, 0.0], stuck: true },
  snowscoot: { p: [-0.46, 0.05, -0.02], e: [0, -0.03, 0.05], hand: [0.22, 0.95, 0.362], ground: true },
  yooner: { p: [-0.33, 0.84, -0.02], e: [0.12, 0, Math.PI / 2 - 0.2], hand: [0.0, 0.215, 0.03] },
  airboard: { p: [-0.29, 0.86, 0.0], e: [0.1, 0, Math.PI / 2 - 0.1], hand: [0.216, 0.235, 0.285] },
};
export const carryOf = (l: Look) => CARRY[rideOf(l).id];
/** Où se posent les pieds en montant dessus : droite puis gauche (côté, hauteur, avant, cap). */
export const FEET: Record<string, [number, number, number, number][]> = {
  snowboard: [[0.055, 0, -0.26, -1.67], [0.055, 0, 0.26, -1.27]], snowscoot: [[-0.05, 0.028, -0.52, -0.75], [0.05, 0.028, -0.17, -0.28]],
  yooner: [[-0.24, 0, 0.12, 0], [0.24, 0, 0.12, 0]], airboard: [[-0.13, 0.15, -0.46, 0], [0.13, 0.15, -0.46, 0]],
};
const HALF: Record<string, number> = { snowboard: 0.12, snowscoot: 0.105, yooner: 0.05, airboard: 0.24 };
const AXIS = new THREE.Vector3(0, 0.945, -0.327);   // tube de direction du snowscoot
const X = new THREE.Vector3(1, 0, 0), Y = new THREE.Vector3(0, 1, 0), Z = new THREE.Vector3(0, 0, 1);
const THIGH = 0.46, SHIN = 0.46;

/** Engin sous le skieur : modèle accroché au corps et attitudes qui vont avec. */
export class Mount {
  readonly ride: Ride;
  readonly engine = new THREE.Group();
  near = false;                // vue à la première personne
  private fork: THREE.Object3D | null = null;
  private bank: THREE.Bone; private pelvis: THREE.Bone; private torso: THREE.Bone; private head: THREE.Bone;
  private legs: THREE.Bone[][];           // droite puis gauche : hanche, genou, pied
  private hands = [new THREE.Vector3(), new THREE.Vector3()]; private fresh = true;
  private last = 0; private skate = 0; private steer = 0; private kept: THREE.Quaternion[] = []; private spots: THREE.Vector3[] = [];
  private q = new THREE.Quaternion(); private r = new THREE.Quaternion(); private e = new THREE.Euler(); private m = new THREE.Matrix4(); private n = new THREE.Matrix4();
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private u = new THREE.Vector3(); private w = new THREE.Vector3(); private hip = new THREE.Vector3();
  /** Pied arrière déchaussé : dans sa fixation, en l'air, planté dans la neige, ou posé sur la planche. */
  private free = { at: 'bound' as 'bound' | 'swing' | 'snow' | 'pad', to: 'pad' as 'bound' | 'snow' | 'pad', u: 0, long: 0.3, idle: 0, beat: -1, held: 0, arc: 0.1, p: new THREE.Vector3(), yaw: 0, pitch: 0, from: new THREE.Vector3(), yaw0: 0, pitch0: 0, world: new THREE.Vector3(), was: new THREE.Vector3(), speed: 0, body: 0 };
  /** Vrai à l'instant où le pied se pose dans la neige ou la quitte, et l'endroit. */
  trod = false; readonly tread = new THREE.Vector3();
  private feet = [0, 1].map(() => ({ p: new THREE.Vector3(), q: new THREE.Quaternion(), knee: new THREE.Vector3(), free: 0 }));

  constructor(private avatar: Avatar, look: Look, shade: THREE.IUniform<number>, fitted: () => void) {
    this.ride = rideOf(look); const j = avatar.joints;
    [this.bank, this.pelvis, this.torso, this.head] = j; this.legs = [j.slice(10, 13), j.slice(13, 16)];
    this.bank.add(this.engine);
    const fit = () => {
      const from = models!.get(this.ride.model)!, made = new Map<THREE.Material, THREE.Material>(), copy = from.clone(true); copy.position.set(0, 0, 0);
      copy.traverse(o => { const m = o as THREE.Mesh; if (!m.isMesh) return; const old = m.material as THREE.MeshStandardMaterial; if (!made.has(old)) made.set(old, tint(old, look, shade)); m.material = made.get(old)!; m.castShadow = m.receiveShadow = true; m.userData.shared = true; });
      this.engine.add(copy); this.fork = copy.getObjectByName('SnowscootAvant') ?? null;
    };
    if (models) fit(); else fetchModels(() => { if (this.engine.parent) { fit(); fitted(); } });
  }
  dispose() { this.engine.removeFromParent(); this.engine.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) (m.material as THREE.Material).dispose(); }); this.rest(); }

  /** Rend le corps aux attitudes debout. */
  rest() { this.bank.position.set(0, 0, 0); this.pelvis.quaternion.identity(); this.engine.position.set(0, 0, 0); this.engine.quaternion.identity(); this.fresh = true; }

  /** Ce qui se déduit de l'inclinaison seule : appui sur la carre, train avant tourné. Vaut aussi pour un skieur reçu du réseau. */
  trim(lap = false) {
    const roll = 2 * Math.atan2(this.bank.quaternion.z, this.bank.quaternion.w);
    this.bank.position.set(0, lap ? 0 : HALF[this.ride.id] * Math.abs(Math.sin(roll)) * 0.85, 0);
    if (this.fork) this.fork.quaternion.setFromAxisAngle(AXIS, lap ? 0 : -roll * 0.55);
    if (lap) this.stow(); else { this.engine.position.set(0, 0, 0); this.engine.quaternion.identity(); }
    this.bank.updateMatrix();
  }

  /** Sur le télésiège : pendu au pied, tourné guidon vers soi, ou posé sur les genoux. */
  private stow() {
    const { engine, ride } = this;
    if (ride.id === 'snowboard') {
      const foot = this.legs[1][2]; engine.quaternion.copy(foot.quaternion).multiply(this.q.setFromAxisAngle(Y, Math.PI / 2 - 0.3));
      engine.position.copy(foot.position).sub(this.a.set(0.055, -0.004, 0.26).applyQuaternion(engine.quaternion));
    } else if (ride.id === 'snowscoot') { engine.position.set(0, -0.03, 0.66); engine.quaternion.setFromAxisAngle(Y, Math.PI); }
    else if (ride.id === 'yooner') { engine.position.set(0, 0.615, 0.52); engine.quaternion.setFromAxisAngle(X, 0.03); }
    else { engine.position.set(0, 0.63, 0.66); engine.quaternion.setFromAxisAngle(X, 0.05); }
  }

  /** Jambe pliée vers `knee`, cheville au-dessus du pied ; tout est donné dans le repère de l'engin. */
  private leg(i: number, at: THREE.Vector3) {
    const [hip, knee, foot] = this.legs[i], f = this.feet[i];
    hip.position.copy(at);
    const to = this.u.set(0, 0.1, 0).applyQuaternion(f.q).add(f.p).sub(at), far = to.length() - THIGH - SHIN + 0.004;
    if (f.free > 0 && far > 0) { f.p.addScaledVector(to, -far / to.length()); to.setLength(to.length() - far); }
    const d = clamp(to.length(), 0.2, THIGH + SHIN - 0.002); to.normalize();
    const flex = Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1));
    const frame = (m: THREE.Matrix4, u: THREE.Vector3, e: THREE.Vector3) => { e.addScaledVector(u, -e.dot(u)).normalize(); return m.makeBasis(u, e, this.c.crossVectors(u, e)); };
    frame(this.m, this.a.set(0, -THIGH - SHIN * Math.cos(flex), -SHIN * Math.sin(flex)).normalize(), this.b.set(0, 0, 1));
    this.m.transpose(); frame(this.n, to, this.w.copy(f.knee));
    hip.quaternion.setFromRotationMatrix(this.n.multiply(this.m)); knee.quaternion.setFromAxisAngle(X, flex);
    // un pied libre suit son tibia, la cheville a ses limites
    if (f.free > 0) { this.r.copy(hip.quaternion).multiply(knee.quaternion); const a = f.q.angleTo(this.r), most = 0.55; if (a > most) f.q.slerp(this.r, (1 - most / a) * f.free); }
    // les chaussures ne dépendent pas du corps : repère du skieur
    foot.quaternion.copy(this.bank.quaternion).multiply(f.q); foot.position.copy(f.p).applyQuaternion(this.bank.quaternion).add(this.bank.position);
  }
  private foot(i: number, x: number, y: number, z: number, yaw: number, pitch: number, kx: number, ky: number, kz: number) {
    const f = this.feet[i]; f.p.set(x, y, z); f.q.setFromEuler(this.e.set(pitch, yaw, 0, 'YXZ')); f.knee.set(kx, ky, kz); f.free = 0;
  }
  private footTo(i: number, k: number, x: number, y: number, z: number, yaw: number, pitch: number) {
    if (k <= 0.001) return; const f = this.feet[i]; f.free = Math.max(f.free, k); f.p.lerp(this.a.set(x, y, z), k); f.q.slerp(this.q.setFromEuler(this.e.set(pitch, yaw, 0, 'YXZ')), k);
  }

  /** Fait avancer le pied libre ; `beat` : phase de poussée, le pied se pose à 0 ; négatif si on ne pousse pas. */
  private kick(dt: number, beat: number) {
    const f = this.free, { root } = this.avatar, bank = this.bank;
    root.updateWorldMatrix(true, false); this.trod = false;
    const here = this.a.setFromMatrixPosition(root.matrixWorld); if (dt > 0) f.speed += (Math.min(12, here.distanceTo(f.was) / dt) - f.speed) * Math.min(1, dt * 12); f.was.copy(here);
    const on = beat >= 0 && f.speed < 5.2, rate = f.beat >= 0 && beat >= 0 && dt > 0 ? ((beat - f.beat + 1) % 1) / dt : 1, left = Math.max(dt, (1 - beat) / clamp(rate, 0.5, 2.5)), struck = on && f.beat > 0.5 && beat < 0.5; f.beat = beat;
    f.idle = on ? 0 : f.idle + dt; f.body += ((on ? 1 : f.at === 'bound' ? 0 : 0.45) - f.body) * (1 - Math.exp(-dt * (on ? 8 : 4)));
    const go = (to: typeof f.to, long: number, arc: number) => { f.at = 'swing'; f.to = to; f.u = 0; f.long = long; f.arc = arc; f.from.copy(f.p); f.yaw0 = f.yaw; f.pitch0 = f.pitch; };
    if (f.at === 'bound') { f.p.set(0.055, 0, -0.26); f.yaw = -(Math.PI / 2 + 0.10); f.pitch = 0; if (on) go('snow', left, 0.07); }
    else if (f.at === 'pad') { f.p.set(0.05, 0.02, -0.055); f.yaw = -1.5; f.pitch = 0; if (on) go('snow', left, 0.07); else if (f.idle > 1.3 || f.speed > 5) go('bound', 0.3, 0.06); }
    if (f.at === 'snow') {
      // planté : il reste où il est, c'est la planche qui avance
      f.held += dt; root.worldToLocal(f.p.copy(f.world)).sub(bank.position).applyQuaternion(this.q.copy(bank.quaternion).invert());
      const roll = clamp((-0.12 - f.p.z) / 0.5, 0, 1);
      f.pitch = 0.85 * roll * roll * (3 - 2 * roll); f.p.y = -0.012 + 0.17 * Math.sin(f.pitch); f.yaw = -0.30 - 0.12 * roll;
      if (f.p.z < -0.60 || f.p.z > 0.5 || f.p.x > -0.17 || f.p.x < -0.55 || f.held > 0.62 || !on && f.held > 0.2) {
        this.trod = f.p.z < -0.3; this.tread.copy(f.world);
        if (on) go('snow', left, 0.085); else go('pad', 0.42, 0.10);
      }
    } else if (f.at === 'swing') {
      if (on && f.to !== 'snow') go('snow', left, 0.07); else if (!on && f.to === 'snow') go('pad', 0.38, 0.06);
      if (f.to === 'snow') f.u += (1 - f.u) * Math.min(1, dt / left); else f.u = Math.min(1, f.u + dt / f.long);
      const u = f.u, e = u * u * (3 - 2 * u), [x, y, z, yaw] = f.to === 'snow' ? [-0.255, -0.012, 0.17, -0.30] : f.to === 'pad' ? [0.05, 0.02, -0.055, -1.5] : [0.055, 0, -0.26, -(Math.PI / 2 + 0.10)];
      f.p.set(lerp(f.from.x, x, e), lerp(f.from.y, y, e) + f.arc * Math.sin(Math.PI * Math.sqrt(u)), lerp(f.from.z, z, e));
      // au-dessus de la planche ou de la fixation, il passe par le haut
      if (f.to !== 'snow' || f.from.x > -0.1) f.p.y += 0.05 * Math.sin(Math.PI * u);
      f.yaw = lerp(f.yaw0, yaw, e); f.pitch = lerp(f.pitch0, 0, Math.min(1, u * 1.6)) - (f.to === 'snow' ? 0.22 * Math.sin(Math.PI * clamp((u - 0.45) / 0.55, 0, 1)) : 0);
      if (f.to === 'snow' ? struck || u > 0.995 : u >= 1) {
        f.at = f.to; f.held = 0;
        if (f.at === 'snow') { f.p.set(x, y, z); f.world.copy(f.p).applyQuaternion(bank.quaternion).add(bank.position); root.localToWorld(f.world); this.trod = true; this.tread.copy(f.world); }
      }
    }
    return f;
  }

  /** En route : sur la neige, en l'air ou tiré par une perche. */
  pose(p: Pose) {
    const { avatar, ride, bank, pelvis, torso, head } = this, dt = clamp(p.t - this.last, 0, 0.1); this.last = p.t;
    const air = p.air ?? 0, tuck = p.tuck, load = p.load ?? 0, toss = p.toss ?? 0, absorb = p.absorb ?? 0, spread = p.spread ?? 0, wedge = p.wedge ?? 0, cross = p.cross ?? 0, along = p.along ?? 0;
    const flip = p.flip ?? 0, spin = p.spin ?? 0, way = p.side ?? 1, whip = p.whip ?? 0, spot = p.spot ?? 0, lead = p.lead ?? 0, laid = p.laid ?? 0, shake = p.shake ?? 0;
    // les figures tenues se rangent par direction du geste
    const grab = Math.max(p.grab ?? 0, p.sieste ?? 0, p.tail ?? 0), open = Math.max(p.eagle ?? 0, p.poulet ?? 0, p.croise ?? 0), kick = Math.max(p.daffy ?? 0, p.velo ?? 0, p.shifty ?? 0), fly = Math.max(p.superman ?? 0, p.truck ?? 0, p.crawl ?? 0);
    const held = Math.max(grab, open, kick, fly), gather = Math.max(flip, spin * 0.75) * (1 - held);
    const poling = p.polePhase !== undefined && p.polePhase >= 0, stride = poling ? Math.sin(p.polePhase! * Math.PI * 2) : p.stride ?? 0;
    this.skate += ((Math.abs(stride) > 0.08 ? 1 : 0) - this.skate) * (1 - Math.exp(-dt * (Math.abs(stride) > 0.08 ? 9 : 2.6)));
    const c = clamp(p.crouch * (1 - tuck) + tuck * 0.85 + gather * 0.5 + load * 0.28 + absorb * 0.25 - toss * 0.3 + shake * 4, 0, 1), lean = p.lean * (1 - air), t = p.t, skate = this.skate * (1 - air);
    const gaze = p.gaze ?? 0, twist = p.twist ?? 0;
    this.steer += (lean - this.steer) * (1 - Math.exp(-dt * 12));
    let edge = 0, body = 0; const hip = this.hip, hands = [this.b.set(0, 0, 0).clone(), new THREE.Vector3()], hint = [new THREE.Vector3(-0.6, -0.5, -0.4), new THREE.Vector3(0.6, -0.5, -0.4)], keep = [0, 0];

    if (ride.id === 'snowboard') {
      // la planche penche plus que le corps ; à droite sur les orteils, à gauche assis sur les talons
      edge = clamp(lean * 0.86 + cross * 0.75, -1, 1); body = clamp(lean * 0.72 + cross, -1.05, 1.05) - edge;
      const toe = clamp(lean / 0.75, 0, 1), heel = clamp(-lean / 0.75, 0, 1), PSI = -1.22;
      // à petite vitesse, le pied arrière pousse sur la neige ; plus vite, on pompe avec les jambes
      const beat = air > 0.3 ? -1 : p.step !== undefined && p.step >= 0 ? p.step : poling ? (p.polePhase! + 0.7) % 1 : -1, foot = this.kick(dt, beat), go = foot.body * (1 - air), far = foot.at === 'bound' ? 0 : clamp((foot.p.z + 0.22) / 0.4, -1, 1) * go;
      const pump = poling && foot.speed >= 5 ? Math.sin(beat * Math.PI * 2) * (1 - air) : 0, press = foot.at === 'snow' ? go : 0;
      const H = lerp(0.93, 0.56, clamp(c + 0.16 * Math.max(0, pump), 0, 1)) - 0.05 * heel - 0.03 * toe - go * (0.075 + 0.035 * far);
      hip.set(0.035 + 0.13 * heel - 0.05 * toe + 0.05 * c, H, -0.02 - 0.05 * tuck + 0.10 * spread * 0 + 0.4 * along);
      for (const i of [0, 1]) this.foot(i, 0.055, -0.004, i ? 0.26 : -0.26, i ? -(Math.PI / 2 - 0.30) : -(Math.PI / 2 + 0.10), 0, -1, 0.25, i ? 0.42 : -0.30);
      const psi = PSI + 0.78 * go;
      if (foot.at !== 'bound') {
        // le poids passe sur la jambe avant, le bassin se tourne vers la pente
        const f = this.feet[0]; f.p.copy(foot.p); f.q.setFromEuler(this.e.set(foot.pitch, foot.yaw, 0, 'YXZ')); f.knee.set(lerp(-1, -0.18, go), 0.25, lerp(-0.3, 1, go)); f.free = 0.35;
        this.feet[1].knee.set(lerp(-1, -0.62, go), 0.25, lerp(0.42, 0.85, go));
      }
      hip.x += go * (-0.03 - 0.035 * press); hip.z += go * (0.17 - 0.05 * far);
      pelvis.quaternion.setFromEuler(this.e.set(0.10 * go, psi - 0.10 * far, 0, 'YXZ'));
      const pitch = 0.20 + go * (0.10 - 0.07 * far) + 0.42 * c + 0.30 * heel - 0.10 * toe + 0.35 * tuck + 0.45 * Math.max(grab, kick, open) - 0.35 * fly - 0.3 * laid - 0.25 * toss, turn = 0.42 - 0.12 * go + 0.18 * far + 0.25 * twist + 0.16 * lean + way * whip * 0.5 + lead * 0.4;
      torso.quaternion.setFromEuler(this.e.set(pitch, turn, -0.10 * (open - kick), 'YXZ'));
      head.quaternion.setFromEuler(this.e.set(-0.35 * pitch + (p.nod ?? 0) - 0.05 - go * (0.20 - 0.045 * far), clamp(-psi + 0.10 * far - turn + gaze * 0.6 + lead * 0.6, -1.25, 1.25), 0.12 * heel, 'YXZ'));
      const sway = 0.05 * Math.sin(t * 2.3), up = H + 0.22;
      hands[1].set(-0.16 + 0.10 * heel + sway, up + 0.05 * toe + 0.35 * air + 0.5 * toss - 0.3 * load - 0.1 * tuck, 0.52 - 0.12 * tuck + 0.10 * air); hands[0].set(-0.14 + 0.24 * heel - 0.06 * toe, up - 0.12 + 0.30 * air + 0.45 * toss - 0.35 * load, -0.50 + 0.22 * tuck - 0.06 * air);
      if (gather > 0) { hands[1].lerp(this.a.set(-0.30, H + 0.05, 0.20), gather * 0.8); hands[0].lerp(this.a.set(-0.30, H + 0.02, -0.16), gather * 0.8); }
      // bras fléchis, à l'opposé des jambes
      if (go > 0) { hands[1].lerp(this.a.set(0.30, H + 0.10 + 0.05 * Math.abs(far), 0.34 + 0.20 * far), go * 0.9); hands[0].lerp(this.a.set(-0.40, H + 0.08 + 0.05 * Math.abs(far), 0.24 - 0.24 * far), go * 0.9); }
      if (pump) { hands[1].y -= 0.10 * pump; hands[0].y -= 0.10 * pump; }
      // vue au travers du masque : les bras ne passent pas devant les yeux
      if (this.near) { const low = Math.max(air, toss); hands[1].lerp(this.a.set(-0.42, H - 0.12, 0.30), low); }
      // saisies : entre les pieds, spatule, talon, puis planche ramenée dans le dos
      const tucked = held * 0.36; hip.y -= tucked; if (fly > 0) { hip.y += 0.06 * fly; hip.x -= 0.16 * fly; body += 0.25 * fly; }
      hands[0].lerp(this.a.set(-0.125, 0.03, -0.02), grab); hands[1].lerp(this.a.set(-0.02, 0.10, 0.66), open); hands[0].lerp(this.a.set(-0.02, 0.10, -0.66), kick); hands[1].lerp(this.a.set(0.125, 0.03, 0.10), fly); hands[0].lerp(this.a.set(-0.45, H + 0.65, -0.55), fly * 0.9);
      if (open) hip.z += 0.16 * open; if (kick) hip.z -= 0.16 * kick; hands[1].lerp(this.a.set(-0.30, H + 0.55, 0.45), Math.max(grab, kick) * 0.8); hands[0].lerp(this.a.set(-0.25, H + 0.50, -0.45), open * 0.8);
      hint[0].set(-0.4, -0.5, -0.5); hint[1].set(0.5, -0.6, -0.3);
    } else if (ride.id === 'snowscoot') {
      edge = clamp(lean * 0.9 + cross * 0.85, -1, 1); body = clamp(lean * 0.62 + cross, -1, 1) - edge;
      const H = lerp(0.96, 0.66, c) - 0.05 * tuck;
      hip.set(-0.04 * lean, H, -0.36 - 0.10 * c - 0.10 * spread + 0.06 * absorb + 0.5 * along);
      this.foot(1, 0.05, 0.028, -0.17, -0.28, 0, 0.22, 0.1, 1); this.foot(0, -0.05, 0.028, -0.52, -0.75, 0, -0.55, 0.1, 1);
      // on pousse comme sur une trottinette
      this.footTo(0, skate, -0.24, 0.045 + 0.08 * Math.max(0, stride), -0.22 + 0.40 * stride, -0.05, 0.35 * Math.max(0, -stride));
      // ciseaux, jambes ouvertes ou corps étendu derrière le guidon
      this.footTo(0, open, -0.62, 0.42, -0.35, -0.6, 0.2); this.footTo(1, open, 0.62, 0.42, -0.30, 0.6, 0.2); this.footTo(0, kick, 0.50, 0.50, -0.02, -0.2, -0.5);
      hip.y += 0.12 * open + 0.10 * kick - 0.08 * grab; hip.lerp(this.a.set(0, 1.02, -0.72), fly); this.footTo(0, fly, -0.13, 0.98, -1.58, 0, 1.25); this.footTo(1, fly, 0.13, 1.04, -1.60, 0, 1.25);
      if (fly > 0) for (const f of this.feet) f.knee.lerp(this.a.set(0, -1, 0.1), fly);
      pelvis.quaternion.setFromEuler(this.e.set(0.95 * fly, -0.26 * (1 - fly) * (1 - skate * 0.6) + 0.2 * twist, 0));
      const pitch = 0.42 + 0.42 * c + 0.30 * tuck - 0.25 * toss + 0.2 * load - 0.55 * grab - 0.10 * fly + 0.08 * laid;
      torso.quaternion.setFromEuler(this.e.set(pitch, 0.18 + 0.2 * twist, 0, 'YXZ'));
      head.quaternion.setFromEuler(this.e.set(-0.72 * pitch - 0.75 * fly + (p.nod ?? 0) * 0.6, clamp(0.08 + gaze * 0.7 + lead * 0.7, -1.1, 1.1), 0, 'YXZ'));
      keep[0] = keep[1] = 1 - grab; const flap = 0.06 * Math.sin(t * 9) * grab;
      hands[0].set(-0.75, H + 0.62 + flap, -0.15); hands[1].set(0.75, H + 0.62 - flap, -0.15); hint[0].set(-0.9, this.near ? -1.4 : -0.1, -0.5); hint[1].set(0.9, this.near ? -1.4 : -0.1, -0.5);
    } else if (ride.id === 'yooner') {
      edge = clamp(lean * 0.78 + cross * 0.8, -0.85, 0.85); body = clamp(lean * 0.95 + cross, -1, 1) - edge;
      const lift = 0.35 * open + 0.16 * fly + 0.10 * gather, press = Math.max(spread * 0.8, wedge), pedal = t * 9;
      hip.set(-0.05 * lean, 0.352 - 0.02 * c + 0.05 * toss, -0.165);
      for (const i of [0, 1]) {
        const s = i ? 1 : -1, inside = clamp(-s * lean / 0.7, 0, 1);
        this.foot(i, s * (0.215 + 0.11 * inside + 0.10 * press - 0.03 * tuck), 0.02 + 0.05 * air + 0.012 * Math.sin(t * 23 + i * 2) * (1 - air) * Math.min(1, p.crouch * 3) - 0.03 * press, 0.60 + 0.06 * tuck - 0.10 * inside + 0.03 * press, s * -0.12, -0.50 - 0.25 * press + 0.12 * tuck, s * 0.35, 1, 0.15);
        this.footTo(i, skate, s * 0.27, 0.01 + 0.10 * Math.max(0, s * stride), 0.44 + 0.17 * s * stride, 0, -0.1); this.footTo(i, open, s * 0.72, 0.42, 0.40, s * 0.5, -0.5); this.footTo(i, Math.max(fly, laid), s * 0.09, 0.42, 0.72, 0, 0.2);
        this.footTo(i, kick, s * 0.14, 0.34 + 0.17 * Math.sin(pedal + i * Math.PI), 0.50 + 0.15 * Math.cos(pedal + i * Math.PI), 0, 0.1); this.footTo(i, gather, s * 0.12, 0.26, 0.40, 0, 0.1);
      }
      // les pieds restent à plat sur la neige pendant que le patin prend de la carre
      this.r.setFromAxisAngle(Z, -edge * (1 - air)); for (const f of this.feet) { f.p.applyQuaternion(this.r); f.p.y = Math.max(f.p.y, 0.02); f.q.premultiply(this.r); }
      pelvis.quaternion.setFromEuler(this.e.set(-0.12 - 0.30 * tuck - 0.12 * press - 0.45 * fly, 0, 0));
      const pitch = 0.16 + 0.24 * c - 0.42 * tuck - 0.22 * press + 0.36 * gather + 0.4 * grab + 0.25 * load - 0.25 * toss - 0.35 * Math.max(fly, laid) + 0.10 * skate;
      torso.quaternion.setFromEuler(this.e.set(pitch, 0.18 * lean + 0.2 * twist, 0.12 * lean, 'YXZ')); head.quaternion.setFromEuler(this.e.set(-0.6 * pitch + 0.10 + 0.40 * tuck + 0.5 * fly, clamp(gaze * 0.8 + lead * 0.8 - 0.2 * lean, -1.1, 1.1), 0, 'YXZ'));
      // une main reste au manche ; celle de l'intérieur du virage frôle la neige
      const right = clamp(lean / 0.32, 0, 1), left = clamp(-lean / 0.32, 0, 1);
      hands[0].set(-0.062, 0.612, 0.205); hands[1].set(0.062, 0.612, 0.205);
      this.r.setFromAxisAngle(Z, -edge); hands[0].lerp(this.a.set(-0.66, 0.13, -0.14).applyQuaternion(this.r), right * (1 - air)); hands[1].lerp(this.a.set(0.66, 0.13, -0.14).applyQuaternion(this.r), left * (1 - air));
      if (skate > 0) for (const i of [0, 1]) hands[i].lerp(this.a.set((i ? 1 : -1) * 0.36, 0.14 + 0.10 * Math.max(0, -stride), 0.10 - 0.30 * stride), skate * 0.85);
      hands[1].lerp(this.a.set(0.72, 0.95, -0.1), Math.max(open, fly * 0.9, grab)); hands[0].lerp(this.a.set(-0.06, 0.12, 0.42), grab); hands[1].lerp(this.a.set(0.62, 0.80, 0.05), air * (1 - held) * 0.8);
      hint[0].set(-0.8, -0.35, -0.6); hint[1].set(0.8, -0.35, -0.6);
    } else if (p.mode === 'drag') {
      // au téléski, on s'assoit dessus
      edge = clamp(lean * 0.5 + cross * 0.55, -0.5, 0.5); body = lean * 0.2; hip.set(0, 0.30, -0.22); keep[0] = keep[1] = 0;
      for (const i of [0, 1]) this.foot(i, (i ? 1 : -1) * 0.17, 0.20, 0.36, 0, -0.12, (i ? 1 : -1) * 0.25, 1, 0.1);
      pelvis.quaternion.setFromEuler(this.e.set(-0.05, 0, 0)); torso.quaternion.setFromEuler(this.e.set(0.16 + 0.2 * c, 0.2 * twist, 0)); head.quaternion.setFromEuler(this.e.set(-0.05, clamp(gaze + lead, -1, 1), 0, 'YXZ'));
      hands[0].set(-0.217, 0.236, 0.288); hands[1].set(0.217, 0.236, 0.288); hint[0].set(-0.8, -0.2, -0.5); hint[1].set(0.8, -0.2, -0.5);
    } else {
      edge = clamp(lean * 0.52 + cross * 0.55, -0.55, 0.55); body = lean * 0.12;
      const press = Math.max(spread, wedge), lifted = 0.20 * load + 0.14 * toss;
      hip.set(-0.09 * lean, 0.285 + 0.02 * c - 0.03 * absorb, -0.40); const paddle = t * 0 + stride;
      for (const i of [0, 1]) {
        const s = i ? 1 : -1, beat = 0.16 * Math.sin(t * 13 + i * Math.PI) * kick;
        // les pointes freinent en griffant la neige
        this.foot(i, s * (0.13 + 0.14 * press) + 0.20 * lean, 0.30 - 0.12 * press + 0.05 * tuck + 0.16 * air + beat, -1.26 + 0.05 * press, 0, 1.42 - 0.25 * press, s * 0.1, -1, 0.12);
        this.footTo(i, open, s * 0.62, 0.42, -1.10, s * -0.35, 1.3); this.footTo(i, gather, s * 0.12, 0.62, -0.86, 0, 2.3); this.footTo(i, grab, s * 0.10, 0.75, -0.95, 0, 2.2); this.footTo(i, fly, s * 0.07, 0.42, -1.29, 0, 1.55);
      }
      const arch = 0.06 + lifted + 0.10 * air + 0.14 * grab + 0.10 * open; pelvis.quaternion.setFromEuler(this.e.set(1.50 - arch * 0.6, 0.10 * lean, 0, 'YXZ'));
      torso.quaternion.setFromEuler(this.e.set(-arch, -0.12 * lean, -0.10 * lean)); head.quaternion.setFromEuler(this.e.set(-1.02 + 0.28 * tuck + arch, 0, clamp(gaze * 0.8 + lead * 0.7 - 0.25 * lean, -0.9, 0.9), 'XYZ'));
      for (const i of [0, 1]) {
        const s = i ? 1 : -1, h = hands[i].set(s * 0.217, 0.236, 0.288); h.lerp(this.a.set(s * 0.50, 0.16 + 0.10 * Math.max(0, s * paddle), 0.16 + 0.30 * s * paddle), skate * 0.9);
        h.lerp(this.a.set(s * 0.85, 0.52, 0.12), open); h.lerp(this.a.set(s * 0.30, 0.40, -0.42), grab); h.lerp(this.a.set(s * 0.13, 0.46, 0.80), fly); hint[i].set(s * 1, 0.25, 0.5);
      }
    }

    // la tête reste presque droite pendant que le corps se couche
    head.quaternion.multiply(this.q.setFromAxisAngle(Z, -0.6 * (edge + body)));
    bank.quaternion.setFromAxisAngle(Z, edge); this.trim();
    // le corps se penche autour de la neige, l'engin garde sa carre
    this.r.setFromAxisAngle(Z, body); hip.applyQuaternion(this.r); pelvis.position.copy(hip); pelvis.quaternion.premultiply(this.r);
    for (const i of [0, 1]) this.leg(i, this.b.set(i ? 0.12 : -0.12, 0, 0).applyQuaternion(pelvis.quaternion).add(hip).clone());
    avatar.root.updateMatrixWorld(true);
    // mains : posées sur l'engin elles suivent aussitôt, libres elles ont leur inertie
    const k = this.fresh ? 1 : 1 - Math.exp(-dt * (13 + 12 * Math.max(held, whip))); this.fresh = false;
    for (const i of [0, 1]) {
      this.hands[i].lerp(hands[i], ride.id === 'snowboard' ? k : Math.max(k, 0.5));
      const to = this.w.copy(this.hands[i]).applyMatrix4(bank.matrixWorld);
      if (keep[i] > 0 && this.fork) to.lerp(this.c.set((i ? 1 : -1) * 0.325, 0.99 - 0.62, 0.343 - 0.42).applyMatrix4(this.fork.matrixWorld), keep[i]);
      avatar.reach(i, to, 1, hint[i]);
    }
    void spot;
  }

  /** Assis sur le télésiège ; en se levant, on retrouve l'engin sous soi. */
  chair(p: Pose) {
    const sit = p.sit ?? 1, { avatar, ride } = this;
    if (sit > 0.001) {
      const [right, left] = this.legs;
      if (ride.id === 'snowboard') { left[2].quaternion.setFromEuler(this.e.set(0.12, -0.72, 0, 'YXZ')); }
      if (ride.id === 'snowscoot') for (const [i, l] of [right, left].entries()) { const f = this.feet[i]; f.p.set((i ? 1 : -1) * 0.065, 0.0, 0.80); f.q.identity(); f.knee.set((i ? 1 : -1) * 0.2, 1, 0.3); this.bank.quaternion.identity(); this.leg(i, this.b.copy(l[0].position).clone()); }
      this.bank.quaternion.identity(); this.trim(true); avatar.root.updateMatrixWorld(true);
      const s = this.engine.matrixWorld, spots: Record<string, [number, number, number]> = { snowscoot: [0.325, 0.99, 0.343], yooner: [0.10, 0.20, -0.20], airboard: [0.20, 0.20, -0.26] }, at = spots[ride.id];
      if (at) for (const i of [0, 1]) if (i || !(p.rise || p.dodge)) avatar.reach(i, this.w.set((i ? 1 : -1) * (ride.id === 'snowscoot' ? -1 : 1) * at[0], at[1], at[2]).applyMatrix4(s), 1, this.c.set(i ? 0.7 : -0.7, -0.6, -0.4));
    }
    if (sit < 0.999) this.settle(1 - sit, p.t, sit > 0.001);
  }

  /** Du corps tel qu'il est posé vers l'attitude en route : `k` de 0 à 1. */
  settle(k: number, t: number, stowed = false) {
    const { avatar } = this, { joints, moving } = avatar;
    joints.forEach((j, i) => (this.kept[i] ??= new THREE.Quaternion()).copy(j.quaternion)); moving.forEach((j, i) => (this.spots[i] ??= new THREE.Vector3()).copy(j.position));
    const at = this.engine.position.clone(), turn = this.engine.quaternion.clone();
    this.pose({ mode: 'ski', crouch: 0.35, lean: 0, tuck: 0, pole: 0, t });
    joints.forEach((j, i) => j.quaternion.copy(this.q.copy(this.kept[i]).slerp(j.quaternion, k))); moving.forEach((j, i) => j.position.lerpVectors(this.spots[i], j.position, k));
    if (stowed) { this.engine.position.copy(at).multiplyScalar(1 - k); this.engine.quaternion.copy(turn).slerp(this.q.identity(), k); }
  }

  /** Copie de l'engin pour la chute, le port à pied ou un ami. */
  copy(into: THREE.Group) { for (const o of this.engine.children) { const c = o.clone(true); c.getObjectByName('SnowscootAvant')?.quaternion.identity(); c.scale.multiplyScalar(this.avatar.tall); c.position.multiplyScalar(this.avatar.tall); into.add(c); } }
}
