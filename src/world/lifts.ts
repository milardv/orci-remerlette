import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { HeightField, Lift, Loaded } from './data';
import { fade, freeze, split, type View } from './tiles';
import { reach } from './lighten';

export type LiftKind = 'chair' | 'gondola' | 'drag' | 'carpet';
const DOWN = new THREE.Vector3(0, -1, 0);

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
  at(s: number, out = new THREE.Vector3(), dir?: THREE.Vector3, cable?: number[]) {
    s = Math.max(0, Math.min(this.length, s));
    let i = 1, end = this.cum.length - 1; while (i < end) { const mid = (i + end) >> 1; if (this.cum[mid] < s) i = mid + 1; else end = mid; }
    const a = this.pts[i - 1], b = this.pts[i], t = (s - this.cum[i - 1]) / Math.max(1e-6, this.cum[i] - this.cum[i - 1]);
    out.lerpVectors(a, b, t);
    if (cable) out.y = THREE.MathUtils.lerp(cable[i - 1], cable[i], t);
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
  cable?: number[];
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
  /** silhouettes lointaines des sièges et des cabines */
  far?: THREE.InstancedMesh;
  far2?: THREE.InstancedMesh;
  /** garde-corps des sièges, animés */
  bars?: THREE.InstancedMesh;
  /** abscisse d'embarquement sur la montée */
  sBoard: number;
  right: THREE.Vector3;
  /** abscisses des pylônes */
  masts: number[];
  /** décalage à rattraper sur la partie commune (m) */
  late: number;
}

/** Véhicule du joueur : bas de la perche tenu, garde-corps manœuvré à la main (0 levé, 1 baissé). */
export interface Rider { lift: LiftRuntime; idx: number; hook?: THREE.Vector3; bar?: number; }

const FAR = 330;   // au-delà, sièges et cabines sont réduits à deux boîtes

/** Silhouette d'un véhicule vu de loin : tige et caisse, à la teinte moyenne du modèle. */
function silhouette(geo: THREE.BufferGeometry, share: number) {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!, body = (max.y - min.y) * share, color = geo.attributes.color;
  const mean = [0, 1, 2].map(k => { let sum = 0; for (let i = 0; i < color.count; i++) sum += color.array[i * color.itemSize + k]; return sum / color.count / (color.normalized ? 255 : 1); });
  const out = mergeGeometries([
    new THREE.BoxGeometry((max.x - min.x) * 0.94, body, (max.z - min.z) * 0.7).translate((min.x + max.x) / 2, min.y + body / 2, (min.z + max.z) / 2),
    new THREE.BoxGeometry(0.16, max.y - min.y - body, 0.16).translate(0, (max.y + min.y + body) / 2, 0),
  ])!;
  out.deleteAttribute('uv');
  const n = out.attributes.position.count, data = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) data.set(mean, i * 3);
  return out.setAttribute('color', new THREE.BufferAttribute(data, 3));
}

/** Véhicule occupé par un autre joueur : `idx` = -1 s'il ne correspond à aucun des nôtres. */
export interface Guest { lift: LiftRuntime; idx: number; s: number; slot: number; waiting: boolean; hook?: THREE.Vector3; bar?: number; }
const SPARE = 10;

const BAR_PIVOT = new THREE.Vector3(0, -1.55, -0.2), BAR_UP = -1.5;
/** Barre transversale du garde-corps, à saisir, dans le repère du siège. */
export function barHandle(x: number, down: number, out: THREE.Vector3) {
  const a = BAR_UP * (1 - down), y = -0.21, z = 0.67;
  return out.set(x, y * Math.cos(a) - z * Math.sin(a), y * Math.sin(a) + z * Math.cos(a)).add(BAR_PIVOT);
}

