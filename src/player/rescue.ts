import * as THREE from 'three';
import type { Run } from '../world/courses';
import type { Chopper } from '../world/saga';
import type { Paths } from '../world/paths';
import type { Neighbour } from '../world/crowd';
import { Avatar } from './avatar';
import { DEFAULT, type Look } from './look';
import { Stunts } from './stunts';
import type { Input } from '../input';
import { Sled, SledModel, sledParts, type Drive, type Ground } from './sled';

const { clamp, damp, smoothstep } = THREE.MathUtils, UP = THREE.Object3D.DEFAULT_UP, rnd = (a: number, b: number) => a + Math.random() * (b - a), any = <T>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
/** Distances d'intervention (m), vitesse d'un transport confortable (m/s), portée où l'on entend quelqu'un appeler. */
const REACH = 9, DROP = 13, GENTLE = 11.2, EAR = 130;

export type Care = 'attelle' | 'echarpe' | 'matelas' | 'collier' | 'couverture' | 'pelle';
export type Way = 'traineau' | 'selle' | 'helico';
export const CARE: Record<Care, string> = { attelle: 'Attelle de jambe', echarpe: 'Écharpe et attelle de bras', matelas: 'Matelas coquille', collier: 'Collier cervical', couverture: 'Couverture de survie', pelle: 'Pelle à neige' };
export const WAY: Record<Way, string> = { traineau: 'Traîneau', selle: 'Place arrière', helico: 'Hélicoptère' };

type Pose = 'knee' | 'wrist' | 'lie' | 'cold' | 'stuck';
interface Case { id: string; title: string; call: string; says: string; pose: Pose; care: Care; others: Care[]; why: string; way: Way; ways: Way[]; because: string; off?: boolean; search?: boolean; witness?: boolean; }
/** Interventions courantes d'un service des pistes. */
const CASES: Case[] = [
  { id: 'genou', title: 'Genou douloureux', call: 'Une personne au sol, douleur au genou. Un témoin a planté ses skis en croix.', says: 'J\'ai senti un craquement dans le genou. Je ne peux plus appuyer dessus.', pose: 'knee', care: 'attelle', others: ['couverture', 'collier'], why: 'L\'attelle bloque le genou avant tout déplacement.', way: 'traineau', ways: ['selle', 'helico'], because: 'Jambe immobilisée : couché dans le traîneau, sans urgence vitale.', witness: true },
  { id: 'poignet', title: 'Poignet gonflé', call: 'Chute sur une main, poignet déformé. La personne est consciente et tient debout.', says: 'Je suis tombé sur la main. Mon poignet a doublé de volume.', pose: 'wrist', care: 'echarpe', others: ['matelas', 'attelle'], why: 'Le bras est immobilisé contre le buste.', way: 'selle', ways: ['traineau', 'helico'], because: 'La personne tient assise : la place arrière suffit.' },
  { id: 'dos', title: 'Choc au dos', call: 'Choc contre un arbre, forte douleur au dos. Ne pas déplacer.', says: 'J\'ai mal au dos et des fourmis dans les jambes.', pose: 'lie', care: 'matelas', others: ['attelle', 'echarpe'], why: 'Le matelas se durcit et tient tout le corps d\'un bloc.', way: 'helico', ways: ['traineau', 'selle'], because: 'Dos touché avec des fourmillements : ni secousses ni attente.', witness: true },
  { id: 'tete', title: 'Collision, tête touchée', call: 'Collision entre deux skieurs. Une personne a perdu connaissance quelques secondes.', says: 'Qu\'est-ce qui s\'est passé ? J\'ai mal au cou.', pose: 'lie', care: 'collier', others: ['echarpe', 'couverture'], why: 'Le cou est maintenu avant de bouger la tête.', way: 'helico', ways: ['selle', 'traineau'], because: 'Perte de connaissance : direction l\'hôpital, par les airs.', witness: true },
  { id: 'cheville', title: 'Jambe bloquée', call: 'Mauvaise réception, douleur au tibia. Balisage en place.', says: 'Ma jambe me lance dès que je bouge.', pose: 'knee', care: 'attelle', others: ['echarpe', 'pelle'], why: 'La jambe est tenue droite avant le transport.', way: 'traineau', ways: ['helico', 'selle'], because: 'Couché, jambe tenue : le traîneau est fait pour ça.', witness: true },
  { id: 'froid', title: 'Épuisement et froid', call: 'Une personne assise au bord de la piste, épuisée, grelotte et n\'ose plus descendre.', says: 'J\'ai tellement froid. Mes jambes ne me portent plus.', pose: 'cold', care: 'couverture', others: ['collier', 'attelle'], why: 'La couverture garde la chaleur et coupe le vent.', way: 'selle', ways: ['helico', 'traineau'], because: 'Pas de blessure : retour au chaud derrière toi.' },
  { id: 'poudreuse', title: 'Coincé dans la poudreuse', call: 'Quelqu\'un s\'est enfoncé dans la poudreuse sous la piste, un ski perdu. Pas de blessure.', says: 'Je m\'enfonce dès que je pousse. Je n\'arrive pas à sortir.', pose: 'stuck', care: 'pelle', others: ['matelas', 'echarpe'], why: 'On dégage la neige autour des jambes avant de tirer.', way: 'selle', ways: ['traineau', 'helico'], because: 'Fatigué mais indemne : la place arrière suffit.', off: true },
  { id: 'perdu', title: 'Personne égarée', call: 'Une personne égarée hors-piste. Position approximative : cherche dans le cercle et tends l\'oreille.', says: 'Ouf ! Je t\'ai entendu venir. Je tournais en rond depuis une heure.', pose: 'cold', care: 'couverture', others: ['attelle', 'matelas'], why: 'Première chose après des heures dehors : la chaleur.', way: 'selle', ways: ['helico', 'traineau'], because: 'La personne va bien : on la ramène.', off: true, search: true },
];

