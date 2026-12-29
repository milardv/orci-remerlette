import * as THREE from 'three';

/** Finesse des versions allégées (m) : une version sert dès que ses écarts font environ un pixel. */
const STEPS = [0.012, 0.02, 0.035, 0.08, 0.2, 0.5], WORTH = 60, KNOWN = /^(position|normal|color|skinIndex|skinWeight|aLeft|aRight|aSit|aSitN|aPaint)$/;
interface Level { cell: number; start: number; count: number; }
interface Levels { full: number; view: Level[]; shade: Level | null; radius: number; center: THREE.Vector3; }

const known = new WeakMap<THREE.BufferGeometry, Levels | null>(), scales = new WeakMap<THREE.InstancedMesh, number>();
const setup = { shadow: 0.07, height: 1080, thrift: 1 };
/** Taille d'un point de la carte d'ombre (m). */
export const shadowGrain = (size: number) => { setup.shadow = size; };
/** Hauteur de l'image rendue, en pixels. */
export const imageHeight = (pixels: number) => { setup.height = pixels; };
/** Part des distances d'affichage à garder : une image moins haute montre moins de détails. */
export const reach = () => THREE.MathUtils.clamp(setup.height / 1080, 0.45, 1) * setup.thrift;
/** Appareil à la peine : on raccourcit encore les distances. */
export const spare = (part: number) => { setup.thrift = part; };

/** Regroupe les sommets d'une même case ; `tag` sépare ceux qu'il ne faut pas confondre (orientation, couleur). */
function cluster(p: Float32Array, index: ArrayLike<number>, cell: number, min: THREE.Vector3, tag: Uint32Array | null) {
  const n = p.length / 3, size = 2 ** Math.ceil(Math.log2(n * 2)), slots = new Int32Array(size).fill(-1), of = new Int32Array(n), sum = new Float32Array(n * 4), a = new Uint32Array(n), b = new Uint32Array(n);
  for (let v = 0; v < n; v++) {
    const x = Math.round((p[v * 3] - min.x) / cell), y = Math.round((p[v * 3 + 1] - min.y) / cell), z = Math.round((p[v * 3 + 2] - min.z) / cell);
    a[v] = x + y * 65536; b[v] = z + (tag ? tag[v] * 65536 : 0);
    // mélange complet : des cases voisines ne doivent pas se suivre dans la table
    let h = Math.imul(a[v] ^ Math.imul(b[v], 0x9e3779b1), 0x85ebca6b); h = Math.imul(h ^ h >>> 13, 0xc2b2ae35); h = (h ^ h >>> 16) & size - 1;
    while (slots[h] >= 0 && (a[slots[h]] !== a[v] || b[slots[h]] !== b[v])) h = h + 1 & size - 1;
    if (slots[h] < 0) slots[h] = v;
    const o = of[v] = slots[h]; sum[o * 4] += p[v * 3]; sum[o * 4 + 1] += p[v * 3 + 1]; sum[o * 4 + 2] += p[v * 3 + 2]; sum[o * 4 + 3]++;
  }
  // chaque case garde son sommet le plus central
  const best = new Int32Array(n).fill(-1), gap = new Float32Array(n);
  for (let v = 0; v < n; v++) {
    const o = of[v], k = 1 / sum[o * 4 + 3], d = (p[v * 3] - sum[o * 4] * k) ** 2 + (p[v * 3 + 1] - sum[o * 4 + 1] * k) ** 2 + (p[v * 3 + 2] - sum[o * 4 + 2] * k) ** 2;
    if (best[o] < 0 || d < gap[o]) { best[o] = v; gap[o] = d; }
  }
  const out: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const u = of[index[i]], v = of[index[i + 1]], w = of[index[i + 2]];
    if (u !== v && v !== w && u !== w) out.push(best[u], best[v], best[w]);
  }
  return out;
}

