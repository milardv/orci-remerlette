import * as THREE from 'three';
import { Avatar } from '../player/avatar';
import { BASIC, FIGURES, isSpin, turnOf, type FigureId, type SpinSlot, type StyleSlot } from '../player/figures';
import type { Gesture } from '../player/gesture';
import type { Input } from '../input';
import type { Phase } from '../player/lessons';
import { encode, type Look } from '../player/look';
import type { Skier } from '../player/skier';
import { buildOf } from '../player/build';
import { Tricks } from '../player/tricks';
import { raiseMug } from '../player/visit';

const { smoothstep: ss } = THREE.MathUtils;
const LOAD = 1, LAND = 1, SLOW = 0.55;
/** Instant de la photo dans le vol, 0..1, quand le milieu ne montre pas bien la figure. */
const PEAK: Partial<Record<FigureId, number>> = {};
const IDLE = { hit: () => false, held: () => false } as unknown as Input;

/** Démonstration d'une figure : le skieur du joueur charge, décolle, tourne et se pose, en boucle et au ralenti. */
export class Demo {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(30, 1, 0.1, 60);
  /** Dessin affiché dans la fiche. */
  canvas: HTMLCanvasElement | null = null;
  phase: Phase = 'load';
  /** Remplissage de la jauge, 0..1. */
  charge = 0;
  onPhase: (p: Phase) => void = () => { };
  /** Chope de la figure ivre. */
  static mug: THREE.Object3D | null = null;
  private mug: THREE.Object3D | null = null;
  private avatar: Avatar | null = null; private worn = ''; private snow: THREE.Texture; private ground: THREE.Mesh;
  private tricks = new Tricks(); private id: FigureId = 'front';
  private t = 0; private clock = 0; private air = 0; private spun = false; private flat = 0;
  private sk = { airborne: false, airTime: 0, airLeft: 0, fallen: 0, impact: 0.2, landed: 0, vel: new THREE.Vector3(), crash() { } };
  private hand: { spin: SpinSlot | null; style: StyleSlot | null; side: number } = { spin: null, style: null, side: 1 };