export interface Base { name: string; sub: string; x: number; y: number; z: number; h: number; }
interface Mission { case: Case; run: Run; n: number; at: THREE.Vector3; near: THREE.Vector3; down: THREE.Vector3; heading: number; look: Look; color: THREE.Color; par: number; time: number; heard: boolean; }
export type Phase = 'free' | 'call' | 'go' | 'care' | 'treat' | 'way' | 'load' | 'back' | 'air' | 'report';
export interface Report { title: string; stars: { label: string; on: boolean }[]; note: string; }
export interface Choice { label: string; key: string; run: () => void; }
/** Ce que l'interface affiche : message radio, réponses, tâche en cours. */
export interface Panel { from: string; text: string; tone: '' | 'good' | 'bad'; choices: Choice[]; left?: number; }

export interface World extends Ground {
  runs: Run[]; paths: Paths; clear(x: number, z: number, r: number): boolean; normal(x: number, z: number, out: THREE.Vector3): THREE.Vector3;
  around(): Neighbour[]; strike(id: number, vx: number, vz: number): void; allowed(x: number, z: number): boolean;
}

/** Service de secours : la motoneige, les appels radio et les personnes à ramener. */
export class Rescue {
  readonly group = new THREE.Group();
  sled: Sled | null = null; phase: Phase = 'free'; mission: Mission | null = null; calls = true; panel: Panel | null = null; report: Report | null = null;
  comfort = 1; done = 0; stars = 0; bases: Base[] = []; home = 0;
  /** Où confier les blessés : front de neige et gares de télémix, d'où ils descendent en cabine. */
  posts: Base[] = []; private drop: Base | null = null;
  onRadio: (open: boolean) => void = () => { }; onSay: (title: string, sub: string) => void = () => { }; onDone: (stars: number) => void = () => { }; onCue: (cue: 'care' | 'load' | 'shout' | 'horn', force: number, pan: number) => void = () => { }; onBlink: () => void = () => { };
  private wait = 6; private timer = 0; private clock = 0; private mistakes = 0; private uphill = false; private quick = false; private refused = 0; private shout = 0; private last = ''; private warned = 0; private seat = false;
  private hurt: Avatar | null = null; private pal: Avatar | null = null; private hurtColor = new THREE.Color(); private palColor = new THREE.Color();
  private cross!: THREE.Object3D; private flags: THREE.Object3D[] = []; private litter!: THREE.Object3D; private beam!: THREE.Mesh; private ring!: THREE.Mesh; private cable!: THREE.Mesh; private heli: Chopper | null = null; private hoist = 0; private gone = 0;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private q = new THREE.Quaternion(); private n = new THREE.Vector3();

  constructor(private world: World) { this.group.visible = false; }