type Shape = 'Drouvet' | 'Estaris' | 'Rocherousse' | 'Motrice' | 'Retour';
/** Allure des gares [basse, haute], relevée sur les webcams de la station ; à défaut, celle d'une ligne du même type. */
const STATIONS: Record<string, [Shape, Shape]> = {
  'Drouvet 1': ['Drouvet', 'Drouvet'], 'Drouvet 2': ['Drouvet', 'Drouvet'], 'Rocherousse': ['Rocherousse', 'Rocherousse'],
  'Estaris': ['Estaris', 'Estaris'], 'Muande': ['Estaris', 'Estaris'],
};
const FIXED: [Shape, Shape] = ['Motrice', 'Retour'];
/** Matelas au pied des pylônes. */
/** Enseigne : hauteur et recul par rapport à la poulie. */
const SIGN: Record<Shape, [number, number]> = { Drouvet: [2.15, 6.8], Estaris: [0.78, 6.62], Rocherousse: [1.78, 7.08], Motrice: [1.35, 4.36], Retour: [-1.1, 1.05] };

function stationSign(name: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 768;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#12263c';
  ctx.fillRect(0, 0, 768, 96);
  ctx.fillStyle = '#ef432f';
  ctx.fillRect(0, 0, 12, 96);
  ctx.fillStyle = 'white';
  ctx.font = 'bold 62px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(name.toUpperCase(), 384, 71, 715);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map });
}

// gares de départ dont la cabane passe à gauche, pour laisser la place à la file d'attente
const LEFT_OFFICE = new Set(['Croze des Hommes', 'Manrouse']);

export class LiftSystem {
  readonly group = new THREE.Group();
  readonly lifts: LiftRuntime[] = [];
  /** Cabanes de surveillance des gares. */
  readonly sheds: { x: number; z: number; r: number; dx: number; dz: number; w: number; h: number }[] = [];
  /** Point à moins de `gap` mètres d'une cabane. */
  /** Sous le toit d'une gare de télésiège, 0..1. */
  porch(x: number, z: number) {
    for (const l of this.lifts) if (l.kind === 'chair' || l.kind === 'gondola') for (const p of [l.up.pts[0], l.up.pts[l.up.pts.length - 1]]) {
      const a = x - p.x, b = z - p.z, f = Math.abs(a * l.exitDir.x + b * l.exitDir.z), s = Math.abs(a * l.right.x + b * l.right.z + 3);
      if (f < 22 && s < 12) return (1 - THREE.MathUtils.smoothstep(f, 13, 19)) * (1 - THREE.MathUtils.smoothstep(s, 6, 10));
    }
    return 0;
  }
  shed(x: number, z: number, gap: number) {
    return this.sheds.some(s => { const a = x - s.x, b = z - s.z; return Math.abs(a * s.dx + b * s.dz) < s.w + gap && Math.abs(b * s.dx - a * s.dz) < s.h + gap; });
  }
  private tmp = new THREE.Vector3(); private dir = new THREE.Vector3(); private m = new THREE.Matrix4();
  private q = new THREE.Quaternion(); private s = new THREE.Vector3(1, 1, 1);
  private pull = new THREE.Vector3();
  private mb = new THREE.Matrix4(); private mr = new THREE.Matrix4();
  time = 0;
  /** Véhicule pris ou attendu par un ami. */
  held(l: LiftRuntime, i: number) { return this.guests.some(g => g.lift === l && this.gap(l, g.s, this.carrierS(l, i)) < 4); }
  /** Nombre de figurants sur un siège ou une perche. */
  rides(l: LiftRuntime, i: number) {
    if (!l.carriers || (l.mesh2 && i % 3 === 0) || i % 5 === 4) return 0;
    if (this.held(l, i)) return 0;
    if (l.kind === 'drag') return i % 5 === 2 ? 0 : 1;
    return Math.min((l.mesh2 ? 6 : l.data.occupancy) - 1, 1 + i % 3);
  }
  /** Figurant tiré par une perche : son abscisse et le bas de la perche, ou rien si elle est vide. */
  towed(l: LiftRuntime, i: number, out: THREE.Vector3) {
    if (l.kind !== 'drag' || !this.rides(l, i)) return -1;
    const at = THREE.MathUtils.euclideanModulo(this.carrierS(l, i), this.loopLen(l));
    if (at < l.sBoard || at > l.up.length - 3) return -1;
    const s = Math.max(l.sBoard, at - 2.2), k = THREE.MathUtils.smoothstep(at - l.sBoard, 0, 2.2);
    l.up.at(s, out).addScaledVector(l.right, -0.36 * (1 - k)); out.y += 0.62 + 0.18 * k;
    return s;
  }