  constructor() {
    this.scene.background = new THREE.Color(0x27445f); this.scene.fog = new THREE.Fog(0x27445f, 9, 24);
    const key = new THREE.DirectionalLight(0xfff0dc, 4), rim = new THREE.DirectionalLight(0x7fc4ff, 2.4), c = key.shadow.camera;
    key.position.set(2.5, 7, 3); key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.normalBias = 0.012; key.shadow.bias = -0.0006;
    c.left = c.bottom = -3.4; c.right = c.top = 3.4; c.near = 1; c.far = 16;
    rim.position.set(-4, 3, -3.5);
    // des stries qui défilent : on sent la vitesse et le moment où les skis quittent la neige
    const g = document.createElement('canvas'), x = g.getContext('2d')!; g.width = g.height = 128; x.fillStyle = '#dfe8f2'; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 42; i++) { x.fillStyle = `rgba(120,150,185,${0.12 + (i * 37 % 10) / 50})`; x.fillRect(i * 53 % 128, i * 29 % 128, 2, 10 + i * 17 % 26); }
    this.snow = new THREE.CanvasTexture(g); this.snow.wrapS = this.snow.wrapT = THREE.RepeatWrapping; this.snow.repeat.set(18, 18); this.snow.colorSpace = THREE.SRGBColorSpace; this.snow.anisotropy = 4;
    const ground = this.ground = new THREE.Mesh(new THREE.PlaneGeometry(50, 50).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: this.snow, roughness: 0.95 })); ground.receiveShadow = true;
    this.scene.add(new THREE.HemisphereLight(0xc4d8ff, 0x8a9ab0, 1.6), key, key.target, rim, ground);
  }

  /** L'écran de la figure est ouvert : il y a quelque chose à dessiner. */
  get on() { return !!this.canvas?.isConnected; }

  show(id: FigureId, worn: Look, canvas: HTMLCanvasElement | null) {
    const look = { ...worn, ride: 0 };
    this.canvas = canvas;
    if (!this.avatar) { this.avatar = new Avatar(look); this.scene.add(this.avatar.root); } else if (encode(look) !== this.worn) this.avatar.dress(look);
    this.worn = encode(look);
    this.hand.side = FIGURES[id].slot === 'cork' ? -1 : 1;
    this.id = id; this.tricks.kit = { ...BASIC, [FIGURES[id].slot]: id }; this.restart();
  }
  private restart() {
    this.t = 0; this.spun = false; this.air = isSpin(this.id) ? turnOf(this.id).time + 0.4 : 1.5;
    this.tricks.reset(); Object.assign(this.sk, { airborne: false, airTime: 0, airLeft: 0, landed: 0 }); this.enter('load');
  }
  private enter(p: Phase) { if (p !== this.phase || p === 'load') { this.phase = p; this.onPhase(p); } }

  update(raw: number) {
    const { sk, hand, tricks, air } = this, a = this.avatar!, flying = this.t >= LOAD && this.t < LOAD + air, dt = raw * (flying ? SLOW : 1), was = sk.airborne;
    this.t += dt; this.clock += dt;
    if (this.t > LOAD + air + LAND) { this.restart(); return; }
    const up = this.t - LOAD, down = up - air, u = THREE.MathUtils.clamp(up / air, 0, 1);
    this.charge = up < 0 ? ss(this.t, 0.05, LOAD - 0.1) : 0;
    sk.airborne = up >= 0 && down < 0; sk.airTime = Math.max(0, up); sk.airLeft = Math.max(0, -down); sk.landed = down >= 0 ? 0.7 * (1 - ss(down, 0, 0.7)) : 0;
    const spin = isSpin(this.id), { slot } = FIGURES[this.id];
    hand.spin = spin && sk.airborne && up > 0.06 && !this.spun ? slot as SpinSlot : null; if (hand.spin) this.spun = true;
    hand.style = !spin && sk.airborne && up > 0.14 && down < -0.42 ? slot as StyleSlot : null;
    tricks.update(dt, sk as unknown as Skier, IDLE, hand as unknown as Gesture, was);
    this.enter(up < 0 ? 'load' : down >= 0 ? 'land' : spin ? up < 0.22 ? 'go' : tricks.spin ? 'turn' : 'land' : up < 0.4 ? 'go' : hand.style ? 'turn' : 'land');

    const root = a.root, high = 1.35 * 4 * u * (1 - u); this.flat += ((sk.airborne && up > 0.1 ? 1 : 0) - this.flat) * Math.min(1, dt * 9);
    root.position.set(0, high, 0); root.quaternion.identity(); tricks.apply(root);
    const absorb = sk.landed;
    a.pose({ mode: 'ski', t: this.clock, crouch: 0.16 + 0.6 * this.charge + 0.75 * absorb, lean: 0, tuck: 0, pole: 0, load: this.charge, toss: sk.airborne ? 1 - ss(up, 0.14, 0.34) : 0, air: this.flat, absorb, ...tricks.posture });
    if (Demo.mug && !this.mug) { this.mug = Demo.mug.clone(); this.scene.add(this.mug); }
    if (this.mug) raiseMug(this.mug, a, buildOf(a.look).child ? 0 : tricks.posture.cheers);
    this.snow.offset.y += raw * (flying ? SLOW : 1) * 1.6;
  }

  /** Skieur figé au plus beau moment de la figure, en plein ciel. */
  still(id: FigureId, look: Look, width: number, height: number) {
    this.show(id, look, null); this.ground.visible = false; this.scene.background = new THREE.Color(0x6ea6cc);
    const at = LOAD + this.air * (PEAK[id] ?? 0.5); while (this.t < at) this.update(1 / 45);
    const cam = this.camera, y = this.avatar!.root.position.y + 0.95, side = Math.min(width, height);
    cam.aspect = width / height; cam.fov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17)) * height / side) * 180 / Math.PI; cam.position.set(3.7, y + 0.35, 4.1); cam.lookAt(0, y, 0); cam.updateProjectionMatrix();
  }

  /** Cadre le skieur au milieu de l'image, découpée ensuite aux dimensions de la fiche. */
  frame(width: number, height: number) {
    const cam = this.camera, box = this.canvas!, k = Math.max(box.width / width, box.height / height);
    // la fiche n'occupe qu'une partie de l'image : le champ s'élargit d'autant
    cam.aspect = width / height; cam.fov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(15)) * Math.max(1, 1.2 * box.height / box.width) * k * height / box.height) * 180 / Math.PI;
    const y = this.avatar!.root.position.y; cam.position.set(4.1, 1.6 + y * 0.5, 4.3); cam.lookAt(0, 0.95 + y * 0.68, 0); cam.updateProjectionMatrix();
  }
  copy(from: HTMLCanvasElement) {
    const to = this.canvas!, k = Math.max(to.width / from.width, to.height / from.height), w = to.width / k, h = to.height / k;
    to.getContext('2d')!.drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, to.width, to.height);
  }
}
