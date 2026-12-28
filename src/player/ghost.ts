import * as THREE from 'three';
import { dropped, unpack, wear, type Snap } from '../net/friends';
import { Avatar } from './avatar';
import { decode } from './look';

const EVERY = 0.125;                          // une attitude tous les huitièmes de seconde
/** Descente enregistrée : chrono (s), passages aux cerceaux, tenue, attitudes à la suite. */
export interface Tape { time: number; splits: number[]; look: string; data: Uint8Array<ArrayBuffer>; }

// ------------------------------------------------------------ rangement, sur cet appareil
const kept = new Map<string, Tape>();
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('om.fantomes', 1); r.onupgradeneeded = () => r.result.createObjectStore('descentes'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
async function box<T>(mode: IDBTransactionMode, ask: (s: IDBObjectStore) => IDBRequest<T>) {
  const db = await open();
  try { return await new Promise<T>((ok, no) => { const r = ask(db.transaction('descentes', mode).objectStore('descentes')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); } finally { db.close(); }
}
export async function loadTape(key: string): Promise<Tape | null> {
  if (!kept.has(key)) try { const t = await box<Tape | undefined>('readonly', s => s.get(key)); if (t?.data?.length) kept.set(key, t); } catch { /* stockage refusé */ }
  return kept.get(key) ?? null;
}
export function saveTape(key: string, tape: Tape) { kept.set(key, tape); box('readwrite', s => s.put(tape, key)).catch(() => { /* gardé jusqu'à la fermeture */ }); }

/** Un skieur en rejoint un autre : ses fantômes le suivent, le plus rapide reste. */
export async function moveTapes(from: string, to: string, runs: string[]) {
  for (const run of runs) { const mine = await loadTape(`${from}/${run}`), old = mine && await loadTape(`${to}/${run}`); if (mine && (!old || mine.time < old.time)) saveTape(`${to}/${run}`, mine); }
}

/** Enregistre la descente en cours. */
export class Recorder {
  private parts: Uint8Array[] = []; private due = 0;
  reset() { this.parts = []; this.due = 0; }
  /** `take` donne l'attitude complète du moment. */
  add(time: number, take: () => Uint8Array, force = false) {
    if (time < this.due && !force) return; this.due = time + EVERY;
    const raw = take(), part = new Uint8Array(raw.length + 2), v = new DataView(part.buffer); part.set(raw, 2); v.setUint16(0, raw.length, true); v.setUint32(4, Math.round(time * 1000), true); this.parts.push(part);
  }
  tape(time: number, splits: number[], look: string): Tape {
    const data = new Uint8Array(this.parts.reduce((n, p) => n + p.length, 0)); let o = 0; for (const p of this.parts) { data.set(p, o); o += p.length; }
    return { time, splits: [...splits], look, data };
  }
}

/** Soi-même lors du meilleur temps : une silhouette de glace qu'on traverse. */
export class Ghost {
  private avatar: Avatar | null = null; private gear = new THREE.Group(); private pieces: THREE.Object3D[] = [];
  private snaps: Snap[] = []; private i = 0; tape: Tape | null = null;
  private uniforms = { uNear: { value: 1 } };
  private skin = new THREE.MeshBasicMaterial({ color: 0x5fd0ff, transparent: true, opacity: 0.62, toneMapped: false });

  constructor(private scene: THREE.Scene) {
    this.skin.onBeforeCompile = sh => {
      sh.uniforms.uNear = this.uniforms.uNear;
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vSeen;').replace('#include <project_vertex>', '#include <project_vertex>\nvSeen = mvPosition.xyz;');
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNear; varying vec3 vSeen;')
        .replace('#include <opaque_fragment>', `vec3 face = normalize(cross(dFdx(vSeen), dFdy(vSeen))); float rim = 1. - abs(dot(face, normalize(vSeen)));
          outgoingLight = mix(vec3(.05, .3, .62), vec3(.72, .95, 1.), rim * rim); diffuseColor.a = uNear * mix(.5, .95, rim);\n#include <opaque_fragment>`);
    };
  }

  set(tape: Tape | null) {
    this.hide(); this.tape = tape; this.snaps = []; if (!tape) return;
    const { data } = tape, v = new DataView(data.buffer, data.byteOffset, data.byteLength);
    for (let o = 0; o + 2 < data.length;) { const n = v.getUint16(o, true), s = o + 2 + n <= data.length ? unpack(new DataView(data.buffer, data.byteOffset + o + 2, n)) : null; if (s) this.snaps.push(s); o += 2 + n; }
    if (this.snaps.length < 2) { this.tape = null; return; }
    if (!this.avatar) {
      this.avatar = new Avatar(decode(tape.look)); const loose = this.avatar.loose(); this.pieces = [...loose.skis, ...loose.poles]; this.gear.add(...this.pieces); this.scene.add(this.avatar.root, this.gear); this.avatar.onFit = () => this.paint();
    } else this.avatar.dress(decode(tape.look));
    this.paint();
    this.gear.visible = this.avatar.root.visible = false;
  }
  private paint() { for (const g of [this.avatar!.root, this.gear]) g.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = this.skin; m.castShadow = m.receiveShadow = false; m.renderOrder = 2; } }); }
  hide() { if (this.avatar) this.avatar.root.visible = this.gear.visible = false; }

  /** Position au même instant du chrono ; il s'efface quand on le touche. */
  update(time: number, eye: THREE.Vector3, me: THREE.Vector3) {
    const { snaps, avatar } = this; if (!avatar || !snaps.length) return;
    const t = time * 1000; if (this.i >= snaps.length || snaps[this.i].at > t) this.i = 0;
    while (this.i < snaps.length - 2 && snaps[this.i + 1].at <= t) this.i++;
    const a = snaps[this.i], b = snaps[this.i + 1], k = THREE.MathUtils.clamp((t - a.at) / (b.at - a.at || 1), 0, 1), { root } = avatar;
    root.position.lerpVectors(a.pos, b.pos, k); root.quaternion.slerpQuaternions(a.rot, b.rot, k);
    const d = Math.min(root.position.distanceTo(eye) / 5, (root.position.distanceTo(me) + 0.6) / 2.2); this.uniforms.uNear.value = THREE.MathUtils.clamp(d, 0.12, 1) * (t > snaps[snaps.length - 1].at ? 0.4 : 1);
    root.visible = true; this.gear.visible = dropped(k < 0.5 ? a : b); wear(avatar, this.pieces, a, b, k, this.gear.visible);
  }
}