  async load() {
    if (this.sled) return;
    const p = await sledParts(); if (this.sled) return;
    this.sled = new Sled(new SledModel(p), p, this.world); this.group.add(this.sled.group);
    this.cross = p.Croix.clone(true); this.litter = new THREE.Group(); const lying = p.Blesse.clone(true); lying.position.z = 2.05; this.litter.add(lying); this.cross.visible = this.litter.visible = false; this.group.add(this.cross, this.litter);
    // colonne de lumière au-dessus du lieu à rejoindre, cercle au sol
    const fade = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: new THREE.Color(0xff5a1f) }, uK: { value: 1 } },
      vertexShader: 'varying float vH; void main() { vH = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }', fragmentShader: 'uniform vec3 uColor; uniform float uK; varying float vH; void main() { gl_FragColor = vec4(uColor * 1.4, uK * 0.42 * pow(1.0 - vH, 1.6)); }' });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 70, 20, 1, true).translate(0, 35, 0), fade); this.beam.renderOrder = 4; this.beam.frustumCulled = false;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.94, 1, 160, 1), new THREE.MeshBasicMaterial({ color: 0xff5a1f, transparent: true, opacity: 0.8, depthWrite: false, side: THREE.DoubleSide })); this.ring.frustumCulled = false; this.ring.renderOrder = 4;
    this.cable = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1, 6).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: 0x23282d, roughness: 0.6 })); this.cable.frustumCulled = false;
    this.beam.visible = this.ring.visible = this.cable.visible = false; this.group.add(this.beam, this.ring, this.cable);
    // fanions de part et d'autre des postes de secours
    for (const b of this.posts) for (const s of [-1, 1]) { const f = p.Balise.clone(true), x = b.x + Math.cos(b.h) * s * 6.5, z = b.z - Math.sin(b.h) * s * 6.5; f.position.set(x, this.world.height(x, z), z); f.rotation.y = b.h + Math.PI; this.flags.push(f); this.group.add(f); }
    for (const who of ['hurt', 'pal'] as const) { const a = this[who] = new Avatar(DEFAULT, who === 'hurt' ? this.hurtColor : this.palColor); a.root.visible = false; this.group.add(a.root); }
  }

  get pos() { return this.sled!.pos; }
  /** Conduite possible : ni soins, ni chargement. */
  get driving() { return this.phase === 'free' || this.phase === 'call' || this.phase === 'go' || this.phase === 'back' || this.phase === 'report'; }
  /** Où aller : le blessé, puis le poste. */
  get target(): THREE.Vector3 | null {
    const m = this.mission; if (!m || this.phase === 'call' || this.phase === 'free' || this.phase === 'report') return null;
    if (this.phase === 'back') { const b = this.post; return this.b.set(b.x, b.y, b.z); }
    return this.b.copy(m.case.search && !m.heard ? m.near : m.at);
  }
  /** Prochain point à suivre par les pistes, et chemin restant. */
  get lead() { const t = this.target; if (!t) return null; return this.world.paths.toward(this.pos.x, this.pos.z, t.x, t.z); }
  /** Poste de secours où déposer. */
  get post() { return this.drop ?? this.posts[0]; }
  private nearest() { let least = Infinity; for (const p of this.posts) { const { far } = this.world.paths.toward(this.pos.x, this.pos.z, p.x, p.z); if (far < least) { least = far; this.drop = p; } } }
  /** Point que regarde la caméra pendant les soins. */
  get scene() { return this.mission && !this.driving ? this.mission.at : null; }

  start(base: number, calls: boolean) {
    const s = this.sled!, b = this.bases[base]; this.home = base; this.calls = calls; this.clean(); s.towing = calls; s.beacon = calls; s.place(b.x, b.z, b.h); this.group.visible = s.group.visible = true;
    this.wait = 7; this.refused = 0;
  }
  stop() { this.clean(); this.group.visible = false; }

  private clean() {
    this.thrown = false; this.stunts.reset(); this.phase = 'free'; this.mission = null; this.panel = this.report = null; this.comfort = 1; this.seat = false; this.hoist = this.gone = 0; if (!this.sled) return;
    this.sled.loaded = false; this.cross.visible = this.litter.visible = this.beam.visible = this.ring.visible = this.cable.visible = this.hurt!.root.visible = this.pal!.root.visible = false; if (this.heli) this.heli.group.visible = false;
  }

  // ------------------------------------------------------------ appels
  /** Demande un appel sans attendre. */
  ask() { if (this.phase !== 'free') return; this.calls = true; this.sled!.towing = true; this.sled!.beacon = true; this.refused = 0; this.wait = 0; }

  /** Un lieu crédible : au bord d'une piste, ou un peu plus bas dans la neige profonde. */
  private find(kind: Case): Mission | null {
    const w = this.world, here = this.pos;
    for (let k = 0; k < 260; k++) {
      const run = any(w.runs), u = rnd(0.12, 0.88) * run.length; let s = 0, i = 1; for (; i < run.pts.length - 1; i++) { const l = Math.hypot(run.pts[i][0] - run.pts[i - 1][0], run.pts[i][1] - run.pts[i - 1][1]); if (s + l >= u) break; s += l; }
      const [ax, az] = run.pts[i - 1], [bx, bz] = run.pts[i], l = Math.hypot(bx - ax, bz - az) || 1, dx = (bx - ax) / l, dz = (bz - az) / l, side = Math.random() < 0.5 ? -1 : 1, out = kind.off ? run.half + rnd(18, 48) : run.half - rnd(3, 6), t = clamp(u - s, 0, l);
      const x = ax + dx * t + dz * side * out, z = az + dz * t - dx * side * out, d = Math.hypot(x - here.x, z - here.z), wide = k < 130 ? 1100 : 2400;
      if (d < 260 || d > wide || !w.allowed(x, z) || Math.abs(x) > w.half - 200 || Math.abs(z) > w.half - 200 || !w.clear(x, z, 5) || kind.off !== undefined && w.groomed(x, z) > 0.1) continue;
      const n = w.normal(x, z, this.n), steep = Math.hypot(n.x, n.z); if (steep > 0.5 || steep < 0.03) continue;
      const down = new THREE.Vector3(n.x, 0, n.z).normalize(), at = new THREE.Vector3(x, w.height(x, z), z), a = Math.random() * 6.28, far = kind.search ? rnd(20, 65) : 0, female = Math.random() < 0.5 ? 1 : 0;
      return {
        case: kind, run, at, near: new THREE.Vector3(x + Math.cos(a) * far, 0, z + Math.sin(a) * far), down, n: Math.max(1, Math.ceil((run.length - u) / 40)), heading: Math.atan2(down.x, down.z) + rnd(-0.5, 0.5), par: 30 + d / 8 + (kind.search ? 35 : 0), time: 0, heard: !kind.search,
        look: { ...DEFAULT, body: female, hair: female ? any([1, 2, 4]) : 0, hairColor: any([0, 1, 2, 4, 5]), skin: any([0, 1, 2, 3, 4]), topMotif: any([0, 1, 2, 4]), top2: any([0, 4, 11]), bottom1: any([2, 3, 4, 0]), hat1: any([0, 3, 14, 5, 11]), back: 2 }, color: new THREE.Color(any([0xee3532, 0x206ade, 0xffb21b, 0x00a79d, 0xc5de24, 0xe2337d, 0xf2f4f5])),
      };
    }
    return null;
  }

  private ring1() {
    const kind = any(CASES.filter(c => c.id !== this.last)), m = this.find(kind); if (!m) { this.wait = 4; return; }
    this.mission = m; this.last = kind.id; this.phase = 'call'; this.timer = 24;
    this.panel = { from: 'PC sécurité', tone: '', left: 1, text: `« ${kind.call} Piste ${m.run.name}, ${kind.search ? 'secteur de la ' : ''}balise ${m.n}. Tu prends\u00a0?\u00a0»`, choices: [{ label: 'J\'y vais', key: 'lift', run: () => this.accept() }, { label: 'Pas maintenant', key: 'skis', run: () => this.refuse() }] };
    this.onRadio(true);
  }

  private accept() {
    const m = this.mission!, d = this.world.paths.toward(this.pos.x, this.pos.z, m.at.x, m.at.z).far; this.phase = 'go'; this.clock = this.mistakes = 0; this.uphill = this.quick = false; this.comfort = 1; this.refused = 0; this.sled!.towing = this.sled!.beacon = true; m.par = 22 + d / 12 + (m.case.search ? 35 : 0);
    this.panel = null; this.dress(); this.onRadio(false); this.onSay('Bien reçu', `${m.run.name}, balise ${m.n}`);
  }
  private refuse(silent = false) {
    this.phase = 'free'; this.mission = null; this.panel = null; this.refused++; this.wait = this.refused > 1 ? 90 : 35; this.onRadio(false);
    this.onSay(silent ? 'Appel repris par un collègue' : 'Un collègue s\'en charge', this.refused > 1 ? 'La radio te laisse tranquille un moment' : 'Balade-toi, le PC rappellera');
  }

  /** Blessé, témoin, skis en croix et repères. */
  private dress() {
    const m = this.mission!, w = this.world, hurt = this.hurt!, pal = this.pal!; this.hurtColor.copy(m.color); hurt.dress(m.look, this.hurtColor); hurt.worn = { skis: false, poles: false }; hurt.root.visible = true;
    pal.root.visible = !!m.case.witness; if (m.case.witness) { this.palColor.setHex(any([0x206ade, 0xff841b, 0x7a3cc4, 0x2f9e4f])); pal.dress({ ...DEFAULT, body: Math.random() < 0.5 ? 1 : 0, topMotif: 1, bottom1: 3, hat1: 11 }, this.palColor); pal.worn = { skis: false, poles: false }; }
    // les skis en croix se plantent au-dessus du blessé : les autres les voient d'abord
    const x = m.at.x - m.down.x * 5, z = m.at.z - m.down.z * 5; this.cross.visible = !m.case.off; this.cross.position.set(x, w.height(x, z), z); this.cross.rotation.y = Math.atan2(-m.down.x, -m.down.z); this.cross.updateMatrixWorld(true);
  }

  // ------------------------------------------------------------ sur place
  private halt() { this.sled!.speed = 0; }
  private arrive() {
    const m = this.mission!, s = this.sled!, above = (m.at.x - s.pos.x) * m.down.x + (m.at.z - s.pos.z) * m.down.z; this.halt(); this.uphill = above > 0.8; this.quick = this.clock <= m.par; m.heard = true; this.phase = 'care'; this.cross.visible = true;
    if (m.case.off) { const x = m.at.x - m.down.x * 4, z = m.at.z - m.down.z * 4; this.cross.position.set(x, this.world.height(x, z), z); this.cross.rotation.y = Math.atan2(-m.down.x, -m.down.z); }
    const picks = [m.case.care, ...m.case.others].sort(() => Math.random() - 0.5); this.onCue('care', 0.6, 0);
    this.panel = { from: 'La personne', tone: '', text: `« ${m.case.says} »`, choices: picks.map((c, i) => ({ label: CARE[c], key: String(i + 1), run: () => this.treat(c) })) };
  }
  private treat(c: Care) {
    const m = this.mission!, good = c === m.case.care; if (!good) this.mistakes++; this.phase = 'treat'; this.timer = 3.4; this.onCue('care', 1, 0);
    this.panel = { from: good ? 'Bon réflexe' : `Plutôt : ${CARE[m.case.care].toLowerCase()}`, tone: good ? 'good' : 'bad', text: m.case.why, choices: [] };
  }
  private askWay() {
    const m = this.mission!, ways = [m.case.way, ...m.case.ways].sort(() => Math.random() - 0.5); this.phase = 'way'; this.onRadio(true);
    this.panel = { from: 'PC sécurité', tone: '', text: '« Bilan reçu. Tu évacues comment ? »', choices: ways.map((w, i) => ({ label: WAY[w], key: String(i + 1), run: () => this.send(w) })) };
  }
  private send(w: Way) {
    const m = this.mission!, good = w === m.case.way; if (!good) this.mistakes++; this.phase = 'load'; this.timer = 3.2; this.onRadio(false);
    this.panel = { from: good ? 'PC : c\'est validé' : `PC : non, ${m.case.way === 'selle' ? 'place arrière' : WAY[m.case.way].toLowerCase()}`, tone: good ? 'good' : 'bad', text: m.case.because, choices: [] };
  }
  private leave() {
    const m = this.mission!; this.panel = null; this.onBlink();
    if (m.case.way === 'helico') { this.phase = 'air'; this.hoist = this.gone = 0; this.timer = 0; this.launch(); this.onSay('Hélicoptère en route', 'Le PC l\'a déclenché, reste à l\'abri'); return; }
    this.nearest(); this.phase = 'back'; this.cross.visible = this.pal!.root.visible = false; this.comfort = 1; this.onCue('load', 1, 0);
    if (m.case.way === 'traineau') { this.sled!.loaded = true; this.hurt!.root.visible = false; } else this.seat = true;
    this.onSay(`En route : ${this.post.name}`, m.case.way === 'traineau' ? 'Descends en douceur, sans secousses' : 'Ton passager s\'accroche à toi');
  }

  private finish() {
    const m = this.mission!, soft = m.case.way === 'helico' ? this.uphill : this.comfort >= 0.6, marks = [{ label: 'Bons gestes', on: this.mistakes === 0 }, { label: 'Arrivée rapide', on: this.quick }, { label: m.case.way === 'helico' ? 'Zone protégée' : 'Transport en douceur', on: soft }], n = marks.filter(s => s.on).length;
    this.report = { title: m.case.title, stars: marks, note: `${m.run.name}, balise ${m.n}` }; this.done++; this.stars += n; this.clean1(); this.phase = 'report'; this.timer = 6.5; this.wait = rnd(14, 24); this.onDone(n); this.onRadio(true);
  }
  private clean1() { const r = this.report; this.clean(); this.report = r; this.halt(); }

  // ------------------------------------------------------------ hélicoptère
  /** Donné par le jeu : un appareil prêt à voler. */
  chopper: (() => Chopper) | null = null; beat = 0;
  private launch() { const h = this.heli ??= this.chopper!(); if (!h.group.parent) this.group.add(h.group); const m = this.mission!, a = Math.atan2(m.down.x, m.down.z) + 0.6; h.place(this.a.set(m.at.x + Math.sin(a) * 420, m.at.y + 90, m.at.z + Math.cos(a) * 420), a + Math.PI); h.group.position.copy(this.a); h.group.visible = true; }
  private fly(dt: number) {
    const h = this.heli!, m = this.mission!, w = this.world, over = this.a.copy(m.at); over.y += 17; this.timer += dt;
    if (!this.gone) {
      const d = Math.hypot(h.at.x - over.x, h.at.z - over.z), to = this.b.copy(over).sub(h.at), reach = Math.min(1, (14 + d * 0.5) / (to.length() || 1)); to.multiplyScalar(d > 6 ? reach : 1).add(h.at); if (d > 60) to.y = Math.max(to.y, w.height(to.x, to.z) + 28);
      h.fly(dt, to, d > 25 ? Math.atan2(over.x - h.at.x, over.z - h.at.z) : m.heading + 1.2, 1.7);
      if (d < 1.6 && Math.abs(h.at.y - over.y) < 1.6) { if (!this.hoist) { this.hurt!.root.visible = false; this.litter.visible = true; this.onCue('load', 0.8, 0); } this.hoist = Math.min(1, this.hoist + dt / 6.5); }
      if (this.hoist >= 1) { this.gone = 0.01; this.litter.visible = this.cable.visible = false; this.onSay('Blessé à bord', 'Cap sur l\'hôpital de Gap'); }
    } else { this.gone += dt; const a = Math.atan2(m.down.x, m.down.z) + 0.5; h.fly(dt, this.b.set(h.at.x + Math.sin(a) * 42, h.at.y + 9, h.at.z + Math.cos(a) * 42), a, 0.9); if (this.gone > 6.5) { this.finish(); return; } }
    const hook = h.group.position;
    if (this.litter.visible) {
      const low = m.at.y + 0.1, y = low + (hook.y - 1.2 - low) * smoothstep(this.hoist, 0.3, 1), sway = 0.08 * Math.sin(this.timer * 1.9) * smoothstep(this.hoist, 0.3, 0.5); this.litter.position.set(m.at.x + (hook.x - m.at.x) * smoothstep(this.hoist, 0.3, 0.6), y, m.at.z + (hook.z - m.at.z) * smoothstep(this.hoist, 0.3, 0.6)); this.litter.rotation.set(0, m.heading + this.timer * 0.25 * smoothstep(this.hoist, 0.3, 0.6), sway);
      this.cable.visible = true; const drop = Math.min(1, this.hoist / 0.25), len = Math.max(0.2, (hook.y - this.litter.position.y - 0.3) * drop); this.cable.position.set(hook.x, hook.y, hook.z); this.cable.scale.set(1, len, 1);
    }
    // souffle du rotor
    const floor = w.height(h.at.x, h.at.z), close = 1 - smoothstep(h.at.y - floor, 12, 30);
    for (let i = 0; i < 3; i++) if (Math.random() < close * dt * 30) { const t = Math.random() * 6.28, r = rnd(3, 9); this.a.set(h.at.x + Math.cos(t) * r, 0, h.at.z + Math.sin(t) * r); this.a.y = w.height(this.a.x, this.a.z) + 0.1; w.spray(this.a, this.b.set(Math.cos(t) * 5, 1.4, Math.sin(t) * 5)); }
  }

  // ------------------------------------------------------------ boucle
  readonly stunts = new Stunts();
  /** Pilote éjecté : il roule dans la neige, la machine l'attend. */
  thrown = false;
  /** Seul sur la machine : figures et chutes possibles. */
  get solo() { return !this.sled!.towing && !this.seat; }
  /** Commandes de conduite, ou de figure en vol. */
  steer(dt: number, inp: Input) { const s = this.sled!; s.solo = this.solo; return this.stunts.update(dt, s, inp, this.solo && this.driving && !this.thrown); }
  /** Remet la machine sur sa chenille, le pilote en selle. */
  remount() { const s = this.sled!; this.thrown = false; this.stunts.reset(); s.place(s.pos.x, s.pos.z, s.heading); this.onBlink(); }

  update(dt: number, d: Drive, rider: Avatar) {
    const s = this.sled!, m = this.mission; if (dt <= 0) return; this.warned -= dt;
    const free = this.driving; s.update(dt, free ? d : { gas: 0, brake: true, steer: 0 }); this.traffic(dt);
    if (s.spill) this.thrown = true;
    if (free && !this.thrown) s.ride(rider, dt, this.stunts.holds, this.stunts.side);
    if (this.phase === 'free') { if (this.calls && (this.wait -= dt) <= 0) this.ring1(); }
    else if (this.phase === 'call') { this.timer -= dt; this.panel!.left = this.timer / 24; if (this.timer <= 0) this.refuse(true); }
    else if (this.phase === 'go') { this.clock += dt; m!.time = this.clock; this.listen(dt); const far = Math.hypot(s.pos.x - m!.at.x, s.pos.z - m!.at.z); this.ready = far < REACH && Math.abs(s.speed) < 1.2; }
    else if (this.phase === 'treat') { this.timer -= dt; if (this.timer <= 0) this.askWay(); }
    else if (this.phase === 'load') { this.timer -= dt; if (this.timer <= 0) this.leave(); }
    else if (this.phase === 'back') { this.careful(dt); const b = this.post; this.ready = Math.hypot(s.pos.x - b.x, s.pos.z - b.z) < DROP && Math.abs(s.speed) < 1.5; }
    else if (this.phase === 'air') this.fly(dt);
    else if (this.phase === 'report') { this.timer -= dt; if (this.timer <= 0) { this.report = null; this.phase = 'free'; this.wait = Math.max(this.wait, 8); } }
    if (this.phase !== 'go' && this.phase !== 'back') this.ready = false;
    this.beat = this.heli?.group.visible ? damp(this.beat, 1 / (1 + (this.heli.at.distanceTo(s.pos) / 45) ** 2), 6, dt) : damp(this.beat, 0, 3, dt);
    this.people(dt, rider, free); this.marks();
  }
  /** Assez près et à l'arrêt : on peut agir. */
  ready = false;
  act() { if (!this.ready) return; if (this.phase === 'go') this.arrive(); else if (this.phase === 'back') this.finish(); }

  /** Personne égarée : ses appels guident, de plus en plus forts. */
  private listen(dt: number) {
    const m = this.mission!, s = this.sled!; if (!m.case.search) return; const d = m.at.distanceTo(s.pos); this.shout -= dt;
    if (d < EAR && this.shout <= 0) { this.shout = 1.5 + d / 40; const a = Math.atan2(m.at.x - s.pos.x, m.at.z - s.pos.z) - s.heading; this.onCue('shout', clamp(1.1 - d / EAR, 0.12, 1), clamp(-Math.sin(a), -1, 1)); }
    if (d < 32 && !m.heard) { m.heard = true; this.onSay('Repéré !', 'Approche doucement'); }
  }

  /** Confort du transport : secousses, vitesse et virages secs l'entament. */
  private careful(dt: number) {
    const s = this.sled!, lie = s.loaded ? 1 : 0.6; let loss = Math.max(0, Math.abs(s.speed) - (s.loaded ? GENTLE : GENTLE * 1.5)) * 0.007 + Math.max(0, s.across - 4.2) * 0.03 + Math.max(0, s.jolt - 5.5) * 0.02; loss *= lie * dt;
    if (s.bump > 0.35) loss += (s.bump - 0.35) * 0.24 * dt * lie; if (s.hit > 1.5) loss += 0.05 * s.hit * lie; if (s.slam > 2) loss += 0.035 * (s.slam - 2) * lie;
    this.comfort = clamp(this.comfort - loss, 0, 1);
    if (loss / dt > 0.05 && this.warned <= 0) { this.warned = 7; this.onSay('Doucement', s.loaded ? 'Chaque secousse fait mal au blessé' : 'Ton passager a du mal à tenir'); }
  }

  /** Priorité aux skieurs : ils s'écartent, et le PC n'apprécie pas. */
  private traffic(dt: number) {
    const s = this.sled!, f = s.forward, v = Math.abs(s.speed); void dt; if (v < 0.8) return;
    for (const o of this.world.around()) {
      const dx = o.x - s.pos.x, dz = o.z - s.pos.z, along = dx * f.x + dz * f.z, across = dx * f.z - dz * f.x; if (along < -3.5 || along > 2.4 || Math.abs(across) > 1.15 || Math.abs(o.y - s.pos.y) > 1.5) continue;
      const side = across < 0 ? -1 : 1; this.world.strike(o.id, f.z * side * 3 + f.x * v * 0.2, -f.x * side * 3 + f.z * v * 0.2);
      if (this.warned <= 0) { this.warned = 5; s.speed *= 0.6; this.onSay('Attention', 'Les skieurs sont prioritaires'); this.onCue('horn', 0.8, 0); }
    }
  }

  private marks() {
    const t = this.target, on = !!t && this.driving; this.beam.visible = this.ring.visible = on; if (!on || !t) return;
    const search = this.phase === 'go' && this.mission!.case.search && !this.mission!.heard, r = search ? 70 : this.phase === 'back' ? DROP : REACH, d = Math.hypot(t.x - this.pos.x, t.z - this.pos.z), w = this.world, y = w.height(t.x, t.z), mat = this.beam.material as THREE.ShaderMaterial, green = this.phase === 'back';
    this.beam.position.set(t.x, y - 0.5, t.z); this.beam.scale.setScalar(1).setX(Math.max(1, d / 160)).setZ(Math.max(1, d / 160)); mat.uniforms.uK.value = smoothstep(d, 8, 40) * (search ? 0.6 : 1); mat.uniforms.uColor.value.setHex(green ? 0x3fd06a : 0xff5a1f);
    this.drape(t.x, t.z, r); (this.ring.material as THREE.MeshBasicMaterial).color.setHex(green ? 0x3fd06a : 0xff5a1f); this.ring.visible = d < 160;
  }
  private laid = '';
  /** Cercle posé sur le relief, refait seulement quand le but change. */
  private drape(x: number, z: number, r: number) {
    const key = `${x.toFixed(1)} ${z.toFixed(1)} ${r}`; if (key === this.laid) return; this.laid = key;
    const p = this.ring.geometry.attributes.position as THREE.BufferAttribute, n = p.count / 2, wide = r > 20 ? 0.9 : 0.4; for (let i = 0; i < p.count; i++) { const a = (i % n) / (n - 1) * Math.PI * 2, d = i < n ? r - wide : r, X = x + Math.cos(a) * d, Z = z + Math.sin(a) * d; p.setXYZ(i, X, this.world.height(X, Z) + 0.3, Z); } p.needsUpdate = true;
  }
  /** Hélicoptère en vol, que la caméra garde dans le cadre. */
  get sky() { return this.phase === 'air' && this.heli?.group.visible ? this.heli.at : null; }

  // ------------------------------------------------------------ corps
  /** Pose un corps au sol, face à `h`, selon la pente. */
  private stand(a: Avatar, x: number, z: number, h: number, up = 0) { const w = this.world; a.root.position.set(x, w.height(x, z) + up, z); a.root.quaternion.setFromUnitVectors(UP, w.normal(x, z, this.n)).multiply(this.q.setFromAxisAngle(UP, h)); }
  private time = 0;
  private people(dt: number, rider: Avatar, driving: boolean) {
    this.time += dt; const t = this.time, m = this.mission, hurt = this.hurt!, pal = this.pal!; if (this.seat) { hurt.root.visible = true; this.sled!.behind(hurt); return; } if (!m) return;
    const near = m.at.distanceToSquared(this.pos) < 350 ** 2; if (hurt.root.visible && near) this.suffer(hurt, m, t);
    if (pal.root.visible) {
      const x = m.at.x - m.down.x * 1.5 + m.down.z * 1.6, z = m.at.z - m.down.z * 1.5 - m.down.x * 1.6; if (near) {
        const to = driving && this.pos.distanceTo(m.at) > 6 ? this.pos : m.at; this.stand(pal, x, z, Math.atan2(to.x - x, to.z - z)); pal.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, pace: 0, gait: 0, t });
        // un bras levé : on fait signe aux secours
        if (driving) { pal.root.updateMatrixWorld(true); pal.reach(1, this.a.set(0.34 + 0.2 * Math.sin(t * 6), 1.98, 0.12).applyMatrix4(pal.root.matrixWorld), 1, this.b.set(0.8, 0.3, -0.2)); }
      }
    }
    if (!driving) this.kneel(rider, m, t);
  }

  private suffer(a: Avatar, m: Mission, t: number) {
    const k = a.tall, breath = 0.012 * Math.sin(t * 2.1), feet = (l: [number, number, number, number][]) => l.map(([x, y, z, tilt]) => ({ p: new THREE.Vector3(x, y, z), q: new THREE.Quaternion().setFromAxisAngle(this.b.set(1, 0, 0), tilt) })), say = (y: number, z: number) => this.a.set(0, y, z).applyMatrix4(a.root.matrixWorld);
    a.root.visible = true; a.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, pace: 0, gait: 0, t });
    if (m.case.pose === 'lie') {
      this.stand(a, m.at.x, m.at.z, m.heading, 0.17); a.root.quaternion.multiply(this.q.setFromAxisAngle(this.b.set(1, 0, 0), -Math.PI / 2)); this.a.set(0, -0.95 * k, 0).applyQuaternion(a.root.quaternion); a.root.position.add(this.a);
      a.stance({ hip: new THREE.Vector3(0, 0.97, 0), fwd: breath, twist: 0, side: 0, feet: feet([[-0.15, 0.02, 0, 0.5], [0.17, 0.1, 0.12, 0.35]]) }); a.root.updateMatrixWorld(true); for (const i of [0, 1]) a.reach(i, this.a.set(i ? 0.42 : -0.14, i ? 0.95 : 1.22, i ? 0.02 : 0.2).multiplyScalar(k).applyMatrix4(a.root.matrixWorld), 1, this.b.set(i ? 1 : -1, 0, -0.1)); return;
    }
    if (m.case.pose === 'stuck') {
      const wave = Math.sin(t * 5); this.stand(a, m.at.x, m.at.z, m.heading, -0.84 * k - 0.02 * Math.abs(wave)); a.root.updateMatrixWorld(true); a.stance({ hip: new THREE.Vector3(0.02 * wave, 0.94, 0), fwd: 0.16, twist: 0.1 * wave, side: 0.05 * wave, feet: feet([[-0.12, 0, 0.12, 0], [0.12, 0, -0.1, 0]]) }); a.root.updateMatrixWorld(true);
      a.reach(0, this.a.set(-0.4, 0.86 * k, 0.34).applyMatrix4(a.root.matrixWorld), 1); a.reach(1, this.a.set(0.36 + 0.16 * wave, 1.95 * k, 0.15).applyMatrix4(a.root.matrixWorld), 1, this.b.set(0.8, 0.3, -0.2)); return;
    }
    // assis dans la neige
    const cold = m.case.pose === 'cold', shiver = cold ? 0.008 * Math.sin(t * 38) : 0; this.stand(a, m.at.x, m.at.z, m.heading, 0.02);
    a.stance({ hip: new THREE.Vector3(shiver, 0.16 / k, -0.05), fwd: (cold ? 0.42 : m.case.pose === 'knee' ? 0.3 : 0.12) + breath, twist: 0, side: 0.04 * Math.sin(t * 0.9), feet: cold ? feet([[-0.12, 0.02, 0.42, 0], [0.12, 0.02, 0.44, 0]]) : feet([[-0.15, 0.02, 0.45, 0], [0.16, 0.08, 0.84, -0.7]]) }); a.root.updateMatrixWorld(true);
    if (m.case.pose === 'knee') for (const i of [0, 1]) a.reach(i, say(0.32, 0.4).add(this.b.set(i ? 0.07 : -0.03, 0, 0).applyQuaternion(a.root.quaternion)).clone(), 1); else if (cold) for (const i of [0, 1]) a.reach(i, this.a.set(i ? -0.08 : 0.08, 0.46, 0.42).applyMatrix4(a.root.matrixWorld), 1, this.b.set(i ? 1 : -1, -0.6, 0)); else { a.reach(1, this.a.set(0.02, 0.5, 0.36).applyMatrix4(a.root.matrixWorld), 1); a.reach(0, this.a.set(0.0, 0.42, 0.38).applyMatrix4(a.root.matrixWorld), 1); }
  }

  /** Le pisteur, un genou dans la neige à côté du blessé. */
  private kneel(a: Avatar, m: Mission, t: number) {
    const side = -1, h = m.heading, sx = Math.cos(h), sz = -Math.sin(h), away = this.phase === 'air', lie = m.case.pose === 'lie', gap = away ? 3.4 : lie ? 0.78 : m.case.pose === 'stuck' ? 0.98 : 0.72, ahead = away ? -2 : lie ? 0.1 : 0.28, x = m.at.x + sx * side * gap + Math.sin(h) * ahead, z = m.at.z + sz * side * gap + Math.cos(h) * ahead, work = this.phase === 'treat' || this.phase === 'load' ? 1 : 0.25;
    const f = Math.atan2(m.at.x + Math.sin(h) * ahead * 0.8 - x, m.at.z + Math.cos(h) * ahead * 0.8 - z), k = a.tall; this.stand(a, x, z, f, m.case.pose === 'stuck' ? 0.03 : 0); a.worn = { skis: false, poles: false }; a.pose({ mode: 'walk', crouch: 0, lean: 0, tuck: 0, pole: 0, pace: 0, gait: 0, t });
    const q = (v: number) => new THREE.Quaternion().setFromAxisAngle(this.b.set(1, 0, 0), v);
    a.stance({ hip: new THREE.Vector3(0, 0.5, -0.05), fwd: 0.42 + 0.05 * Math.sin(t * 2.3) * work, twist: 0.06 * Math.sin(t * 1.7), side: 0, feet: [{ p: new THREE.Vector3(-0.14, 0.13, -0.42), q: q(1.1) }, { p: new THREE.Vector3(0.15, 0.0, 0.3), q: q(0) }] }); a.root.updateMatrixWorld(true);
    if (away) { a.reach(0, this.a.set(-0.12, 1.12 * k, 0.24).applyMatrix4(a.root.matrixWorld), 1); a.reach(1, this.a.set(0.2, 0.62, 0.34).applyMatrix4(a.root.matrixWorld), 1); return; }
    for (const i of [0, 1]) { const s = i ? 1 : -1, beat = Math.sin(t * 5.2 + i * 2.1) * 0.07 * work; a.reach(i, this.a.set(s * 0.15 + beat, 0.42 + 0.05 * Math.cos(t * 4.1 + i) * work, 0.5 + beat * 0.4).applyMatrix4(a.root.matrixWorld), 1); }
  }
}
