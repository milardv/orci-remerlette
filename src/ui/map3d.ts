import * as THREE from 'three';
import type { OutingId } from '../player/outings/outing';
import type { Friend } from '../net/friends';
import type { Loaded, Piste } from '../world/data';
import type { LiftRuntime } from '../world/lifts';
import type { Chalet } from '../world/chalet';
import { DIFF_COLOR, DIFF_NAME } from '../world/pistes';
import { RESTAURANT, type PisteMap } from './map';
import { TOUCH } from './touch';

const RELIEF = 1.3;                       // relief légèrement accentué, comme sur un plan peint
const { clamp, lerp } = THREE.MathUtils;

export type Destination = { lift: LiftRuntime } | { restaurant: true } | { jump: true } | { line: true } | { serre: true } | { base: number } | { outing: OutingId } | { friend: Friend } | { run: Piste } | { spot: Spot };
/** Point choisi sur la neige, et la piste qui y passe. */
export interface Spot { x: number; z: number; run: Piste | null; }
/** Fiche d'un point du plan, avec ses boutons, le principal d'abord. */
export interface Guide { name: string; sub: string; more?: HTMLElement; go: [string, () => void][]; }
/** Écarts essayés pour une étiquette, en largeurs et hauteurs. */
const SLOTS: [number, number][] = [[0, 0], [0, -1.1], [1, -0.4], [-1, -0.4], [1, 0.9], [-1, 0.9], [0, 1.6], [0, -2.2], [1, -1.6], [-1, -1.6], [1, 2], [-1, 2], [0, 2.7], [1.6, 0.2], [-1.6, 0.2], [0, -3.4], [1, -3], [-1, -3], [1, 3.2], [-1, 3.2], [2, 1.4], [-2, 1.4], [2, -1.6], [-2, -1.6]];
interface Label { el: HTMLElement; at: THREE.Vector3; rank: number; go?: Destination; w: number; h: number; hidden: boolean; far: number; low?: boolean; line?: HTMLElement; slot?: number; drift?: [number, number]; shut?: boolean; }

