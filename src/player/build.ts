import * as THREE from 'three';
import { TITINE, type Look } from './look';
import { rideOf, type Rig } from './rides';

const { smoothstep: ss, lerp } = THREE.MathUtils;

/** Gabarit : ce que la personne et sa corpulence changent au corps et à la physique. */
export interface Build {
  height: number; weight: number;      // taille (m), poids sans matériel (kg)
  mass: number;                        // avec le matériel (kg)
  tall: number; head: number;          // échelle du corps, grosseur de la tête
  area: number;                        // prise au vent, 1 pour l'homme moyen
  jump: number; soft: number;          // détente, solidité des jambes à la réception
  sink: number; roll: number;          // enfoncement dans la poudreuse, vivacité d'une carre à l'autre
  push: number; tire: number;          // élan donné par kilo, essoufflement
  woman: number; child: number; fat: number; brawn: number; thin: number;
}
// taille, poids, matériel, échelle, tête, largeur face au vent, détente, réception, vivacité, élan
const PEOPLE = [[1.8, 75, 7, 1, 1, 1, 1, 1, 1, 1], [1.68, 62, 7, 0.933, 1.03, 0.97, 1, 1, 1.04, 1], [1.36, 33, 4, 0.755, 1.2, 0.92, 0.92, 1.12, 1.16, 0.9]];
// poids, largeur face au vent, détente, réception, vivacité, élan, essoufflement
const SHAPES = [[0.85, 0.93, 1, 0.95, 1.07, 0.97, 0.95], [1, 1, 1, 1, 1, 1, 1], [1.1, 1.02, 1.12, 1.16, 1.05, 1.14, 0.78], [1.28, 1.16, 0.9, 0.92, 0.92, 0.9, 1.2], [1.65, 1.37, 0.76, 0.8, 0.82, 0.78, 1.5]];
const MASS = PEOPLE[0][1] + PEOPLE[0][2];

const known = new Map<number, Build>();
export function buildOf(l: Look): Build {
  const who = l.body === TITINE ? 1 : l.body in PEOPLE ? l.body : 0, how = l.body !== TITINE && l.build in SHAPES ? l.build : 1, key = who * 8 + how;
  let b = known.get(key); if (b) return b;
  const [height, kilos, gear, tall, head, wide, jump, soft, roll, push] = PEOPLE[who], [k, broad, spring, legs, quick, drive, tire] = SHAPES[how];
  const weight = Math.round(kilos * k), mass = weight + gear;
  known.set(key, b = {
    height, weight, mass, tall, head, area: tall * tall * wide * broad, jump: jump * spring, soft: soft * legs, roll: roll * quick, push: push * drive, tire,
    // la même neige porte moins bien un corps lourd sur de petits skis
    sink: (mass / MASS / (tall * tall)) ** 0.8,
    woman: Number(who === 1), child: Number(who === 2), fat: how === 4 ? 1 : how === 3 ? 0.5 : 0, brawn: Number(how === 2), thin: Number(how === 0),
  });
  return b;
}

/** Comportement sur la neige de cet engin avec ce gabarit. */
export function rigOf(l: Look): Rig {
  const { rig } = rideOf(l), b = buildOf(l);
  return { ...rig, mass: b.mass, drag: rig.drag * b.area, pop: rig.pop * b.jump, soft: rig.soft * b.soft, float: rig.float * b.sink, roll: rig.roll * b.roll, push: rig.push * b.push, tire: b.tire,
    prints: rig.prints.map(x => x * b.tall), wide: rig.wide * b.tall };
}

/** Effets du gabarit, 0..1 (la moitié pour l'homme moyen), pour l'écran de choix. */
export function traits(l: Look): [string, number][] {
  const b = buildOf(l), at = (k: number, reach: number) => THREE.MathUtils.clamp(0.5 + (k - 1) * reach, 0.06, 1);
  return [['Vitesse de pointe', at(Math.sqrt(b.mass / MASS / b.area), 2.4)], ['Saut', at(b.jump, 1.7)], ['Réception', at(b.soft, 1.5)], ['Vivacité', at(b.roll, 1.8)], ['Poudreuse', at(1 / b.sink, 1.1)], ['Endurance', at(1 / b.tire, 1.2)]];
}

