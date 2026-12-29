import * as THREE from 'three';

export interface Piste { id: number; name: string | null; difficulty: number; kind: 'downhill' | 'connection'; area: boolean; pts: [number, number][]; }
export interface Lift { id: number; name: string; type: string; speed: number; length: number; occupancy: number; pts: [number, number, number][]; pylon: boolean[]; rise: number; }
export interface Building { pts: [number, number][]; base: number; ground: number; wall: number; roof: number; floors: number | null; use: string | null; light: boolean; mat: string | null; }
export interface World {
  origin: { lat: number; lon: number; mLat: number; mLon: number };
  near: { size: number; n: number; file: string };
  far: { size: number; n: number; file: string };
  sun: [number, number, number];
  pistes: Piste[]; lifts: Lift[]; buildings: Building[];
  peaks: { name: string; ele: number; x: number; z: number }[];
  places: { name: string; x: number; z: number }[];
  pois: { name: string; kind: string; x: number; z: number }[];
  sources: string;
}

/** Grille d'altitudes carrée centrée sur l'origine, x vers l'est, z vers le sud. */
export class HeightField {
  readonly cell: number;
  readonly half: number;
  /** Neige accumulée par-dessus le relief (m), quand il y en a. */
  over: ((x: number, z: number) => number) | null = null;
  constructor(readonly data: Float32Array, readonly n: number, readonly size: number) {
    this.cell = size / (n - 1);
    this.half = size / 2;
  }
  /** Altitude interpolée sur les mêmes triangles que le maillage du terrain. */
  height(x: number, z: number): number { return this.over ? this.bare(x, z) + this.over(x, z) : this.bare(x, z); }
  /** Altitude du relief seul. */
  bare(x: number, z: number): number {
    const n = this.n;
    let fx = (x + this.half) / this.cell, fz = (z + this.half) / this.cell;
    fx = Math.min(Math.max(fx, 0), n - 1.001); fz = Math.min(Math.max(fz, 0), n - 1.001);
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz;
    const d = this.data, i = iz * n + ix;
    const h00 = d[i], h10 = d[i + 1], h01 = d[i + n], h11 = d[i + n + 1];
    // triangulation (a, c, b) / (b, c, d) de PlaneGeometry
    if (tx + tz < 1) return h00 + (h10 - h00) * tx + (h01 - h00) * tz;
    return h11 + (h01 - h11) * (1 - tx) + (h10 - h11) * (1 - tz);
  }
  /** Altitude bilinéaire lissée, pour les objets posés. */
  smooth(x: number, z: number): number {
    const n = this.n;
    let fx = (x + this.half) / this.cell, fz = (z + this.half) / this.cell;
    fx = Math.min(Math.max(fx, 0), n - 1.001); fz = Math.min(Math.max(fz, 0), n - 1.001);
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, d = this.data, i = iz * n + ix;
    return (d[i] * (1 - tx) + d[i + 1] * tx) * (1 - tz) + (d[i + n] * (1 - tx) + d[i + n + 1] * tx) * tz + (this.over ? this.over(x, z) : 0);
  }
  normal(x: number, z: number, out = new THREE.Vector3(), e = 1.5): THREE.Vector3 {
    const hx = this.smooth(x + e, z) - this.smooth(x - e, z);
    const hz = this.smooth(x, z + e) - this.smooth(x, z - e);
    return out.set(-hx, 2 * e, -hz).normalize();
  }
  inside(x: number, z: number, margin = 0) { return Math.abs(x) < this.half - margin && Math.abs(z) < this.half - margin; }
}

/** Relief compressé par tools/relief.py : centimètres, écarts entre voisins, octets séparés. */
async function unpackRelief(file: ArrayBuffer, n: number) {
  const raw = new Uint8Array(await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
  const count = n * n;
  if (raw.length !== 4 + 2 * count) throw new Error('relief incomplet');
  const base = new DataView(raw.buffer).getFloat32(0, true), out = new Float32Array(count), row = new Int32Array(n);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0, sum = 0; i < n; i++, k++) {
    const z = raw[4 + k] | raw[4 + count + k] << 8;
    row[i] += (z >> 1) ^ -(z & 1);
    sum += row[i];
    out[k] = base + sum / 100;
  }
  return out;
}

export interface Loaded {
  world: World; near: HeightField; far: HeightField; trees: Float32Array; rocks: Float32Array;
  /** Ombres portées du moment, partagées par toutes les matières. */
  light: THREE.IUniform<THREE.Texture>; farNormal: THREE.IUniform<THREE.Texture>;
  tex: { splat: THREE.Texture; light: THREE.Texture; normal: THREE.Texture; ortho: THREE.Texture; orthoFar: THREE.Texture; farNormal: THREE.Texture };
}

export async function loadWorld(onProgress: (f: number, label: string) => void): Promise<Loaded> {
  const base = 'data/';
  let done = 0; const total = 9;
  const step = (label: string) => onProgress(++done / total, label);
  const bin = async (f: string) => { const r = await fetch(base + f); const b = await r.arrayBuffer(); return new Float32Array(b); };
  const loader = new THREE.TextureLoader();
  const tex = (f: string, color = false, tries = 0) => new Promise<THREE.Texture>((res, rej) => loader.load(base + f, t => {
    t.colorSpace = color ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.flipY = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; res(t); step(f);
  }, undefined, () => {
    if (tries >= 4) rej(new Error(`${f} n'a pas pu être chargé. Vérifie ta connexion.`));
    else setTimeout(() => tex(f, color, tries + 1).then(res, rej), 600 * 2 ** tries);
  }));
  const world: World = await (await fetch(base + 'world.json')).json(); step('carte des pistes');
  const [nearD, farD, forest, plants, rocks, splat, light, normal, ortho, orthoFar, farNormal] = await Promise.all([
    fetch(base + world.near.file).then(r => r.arrayBuffer()).then(b => unpackRelief(b, world.near.n)).then(d => { step('relief IGN'); return d; }),
    bin(world.far.file),
    bin('trees.bin'), bin('plants.bin'), bin('rocks.bin'),
    tex('splat.png'), tex('light.png'), tex('normal.png'), tex('ortho.jpg', true), tex('ortho-far.jpg', true), tex('far-normal.png'),
  ]);
  // forêt relevée sur l'orthophoto, puis arbres et buissons ajoutés (tools/nature_place.py)
  const trees = new Float32Array(forest.length + plants.length);
  trees.set(forest); trees.set(plants, forest.length);
  return {
    world, trees, rocks,
    near: new HeightField(nearD, world.near.n, world.near.size),
    far: new HeightField(farD, world.far.n, world.far.size),
    light: { value: light }, farNormal: { value: farNormal },
    tex: { splat, light, normal, ortho, orthoFar, farNormal },
  };
}