/** Carte du domaine en relief, plein écran : glisser pour se déplacer, clic droit pour tourner, molette pour zoomer. */
export class Map3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 20, 60000);
  onGo: (d: Destination) => void = () => { };
  private labels: Label[] = [];
  private lines = new Map<LiftRuntime, THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>>();
  private me: THREE.Mesh; private meLabel: Label; private drone: Label;
  private goal = { x: 0, z: 0, dist: 5000, yaw: 0, pitch: 0.8 };
  private now = { ...this.goal };
  private hover: LiftRuntime | null = null;
  private runs: { piste: Piste; key: string; at: THREE.Vector3[] }[] = [];
  private run = ''; private glow = new THREE.Group(); private tip = document.createElement('div');
  private mouse: { x: number; y: number } | null = null;
  private v = new THREE.Vector3(); private w = new THREE.Vector3();
  private tick = 0;
  private site: { x: number; z: number };

  constructor(private L: Loaded, private lifts: LiftRuntime[], private map: PisteMap, buildings: THREE.Object3D[], chalet: Chalet, jump: THREE.Vector3, line: { x: number; y: number; z: number }, sun: THREE.Vector3, private view: HTMLElement, private layer: HTMLElement) {
    const { scene } = this, hf = L.near;
    scene.background = new THREE.Color(0x9fbad6);
    scene.fog = new THREE.Fog(0x9fbad6, 9000, 21000);
    scene.add(new THREE.HemisphereLight(0xcfe0ff, 0x9fb0c8, 2.2));
    const light = new THREE.DirectionalLight(0xfff0da, 5.4); light.position.copy(sun).setY(sun.y * 0.8); scene.add(light);

    const n = 640, ground = new THREE.PlaneGeometry(hf.size, hf.size, n, n).rotateX(-Math.PI / 2), p = ground.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, this.y(p.getX(i), p.getZ(i)));
    ground.computeVertexNormals();
    const paint = new THREE.CanvasTexture(map.paint(4096));
    paint.colorSpace = THREE.SRGBColorSpace; paint.anisotropy = 8; paint.flipY = true;
    this.sheet.width = this.sheet.height = TOUCH ? 2048 : 4096; const trails = this.trails = new THREE.CanvasTexture(this.sheet); trails.colorSpace = THREE.SRGBColorSpace; trails.anisotropy = 8; trails.flipY = true; trails.premultiplyAlpha = true;
    const terrain = new THREE.MeshStandardMaterial({ map: paint, roughness: 1 });
    // parois rocheuses teintées selon la raideur
    terrain.onBeforeCompile = sh => {
      sh.uniforms.uSplat = { value: L.tex.splat }; sh.uniforms.uTrails = { value: trails };
      sh.fragmentShader = 'uniform sampler2D uSplat, uTrails;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        float cliff = texture2D(uSplat, vec2(vMapUv.x, 1. - vMapUv.y)).b;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.19, .185, .19), cliff * .72);
        vec4 trail = texture2D(uTrails, vMapUv); diffuseColor.rgb = diffuseColor.rgb * (1. - trail.a) + trail.rgb;`);
    };
    scene.add(new THREE.Mesh(ground, terrain));
    this.skirt();

    // forêt : un cône par arbre
    const t = L.trees, step = 2, count = Math.floor(t.length / 6 / step);
    const cone = new THREE.ConeGeometry(4.6, 17, 4, 1, true).translate(0, 8, 0);
    const forest = new THREE.InstancedMesh(cone, new THREE.MeshStandardMaterial({ roughness: 1 }), count);
    const m = new THREE.Matrix4(), c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const o = i * step * 6, s = t[o + 3] * (t[o + 4] > 2 ? 0.35 : 1);
      forest.setMatrixAt(i, m.makeScale(s, s * RELIEF, s).setPosition(t[o], this.y(t[o], t[o + 2]), t[o + 2]));
      forest.setColorAt(i, t[o + 4] === 0 ? c.set(0x2f5540) : c.set(0x7a6250));
    }
    scene.add(forest);
    // murs bruns, toits blancs
    const town = new THREE.Group(), brick = new THREE.MeshStandardMaterial({ roughness: 1 });
    brick.onBeforeCompile = sh => {
      sh.vertexShader = 'varying float vFlat;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlat = normal.y;');
      sh.fragmentShader = 'varying float vFlat;\n' + sh.fragmentShader.replace('#include <map_fragment>', 'diffuseColor.rgb = mix(vec3(.42, .24, .14), vec3(.92, .94, .97), smoothstep(.25, .45, vFlat));');
    };
    for (const root of buildings) root.traverse(o => { if (o instanceof THREE.Mesh) town.add(new THREE.Mesh(o.geometry, brick)); });
    town.scale.y = RELIEF; scene.add(town);

    // remontées
    for (const l of lifts) {
      const drag = l.kind === 'drag' || l.kind === 'carpet';
      const pts = l.data.pts.map(([x, y, z], i) => new THREE.Vector3(x, Math.max(this.y(x, z) + 9, (l.cable ? l.cable[i] ?? y : y) * RELIEF + 5), z));
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 1; i < pts.length; i++) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
      const line = new THREE.Mesh(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, pts.length * 4, drag ? 2.2 : 3.4, 5), new THREE.MeshStandardMaterial({ color: 0x141b26, roughness: 0.6 }));
      this.lines.set(l, line); scene.add(line);
      const mid = pts[Math.floor(pts.length / 2)];
      this.label('lift', l.data.name, `${l.label} · ${Math.round(l.data.length)} m`, mid.clone().setY(mid.y + 30), drag ? 5 : 3, { lift: l }, drag ? 4200 : 9000);
    }
    for (const piste of L.world.pistes) {
      const at = piste.pts.map(([x, z]) => new THREE.Vector3(x, this.y(x, z) + 5, z));
      if (piste.area) at.push(at[0]);
      this.runs.push({ piste, key: piste.name ?? `#${piste.id}`, at });
    }
    scene.add(this.glow);
    this.tip.className = 'tip off'; layer.append(this.tip);
    for (const k of L.world.peaks) if (Math.abs(k.x) < hf.half && Math.abs(k.z) < hf.half)
      this.label('peak', k.name, k.ele ? `${Math.round(k.ele).toLocaleString('fr-FR')} m` : '', this.v.set(k.x, this.y(k.x, k.z) + 40, k.z).clone(), 4, undefined, 14000);
    for (const k of L.world.places) if (k.name === 'Serre-Eyraud') this.serre = this.label('food serre', k.name, ' ', this.v.set(k.x, this.y(k.x, k.z) + 60, k.z).clone(), 0, { serre: true }, 30000);
    else if (Math.abs(k.x) < hf.half && Math.abs(k.z) < hf.half)
      this.label('place', k.name, '', this.v.set(k.x, this.y(k.x, k.z) + 60, k.z).clone(), k.name.includes('Merlette') ? 1 : 6, undefined, k.name.includes('Merlette') ? 16000 : 5000);

    // le restaurant, agrandi comme une vignette posée sur le relief
    const site = this.site = L.world.pois.find(q => q.name === RESTAURANT)!;
    const mini = chalet.miniature(); mini.scale.setScalar(5);
    mini.position.set(site.x, this.y(site.x, site.z) + 16, site.z); scene.add(mini);
    this.label('food', 'Restaurant de Rocherousse', '2 280 m · bar et terrasse', this.v.copy(mini.position).setY(mini.position.y + 60).clone(), 0, { restaurant: true }, 30000);

    this.me = new THREE.Mesh(new THREE.ConeGeometry(26, 74, 4).rotateX(Math.PI / 2).scale(1, 0.4, 1), new THREE.MeshStandardMaterial({ color: 0xff5a1f, emissive: 0x7a2200, roughness: 0.6 }));
    scene.add(this.me);
    this.label('food jump', 'Le Grand Saut', 'Quatre secondes en l\'air', this.v.set(jump.x + 100, jump.y + 30, jump.z).clone(), 1, { jump: true }, 12000);
    // écartée de sa face à mesure qu'on s'éloigne, sinon les noms voisins la recouvrent
    this.label('food jump', 'La Grande Ligne', 'Huit passages, une avalanche', this.v.set(line.x, line.y + 20, line.z).clone(), 0, { line: true }, 30000).drift = [0.046, 0.094];
    this.meLabel = this.label('me', 'Vous êtes ici', '', new THREE.Vector3(), 0, undefined, 60000);
    this.drone = this.label('me', 'Drone', '', new THREE.Vector3(), 0, undefined, 60000);
    const go = document.createElement('button'); go.textContent = 'Rejoindre';
    go.onclick = () => { const p = this.pins.get(this.picked); this.pickMate(''); if (p) this.onGo({ friend: p.friend }); };
    this.card.className = 'mate-card off'; this.card.append(document.createElement('b'), document.createElement('small'), go); layer.append(this.card);
    // fanion planté là où l'on veut partir
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.6, 64, 6).translate(0, 32, 0), new THREE.MeshStandardMaterial({ color: 0x141b26, roughness: 0.6 }));
    const cloth = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 64, 0, 0, 40, 0, 30, 52, 0], 3)), new THREE.MeshBasicMaterial({ color: 0xff5a1f, side: THREE.DoubleSide, fog: false }));
    const ring = new THREE.Mesh(new THREE.RingGeometry(9, 14, 28).rotateX(-Math.PI / 2).translate(0, 3, 0), new THREE.MeshBasicMaterial({ color: 0xff5a1f, fog: false, depthTest: false, transparent: true }));
    this.flag.add(pole, cloth, ring); this.flag.visible = false; scene.add(this.flag);
    const here = document.createElement('button'), top = document.createElement('button'); here.textContent = 'Partir d\'ici'; top.textContent = 'Du sommet de la piste'; top.className = 'other';
    here.onclick = () => this.leave(); top.onclick = () => { const run = this.spot?.run, go = this.told?.go[1]; this.plant(null); if (go) go[1](); else if (run) this.onGo({ run }); };
    this.spotCard.className = 'mate-card spot-card off'; this.spotCard.append(document.createElement('b'), document.createElement('small'), here, top); layer.append(this.spotCard);
    this.bind();
  }

  private hurt?: Label;
  /** Bases de la motoneige de secours. */
  patrol(bases: { name: string; x: number; z: number }[]) { bases.forEach((b, i) => { this.label('aid', b.name.replace('Sommet ', 'Secours '), 'Partir en motoneige', new THREE.Vector3(b.x, this.y(b.x, b.z) + 24, b.z), 2, { base: i }, 16000); this.labels[this.labels.length - 1].low = true; }); this.hurt = this.label('me aid', '', '', new THREE.Vector3(), -2, undefined, 0); }
  /** Activités de la station, à leur place : un clic les lance. */
  fun(all: { id: OutingId; name: string; sub: string; x: number; z: number }[]) { for (const a of all) this.label('fun', a.name, a.sub, new THREE.Vector3(a.x, this.y(a.x, a.z) + 34, a.z), 0.5, { outing: a.id }, 40000).line = this.lead(); }
  /** Trait qui relie une étiquette écartée à son lieu. */
  private lead() { const i = document.createElement('i'); this.labels[this.labels.length - 1].el.append(i); return i; }
  /** Intervention en cours. */
  aid(at: THREE.Vector3 | null, title: string) { const l = this.hurt; if (!l) return; l.far = at ? 60000 : 0; l.w = 0; if (at) { l.at.set(at.x, this.y(at.x, at.z) + 30, at.z); l.el.querySelector('b')!.textContent = title; } }
  private serre?: Label;
  /** Ce qu'il reste à faire pour ouvrir Serre-Eyraud, vide une fois ouverte. */
  lock(text: string) { const e = this.serre?.el; if (!e) return; e.classList.toggle('locked', !!text); e.querySelector('small')!.textContent = text || 'Station voisine, 1 995 m'; this.serre!.w = 0; }

  private pins = new Map<string, { label: Label; pin: THREE.Mesh; friend: Friend }>();
  private card = document.createElement('div'); private picked = '';
  /** Amis sur le domaine : une épingle et une étiquette qui les suivent, à cliquer pour ouvrir leur fiche. */
  mates(list: { id: string; friend: Friend; x: number; z: number; color: string; name: string; state: string }[]) {
    for (const [id, p] of this.pins) if (!list.some(m => m.id === id && m.friend === p.friend)) {
      p.label.el.remove(); this.labels.splice(this.labels.indexOf(p.label), 1); p.pin.removeFromParent(); this.pins.delete(id);
      if (this.picked === id) this.pickMate('');
    }
    for (const m of list) {
      let p = this.pins.get(m.id);
      if (!p) {
        const label = this.label('mate', m.name, '', new THREE.Vector3(), 0, { friend: m.friend }, 60000);
        label.el.onclick = () => this.pickMate(this.picked === m.id ? '' : m.id);
        label.el.style.setProperty('--c', m.color);
        const pin = new THREE.Mesh(new THREE.ConeGeometry(16, 60, 12).rotateX(Math.PI).translate(0, 30, 0), new THREE.MeshStandardMaterial({ color: m.color, emissive: m.color, emissiveIntensity: 0.25, roughness: 0.6 }));
        this.scene.add(pin); this.pins.set(m.id, p = { label, pin, friend: m.friend });
      }
      p.pin.position.set(m.x, this.y(m.x, m.z) + 4, m.z);
      p.label.at.copy(p.pin.position).y += 66;
      if (this.picked === m.id) {
        const d = Math.hypot(m.x - this.me.position.x, m.z - this.me.position.z), [name, sub] = this.card.children;
        name.textContent = m.name;
        const text = `${m.state} · ${d < 1000 ? `${Math.max(10, Math.round(d / 10) * 10)} m` : `${(d / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`}`;
        if (sub.textContent !== text) sub.textContent = text;
      }
    }
  }

  /** Ouvre la fiche d'un ami au-dessus de son épingle ; vide pour la fermer. */
  private pickMate(id: string) {
    this.picked = id;
    this.card.classList.toggle('off', !id);
    for (const [k, p] of this.pins) p.label.el.classList.toggle('on', k === id);
    if (id) this.card.style.setProperty('--c', this.pins.get(id)!.label.el.style.getPropertyValue('--c'));
  }

  /** Ce que dit la fiche d'un point ; rien : on part d'où l'on veut. */
  guide: (s: Spot) => Guide | null = () => null;
  private told: Guide | null = null;
  /** Lieux cachés tant qu'ils ne sont pas ouverts. */
  closed: (d: Destination) => boolean = () => false;
  private sheet = document.createElement('canvas'); private trails!: THREE.CanvasTexture; private drawn: string | null = null;
  private visible(l: LiftRuntime) { return !this.map.access || this.map.access.lift(l.data.name); }

  /** Remet au plan ce qui est ouvert : câbles, pistes, étiquettes. */
  refresh() {
    const key = this.map.access?.key ?? '';
    if (key !== this.drawn) { this.drawn = key; this.map.trails(this.sheet); this.trails.needsUpdate = true; }
    for (const [l, line] of this.lines) line.visible = this.visible(l);
    for (const l of this.labels) l.shut = !!l.go && ('lift' in l.go ? !this.visible(l.go.lift) : this.closed(l.go));
  }

  private show: { lift: LiftRuntime; runs: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; wait: number; time: number }[]; t: number; said: boolean; drawn?: boolean } | null = null;
  onReveal: () => void = () => { };
  /** Une remontée vient d'ouvrir : la vue s'en approche, le câble se tire, puis les pistes se dessinent. */
  reveal(name: string, runs: string[]) {
    this.finish(); const lift = this.lifts.find(l => l.data.name === name); if (!lift) return;
    const far = [...runs]; let n = 0; const found: NonNullable<Map3D['show']>['runs'] = [];
    for (const { piste, at } of this.runs) {
      if (piste.area || piste.kind === 'connection' || !piste.name || !far.includes(piste.name)) continue;
      const pts = at[0].y < at[at.length - 1].y ? at.slice().reverse() : at, path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 1; i < pts.length; i++) if (pts[i].distanceToSquared(pts[i - 1]) > 1) path.add(new THREE.LineCurve3(pts[i - 1], pts[i]));
      if (!path.curves.length) continue;
      const mesh = new THREE.Mesh(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, pts.length * 3, 13, 5), new THREE.MeshBasicMaterial({ color: DIFF_COLOR[piste.difficulty] === '#151515' ? 0x151515 : DIFF_COLOR[piste.difficulty], transparent: true, fog: false }));
      mesh.geometry.setDrawRange(0, 0); this.scene.add(mesh); found.push({ mesh, wait: 1.9 + 0.12 * n++, time: clamp(path.getLength() / 900, 0.5, 1.8) });
    }
    // les nouvelles pistes n'apparaissent qu'une fois tracées
    this.map.trails(this.sheet, far); this.trails.needsUpdate = true;
    this.show = { lift, runs: found, t: 0, said: false }; this.lines.get(lift)!.geometry.setDrawRange(0, 0);
    const a = lift.data.pts[0], b = lift.data.pts[lift.data.pts.length - 1];
    this.home = { ...this.goal }; this.goal = { x: (a[0] + b[0]) / 2, z: (a[2] + b[2]) / 2 + 120, dist: Math.max(1900, lift.data.length * 1.75), yaw: 0, pitch: 0.78 };
    const label = this.labels.find(l => l.go && 'lift' in l.go && l.go.lift === lift); label?.el.classList.add('fresh');
  }
  private home: { x: number; z: number; dist: number; yaw: number; pitch: number } | null = null;
  private unroll(dt: number) {
    const s = this.show; if (!s) return; s.t += dt;
    const cable = this.lines.get(s.lift)!, k = clamp((s.t - 0.7) / 1.2, 0, 1), n = cable.geometry.index!.count; cable.geometry.setDrawRange(0, k < 1 ? Math.floor(n * k / 30) * 30 : Infinity); cable.material.color.set(0xff5a1f); cable.material.emissive.set(0x8a2a08);
    if (k > 0 && !s.said) { s.said = true; this.onReveal(); }
    let end = 1.9;
    for (const r of s.runs) { const count = r.mesh.geometry.index!.count, p = clamp((s.t - r.wait) / r.time, 0, 1); r.mesh.geometry.setDrawRange(0, Math.floor(count * p / 30) * 30); end = Math.max(end, r.wait + r.time); }
    if (!s.drawn && s.t > end) { s.drawn = true; this.drawn = null; this.refresh(); }
    const out = clamp((s.t - end - 0.8) / 0.8, 0, 1); for (const r of s.runs) r.mesh.material.opacity = 1 - out;
    if (out >= 1) { const { home } = this; this.finish(); if (home) this.goal = home; }
  }
  /** Fin de la présentation, ou interrompue par le joueur. */
  private finish() {
    const s = this.show; if (!s) return; this.show = null; this.home = null; if (!s.drawn) { this.drawn = null; this.refresh(); }
    for (const { mesh } of s.runs) { mesh.removeFromParent(); mesh.geometry.dispose(); mesh.material.dispose(); }
    const cable = this.lines.get(s.lift)!; cable.geometry.setDrawRange(0, Infinity); cable.material.color.set(0x141b26); cable.material.emissive.set(0);
    this.labels.forEach(l => l.el.classList.remove('fresh'));
  }

  private flag = new THREE.Group(); private spot: Spot | null = null; private spotCard = document.createElement('div');
  /** Plante le fanion et ouvre sa fiche ; rien pour l'enlever. */
  private plant(spot: Spot | null) {
    this.spot = spot; this.flag.visible = !!spot; this.spotCard.classList.toggle('off', !spot);
    if (!spot) return;
    this.flag.position.set(spot.x, this.y(spot.x, spot.z), spot.z);
    const { near } = this.L, n = near.normal(spot.x, spot.z, this.v, 5), slope = Math.round(Math.acos(n.y) * 180 / Math.PI), { run } = spot, [name, sub] = this.spotCard.children;
    name.textContent = run ? run.name ?? (run.kind === 'connection' ? 'Liaison' : 'Piste sans nom') : 'Hors-piste';
    sub.textContent = `${Math.round(near.smooth(spot.x, spot.z)).toLocaleString('fr-FR')} m · ${slope < 4 ? 'terrain plat' : `pente de ${slope}°`}`;
    const told = this.told = this.guide(spot), here = this.spotCard.querySelector('button')!; this.spotCard.querySelectorAll('.more, .extra').forEach(e => e.remove());
    if (told) { name.textContent = told.name; sub.textContent = told.sub; if (told.more) { told.more.classList.add('more'); sub.after(told.more); } }
    here.textContent = told ? told.go[0]?.[0] ?? '' : 'Partir d\'ici'; here.classList.toggle('hidden', !!told && !told.go.length);
    for (const [say, go] of told?.go.slice(2) ?? []) { const b = document.createElement('button'); b.type = 'button'; b.className = 'other extra'; b.textContent = say; b.onclick = () => { this.plant(null); go(); }; this.spotCard.append(b); }
    const last = this.spotCard.querySelector('.other')!; last.textContent = told ? told.go[1]?.[0] ?? '' : 'Du sommet de la piste';
    last.classList.toggle('hidden', told ? !told.go[1] : !run); this.spotCard.style.setProperty('--c', run ? DIFF_COLOR[run.difficulty] : '#ff5a1f');
  }
  private leave() { const { spot } = this, go = this.told?.go[0]; if (this.told && !go) return; this.plant(null); this.unpoint(); if (go) go[1](); else if (spot) this.onGo({ spot }); }

  /** Point de la neige sous le pointeur, à l'intérieur du domaine. */
  private groundAt(cx: number, cy: number) {
    const r = this.view.getBoundingClientRect(), eye = this.camera.position, lim = this.L.near.half - 70;
    const way = new THREE.Vector3((cx - r.left) / r.width * 2 - 1, 1 - (cy - r.top) / r.height * 2, 0.5).unproject(this.camera).sub(eye).normalize(), p = new THREE.Vector3();
    const under = (t: number) => { p.copy(eye).addScaledVector(way, t); return this.L.near.inside(p.x, p.z) && p.y < this.y(p.x, p.z); };
    // on avance d'autant plus vite qu'on est haut, puis on resserre sur la surface
    let last = 0;
    for (let t = 0; t < 30000;) {
      if (under(t)) {
        let far = t; for (let i = 0; i < 24; i++) { const mid = (last + far) / 2; if (under(mid)) far = mid; else last = mid; }
        under(far); return { x: clamp(p.x, -lim, lim), z: clamp(p.z, -lim, lim) };
      }
      last = t; t += Math.max(6, (p.y - this.y(p.x, p.z)) * 0.3);
    }
    return null;
  }

  /** Le fanion est-il déjà sous le pointeur ? */
  private onFlag(cx: number, cy: number, reach: number) {
    if (!this.spot) return false;
    const r = this.view.getBoundingClientRect(), p = this.v.copy(this.flag.position).project(this.camera);
    return Math.hypot((p.x + 1) / 2 * r.width + r.left - cx, (1 - p.y) / 2 * r.height + r.top - cy) < reach;
  }

  /** Ami dont l'épingle est sous le pointeur, à l'écran. */
  private pinAt(cx: number, cy: number, reach: number) {
    const r = this.view.getBoundingClientRect(), a = this.v, b = this.w;
    let best = '', bd = reach;
    for (const [id, { pin }] of this.pins) {
      a.copy(pin.position).project(this.camera); b.copy(pin.position); b.y += 60; b.project(this.camera);
      if (a.z > 1) continue;
      const ax = (a.x + 1) / 2 * r.width + r.left, ay = (1 - a.y) / 2 * r.height + r.top, dx = (b.x + 1) / 2 * r.width + r.left - ax, dy = (1 - b.y) / 2 * r.height + r.top - ay;
      const t = clamp(((cx - ax) * dx + (cy - ay) * dy) / (dx * dx + dy * dy || 1), 0, 1), d = Math.hypot(cx - ax - dx * t, cy - ay - dy * t);
      if (d < bd) { bd = d; best = id; }
    }
    return best;
  }

  private y(x: number, z: number) { return this.L.near.smooth(x, z) * RELIEF; }

  /** Tranche du terrain sur les quatre côtés, comme une maquette. */
  private skirt() {
    const h = this.L.near.half, pos: number[] = [], idx: number[] = [], n = 200;
    for (const [ax, az, bx, bz] of [[-h, h, h, h], [h, h, h, -h], [h, -h, -h, -h], [-h, -h, -h, h]]) {
      const base = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const x = lerp(ax, bx, i / n), z = lerp(az, bz, i / n);
        pos.push(x, this.y(x, z), z, x, 900 * RELIEF, z);
        if (i) { const k = base + i * 2; idx.push(k - 2, k - 1, k, k, k - 1, k + 1); }
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: 0x5d6675, roughness: 1, side: THREE.DoubleSide })));
  }

  private label(kind: string, title: string, sub: string, at: THREE.Vector3, rank: number, go: Destination | undefined, far: number) {
    const el = document.createElement(go ? 'button' : 'div'); el.className = `tag ${kind}`;
    const b = document.createElement('b'); b.textContent = title; el.append(b);
    if (sub) { const s = document.createElement('small'); s.textContent = sub; el.append(s); }
    this.layer.append(el);
    const label: Label = { el, at, rank, go, w: 0, h: 0, hidden: false, far };
    if (go) {
      el.onclick = () => this.onGo(go);
      if ('lift' in go) { el.onpointerenter = () => this.setHover(go.lift); el.onpointerleave = () => this.setHover(null); }
    }
    this.labels.push(label);
    return label;
  }

  private setHover(l: LiftRuntime | null) {
    if (l === this.hover) return;
    this.hover = l;
    for (const [lift, line] of this.lines) { line.material.color.set(lift === l ? 0xff5a1f : 0x141b26); line.material.emissive.set(lift === l ? 0x8a2a08 : 0); }
    for (const a of this.labels) if (a.go && 'lift' in a.go) a.el.classList.toggle('on', a.go.lift === l);
  }

  /** Surligne la piste visée et affiche son nom près du pointeur. */
  private setRun(run: { piste: Piste; key: string } | null) {
    const key = run?.key ?? ''; if (key === this.run) return;
    this.run = key;
    for (const o of this.glow.children) (o as THREE.Mesh).geometry.dispose();
    this.glow.clear();
    if (!run) return;
    const parts = this.runs.filter(r => r.key === key), paint = new THREE.MeshBasicMaterial({ color: 0xffd21f, fog: false });
    for (const { at } of parts) {
      const path = new THREE.CurvePath<THREE.Vector3>();
      for (let i = 1; i < at.length; i++) if (at[i].distanceToSquared(at[i - 1]) > 1) path.add(new THREE.LineCurve3(at[i - 1], at[i]));
      if (path.curves.length) this.glow.add(new THREE.Mesh(new THREE.TubeGeometry(path as unknown as THREE.Curve<THREE.Vector3>, at.length * 3, 13, 5), paint));
    }
    const { piste } = run, color = DIFF_NAME[piste.difficulty].toLowerCase();
    this.say(piste.kind === 'connection' ? 'Liaison' : piste.name ?? 'Piste sans nom', `Piste ${color} · clique pour y aller`, piste.difficulty);
  }

  private say(title: string, sub: string, difficulty = -1) {
    const b = document.createElement('b'), small = document.createElement('small');
    b.textContent = title; small.textContent = sub;
    this.tip.replaceChildren(b, small);
    this.tip.style.setProperty('--c', DIFF_COLOR[difficulty] ?? 'transparent');
  }

  /** Remontée ou piste sous le pointeur, la plus proche à l'écran. Il faut viser le câble de près : autour, c'est la neige. */
  private aim(x: number, y: number, reach = 16) {
    const lift = this.pick(x, y, reach * 0.5), run = this.pickRun(x, y, reach);
    return lift && (!run || lift.d < 8 || lift.d <= run.d) ? { lift: lift.lift, run: null, on: null } : { lift: null, run: run?.run ?? null, on: run && !run.inside ? run.at : null };
  }

  private point(x: number, y: number, reach?: number) {
    const mate = this.pinAt(x, y, 14), { lift, run } = mate ? { lift: null, run: null } : this.aim(x, y, reach);
    this.setHover(lift); this.setRun(run);
    // le nom d'une remontée est déjà écrit sur le plan, sauf quand la place manque
    const hiddenLift = lift && this.labels.some(l => l.go && 'lift' in l.go && l.go.lift === lift && l.el.classList.contains('off')) ? lift : null;
    if (hiddenLift) this.say(hiddenLift.data.name, `${hiddenLift.label} · ${Math.round(hiddenLift.data.length)} m`);
    this.tip.classList.toggle('off', (!run && !hiddenLift) || this.onFlag(x, y, 34));
    const r = this.view.getBoundingClientRect(), w = this.tip.offsetWidth, h = this.tip.offsetHeight, px = x - r.left, py = y - r.top;
    const left = px + 18 + w > r.width - 8 ? px - 18 - w : px + 18;
    this.tip.style.transform = `translate(${Math.max(8, left).toFixed(0)}px, ${clamp(py - h - 10, 8, r.height - h - 8).toFixed(0)}px)`;
    this.view.style.cursor = lift || mate || run ? 'pointer' : '';
  }

  private unpoint() { this.mouse = null; this.setRun(null); this.tip.classList.add('off'); }

  private bind() {
    const v = this.view;
    let drag: { x: number; y: number; moved: number; turn: boolean } | null = null;
    v.addEventListener('contextmenu', e => e.preventDefault());
    const fingers = new Map<number, { x: number; y: number }>();
    v.addEventListener('pointerdown', e => {
      if ((e.target as HTMLElement).closest('button, .mate-card')) return;
      this.unpoint(); this.finish();
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size > 1) { v.setPointerCapture(e.pointerId); if (drag) drag.moved = 99; return; }
      drag = { x: e.clientX, y: e.clientY, moved: 0, turn: e.button === 2 || e.shiftKey }; v.setPointerCapture(e.pointerId);
    });
    v.addEventListener('pointermove', e => {
      const finger = fingers.get(e.pointerId);
      if (finger && fingers.size === 2) {
        // deux doigts : écarter pour zoomer, tourner pour pivoter, monter ou descendre pour incliner
        const other = [...fingers.values()].find(f => f !== finger)!, g = this.goal;
        const span = () => Math.max(20, Math.hypot(finger.x - other.x, finger.y - other.y)), turn = () => Math.atan2(finger.y - other.y, finger.x - other.x);
        const d = span(), a = turn(), dy = e.clientY - finger.y;
        finger.x = e.clientX; finger.y = e.clientY;
        let da = turn() - a; da = Math.atan2(Math.sin(da), Math.cos(da));
        g.dist = clamp(g.dist * d / span(), 420, 13000); g.yaw += da; g.pitch = clamp(g.pitch + dy * 0.0015, 0.16, 1.5);
        return;
      }
      if (finger) { finger.x = e.clientX; finger.y = e.clientY; }
      if (!drag) {
        if ((e.target as HTMLElement).closest('button, .mate-card')) this.unpoint();
        else if (e.pointerType !== 'touch') this.mouse = { x: e.clientX, y: e.clientY };
        return;
      }
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y, g = this.goal;
      drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy);
      if (drag.turn) { g.yaw -= dx * 0.005; g.pitch = clamp(g.pitch + dy * 0.004, 0.16, 1.5); return; }
      const k = g.dist * 2 * Math.tan(this.camera.fov * Math.PI / 360) / v.clientHeight, f = dy * k / Math.max(0.45, Math.sin(g.pitch));
      const s = Math.sin(g.yaw), c = Math.cos(g.yaw), lim = this.L.near.half * 0.92;
      g.x = clamp(g.x - dx * k * c - f * s, -lim, lim);
      g.z = clamp(g.z + dx * k * s - f * c, -lim, lim);
    });
    v.addEventListener('pointerup', e => {
      fingers.delete(e.pointerId);
      const rest = [...fingers.values()][0];
      if (rest) { drag = { x: rest.x, y: rest.y, moved: 99, turn: false }; return; }
      if (drag && drag.moved < 5 && !drag.turn) {
        // toucher la neige y plante le fanion, toucher le fanion y emmène
        const touch = e.pointerType === 'touch', mate = this.pinAt(e.clientX, e.clientY, touch ? 26 : 14), again = !mate && this.onFlag(e.clientX, e.clientY, touch ? 26 : 12), { lift, run, on } = this.aim(e.clientX, e.clientY, touch ? 24 : 16);
        const open = !!this.picked;
        this.pickMate(mate);
        if (again) { drag = null; this.leave(); return; }
        if (mate || open) this.plant(null); else if (lift) { this.plant(null); this.onGo({ lift }); }
        else { const at = on ?? this.groundAt(e.clientX, e.clientY); this.plant(at && { x: at.x, z: at.z, run: run?.piste ?? null }); this.setRun(run); }
      }
      drag = null;
      if (e.pointerType !== 'touch') this.mouse = { x: e.clientX, y: e.clientY };
    });
    v.addEventListener('pointercancel', e => { fingers.delete(e.pointerId); drag = null; });
    v.addEventListener('pointerleave', () => { if (!drag) { this.unpoint(); this.setHover(null); } });
    v.addEventListener('wheel', e => { e.preventDefault(); this.finish(); this.goal.dist = clamp(this.goal.dist * Math.exp(e.deltaY * 0.0011), 420, 13000); }, { passive: false });
  }

  /** Remontée la plus proche du pointeur, à l'écran. */
  private pick(cx: number, cy: number, reach: number) {
    const r = this.view.getBoundingClientRect(), a = this.v, b = this.w;
    let best: LiftRuntime | null = null, bd = reach;
    const put = (v: THREE.Vector3, [x, y, z]: number[]) => { v.set(x, Math.max(this.y(x, z) + 9, y * RELIEF), z).project(this.camera); v.x = (v.x + 1) / 2 * r.width + r.left; v.y = (1 - v.y) / 2 * r.height + r.top; };
    for (const l of this.lifts) if (this.visible(l)) for (let i = 1; i < l.data.pts.length; i++) {
      put(a, l.data.pts[i - 1]); put(b, l.data.pts[i]);
      const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((cx - a.x) * dx + (cy - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
      const d = Math.hypot(cx - a.x - dx * t, cy - a.y - dy * t);
      if (d < bd) { bd = d; best = l; }
    }
    return best && { lift: best as LiftRuntime, d: bd };
  }

  /** Piste la plus proche du pointeur, à l'écran, si le relief ne la cache pas. */
  private pickRun(cx: number, cy: number, reach: number) {
    const r = this.view.getBoundingClientRect(), a = this.v, b = this.w, eye = this.camera.position, found: { run: Map3D['runs'][number]; d: number; at: THREE.Vector3; inside: boolean }[] = [];
    const put = (v: THREE.Vector3, p: THREE.Vector3) => { v.copy(p).project(this.camera); v.x = (v.x + 1) / 2 * r.width + r.left; v.y = (1 - v.y) / 2 * r.height + r.top; };
    for (const run of this.runs) {
      if (this.map.access && !this.map.access.run(run.piste)) continue;
      let bd = reach, at: THREE.Vector3 | null = null, inside = false;
      put(b, run.at[0]);
      for (let i = 1; i < run.at.length; i++) {
        a.copy(b); put(b, run.at[i]);
        if (a.z > 1 || b.z > 1) continue;
        const dx = b.x - a.x, dy = b.y - a.y, t = clamp(((cx - a.x) * dx + (cy - a.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
        const d = Math.hypot(cx - a.x - dx * t, cy - a.y - dy * t);
        if (d < bd) { bd = d; at = run.at[i - 1].clone().lerp(run.at[i], t); }
        if (run.piste.area && a.y > cy !== b.y > cy && cx < a.x + (cy - a.y) / dy * dx) inside = !inside;
      }
      if (inside) { bd = Math.min(bd, 10); at ??= run.at[0]; }
      if (at) found.push({ run, d: bd, at, inside });
    }
    return found.sort((p, q) => p.d - q.d).find(({ at }) => this.clear(at, eye)) ?? null;
  }

  /** Le relief laisse-t-il voir ce point ? */
  private clear(at: THREE.Vector3, eye: THREE.Vector3) {
    for (let i = 1; i < 20; i++) {
      const q = this.w.lerpVectors(at, eye, i / 20);
      if (Math.abs(q.x) < 4990 && Math.abs(q.z) < 4990 && this.y(q.x, q.z) > q.y + 12) return false;
    }
    return true;
  }

  /** Ouverture : on part au-dessus du joueur et on recule vers la vue d'ensemble. */
  open(p: THREE.Vector3, heading: number, drone: THREE.Vector3 | null) {
    this.me.position.set(p.x, this.y(p.x, p.z) + 46, p.z); this.me.rotation.y = heading;
    this.me.visible = Math.hypot(p.x - this.site.x, p.z - this.site.z) > 110;   // sinon planté dans la vignette du restaurant
    this.meLabel.at.copy(this.me.position).y -= 50;
    this.drone.at.set(drone?.x ?? 0, (drone?.y ?? 0) * RELIEF + 30, drone?.z ?? 0); this.drone.far = drone ? 60000 : 0;
    this.now = { x: p.x, z: p.z, dist: 900, yaw: this.goal.yaw, pitch: 1.35 };
    // cadrage par défaut : le joueur et le cœur du domaine, vus du sud
    this.goal = { x: lerp(p.x, 700, 0.55), z: lerp(p.z, -650, 0.55), dist: 5600, yaw: 0, pitch: 0.74 };
    // en histoire, le cadre s'élargit avec le domaine
    const own = this.map.access ? this.lifts.filter(l => this.visible(l)) : [];
    if (own.length) {
      const xs = [p.x, ...own.flatMap(l => [l.board.x, l.exit.x])], zs = [p.z, ...own.flatMap(l => [l.board.z, l.exit.z])], span = (v: number[]) => [Math.min(...v), Math.max(...v)], [x0, x1] = span(xs), [z0, z1] = span(zs);
      this.goal = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 + 60, dist: clamp(Math.max((x1 - x0) * 1.15, (z1 - z0) * 1.55) + 600, 2300, 6400), yaw: 0, pitch: 0.8 };
    }
    this.finish(); this.refresh();
    for (const l of this.labels) l.w = 0;
    this.unpoint(); this.setHover(null); this.pickMate(''); this.plant(null);
  }

  update(dt: number, width: number, height: number) {
    this.unroll(dt);
    const k = 1 - Math.exp(-dt * 5.5), n = this.now, g = this.goal, cam = this.camera;
    for (const key of ['x', 'z', 'yaw', 'pitch'] as const) n[key] += (g[key] - n[key]) * k;
    n.dist *= (g.dist / n.dist) ** k;
    const ty = this.y(n.x, n.z);
    cam.position.set(n.x + Math.sin(n.yaw) * Math.cos(n.pitch) * n.dist, ty + Math.sin(n.pitch) * n.dist, n.z + Math.cos(n.yaw) * Math.cos(n.pitch) * n.dist);
    cam.position.y = Math.max(cam.position.y, this.y(clamp(cam.position.x, -4990, 4990), clamp(cam.position.z, -4990, 4990)) + 60);
    cam.lookAt(this.v.set(n.x, ty, n.z));
    if (cam.aspect !== width / height) { cam.aspect = width / height; cam.updateProjectionMatrix(); }
    cam.updateMatrixWorld();
    this.place(width, height);
    if (this.mouse && this.tick % 3 === 0) this.point(this.mouse.x, this.mouse.y);
  }

  /** Une activité reste toujours visible : si sa place est prise, l'étiquette s'écarte et un trait la relie au lieu. */
  private around(l: Label, x: number, y: number, taken: number[][], on: boolean) {
    l.el.classList.toggle('off', !on); if (!on) return; const w = l.w / 2 + 4, h = l.h, tries = [l.slot ?? 0, ...SLOTS.keys()]; let best = -1;
    for (const i of tries) { const [a, b] = SLOTS[i], cx = x + a * (w + 14), cy = y + b * (h + 2), box = [cx - w, cy - h - 2, cx + w, cy]; if (box[0] < 6 || box[2] > innerWidth - 6 || box[1] < 6 || box[3] > innerHeight - 6 || taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1])) continue; best = i; taken.push(box); break; }
    if (best < 0) { l.el.classList.add('off'); return; } l.slot = best; const [a, b] = SLOTS[best], dx = a * (w + 14), dy = b * (h + 2), away = !!best, gap = Math.hypot(dx, dy - 14);
    l.el.style.transform = `translate(${(x + dx).toFixed(1)}px, ${(y + dy).toFixed(1)}px) translate(-50%, -100%)`; l.el.classList.toggle('away', away); if (away) { l.line!.style.height = `${gap.toFixed(1)}px`; l.line!.style.transform = `rotate(${Math.atan2(dx, 14 - dy).toFixed(3)}rad)`; }
  }

  /** Place les étiquettes, masque celles cachées par le relief ou qui se chevauchent. */
  private kept: number[][] = [];
  private place(width: number, height: number) {
    // bandeau du haut, bouton Fermer et légende réservés, à leur taille du moment
    const eye = this.camera.position, check = this.tick++ % 5 === 0;
    if (check) this.kept = [...document.querySelectorAll('.map-head, .map-close, .map-foot')].map(e => { const r = e.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom]; });
    const taken = [...this.kept], chosen = this.pins.get(this.picked);
    // le fanion garde à peu près la même taille à l'écran, face à nous
    if (this.spot) { const s = clamp(eye.distanceTo(this.flag.position) / 1900, 0.25, 4); this.flag.scale.setScalar(s); this.flag.rotation.y = this.now.yaw; }
    const card = chosen ? this.card : this.spotCard, at = chosen ? this.v.copy(chosen.label.at) : this.spot && this.v.copy(this.flag.position).setY(this.flag.position.y + 68 * this.flag.scale.x);
    if (at) {
      // la fiche suit l'épingle ou le fanion sans sortir de l'écran
      const p = at.project(this.camera), w = card.offsetWidth, h = card.offsetHeight;
      const x = clamp((p.x + 1) / 2 * width - w / 2, 8, width - w - 8), y = clamp((1 - p.y) / 2 * height - h - 10, 8, height - h - 56);
      card.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      taken.push([x, y, x + w, y + h]);
    }
    for (const l of this.labels.sort((a, b) => a.rank - b.rank)) {
      if (!l.w) { l.w = l.el.offsetWidth; l.h = l.el.offsetHeight; }
      const d = eye.distanceTo(l.at), p = this.v.copy(l.at); if (l.drift) { p.x += l.drift[0] * d; p.y += l.drift[1] * d; } p.project(this.camera);
      if (check) l.hidden = !this.clear(l.at, eye);
      const x = (p.x + 1) / 2 * width, y = (1 - p.y) / 2 * height, below = l === this.meLabel || !!l.low;
      if (l.line) { this.around(l, x, y, taken, !l.shut && d < l.far && x > 0 && x < width && y > 0 && y < height && Math.abs(p.z) <= 1); continue; }
      const box = below ? [x - l.w / 2 - 4, y, x + l.w / 2 + 4, y + l.h + 4] : [x - l.w / 2 - 4, y - l.h - 4, x + l.w / 2 + 4, y];
      const show = !l.shut && d < l.far && !(l.hidden && l.rank >= 1) && Math.abs(p.x) < 1.05 && Math.abs(p.y) < 1.05 && Math.abs(p.z) <= 1
        && !taken.some(t => box[0] < t[2] && box[2] > t[0] && box[1] < t[3] && box[3] > t[1]);
      if (show) taken.push(box);
      l.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, ${below ? 0 : -100}%)`;
      l.el.classList.toggle('off', !show);
    }
  }
}