/** Ajoute à un modèle ses versions allégées, à la suite de ses triangles : mêmes sommets, moins de faces. */
function levels(g: THREE.BufferGeometry): Levels | null {
  const pos = g.attributes.position as THREE.BufferAttribute | THREE.InterleavedBufferAttribute, total = g.index ? g.index.count : pos?.count ?? 0;
  // moins d'index que de sommets : morceau d'un relief aux sommets partagés, à laisser tel quel
  if (total < WORTH * 3 || pos.count > total || g.groups.length || g.drawRange.start || g.drawRange.count !== Infinity || (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry
    || ('data' in pos ? pos.data : pos).usage !== THREE.StaticDrawUsage) return null;
  // positions du skieur en 1/8192 m ; les autres modèles articulés sont en mètres
  const unit = g.attributes.skinIndex && !(('data' in pos ? pos.data : pos).array instanceof Float32Array) ? 1 / 8192 : 1, n = pos.count, p = new Float32Array(n * 3), box = new THREE.Box3(), v = new THREE.Vector3();
  for (let i = 0; i < n; i++) { v.fromBufferAttribute(pos, i).multiplyScalar(unit).toArray(p, i * 3); box.expandByPoint(v); }
  const index: ArrayLike<number> = g.index ? g.index.array : Uint32Array.from({ length: n }, (_, i) => i), extra: number[][] = [], view: Level[] = [];
  const normal = g.attributes.normal, color = g.attributes.color, tag = new Uint32Array(n), tones = new Map<number, number>();
  for (let i = 0; i < n; i++) {
    if (normal) { const x = normal.getX(i), y = normal.getY(i), z = normal.getZ(i), X = Math.abs(x), Y = Math.abs(y), Z = Math.abs(z); tag[i] = X > Y && X > Z ? +(x > 0) : Y > Z ? 2 + +(y > 0) : 4 + +(z > 0); }
    if (color) {
      const key = unit < 1 ? +(color.getY(i) > 0.5) : (Math.round(color.getX(i) * 127) << 14) + (Math.round(color.getY(i) * 127) << 7) + Math.round(color.getZ(i) * 127);
      let t = tones.get(key); if (t === undefined) tones.set(key, t = tones.size); tag[i] += t * 8;
    }
  }
  // couleurs continues : elles se fondent, seules les teintes franches délimitent les pièces
  if (tones.size > 64) for (let i = 0; i < n; i++) tag[i] &= 7;
  let last = total, start = total;
  const span = Math.max(box.max.x - box.min.x, box.max.y - box.min.y, box.max.z - box.min.z);
  const add = (cell: number, marks: Uint32Array | null) => {
    if (span / cell > 60000) return null;
    const list = cluster(p, index, cell, box.min, marks); if (!list.length) return null;
    const level = { cell, start, count: list.length }; extra.push(list); start += list.length;
    return level;
  };
  // une matière dessinée par ses uv ou ses propres attributs ne se simplifie pas à l'écran, son ombre si
  if (Object.entries(g.attributes).every(([k, a]) => KNOWN.test(k) || a instanceof THREE.InstancedBufferAttribute)) for (const cell of STEPS) {
    const list = cluster(p, index, cell, box.min, tag); if (list.length > last * 0.7 || !list.length) continue;
    view.push({ cell, start, count: list.length }); extra.push(list); start += list.length; last = list.length;
  }
  // l'ombre du skieur se voit de près : on y garde les bâtons
  const shade = add(setup.shadow * (g.attributes.skinIndex ? 0.35 : 1), null);
  if (!extra.length) return null;
  // `core` : début du modèle qui suffit de loin, ses petits éléments étant rangés à la fin
  if (g.userData.core) view.push({ cell: 2.4, start: 0, count: g.userData.core });
  const all = n > 65535 ? new Uint32Array(start) : new Uint16Array(start); all.set(index); let at = total;
  for (const list of extra) { all.set(list, at); at += list.length; }
  g.setIndex(new THREE.BufferAttribute(all, 1)); g.setDrawRange(0, total);
  const ball = box.getBoundingSphere(new THREE.Sphere());
  return { full: total, view, shade, radius: ball.radius, center: ball.center };
}
function of(g: THREE.BufferGeometry) { let l = known.get(g); if (l === undefined) known.set(g, l = levels(g)); return l; }

/** Triangles d'origine d'un modèle allégé. */
export const fullCount = (g: THREE.BufferGeometry) => known.get(g)?.full;

const at = new THREE.Vector3(), eye = new THREE.Vector3();
function scaleOf(o: THREE.InstancedMesh) {
  let k = scales.get(o); if (k !== undefined) return k;
  k = 0; const m = new THREE.Matrix4(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); k = Math.max(k, m.getMaxScaleOnAxis()); }
  scales.set(o, k); return k;
}

/** Au moment de dessiner un modèle, choisit sa version selon sa taille à l'écran ou dans la carte d'ombre. */
THREE.Mesh.prototype.onBeforeRender = function (this: THREE.Mesh, _r, _s, camera, geometry) {
  const l = of(geometry); if (!l) return;
  let start = 0, count = l.full;
  if (l.view.length) {
    let near = this.userData.near as number | undefined, k = 1;
    if (near === undefined) {
      if (this instanceof THREE.InstancedMesh) {
        const ball = this.boundingSphere; if (!ball) { geometry.setDrawRange(0, l.full); return; }
        near = at.copy(ball.center).applyMatrix4(this.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) - ball.radius; k = scaleOf(this);
      } else near = at.copy(l.center).applyMatrix4(this.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) - l.radius;
    }
    const pixel = 2 * Math.max(0, near) / (camera.projectionMatrix.elements[5] * setup.height) / Math.max(1, k);
    for (const v of l.view) if (v.cell <= pixel * (setup.height < 600 ? 3 : 2)) { start = v.start; count = v.count; }
  }
  geometry.setDrawRange(start, count);
};
THREE.Mesh.prototype.onBeforeShadow = function (this: THREE.Mesh, _r, _o, _c, _s, geometry) {
  const l = of(geometry); if (!l) return;
  if (l.shade) geometry.setDrawRange(l.shade.start, l.shade.count); else geometry.setDrawRange(0, l.full);
};

/** Un modèle déformé garde les versions allégées de l'original : mêmes sommets, mêmes faces. */
export function inherit(to: THREE.BufferGeometry, from: THREE.BufferGeometry) { const l = known.get(from); if (l) { known.set(to, l); to.setDrawRange(0, l.full); } }

const copy = THREE.BufferGeometry.prototype.copy;
THREE.BufferGeometry.prototype.copy = function (this: THREE.BufferGeometry, from: THREE.BufferGeometry) { const l = known.get(from); if (l) known.set(this, l); return copy.call(this, from); };

/** Prépare les versions allégées pendant le chargement plutôt qu'à la première image. */
export function lighten(root: THREE.Object3D) { root.traverse(o => { if (o instanceof THREE.Mesh) of(o.geometry); }); }