  /** Autres joueurs présents sur les remontées. */
  guests: Guest[] = [];

  private wheels: { mesh: THREE.Mesh; lift: LiftRuntime; radius: number }[] = [];

  static async load(L: Loaded) {
    const models = await new GLTFLoader().loadAsync('data/lifts.glb');
    return new LiftSystem(L, models.scene);
  }

  private constructor(L: Loaded, readonly models: THREE.Group) {
    const hf = L.near;
    const geometry = (name: string) => {
      const part = models.getObjectByName(name);
      if (!(part instanceof THREE.Mesh)) throw new Error('Remontée manquante ' + name);
      return part.geometry as THREE.BufferGeometry;
    };
    const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.43, metalness: 0.22 });
    paint.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        if (distance(vColor.rgb, vec3(.0152, .0545, .117)) < .006) {
          vec3 ray = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
          float ridge = .115 + .043*sin(17.*ray.x) + .022*sin(41.*ray.z);
          vec3 tint = mix(vec3(.045,.085,.14), vec3(.28,.42,.56), smoothstep(-.4,.02,ray.y));
          tint = mix(tint, vec3(.04,.16,.34), smoothstep(ridge-.012,ridge+.012,ray.y));
          diffuseColor.rgb = tint * .42;
          totalEmissiveRadiance += tint * .43;
        }
      `);
    };
    const stationMat = new THREE.MeshStandardMaterial({ color: 0x5b6672, roughness: 0.7 });
    const placements = new Map<string, THREE.Matrix4[]>();
    const tilt = new THREE.Matrix4();
    const place = (name: string, p: THREE.Vector3, angle: number, x = 1, y = 1, pitch = 0) => {
      if (!placements.has(name)) placements.set(name, []);
      placements.get(name)!.push(new THREE.Matrix4().makeRotationY(angle).multiply(tilt.makeRotationX(pitch)).scale(new THREE.Vector3(x, y, 1)).setPosition(p));
    };
    const cableMat = new THREE.LineBasicMaterial({ color: 0x1b1d20, transparent: true });
    // les câbles s'effacent avec la distance (une ligne fait toujours 1 pixel)
    cableMat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a *= clamp(120.0 / length(vViewPosition), 0.0, 0.85);\n#include <opaque_fragment>');
      sh.vertexShader = sh.vertexShader.replace('void main() {', 'varying vec3 vViewPosition;\nvoid main() {').replace('#include <project_vertex>', '#include <project_vertex>\nvViewPosition = -mvPosition.xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('void main() {', 'varying vec3 vViewPosition;\nvoid main() {');
    };
    const pads = new Map<number, THREE.BufferGeometry[]>();
    const wrap = (color: number, radius: number, x: number, z: number, height = 2.05) => {
      if (!pads.has(color)) pads.set(color, []);
      pads.get(color)!.push(new THREE.CylinderGeometry(radius, radius, height, 10).translate(x, hf.height(x, z) + height / 2 - 0.25, z));
    };
    const stationParts: THREE.BufferGeometry[] = [];
    const cablePts: number[] = [];

    const distant = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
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
      if (kind !== 'carpet') {
        const radius = kind === 'drag' ? 0.38 : 0.57;
        for (const node of nodes.slice(1, -1)) {
          const support = kind === 'drag' ? node.clone().addScaledVector(right, -0.8) : node;
          wrap(0xf2590f, radius, support.x, support.z);
        }
      }

      const shapes = kind === 'chair' || kind === 'gondola' ? STATIONS[d.name] ?? FIXED : null, covered = shapes !== FIXED;
      let up: Path, down: Path, board: THREE.Vector3, exit: THREE.Vector3;
      let cable: number[] | undefined;
      const exitDir = fwd.clone();
      if (kind === 'chair' || kind === 'gondola') {
        // le câble passe sur les pylônes, plus bas aux gares
        const top = nodes.map((p, i) => p.clone().setY(p.y + (i === 0 || i === nodes.length - 1 ? hStation : hCable)));
        // densifier avec une légère flèche entre pylônes
        const dense = (side: number) => {
          const out: THREE.Vector3[] = [];
          for (let i = 0; i < top.length - 1; i++) {
            const a = top[i], b = top[i + 1];
            const samples = i === 0 || i === top.length - 2 ? Math.max(8, Math.ceil(a.distanceTo(b) / 2)) : 8;
            for (let k = 0; k < samples; k++) {
              const t = k / samples; const p = new THREE.Vector3().lerpVectors(a, b, t);
              p.y -= Math.sin(t * Math.PI) * a.distanceTo(b) * 0.012;
              out.push(p.addScaledVector(right, side));
            }
          }
          out.push(top[top.length - 1].clone().addScaledVector(right, side));
          // garde au sol : faible en gare, 5,8 m en ligne
          const distances = new Path(out).cum;
          const tot = distances[distances.length - 1];
          out.forEach((p, i) => {
            const acc = distances[i];
            const dEnd = Math.min(acc, tot - acc);
            const clr = 2.9 + 2.9 * THREE.MathUtils.smoothstep(dEnd, 8, 40);
            // sous un toit, le quai prolonge le niveau de la poulie
            const quay = covered ? nodes[acc < tot / 2 ? 0 : nodes.length - 1].y : -1e9, ground = hf.height(p.x, p.z);
            const floor = Math.max(ground, THREE.MathUtils.lerp(quay, ground, THREE.MathUtils.smoothstep(dEnd, 9, 24)));
            p.y = THREE.MathUtils.lerp(floor + 2.9, Math.max(p.y, floor + clr), THREE.MathUtils.smoothstep(dEnd, 10, 26));
          });
          return out;
        };
        up = new Path(dense(half));
        down = new Path(dense(-half).reverse());
        board = up.at(6);
        exit = up.at(up.length - 7).addScaledVector(fwd, 4).addScaledVector(right, 4);
      } else {
        // téléski / tapis : on suit le sol
        const track: THREE.Vector3[] = [];
        const total = nodes.reduce((acc, p, i) => i ? acc + p.distanceTo(nodes[i - 1]) : 0, 0);
        const n = Math.max(2, Math.ceil(total / 4));
        const pth = new Path(nodes);
        cable = [];
        for (let i = 0; i <= n; i++) {
          const point = pth.at(pth.length * i / n);
          const ground = hf.height(point.x, point.z);
          cable.push(THREE.MathUtils.clamp(point.y + hCable, ground + 4.25, ground + 5.45));
          point.y = ground;
          track.push(point);
        }
        up = new Path(track);
        const cab = nodes.map((p, i) => p.clone().setY(p.y + (i === 0 || i === nodes.length - 1 ? hStation : hCable)));
        down = new Path(cab.slice().reverse().map(p => p.clone().addScaledVector(right, -1.6)));
        board = up.at(2.5);
        exit = nodes[nodes.length - 1].clone().addScaledVector(fwd, 4).addScaledVector(right, 4);
        if (kind === 'drag') {
          // câble montant (au-dessus de la trace) et descendant
          for (let i = 0; i < track.length - 1; i++) {
            cablePts.push(track[i].x, cable[i], track[i].z, track[i + 1].x, cable[i + 1], track[i + 1].z);
          }
        }
      }
      exit.y = hf.height(exit.x, exit.z);
      board.y = hf.height(board.x, board.z);

      const wheels: THREE.Mesh[] = [];
      const drag = kind === 'drag';
      const radius = drag ? 0.8 : half;
      if (kind !== 'carpet') {
        const tag = drag ? 'Tow' : 'Lift';
        const yaw = Math.atan2(fwd.x, fwd.z);
        for (const node of nodes.slice(1, -1)) {
          const center = node.clone().addScaledVector(right, drag ? -radius : 0);
          center.y += hCable;
          const ground = hf.height(center.x, center.z);
          place(tag + 'Mast', center, yaw, 1, (center.y - ground) / (drag ? 4.7 : 8.5));
          place(tag + 'Beam', center, yaw, radius / (drag ? 0.8 : 3));
          for (const side of [-1, 1]) place(tag + 'Rollers', center.clone().addScaledVector(right, side * radius), yaw);
        }
        const returns = down.pts.slice();
        const sign = drag ? null : stationSign(d.name);
        for (const top of [true, false]) {
          const index = top ? up.pts.length - 1 : 0;
          const start = up.pts[index].clone();
          if (cable) start.y = cable[index];
          const center = start.clone().addScaledVector(right, -radius);
          const arc = Array.from({ length: 25 }, (_, i) => {
            const a = (top ? 0 : Math.PI) + Math.PI * i / 24;
            return center.clone().addScaledVector(right, radius * Math.cos(a)).addScaledVector(fwd, radius * Math.sin(a));
          });
          if (top) returns.splice(0, 1, ...arc);
          else returns.splice(-1, 1, ...arc);
          // la ligne entre toujours du même côté du modèle
          const front = yaw + (top ? 0 : Math.PI), shape = shapes?.[top ? 1 : 0];
          place(shape ? 'Station' + shape : 'TowStation', center, front);
          if (sign) {
            const [height, back] = SIGN[shape!], panel = new THREE.Mesh(new THREE.PlaneGeometry(5.76, 0.72), sign);
            panel.scale.setScalar(shape === 'Retour' ? 0.45 : shape === 'Estaris' ? 0.82 : 1);
            panel.position.copy(center).addScaledVector(fwd, top ? back : -back);
            panel.position.y += height;
            panel.rotation.y = front;
            this.group.add(panel); fade(panel, panel.position, 3, 0.9);
          }
          const own = shape === 'Drouvet' || shape === 'Estaris' && top && d.name === 'Estaris' ? shape : '';
          const office = center.clone().addScaledVector(right, (!top && LEFT_OFFICE.has(d.name) ? -1 : 1) * (drag ? 4.4 : own === 'Estaris' ? 9.2 : shape === 'Rocherousse' ? 9 : 7.6));
          if (own === 'Drouvet') office.addScaledVector(fwd, top ? 5 : -5);
          office.y = own === 'Estaris' ? center.y - 2.9 : hf.height(office.x, office.z) - 0.25;
          this.sheds.push({ x: office.x, z: office.z, r: own === 'Estaris' ? 4 : 2.7, dx: right.x, dz: right.z, w: own === 'Estaris' ? 3.8 : own ? 1.5 : 2, h: own === 'Estaris' ? 2.8 : own ? 1.8 : 2.1 });
          place('Office' + own, office, own === 'Estaris' ? yaw + Math.PI : yaw + Math.PI / 2);
          // arrivée du Drouvet : trois pylônes rapprochés guident le câble jusqu'à la gare
          if (top && d.name === 'Drouvet 2') for (const back of [17, 27, 38]) {
            const p = up.at(up.length - back, new THREE.Vector3(), this.dir).addScaledVector(right, -radius), pitch = -Math.atan2(this.dir.y, Math.hypot(this.dir.x, this.dir.z));
            p.y -= 0.02;
            place('LiftMast', p, yaw, 1, (p.y - hf.height(p.x, p.z)) / 8.5);
            place('LiftBeam', p, yaw, radius / 3);
            for (const side of [-1, 1]) for (const step of [-2, 0, 2]) place('LiftRollers', p.clone().addScaledVector(right, side * radius).addScaledVector(this.dir, step), yaw, 1, 1, pitch);
            wrap(0xd8c49a, 0.57, p.x, p.z, 2.8);
          }
          const wheel = new THREE.Mesh(geometry(tag + 'Wheel'), paint);
          wheel.position.copy(center);
          wheel.scale.set(radius, 1, radius);
          wheels.push(wheel);
          this.group.add(wheel); fade(wheel, wheel.position, 3, 1.1);
        }
        down = new Path(returns);
        for (const pth of [up, down]) {
          if (kind === 'drag' && pth === up) continue;
          for (let i = 0; i < pth.pts.length - 1; i++) { const a = pth.pts[i], b = pth.pts[i + 1]; cablePts.push(a.x, a.y, a.z, b.x, b.y, b.z); }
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
      const rt: LiftRuntime = { data: d, kind, label, up, down, board, exit, exitDir, spacing: loop / Math.max(1, carriers), carriers, phase: Math.random() * 100, clock: 0, mult: 1, sBoard: kind === 'drag' ? 2.5 : 6, right, masts: [], late: 0 };
      if (kind === 'drag') for (const node of nodes.slice(1, -1)) {
        let best = 0; up.pts.forEach((p, i) => { if (Math.hypot(p.x - node.x, p.z - node.z) < Math.hypot(up.pts[best].x - node.x, up.pts[best].z - node.z)) best = i; });
        rt.masts.push(up.cum[best]);
      }
      for (const mesh of wheels) this.wheels.push({ mesh, lift: rt, radius });
      if (carriers > 0) {
        if (kind === 'chair') rt.mesh = new THREE.InstancedMesh(geometry('Chair' + d.occupancy), paint, carriers + SPARE);
        else if (kind === 'gondola') {
          // Télémix : alternance cabines / sièges
          const nc = Math.ceil(carriers / 3);
          rt.mesh2 = new THREE.InstancedMesh(geometry('Cabin'), paint, nc);
          rt.mesh = new THREE.InstancedMesh(geometry('Chair' + 6), paint, carriers - nc + SPARE);
          rt.bars = new THREE.InstancedMesh(geometry('Bar' + 6), paint, carriers - nc + SPARE);
        } else rt.mesh = new THREE.InstancedMesh(geometry('Platter'), paint, carriers + SPARE);
        if (kind === 'chair') rt.bars = new THREE.InstancedMesh(geometry('Bar' + d.occupancy), paint, carriers + SPARE);
        if (rt.bars) rt.far = new THREE.InstancedMesh(silhouette(rt.mesh.geometry, 0.36), distant, carriers + SPARE);
        if (rt.mesh2) rt.far2 = new THREE.InstancedMesh(silhouette(rt.mesh2.geometry, 0.62), distant, rt.mesh2.count);
        for (const m of [rt.mesh, rt.mesh2, rt.bars, rt.far, rt.far2]) if (m) { m.castShadow = false; m.frustumCulled = false; this.group.add(m); }
      }
      if (kind === 'drag') rt.cable = cable;
      this.lifts.push(rt);
    }
    for (const [color, list] of pads) {
      const padding = new THREE.Mesh(mergeGeometries(list)!, new THREE.MeshStandardMaterial({ color, roughness: 0.84 }));
      padding.receiveShadow = true;
      this.group.add(padding);
    }
    for (const [name, transforms] of placements) {
      const mesh = new THREE.InstancedMesh(geometry(name), paint, transforms.length);
      transforms.forEach((matrix, i) => mesh.setMatrixAt(i, matrix));
      mesh.name = name;
      mesh.castShadow = mesh.receiveShadow = true;
      this.group.add(split(mesh, 700));
    }
    const st = new THREE.Mesh(mergeGeometries(stationParts)!, stationMat);
    st.castShadow = st.receiveShadow = true;
    const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cablePts, 3));
    this.group.add(st, new THREE.LineSegments(cg, cableMat));
    const turning = new Set<THREE.Object3D>(this.wheels.map(w => w.mesh));
    for (const o of this.group.children) if (!turning.has(o)) freeze(o);
  }

  /** Position d'un véhicule sur la boucle (montée puis descente). */
  carrierAt(l: LiftRuntime, s: number, out: THREE.Vector3, dir: THREE.Vector3) {
    const loop = l.up.length + l.down.length;
    s = ((s % loop) + loop) % loop;
    if (s < l.up.length) return l.up.at(s, out, dir, l.cable);
    return l.down.at(s - l.up.length, out, dir);
  }

  advance(dt: number, busy?: LiftRuntime) {
    this.time += dt;
    for (const lift of this.lifts) {
      lift.clock += dt * lift.mult;
      if (!lift.late || lift === busy) continue;
      const d = Math.abs(lift.late) < 0.02 ? lift.late : lift.late * Math.min(1, dt * 1.5);
      lift.phase += d; lift.late -= d;
    }
  }

  update(focus: THREE.Vector3, rider: Rider | null, view?: View) {
    for (const { mesh, lift, radius } of this.wheels) {
      mesh.rotation.y = (lift.phase + lift.clock * lift.data.speed) / radius;
    }
    for (const l of this.lifts) {
      if (!l.mesh) continue;
      const near = l.board.distanceTo(focus) < 3500 || l.exit.distanceTo(focus) < 3500;
      l.mesh.visible = near;
      if (l.far) l.far.visible = near;
      if (l.far2) l.far2.visible = near;
      if (l.mesh2) l.mesh2.visible = near;
      if (l.bars) l.bars.visible = near;
      if (!near) continue;
      // ligne entière hors de portée : rien à calculer
      if (!this.within(l, focus)) { for (const m of [l.mesh, l.mesh2, l.bars, l.far, l.far2]) if (m) m.visible = false; continue; }
      const loop = l.up.length + l.down.length;
      let i1 = 0, i2 = 0, f1 = 0, f2 = 0;
      const guests = this.guests.filter(g => g.lift === l && !g.waiting), extra = guests.filter(g => g.idx < 0);
      for (let i = 0; i < l.carriers + extra.length; i++) {
        const own = rider?.lift === l && rider.idx === i;
        const guest = i < l.carriers ? guests.find(g => g.idx === i) : extra[i - l.carriers];
        const s = i < l.carriers ? this.carrierS(l, i) : guest!.s;
        if (i < l.carriers && !own && extra.some(g => this.gap(l, g.s, s) < 3.2)) continue;
        const hold: Rider | Guest | { hook: THREE.Vector3; bar?: number } | null | undefined = own ? rider : guest ?? (i < l.carriers && l.kind === 'drag' && this.towed(l, i, this.pull) >= 0 ? { hook: this.pull } : undefined), cabin = i < l.carriers && i % 3 === 0;
        this.carrierAt(l, s, this.tmp, this.dir);
        if (this.tmp.distanceToSquared(focus) > 1050 ** 2 || (view && !own && !view.sees(this.tmp, 5))) continue;
        const yaw = Math.atan2(this.dir.x, this.dir.z);
        this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
        if (hold?.hook) {
          this.dir.copy(hold.hook).sub(this.tmp);
          this.s.y = this.dir.length() / 3.92;
          this.q.setFromUnitVectors(DOWN, this.dir.normalize());
        }
        this.m.compose(this.tmp, this.q, this.s);
        this.s.y = 1;
        if (l.far && this.tmp.distanceToSquared(focus) > (FAR * reach()) ** 2) {
          if (l.far2 && cabin) l.far2.setMatrixAt(f1++, this.m); else l.far.setMatrixAt(f2++, this.m);
        } else if (l.mesh2 && cabin) l.mesh2.setMatrixAt(i1++, this.m);
        else {
          if (l.bars) {
            // garde-corps levé en gare, baissé en ligne
            const sm = ((s % loop) + loop) % loop;
            const dSt = sm < l.up.length ? Math.min(sm, l.up.length - sm) : Math.min(sm - l.up.length, loop - sm) - Math.PI * (l.mesh2 ? 3 : l.data.occupancy >= 6 ? 3.2 : 2.6);
            const ang = BAR_UP * (1 - (hold?.bar !== undefined ? hold.bar : THREE.MathUtils.smoothstep(dSt, 10, 22)));
            this.mb.copy(this.m).multiply(this.mr.makeTranslation(BAR_PIVOT.x, BAR_PIVOT.y, BAR_PIVOT.z)).multiply(this.mr.makeRotationX(ang));
            l.bars.setMatrixAt(i2, this.mb);
          }
          l.mesh.setMatrixAt(i2++, this.m);
        }
      }
      l.mesh.count = i2;
      if (l.bars) l.bars.count = i2;
      if (l.mesh2) l.mesh2.count = i1;
      if (l.far) { l.far.count = f2; l.far.instanceMatrix.needsUpdate = true; }
      if (l.far2) { l.far2.count = f1; l.far2.instanceMatrix.needsUpdate = true; }
      l.mesh.instanceMatrix.needsUpdate = true;
      if (l.mesh2) l.mesh2.instanceMatrix.needsUpdate = true;
      if (l.bars) l.bars.instanceMatrix.needsUpdate = true;
      for (const m of [l.mesh, l.mesh2, l.bars, l.far, l.far2]) if (m) m.visible = m.count > 0;
    }
  }
  private lanes = new Map<LiftRuntime, { at: THREE.Vector3; ok: boolean }>();
  private within(l: LiftRuntime, focus: THREE.Vector3) {
    let lane = this.lanes.get(l); if (!lane) this.lanes.set(l, lane = { at: new THREE.Vector3(Infinity, 0, 0), ok: true });
    if (lane.at.distanceToSquared(focus) > 900) {
      lane.at.copy(focus); lane.ok = false;
      for (let s = 0; s <= l.up.length && !lane.ok; s += 100) lane.ok = l.up.at(s, this.tmp).distanceToSquared(focus) < 1200 ** 2;
    }
    return lane.ok;
  }

  /** Écart entre deux abscisses de la boucle. */
  gap(l: LiftRuntime, a: number, b: number) { const loop = this.loopLen(l), d = (((a - b) % loop) + loop) % loop; return Math.min(d, loop - d); }
  /** Siège ou perche le plus proche d'une abscisse. */
  closest(l: LiftRuntime, s: number) {
    let idx = -1, gap = Infinity;
    for (let i = 0; i < l.carriers; i++) {
      if (l.mesh2 && i % 3 === 0) continue;
      const d = this.gap(l, this.carrierS(l, i), s);
      if (d < gap) { gap = d; idx = i; }
    }
    return { idx, gap };
  }

  /** Abscisses à partager pour que les sièges soient aux mêmes endroits chez tous. */
  get marks() { return this.lifts.map(l => Math.round(this.carrierS(l, 0) % this.loopLen(l) * 100) / 100); }
  /** Rattrape en douceur le décalage avec les abscisses reçues, sauf sur la remontée empruntée. */
  follow(marks: number[]) {
    this.lifts.forEach((l, i) => {
      if (!l.carriers || !Number.isFinite(marks[i])) return;
      const period = l.spacing * (l.mesh2 && l.carriers % 3 === 0 ? 3 : 1);
      const d = (((marks[i] - this.carrierS(l, 0)) % period) + period) % period;
      l.late = d > period / 2 ? d - period : d;
    });
  }

  /** Abscisse (non bornée) du véhicule n° i sur la boucle. */
  carrierS(l: LiftRuntime, i: number) { return l.phase + l.clock * l.data.speed + i * l.spacing; }
  loopLen(l: LiftRuntime) { return l.up.length + l.down.length; }
  /** Prochain siège (ou perche) qui passera à l'embarquement dans au moins minT secondes. */
  nextCarrier(l: LiftRuntime, minT: number, avoid?: (i: number) => boolean): { idx: number; t: number } {
    const loop = this.loopLen(l);
    let best = { idx: 0, t: Infinity };
    for (let i = 0; i < l.carriers; i++) {
      if (l.mesh2 && i % 3 === 0) continue;            // Télémix : cabines ignorées, on prend un siège
      if (avoid?.(i)) continue;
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