// ------------------------------------------------------------ silhouette
type Row = [number, number];
const curve = (rows: Row[], y: number) => { const i = rows.findIndex(r => r[0] > y); return i < 0 ? rows[rows.length - 1][1] : i === 0 ? rows[0][1] : lerp(rows[i - 1][1], rows[i][1], ss(y, rows[i - 1][0], rows[i][0])); };
// largeur puis profondeur du tronc selon la hauteur
const WOMAN: [Row[], Row[]] = [[[0.8, 1.05], [0.95, 1.05], [1.08, 0.85], [1.2, 0.88], [1.36, 0.91], [1.5, 0.92], [1.6, 0.97]], [[0.8, 1.03], [0.95, 1.03], [1.08, 0.88], [1.25, 0.9], [1.4, 0.92], [1.6, 0.98]]];
const CHILD: [Row[], Row[]] = [[[0.8, 0.94], [0.95, 0.93], [1.08, 0.96], [1.25, 0.92], [1.4, 0.88], [1.5, 0.86], [1.6, 0.9]], [[0.8, 0.95], [1.08, 1.02], [1.3, 0.94], [1.5, 0.9], [1.6, 0.92]]];
const BRAWN: [Row[], Row[]] = [[[0.8, 1.03], [0.95, 1], [1.08, 0.97], [1.22, 1.05], [1.36, 1.09], [1.5, 1.08], [1.6, 1.07]], [[0.8, 1.05], [1.08, 0.97], [1.22, 1.03], [1.35, 1.1], [1.5, 1.06], [1.6, 1.06]]];
const THIN: [Row[], Row[]] = [[[0.8, 0.92], [0.95, 0.92], [1.08, 0.88], [1.3, 0.92], [1.5, 0.95], [1.6, 0.96]], [[0.8, 0.9], [1.08, 0.86], [1.3, 0.9], [1.5, 0.95], [1.6, 0.96]]];
const FAT: [Row[], Row[]] = [[[0.78, 1.3], [0.95, 1.36], [1.08, 1.46], [1.2, 1.38], [1.34, 1.24], [1.45, 1.12], [1.52, 1.1], [1.6, 1.16]], [[0.78, 1.24], [0.95, 1.3], [1.08, 1.34], [1.25, 1.28], [1.4, 1.16], [1.52, 1.1], [1.6, 1.16]]];
const AXIS = 0.19, LEG = 0.12;

/** Écart des épaules par rapport au modèle (m). */
export const shoulders = (b: Build) => -0.012 * b.woman - 0.022 * b.child + 0.014 * b.brawn - 0.006 * b.thin + 0.03 * b.fat;

/** Déplace un point du modèle au repos ; `arm` : part de bras, `face` : point de la tête. */
export function mould(b: Build, x: number, y: number, z: number, arm: number, face: boolean, out: number[]) {
  const s = x < 0 ? -1 : 1, { woman, child, fat, brawn, thin } = b, bare = 1 - fat - brawn - thin;
  const mix = (i: 0 | 1) => (woman ? curve(WOMAN[i], y) : child ? curve(CHILD[i], y) : 1) * (bare > 0.99 ? 1 : 1 + fat * (curve(FAT[i], y) - 1) + brawn * (curve(BRAWN[i], y) - 1) + thin * (curve(THIN[i], y) - 1));
  if (face && y > 1.5) {
    // le cou suit le corps, le visage s'arrondit ou se creuse
    const neck = 1 - ss(y, 1.58, 1.64), low = ss(y, 1.575, 1.61) * (1 - ss(y, 1.68, 1.715)), jaw = Math.exp(-(((y - 1.642) / 0.034) ** 2)) * ss(z, -0.06, 0.03);
    const chin = Math.exp(-(((y - 1.602) / 0.02) ** 2)) * Math.exp(-((x / 0.05) ** 2)) * ss(z, -0.02, 0.05);
    let nx = lerp(x, x * mix(0), neck), nz = lerp(z, z * mix(1), neck), ny = y;
    const side = Math.min(1, Math.abs(x) / 0.045);
    nx += s * side * (0.0135 * fat + 0.003 * brawn - 0.004 * thin) * jaw * low; nz += (0.004 * fat - 0.002 * thin) * jaw * low * side + 0.01 * fat * chin; ny -= 0.012 * fat * chin;
    out[0] = nx; out[1] = ny; out[2] = nz; return;
  }
  const leg = 1 - ss(y, 0.8, 0.96);
  let tx = x * mix(0), tz = z * mix(1);
  if (woman) tz += 0.03 * Math.exp(-(((Math.abs(x) - 0.078) / 0.058) ** 2) - ((y - 1.325) / 0.062) ** 2) * ss(z, 0, 0.08);
  // le ventre porte vers l'avant et retombe un peu
  if (fat) { const belly = Math.exp(-(((y - 1.08) / 0.15) ** 2)) * ss(z, 0, 0.1) * Math.exp(-((x / 0.2) ** 2)); tz += 0.085 * fat * belly * (child ? 0.7 : 1); }
  if (leg > 0) {
    const up = ss(y, 0.2, 0.75), g = (1 - 0.07 * woman - 0.04 * child) * (1 + fat * lerp(0.1, 0.36, up) + brawn * lerp(0.05, 0.1, up) - thin * 0.12), d = x - s * LEG;
    // entre les cuisses, la matière s'arrête au milieu
    let lx = s * LEG + d * g; if (d * s < 0) lx = s * Math.max(Math.min(s * lx, s * x), Math.min(s * x, 0.004));
    tx = lerp(tx, lx + s * 0.012 * fat * up, leg); tz = lerp(tz, z * g, leg);
  }
  if (arm > 0) {
    const up = ss(y, 1.05, 1.32), g = (1 - 0.13 * woman - 0.06 * child) * (1 + fat * lerp(0.16, 0.34, up) + brawn * lerp(0.07, 0.17, up) - thin * 0.13);
    tx = lerp(tx, s * AXIS + (x - s * AXIS) * g, arm); tz = lerp(tz, z * g, arm);
  }
  out[0] = tx; out[1] = y; out[2] = tz;
}

/** Recul du sac, posé sur un dos plus ou moins large (m). */
export const backing = (b: Build) => -0.15 * ((b.woman ? 0.9 : b.child ? 0.94 : 1) * (1 + 0.26 * b.fat + 0.05 * b.brawn - 0.1 * b.thin) - 1);
