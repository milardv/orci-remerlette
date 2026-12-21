import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './style.css';
import './patch';
import * as THREE from 'three';
import { loadWorld, type Loaded } from './world/data';
import { Terrain, FarTerrain } from './world/terrain';
import { Atmosphere } from './world/sky';
import { Forest } from './world/trees';
import { Buildings } from './world/buildings';
import { LiftSystem, type LiftRuntime } from './world/lifts';
import { PisteNetwork, DIFF_COLOR, DIFF_NAME } from './world/pistes';
import { Skier } from './player/skier';
import { Avatar } from './player/avatar';
import { Effects } from './player/effects';
import { Input } from './input';
import { Audio } from './audio';
import { Drone } from './player/drone';
import { Crowd } from './world/crowd';
import { Slalom } from './world/slalom';
import { Snowpark } from './world/snowpark';
import { PisteMap } from './ui/map';
import { settings, saveSettings, onSettings, resetBindings, keyLabel, ACTIONS, type Action } from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const fmt = (n: number, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

const Q = settings.quality;
const UP = THREE.Object3D.DEFAULT_UP;
const kbd = (a: Action) => `<kbd>${keyLabel(settings.bindings[a][0])}</kbd>`;
const maxScale = () => Math.min(devicePixelRatio, Q === 2 ? 1.5 : Q === 1 ? 1 : 0.75) * settings.renderScale;

type State = 'loading' | 'menu' | 'play' | 'pause' | 'map' | 'options';
type Mode = 'ski' | 'lift' | 'drone';

class Game {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  L!: Loaded;
  terrain!: Terrain; atmo!: Atmosphere; forest!: Forest; buildings!: Buildings; lifts!: LiftSystem; pistes!: PisteNetwork;
  skier!: Skier; avatar!: Avatar; fx!: Effects; map!: PisteMap;
  input: Input; audio = new Audio();
  state: State = 'loading';
  mode: Mode = 'ski';
  drone = new Drone();
  crowd!: Crowd;
  slalom!: Slalom;
  park!: Snowpark;
  private trick: 'spin' | 'flip' | null = null;
  private rotation = 0;
  private combo: string[] = [];
  private points = 0;
  private jumpReadout = 0;
  private passCooldown = 0;
  ride: { lift: LiftRuntime; phase: 'approach' | 'ride'; idx: number; t: number; from: THREE.Vector3; spot: THREE.Vector3; sR: number; vR: number; off: number; sit: number; fromH: number } | null = null;
  camMode = 0;
  snowPhase = 0;
  camPos = new THREE.Vector3(); camLook = new THREE.Vector3();
  camYaw = 0; camPitch = 0; orbitIdle = 9; camRoll = 0; camOff = new THREE.Vector3(0, 2, -5);
  optionsFrom: State = 'menu';
  respawn = { x: 0, z: 0, h: 0 };
  lastPiste = ''; pisteCand = ''; pisteCandT = 0; bannerT = 0; curPiste: import('./world/data').Piste | null = null;
  t = 0; lean = 0; air = 0; wasLanded = false;
  menuAngle = 0;
  miniCtx: CanvasRenderingContext2D;
  toastTimer = 0;
  fpsAcc = 0; fpsN = 0; fps = 60;
  private v1 = new THREE.Vector3(); private v2 = new THREE.Vector3(); private dir = new THREE.Vector3();

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: $('gl') as unknown as HTMLCanvasElement, antialias: Q > 0, powerPreference: 'high-performance', logarithmicDepthBuffer: false, reversedDepthBuffer: true } as THREE.WebGLRendererParameters);
    this.input = new Input($('gl'));
    this.renderer.setPixelRatio(maxScale());
    this.renderer.setSize(innerWidth, innerHeight);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.6;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.3, 90000);
    this.miniCtx = ($('minimap') as HTMLCanvasElement).getContext('2d')!;
    addEventListener('resize', () => {
      this.renderer.setSize(innerWidth, innerHeight);
      this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix();
    });
  }

  async load() {
    this.L = await loadWorld((f, label) => {
      $('load-fill').style.width = `${Math.round(f * 70)}%`;
      $('load-label').textContent = `Chargement : ${label}`;
    });
    const step = async (f: number, label: string, fn: () => void | Promise<void>) => {
      $('load-fill').style.width = `${f}%`; $('load-label').textContent = label;
      await new Promise(r => setTimeout(r, 0)); await fn();
    };
    const L = this.L;
    await step(72, 'Ciel de février…', () => { this.atmo = new Atmosphere(this.scene, L.world.sun, Q === 2 ? 4096 : Q === 1 ? 2048 : 1024); });
    await step(76, 'Relief IGN…', () => {
      this.park = new Snowpark(L.near);
      this.scene.add(this.park.group);
      this.terrain = new Terrain(L, this.park.markers); this.scene.add(this.terrain.group);
      this.scene.add(new FarTerrain(L).mesh);
    });
    await step(82, `${fmt(L.trees.length / 6)} mélèzes et pins cembro…`, () => { this.forest = new Forest(L, this.renderer, Q); this.scene.add(this.forest.group); });
    await step(88, `${fmt(L.world.buildings.length)} bâtiments…`, () => { this.buildings = new Buildings(L); this.scene.add(this.buildings.mesh); });
    await step(92, 'Remontées mécaniques…', async () => { this.lifts = await LiftSystem.load(L); this.scene.add(this.lifts.group); });
    await step(95, 'Balisage des pistes…', () => { this.pistes = new PisteNetwork(L); this.scene.add(this.pistes.group); });
    await step(98, 'Plan des pistes…', () => { this.map = new PisteMap(L, this.lifts.lifts); });
    this.skier = new Skier({
      hf: L.near,
      groomed: (x, z) => this.park.contains(x, z) ? 1 : this.pistes.grooming(x, z),
      takeoff: (previousX, position, velocity) => this.park.takeoff(previousX, position, velocity),
      obstacle: (p, r) => {
        const t = this.forest.hit(p.x, p.z, r);
        if (t) {
          const nx = p.x - t.x, nz = p.z - t.z, d = Math.hypot(nx, nz) || 1;
          p.x = t.x + nx / d * (r + t.trunk); p.z = t.z + nz / d * (r + t.trunk);
          return new THREE.Vector3(nx / d, 0, nz / d);
        }
        return this.buildings.collide(p, r);
      },
    });
    this.avatar = await Avatar.load();
    this.crowd = new Crowd(L, this.lifts, this.forest, this.buildings);
    this.slalom = new Slalom(L, $('slalom'));
    this.scene.add(this.crowd.group, this.slalom.group);
    this.scene.add(this.avatar.root);
    this.scene.add(this.drone.model);
    this.fx = new Effects(this.scene, L.near);
    this.renderer.compile(this.scene, this.camera);
    $('stat-pistes').textContent = String(new Set(L.world.pistes.filter(p => p.name && p.kind === 'downhill').map(p => p.name)).size);
    $('stat-lifts').textContent = String(this.lifts.lifts.length);
    $('sources').textContent = L.world.sources + '. Sons : ElevenLabs.';
    this.buildStarts();
    this.bindUI();
    $('loading').classList.add('hidden');
    this.setState('menu');
    this.renderer.setAnimationLoop(() => this.frame());
  }

  // ------------------------------------------------------------ départs
  startPoints() {
    const L = this.L, out: { name: string; sub: string; alt: number; x: number; z: number; h: number }[] = [];
    // front de neige : bas de la remontée la plus proche de Merlette
    const merlette = L.world.places.find(p => p.name === 'Orcières-Merlette') ?? { x: 0, z: 0 };
    const big = this.lifts.lifts.filter(l => l.kind === 'chair' || l.kind === 'gondola');
    const base = big.slice().sort((a, b) => Math.hypot(a.board.x - merlette.x, a.board.z - merlette.z) - Math.hypot(b.board.x - merlette.x, b.board.z - merlette.z))[0];
    const yaw = (l: LiftRuntime) => Math.atan2(-l.exitDir.x, -l.exitDir.z);
    if (base) {
      const p = this.freeSpot(base.board.x, base.board.z);
      out.push({ name: 'Front de neige', sub: `Merlette 1850 · pied du ${base.label.toLowerCase()} ${base.data.name}`, alt: base.board.y, x: p.x, z: p.z, h: Math.atan2(base.exitDir.x, base.exitDir.z) });
    }
    for (const l of big.sort((a, b) => b.exit.y - a.exit.y)) {
      out.push({ name: `Sommet ${l.data.name}`, sub: `Arrivée ${l.label.toLowerCase()} · ${fmt(l.data.length)} m`, alt: l.exit.y, x: l.exit.x, z: l.exit.z, h: yaw(l) });
    }
    return out;
  }

  /** Point dégagé (hors bâtiments et arbres) près d'un lieu, de préférence sur une piste. */
  freeSpot(x: number, z: number) {
    const p = new THREE.Vector3();
    for (let r = 6; r < 120; r += 4) for (let a = 0; a < 6.28; a += 0.4) {
      p.set(x + Math.cos(a) * r, 0, z + Math.sin(a) * r);
      const q = p.clone();
      if (this.buildings.collide(q, 6) || this.forest.hit(p.x, p.z, 4)) continue;
      if (!this.pistes.nearest(p.x, p.z) && r < 80) continue;
      return p;
    }
    return p.set(x, 0, z);
  }

  buildStarts() {
    const box = $('starts'); box.innerHTML = '';
    for (const s of this.startPoints()) {
      const b = document.createElement('button'); b.className = 'start';
      b.innerHTML = `<div><b></b><small></small></div><span></span>`;
      b.querySelector('b')!.textContent = s.name; b.querySelector('small')!.textContent = s.sub;
      b.querySelector('span')!.textContent = `${fmt(Math.round(s.alt))} m`;
      b.onclick = () => { this.audio.play('click', 0.6); this.begin(s.x, s.z, s.h); };
      box.appendChild(b);
    }
    const challenge = document.createElement('button');
    challenge.className = 'start';
    challenge.innerHTML = '<div><b>Slalom · Le Goulet</b><small></small></div><span>Chrono</span>';
    challenge.querySelector('small')!.textContent = this.slalom.label;
    challenge.onclick = () => this.begin(this.slalom.start.x, this.slalom.start.z, this.slalom.heading, true);
    box.insertBefore(challenge, box.children[1]);
    const freestyle = document.createElement('button');
    freestyle.className = 'start';
    freestyle.innerHTML = '<div><b>Snowpark · Freestyle</b><small>Trois tremplins · 360° et salto arrière</small></div><span>Figures</span>';
    freestyle.onclick = () => this.begin(this.park.start.x, this.park.start.z, this.park.heading);
    box.insertBefore(freestyle, box.children[2]);
  }

  begin(x: number, z: number, h: number, race = false) {
    if (this.mode === 'drone') this.stopDrone();
    this.slalom.reset(race);
    const parkStart = x === this.park.start.x && z === this.park.start.z;
    this.trick = null;
    this.combo = [];
    this.points = this.rotation = this.air = 0;
    this.jumpReadout = 0;
    this.wasLanded = false;
    if (this.ride) this.ride.lift.mult = 1;
    $('ride').classList.add('hidden');
    this.respawn = { x, z, h };
    this.mode = 'ski'; this.ride = null;
    // départ sur une pente : descendre jusqu'à trouver un peu d'inclinaison
    for (let k = 0; !race && !parkStart && k < 30; k++) {
      const n = this.L.near.normal(x, z, this.v1, 3);
      if (Math.hypot(n.x, n.z) > 0.12) break;
      const l = Math.hypot(n.x, n.z) || 1;
      const nx = x + n.x / l * 3, nz = z + n.z / l * 3;
      if (this.buildings.collide(new THREE.Vector3(nx, 0, nz), 3)) break;
      x = nx; z = nz;
    }
    this.skier.place(x, z, race || parkStart ? h : this.downhillHeading(x, z, h));
    this.snapCamera();
    this.setState('play');
    if (parkStart) this.toast('Snowpark', 'Garde le cap · Décollage automatique');
    else this.toast(race ? 'Slalom du Goulet' : 'Orcières Merlette', race ? this.slalom.label : 'Bonne glisse');
  }

  /** Cap vers la pente, proche du cap proposé. */
  downhillHeading(x: number, z: number, h: number) {
    const n = this.L.near.normal(x, z, this.v1, 6);
    if (Math.hypot(n.x, n.z) < 0.05) return h;
    const fall = Math.atan2(n.x, n.z);
    let d = fall - h; d = Math.atan2(Math.sin(d), Math.cos(d));
    return h + THREE.MathUtils.clamp(d, -0.9, 0.9);
  }

  // ------------------------------------------------------------ UI
  bindUI() {
    const panels = ['play', 'credits'];
    document.querySelectorAll<HTMLButtonElement>('.menu-nav button').forEach(b => b.onclick = () => {
      this.audio.init().then(() => this.audio.applyVolumes());
      this.audio.play('click', 0.5);
      const a = b.dataset.action!;
      if (a === 'options') { this.openOptions(); return; }
      document.querySelectorAll('.menu-nav button').forEach(x => x.classList.toggle('on', x === b));
      for (const p of panels) $(`panel-${p}`).classList.toggle('hidden', p !== a);
    });
    document.querySelectorAll<HTMLButtonElement>('.pause-box button').forEach(b => b.onclick = () => {
      this.audio.play('click', 0.5);
      const a = b.dataset.action;
      if (a === 'resume') this.setState('play');
      if (a === 'options') this.openOptions();
      if (a === 'map') this.setState('map');
      if (a === 'respawn') { this.begin(this.respawn.x, this.respawn.z, this.respawn.h, this.slalom.active); }
      if (a === 'quit') this.setState('menu');
    });
    document.querySelectorAll<HTMLButtonElement>('.opt-tabs button').forEach(b => b.onclick = () => {
      this.audio.play('click', 0.4);
      document.querySelectorAll('.opt-tabs button').forEach(x => x.classList.toggle('on', x === b));
      this.buildOptions(b.dataset.tab!);
    });
    $('opt-back').onclick = () => { this.audio.play('click', 0.5); this.closeOptions(); };
    addEventListener('pointerdown', () => this.audio.init().then(() => this.audio.applyVolumes()), { once: true });
    addEventListener('keydown', () => this.audio.init().then(() => this.audio.applyVolumes()), { once: true });
    onSettings(() => this.applySettings());
    this.applySettings();
    this.bindBigMap();
  }

  applySettings() {
    $('flight-keys').innerHTML = `${kbd('forward')}${kbd('brake')} avancer / reculer · ${kbd('left')}${kbd('right')} tourner · ${kbd('jump')} monter · ${kbd('tuck')} descendre<br>Glisser pour regarder · ${kbd('fast')} accélérer · ${kbd('camera')} caméra · ${kbd('drone')} reprendre le ski`;
    this.audio.applyVolumes();
    if (this.atmo) this.atmo.sun.castShadow = settings.shadows;
    if (!settings.adaptive || this.pixelScale > maxScale()) this.setScale(maxScale());
    $('ride-hint').innerHTML = `${kbd('fast')} accélérer · ${kbd('skip')} arriver en haut · glisser la souris : regarder autour`;
  }

  openOptions() {
    if (this.state !== 'options') this.optionsFrom = this.state;
    this.setState('options');
    const on = document.querySelector<HTMLButtonElement>('.opt-tabs button.on')!;
    this.buildOptions(on.dataset.tab!);
  }
  closeOptions() { this.input.capture = null; this.setState(this.optionsFrom); }

  /** Panneau d'options construit à partir des réglages, appliqué et enregistré en direct. */
  buildOptions(tab: string) {
    const body = $('opt-body'); body.innerHTML = '';
    const row = (label: string, ctl: HTMLElement, out?: HTMLElement) => {
      const r = document.createElement('div'); r.className = 'row';
      const l = document.createElement('span'); l.textContent = label; r.append(l);
      const c = document.createElement('div'); c.className = 'ctl'; c.append(ctl); if (out) c.append(out); r.append(c);
      body.append(r); return r;
    };
    type NumKey = { [K in keyof typeof settings]: typeof settings[K] extends number ? K : never }[keyof typeof settings];
    type BoolKey = { [K in keyof typeof settings]: typeof settings[K] extends boolean ? K : never }[keyof typeof settings];
    const slider = (label: string, key: NumKey, min: number, max: number, step: number, show: (v: number) => string) => {
      const i = document.createElement('input'); i.type = 'range'; i.min = String(min); i.max = String(max); i.step = String(step); i.value = String(settings[key]);
      const o = document.createElement('output'); o.textContent = show(settings[key]);
      i.oninput = () => { settings[key] = +i.value; o.textContent = show(+i.value); saveSettings(); };
      row(label, i, o);
    };
    const toggle = (label: string, key: BoolKey) => {
      const b = document.createElement('button'); b.className = 'switch'; b.setAttribute('role', 'switch');
      const sync = () => { b.setAttribute('aria-checked', String(settings[key])); b.textContent = settings[key] ? 'Oui' : 'Non'; };
      b.onclick = () => { settings[key] = !settings[key]; sync(); saveSettings(); this.audio.play('click', 0.3); };
      sync(); row(label, b);
    };
    const hint = (text: string) => { const p = document.createElement('p'); p.className = 'hint'; p.textContent = text; body.append(p); };
    const pct = (v: number) => `${Math.round(v * 100)} %`;
    if (tab === 'gfx') {
      const q = document.createElement('select');
      q.innerHTML = '<option value="0">Légère</option><option value="1">Équilibrée</option><option value="2">Élevée</option>';
      q.value = String(settings.quality);
      const reload = document.createElement('button'); reload.className = 'link'; reload.textContent = 'Recharger'; reload.hidden = true;
      q.onchange = () => { settings.quality = +q.value; saveSettings(); reload.hidden = settings.quality === Q; };
      reload.onclick = () => location.reload();
      row('Qualité (forêt, anticrénelage)', q, reload);
      slider('Résolution de rendu', 'renderScale', 0.5, 1, 0.05, pct);
      toggle('Résolution adaptative', 'adaptive');
      toggle('Ombres', 'shadows');
      toggle('Bordures de piste lumineuses', 'pisteHelpers');
      slider('Champ de vision', 'fov', 50, 90, 1, v => `${v}°`);
      slider('Effets de vitesse', 'speedFx', 0, 1.5, 0.05, pct);
      hint('La qualité s\'applique au rechargement. La résolution adaptative baisse la définition sous 48 images/s.');
    } else if (tab === 'cam') {
      slider('Distance de la caméra', 'camDistance', 0.5, 3, 0.05, v => `× ${v.toFixed(2).replace('.', ',')}`);
      slider('Sensibilité de la souris', 'mouseSens', 0.2, 3, 0.05, pct);
      toggle('Inverser l\'axe vertical', 'invertY');
      toggle('Recentrage automatique', 'camAutoCenter');
      hint(`Glisser avec la souris (ou stick droit) pour tourner autour du skieur, molette pour la distance, ${keyLabel(settings.bindings.camReset[0])} pour recentrer, ${keyLabel(settings.bindings.camera[0])} pour changer de vue.`);
    } else if (tab === 'keys') {
      slider('Réactivité de la direction', 'steerSens', 0.5, 2, 0.05, pct);
      const t = document.createElement('table'); t.className = 'keys';
      for (const a of ACTIONS) {
        const tr = document.createElement('tr');
        const td = document.createElement('td'); td.textContent = a.label; tr.append(td);
        for (let slot = 0; slot < 2; slot++) {
          const c = document.createElement('td'); const b = document.createElement('button'); b.className = 'bind';
          b.textContent = keyLabel(settings.bindings[a.id][slot] ?? '');
          b.onclick = () => {
            document.querySelectorAll('.bind.wait').forEach(x => x.classList.remove('wait'));
            b.classList.add('wait'); b.textContent = 'Touche ?';
            this.input.capture = code => {
              b.classList.remove('wait');
              if (code !== 'Escape') {
                const v = code === 'Backspace' || code === 'Delete' ? '' : code;
                // une touche ne sert qu'à une action
                if (v) for (const o of ACTIONS) settings.bindings[o.id] = settings.bindings[o.id].map(x => x === v ? '' : x);
                const arr = [...settings.bindings[a.id]]; arr[slot] = v; settings.bindings[a.id] = arr;
                saveSettings();
              }
              this.buildOptions('keys');
            };
          };
          c.append(b); tr.append(c);
        }
        t.append(tr);
      }
      body.append(t);
      const reset = document.createElement('button'); reset.className = 'link'; reset.textContent = 'Rétablir les touches par défaut';
      reset.onclick = () => { resetBindings(); this.buildOptions('keys'); };
      body.append(reset);
      hint('Cliquer une touche puis appuyer sur la nouvelle ; Retour efface, Échap annule. Manette : stick gauche, gâchette droite (schuss), gauche (frein), A sauter, B remontée, X bâtons, stick droit caméra.');
    } else {
      slider('Volume général', 'master', 0, 1, 0.05, pct);
      slider('Effets (glisse, vent, remontées)', 'sfx', 0, 1.5, 0.05, pct);
      slider('Ambiance (station, montagne)', 'ambience', 0, 1.5, 0.05, pct);
      slider('Musique du menu', 'music', 0, 1, 0.05, pct);
    }
  }

  setState(s: State) {
    if (s === 'menu' && this.mode === 'drone') this.stopDrone();
    this.state = s;
    $('menu').classList.toggle('hidden', s !== 'menu');
    $('hud').classList.toggle('hidden', s !== 'play');
    $('pause').classList.toggle('hidden', s !== 'pause');
    $('bigmap').classList.toggle('hidden', s !== 'map');
    $('options').classList.toggle('hidden', s !== 'options');
    // Échap : on coupe les sons du jeu (la musique du menu reste)
    this.audio.setPaused(s === 'pause' || s === 'map' || (s === 'options' && this.optionsFrom !== 'menu'));
    if (s === 'map') this.drawBigMap(true);
  }

  toast(title: string, sub = '') {
    const t = $('toast'); t.innerHTML = ''; t.append(title);
    if (sub) { const s = document.createElement('small'); s.textContent = sub; t.append(s); }
    t.classList.add('show'); this.toastTimer = 2.6;
  }

  // ------------------------------------------------------------ grande carte
  mapView = { x: 0, z: -1500, zoom: 1 };
  bindBigMap() {
    const cv = $('mapcanvas') as HTMLCanvasElement, view = cv.parentElement!;
    let drag: { x: number; y: number; vx: number; vz: number; moved: boolean } | null = null;
    view.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, vx: this.mapView.x, vz: this.mapView.z, moved: false }; });
    addEventListener('pointerup', e => {
      if (drag && !drag.moved && this.state === 'map') {
        const r = view.getBoundingClientRect();
        const w = this.screenToWorld(e.clientX - r.left, e.clientY - r.top, r.width, r.height);
        // remontée la plus proche du clic
        let best: LiftRuntime | null = null, bd = 120 / this.mapView.zoom;
        for (const l of this.lifts.lifts) {
          const pts = l.data.pts;
          for (let i = 0; i < pts.length - 1; i++) {
            const ax = pts[i][0], az = pts[i][2], bx = pts[i + 1][0], bz = pts[i + 1][2];
            const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((w.x - ax) * dx + (w.z - az) * dz) / (dx * dx + dz * dz || 1)));
            const d = Math.hypot(w.x - ax - dx * t, w.z - az - dz * t);
            if (d < bd) { bd = d; best = l; }
          }
        }
        if (best) {
          const l = best;
          this.begin(l.board.x - l.exitDir.x * 10, l.board.z - l.exitDir.z * 10, Math.atan2(l.exitDir.x, l.exitDir.z));
          this.skier.heading = Math.atan2(l.exitDir.x, l.exitDir.z);
          this.toast(l.data.name, `${l.label} · ${fmt(l.data.length)} m`);
        }
      }
      drag = null;
    });
    addEventListener('pointermove', e => {
      if (!drag || this.state !== 'map') return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      const r = view.getBoundingClientRect();
      const mpp = this.mapScale(r.width, r.height);
      this.mapView.x = drag.vx - dx * mpp; this.mapView.z = drag.vz - dy * mpp;
      this.drawBigMap();
    });
    view.addEventListener('wheel', e => {
      e.preventDefault();
      this.mapView.zoom = THREE.MathUtils.clamp(this.mapView.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), 0.6, 6);
      this.drawBigMap();
    }, { passive: false });
  }
  mapScale(w: number, h: number) { return 7000 / Math.min(w, h) / this.mapView.zoom; }
  screenToWorld(sx: number, sy: number, w: number, h: number) {
    const m = this.mapScale(w, h); return { x: this.mapView.x + (sx - w / 2) * m, z: this.mapView.z + (sy - h / 2) * m };
  }
  drawBigMap(center = false) {
    const cv = $('mapcanvas') as HTMLCanvasElement, view = cv.parentElement!;
    const W = view.clientWidth, H = view.clientHeight, dpr = Math.min(2, devicePixelRatio);
    if (cv.width !== W * dpr) { cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'; }
    const focus = this.mode === 'drone' ? this.drone.pos : this.skier.pos;
    if (center) { this.mapView.x = focus.x; this.mapView.z = focus.z; }
    const g = cv.getContext('2d')!; g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = '#0c1520'; g.fillRect(0, 0, W, H);
    const mpp = this.mapScale(W, H), half = this.L.near.half;
    const toS = (x: number, z: number) => [(x - this.mapView.x) / mpp + W / 2, (z - this.mapView.z) / mpp + H / 2];
    const [x0, y0] = toS(-half, -half), [x1, y1] = toS(half, half);
    g.imageSmoothingQuality = 'high';
    g.drawImage(this.map.base, x0, y0, x1 - x0, y1 - y0);
    // noms des remontées et sommets
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const l of this.lifts.lifts) {
      const pts = l.data.pts, m = pts[Math.floor(pts.length / 2)];
      const [sx, sy] = toS(m[0], m[2]);
      g.font = '700 13px "Barlow Condensed"';
      const w = g.measureText(l.data.name).width + 10;
      g.fillStyle = 'rgba(12,21,32,0.85)'; g.fillRect(sx - w / 2, sy - 9, w, 18);
      g.fillStyle = '#fff'; g.fillText(l.data.name, sx, sy + 1);
    }
    g.font = '600 13px "Barlow Condensed"';
    for (const p of this.L.world.peaks) {
      if (Math.abs(p.x) > half || Math.abs(p.z) > half) continue;
      const [sx, sy] = toS(p.x, p.z);
      g.fillStyle = '#0c1520'; g.fillText(`▲ ${p.name}${p.ele ? ' ' + fmt(p.ele) : ''}`, sx, sy);
    }
    // joueur
    const [px, py] = toS(this.skier.pos.x, this.skier.pos.z);
    if (this.mode === 'drone') {
      const [dx, dy] = toS(focus.x, focus.z);
      g.save();
      g.strokeStyle = '#0c5068'; g.lineWidth = 2; g.setLineDash([6, 4]);
      g.beginPath(); g.moveTo(px, py); g.lineTo(dx, dy); g.stroke();
      g.setLineDash([]); g.fillStyle = '#42edff';
      g.beginPath(); g.arc(dx, dy, 7, 0, Math.PI * 2); g.fill(); g.stroke();
      g.fillStyle = '#0c1520'; g.fillText('DRONE', dx, dy - 18);
      g.restore();
    }
    g.save(); g.translate(px, py); g.rotate(-this.skier.heading + Math.PI);
    g.fillStyle = '#ff5a1f'; g.strokeStyle = '#fff'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, -12); g.lineTo(8, 9); g.lineTo(0, 5); g.lineTo(-8, 9); g.closePath(); g.fill(); g.stroke();
    g.restore();
  }

  // ------------------------------------------------------------ boucle
  frame() {
    this.clock.update(); const raw = this.clock.getDelta(); const dt = Math.min(0.05, raw);
    this.t += dt;
    this.fpsAcc += raw; this.fpsN++;
    if (this.fpsAcc > 2) { this.fps = this.fpsN / this.fpsAcc; this.fpsAcc = 0; this.fpsN = 0; this.adaptResolution(); }
    this.input.update(dt);
    const inp = this.input;

    if (inp.hitCode('Escape')) {
      if (this.state === 'play') this.setState('pause');
      else if (this.state === 'pause' || this.state === 'map') this.setState('play');
      else if (this.state === 'options') this.closeOptions();
    }
    if (inp.hit('map') && (this.state === 'play' || this.state === 'map')) this.setState(this.state === 'map' ? 'play' : 'map');

    if (this.state === 'play' || this.state === 'menu') this.lifts.advance(dt);
    if (this.state === 'play') this.updatePlay(dt);
    else if (this.state === 'menu') this.updateMenuCam(dt);

    this.lifts.update(this.camera.position, this.ride?.phase === 'ride'
      ? { lift: this.ride.lift, idx: this.ride.idx, pos: this.skier.pos } : null);
    this.terrain.update(this.camera);
    const focus = this.state === 'menu' ? this.camLook : this.mode === 'drone' ? this.drone.pos : this.skier.pos;
    this.crowd.update(this.state === 'play' || this.state === 'menu' ? dt : 0, focus);
    if (this.state === 'play') {
      this.passCooldown -= dt;
      if (this.mode === 'ski' && this.crowd.nearest < 4 && this.passCooldown <= 0) {
        this.audio.play('whoosh', 0.27);
        this.passCooldown = 2;
      }
    }
    this.forest.update(this.camera.position, focus);
    this.atmo.follow(focus);
    this.updateAudio(dt);
    this.renderer.render(this.scene, this.camera);
    inp.endFrame();
  }
  clock = new THREE.Timer();

  /** Résolution adaptative : vise 55-60 images/s. */
  pixelScale = maxScale();
  setScale(s: number) { if (Math.abs(s - this.pixelScale) > 0.01) { this.pixelScale = s; this.renderer.setPixelRatio(s); this.renderer.setSize(innerWidth, innerHeight); } }
  adaptResolution() {
    if (!settings.adaptive || document.hidden || this.state === 'loading' || location.search.includes('fixed')) return;
    const max = maxScale();
    let s = this.pixelScale;
    if (this.fps < 48) s = Math.max(0.5 * max, s - 0.1);
    else if (this.fps > 58 && s < max) s = Math.min(max, s + 0.05);
    this.setScale(s);
  }

  updateMenuCam(dt: number) {
    // survol lent du domaine
    this.menuAngle += dt * 0.025;
    const c = this.L.world.places.find(p => p.name === 'Orcières-Merlette') ?? { x: 0, z: 0 };
    const tx = c.x + 300, tz = c.z - 900;
    const r = 2300;
    this.camLook.set(tx, this.L.near.smooth(tx, tz) + 150, tz);
    const cx = tx + Math.sin(this.menuAngle + 2.2) * r, cz = tz + Math.cos(this.menuAngle + 2.2) * r;
    this.camera.position.set(cx, Math.max(this.L.near.smooth(cx, cz), this.L.far.smooth(cx, cz)) + 380, cz);
    this.camera.lookAt(this.camLook);
    this.camera.fov = 50; this.camera.updateProjectionMatrix();
    this.avatar.root.visible = false;
  }

  stopDrone() {
    this.mode = 'ski';
    this.drone.model.visible = false;
    $('hud').classList.remove('flying');
    this.snapCamera();
  }

  fly(dt: number) {
    const drone = this.drone, sk = this.skier;
    this.avatar.pose({ mode: 'ski', pilot: true, crouch: 0.12, lean: 0, tuck: 0, pole: 0, t: this.t });
    this.avatar.body.visible = true;
    drone.update(dt, this.input, this.avatar.launchHand(this.v1), this.camera, this.L.near, this.buildings);
    const pos = drone.pos;
    const height = pos.y - this.L.near.height(pos.x, pos.z);
    $('flight-keys').classList.toggle('hidden', drone.launching);
    $('flight-mode').textContent = drone.launching ? 'DÉCOLLAGE' : drone.chase ? 'DRONE · POURSUITE' : 'DRONE · VUE EMBARQUÉE';
    $('flight-data').textContent = `${fmt(drone.velocity.length() * 3.6)} km/h · Sol +${fmt(height)} m · Alt. ${fmt(pos.y)} m · Skieur à ${fmt(pos.distanceTo(sk.pos))} m`;
    this.map.drawMini(this.miniCtx, pos.x, pos.z, drone.yaw, 900);
    this.pistes.update(pos, false);
    this.fx.update(dt, sk, false);
    this.fx.updateAir(dt, this.camera.position, this.v2.set(0, 0, 0), 0);
  }

  private freestyle(dt: number, wasFlying: boolean) {
    const sk = this.skier;
    if (sk.airborne) {
      if (!this.trick) {
        if (this.input.hit('flip')) this.trick = 'flip';
        else if (this.input.hit('spin')) this.trick = 'spin';
      }
      if (this.trick) {
        this.rotation += dt / (this.trick === 'spin' ? 0.72 : 0.87);
        if (this.rotation >= 1) {
          this.combo.push(this.trick === 'spin' ? '360°' : 'Salto arrière');
          this.rotation = 0;
          this.trick = null;
        }
      }
    } else if (wasFlying) {
      this.jumpReadout = 3;
      if (this.trick && this.rotation > 0.12 && this.rotation < 0.88) sk.crash();
      if (sk.fallen > 0 && (this.trick || this.combo.length)) this.toast('Réception ratée', 'Termine ta rotation avant de toucher la neige');
      else if (this.combo.length) {
        const score = this.combo.reduce((total, move) => total + (move === '360°' ? 360 : 500), 0) * this.combo.length;
        this.points += score;
        this.toast(this.combo.join(' + '), `+${score} pts · Total ${this.points} pts`);
      }
      this.rotation = 0;
      this.trick = null;
      this.combo = [];
    }
    const hud = $('freestyle');
    const show = sk.airborne || this.park.contains(sk.pos.x, sk.pos.z);
    hud.classList.toggle('hidden', !show);
    if (show) {
      const move = this.trick === 'spin' ? '360°' : 'Salto arrière';
      hud.textContent = this.trick ? `${move} · ${Math.round(this.rotation * 100)} %` :
        `${keyLabel(settings.bindings.spin[0])} : 360° · ${keyLabel(settings.bindings.flip[0])} : salto arrière · ${this.points} pts`;
    }
  }

  updatePlay(dt: number) {
    const inp = this.input, sk = this.skier;
    if (inp.hit('drone')) {
      if (this.mode === 'drone') this.stopDrone();
      else if (this.mode !== 'ski' || sk.airborne || sk.fallen > 0) this.toast('Drone indisponible', 'Reviens sur tes skis au sol');
      else {
        this.mode = 'drone';
        sk.vel.set(0, 0, 0);
        sk.speed = sk.edge = sk.jumpCharge = sk.skid = sk.carveLoad = 0;
        sk.polePhase = -1;
        this.avatar.root.position.copy(sk.pos);
        this.avatar.root.quaternion.setFromAxisAngle(UP, sk.heading);
        this.drone.launch(sk.heading);
        $('hud').classList.add('flying');
        $('toast').classList.remove('show');
      }
    }
    if (this.mode === 'drone') { this.fly(dt); return; }
    if (inp.hit('camera')) { this.camMode = (this.camMode + 1) % 3; $('cam-label').textContent = ['Caméra poursuite', 'Vue casque', 'Caméra large'][this.camMode]; setTimeout(() => $('cam-label').textContent = '', 1500); }
    if (inp.hit('respawn') && this.mode === 'ski') this.begin(this.respawn.x, this.respawn.z, this.respawn.h, this.slalom.active);

    if (this.mode === 'ski') {
      const wasFallen = sk.fallen > 0;
      const wasFlying = sk.airborne;
      sk.update(dt, inp);
      this.freestyle(dt, wasFlying);
      const result = this.slalom.update(dt, sk.pos);
      if (result) this.audio.play(result === 'miss' ? 'click' : 'gate', 0.55);
      if (result === 'finish') this.buildStarts();
      if (sk.crashed > 1.45) { this.audio.play('crash', 0.9); }
      if (sk.landed > 0 && !this.wasLanded) this.audio.play('land', Math.min(1, 0.3 + sk.impact * 0.8));
      this.wasLanded = sk.landed > 0;
      if (wasFallen && sk.fallen <= 0) sk.heading = this.downhillHeading(sk.pos.x, sk.pos.z, sk.heading + Math.PI / 2);
      // remontée à proximité ?
      const lift = sk.speed < 7 && sk.fallen <= 0 ? this.lifts.nearestBoarding(sk.pos) : null;
      const pr = $('prompt');
      if (lift) {
        pr.classList.remove('hidden');
        pr.innerHTML = `${kbd('lift')}<b></b><small></small>`;
        pr.querySelector('b')!.textContent = `${lift.label} ${lift.data.name}`;
        pr.querySelector('small')!.textContent = `${fmt(lift.data.length)} m · +${fmt(lift.data.rise)} m · ${Math.ceil(lift.up.length / lift.data.speed / 60)} min`;
        if (inp.hit('lift')) this.board(lift);
      } else pr.classList.add('hidden');
    } else if (this.ride) {
      this.updateRide(dt);
    }

    // avatar
    const fallen = sk.fallen > 0;
    if (this.mode === 'ski') {
      this.avatar.root.position.copy(sk.pos);
      if (!sk.airborne) this.avatar.root.position.y -= sk.powder * (0.105 - 0.07 * Math.min(1, sk.speed / 14));
      // en vol, les skis se calent progressivement sur la pente de réception
      let n = sk.normal;
      if (sk.airborne) {
        const hAbove = sk.pos.y - this.L.near.height(sk.pos.x + sk.vel.x * 0.25, sk.pos.z + sk.vel.z * 0.25);
        const gn = this.L.near.normal(sk.pos.x + sk.vel.x * 0.25, sk.pos.z + sk.vel.z * 0.25, this.v1);
        n = gn.lerp(UP, THREE.MathUtils.clamp(hAbove / 3, 0, 1) * 0.7).normalize();
      }
      const f = sk.forward(this.v2);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(f.x, f.z));
      this.avatar.root.quaternion.copy(q.multiply(yaw));
      if (this.trick) {
        const angle = THREE.MathUtils.smoothstep(this.rotation, 0, 1) * Math.PI * 2;
        this.avatar.root.translateY(0.82);
        if (this.trick === 'spin') this.avatar.root.rotateY(angle);
        else this.avatar.root.rotateX(-angle);
        this.avatar.root.translateY(-0.82);
      }
      // inclinaison vers l'intérieur : physique en carving, visible aussi à basse vitesse
      const lean = sk.airborne ? 0 : sk.edge * (0.35 + 0.65 * Math.min(1, sk.speed / 10));
      this.lean += (lean - this.lean) * Math.min(1, dt * 10);
      this.air += ((sk.airborne && sk.airTime > 0.12 ? 1 : 0) - this.air) * Math.min(1, dt * 8);
      const gather = Math.sin(Math.PI * this.rotation) ** 2;
      this.avatar.pose({
        crouch: sk.crouch, lean: this.lean, tuck: sk.tuckAmt * (1 - this.air), pole: 0,
        polePhase: sk.polePhase, stride: sk.stride, air: this.air, mode: fallen ? 'fallen' : 'ski', t: this.t,
        spin: this.trick === 'spin' ? gather : 0, flip: this.trick === 'flip' ? gather : 0,
      });
    }
    this.avatar.root.visible = this.camMode !== 1 || this.mode === 'ski';
    this.avatar.body.visible = this.camMode !== 1;
    this.fx.update(dt, sk, this.mode === 'ski');
    this.updateCamera(dt);
    this.fx.updateAir(dt, this.camera.position, this.mode === 'ski' ? sk.vel : this.v1.set(0, 0, 0), settings.speedFx);
    const sv = this.mode === 'ski' ? THREE.MathUtils.smoothstep(sk.speed * 3.6, 35, 95) * settings.speedFx : 0;
    $('speedfx').style.opacity = sv.toFixed(3);
    this.updateHUD(dt);
  }

  /** On se présente au portillon : on attend le prochain siège ou la prochaine perche. */
  board(lift: LiftRuntime) {
    $('freestyle').classList.add('hidden');
    this.slalom.reset(false);
    this.mode = 'lift';
    const sk = this.skier;
    const carpet = lift.kind === 'carpet';
    const next = carpet ? { idx: -1, t: 0 } : this.lifts.nextCarrier(lift, lift.kind === 'drag' ? 2.2 : 3.2);
    const spot = lift.up.at(lift.sBoard, new THREE.Vector3(), this.dir);
    spot.y = this.L.near.height(spot.x, spot.z);
    this.ride = { lift, phase: carpet ? 'ride' : 'approach', idx: next.idx, t: 0, from: sk.pos.clone(), spot, sR: lift.sBoard, vR: 0, off: 0, sit: 0, fromH: sk.heading };
    sk.vel.set(0, 0, 0);
    $('prompt').classList.add('hidden');
    $('ride').classList.remove('hidden');
    $('ride-name').textContent = `${lift.label} ${lift.data.name}`;
    if (carpet) this.toast(lift.data.name, `${lift.label} · ${fmt(lift.data.length)} m`);
  }

  /** Fin de trajet ou chute : on repart à ski. */
  leaveLift(pos: THREE.Vector3, dir: THREE.Vector3, speed: number, summit: boolean) {
    const l = this.ride!.lift;
    this.mode = 'ski'; this.ride = null; l.mult = 1;
    $('ride').classList.add('hidden');
    const sk = this.skier;
    sk.place(pos.x, pos.z, Math.atan2(dir.x, dir.z));
    sk.vel.copy(dir).setY(0).normalize().multiplyScalar(speed);
    if (summit) {
      this.respawn = { x: pos.x, z: pos.z, h: this.downhillHeading(pos.x, pos.z, sk.heading) };
      this.toast(`${fmt(Math.round(pos.y))} m`, `Sommet ${l.data.name}`);
    }
  }

  updateRide(dt: number) {
    const r = this.ride!, l = r.lift, inp = this.input, hf = this.L.near, sk = this.skier;
    const chair = l.kind === 'chair' || l.kind === 'gondola';
    const yawUp = (d: THREE.Vector3) => Math.atan2(d.x, d.z);
    l.mult = r.phase === 'ride' && inp.fast ? 8 : 1;
    r.t += dt;
    const loop = this.lifts.loopLen(l);

    if (r.phase === 'approach') {
      // annuler
      if (inp.hit('lift') || inp.brake) { this.mode = 'ski'; this.ride = null; $('ride').classList.add('hidden'); return; }
      const sC = this.lifts.carrierS(l, r.idx);
      const sm = ((sC % loop) + loop) % loop;
      const tArr = (((l.sBoard - sm) % loop) + loop) % loop / (l.data.speed * l.mult);
      // on glisse jusqu'à la ligne d'embarquement, skis dans l'axe
      const k = THREE.MathUtils.smoothstep(r.t, 0, 1.6);
      const p = this.v1.lerpVectors(r.from, r.spot, k); p.y = hf.height(p.x, p.z);
      l.up.at(l.sBoard, this.v2, this.dir);
      let dh = yawUp(this.dir) - r.fromH; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      sk.pos.copy(p); sk.heading = r.fromH + dh * k;
      this.poseOnGround(p, sk.heading, { crouch: 0.1 + (tArr < 1 ? 0.25 : 0), polePhase: k < 1 ? (r.t * 1.2) % 1 : -1 });
      $('ride-eta').textContent = `${chair ? 'Siège' : 'Perche'} dans ${Math.max(1, Math.ceil(tArr))} s`;
      $('ride-fill').style.width = '0%';
      // le siège arrive : on s'assoit / on attrape la perche
      if (tArr > loop / l.data.speed - 0.6 || tArr < 0.03) {
        r.phase = 'ride'; r.t = 0; r.sR = l.sBoard; r.vR = 0;
        this.audio.play('gate', 0.7);
        this.toast(l.data.name, `${l.label} · ${fmt(l.data.length)} m · +${fmt(l.data.rise)} m`);
      }
      return;
    }

    if (inp.hit('skip')) {
      if (l.kind === 'carpet') r.sR = l.up.length - 3;
      else { this.lifts.setCarrier(l, r.idx, l.up.length - (chair ? 9 : 4)); r.sR = l.up.length - 4.4; }
    }

    if (chair) {
      const s = this.lifts.carrierS(l, r.idx);
      const sm = ((s % loop) + loop) % loop;
      const p = l.up.at(sm, this.v1, this.dir);
      const remaining = l.up.length - sm;
      r.sit = THREE.MathUtils.smoothstep(r.t, 0, 0.55) * THREE.MathUtils.smoothstep(remaining, 7, 11);
      const yaw = yawUp(this.dir);
      this.avatar.root.position.copy(p);
      if (l.data.occupancy % 2 === 0) this.avatar.root.position.addScaledVector(l.right, 0.275 * r.sit);
      this.avatar.root.position.y = THREE.MathUtils.lerp(hf.height(p.x, p.z), p.y - 2.81, r.sit);
      this.avatar.root.quaternion.setFromAxisAngle(UP, yaw);
      this.avatar.pose({ crouch: 0, lean: 0, tuck: 0, pole: 0, sit: r.sit, mode: 'chair', t: this.t });
      // clac des pylônes
      const pyl = l.data.pts;
      const travelled = (p.x - sk.pos.x) * l.exitDir.x + (p.z - sk.pos.z) * l.exitDir.z;
      for (let i = 1; i < pyl.length - 1; i++) {
        const dx = pyl[i][0] - p.x, dz = pyl[i][2] - p.z;
        const along = dx * l.exitDir.x + dz * l.exitDir.z;
        if (l.mult === 1 && Math.hypot(dx, dz) < 6 && along <= 0 && along + travelled > 0) this.audio.play('pylon', 0.6);
      }
      sk.pos.copy(this.avatar.root.position); sk.heading = yaw;
      this.rideHUD(sm, l);
      // débarquement : on se lève avant la poulie et on s'écarte de la ligne
      if (sm >= l.up.length - 7) {
        const g = this.v2.set(p.x, hf.height(p.x, p.z), p.z);
        const out = this.dir.clone().setY(0).normalize().multiplyScalar(0.55).addScaledVector(l.right, 0.85).normalize();
        this.audio.play('gate', 0.5);
        this.leaveLift(g, out, 3.2, true);
      }
      return;
    }

    // téléski et tapis : la perche tire avec un peu d'élasticité, on reste sur la trace
    if (l.kind === 'carpet') { r.sR += l.data.speed * l.mult * dt; }
    else {
      const sC = this.lifts.carrierS(l, r.idx);
      const smC = ((sC % loop) + loop) % loop;
      if (l.mult > 1) { r.sR = smC - 0.55; r.vR = l.data.speed; }
      else {
        const a = 16 * (smC - 0.55 - r.sR) - 6 * (r.vR - l.data.speed);
        r.vR = Math.max(0, r.vR + a * dt); r.sR = Math.min(smC, r.sR + r.vR * dt);
      }
      // on peut se décaler un peu ; trop loin de la trace, on lâche la perche
      r.off += (inp.steer * 1.5 - r.off * 0.8) * dt;
      if (Math.abs(r.off) > 1.6) {
        const p = l.up.at(r.sR, this.v1, this.dir).addScaledVector(l.right, r.off);
        p.y = hf.height(p.x, p.z);
        this.toast('Perche lâchée', 'Appuyez sur ' + keyLabel(settings.bindings.lift[0]) + ' en bas pour reprendre la remontée');
        this.leaveLift(p, this.dir.clone(), l.data.speed * 0.6, false);
        return;
      }
    }
    const p = l.up.at(r.sR, this.v1, this.dir).addScaledVector(l.right, r.off);
    p.y = hf.height(p.x, p.z);
    const yaw = yawUp(this.dir);
    this.avatar.root.position.copy(p);
    const n = hf.normal(p.x, p.z, this.v2);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, n);
    this.avatar.root.quaternion.copy(q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw)));
    const sway = Math.sin(r.sR * 0.65) * 0.04 - r.off * 0.15;
    this.avatar.pose({ crouch: 0.12 + Math.max(0, 0.3 - r.t) , lean: sway, tuck: 0, pole: 0, mode: l.kind === 'carpet' ? 'ski' : 'drag', t: this.t });
    sk.pos.copy(p); sk.heading = yaw;
    this.rideHUD(r.sR, l);
    if (r.sR >= l.up.length - 3) {
      // arrivée : on lâche la perche et on glisse en s'écartant
      const out = this.dir.clone().setY(0).normalize().applyAxisAngle(UP, -0.45);
      this.leaveLift(p, out, Math.max(2.5, l.data.speed), true);
    }
  }

  rideHUD(s: number, l: LiftRuntime) {
    const remain = Math.max(0, (l.up.length - s) / (l.data.speed * l.mult));
    $('ride-fill').style.width = `${Math.min(100, s / l.up.length * 100).toFixed(1)}%`;
    $('ride-eta').textContent = remain > 60 ? `${Math.floor(remain / 60)} min ${String(Math.floor(remain % 60)).padStart(2, '0')}` : `${Math.ceil(remain)} s`;
  }

  /** Avatar debout au sol (attente au portillon). */
  poseOnGround(p: THREE.Vector3, heading: number, o: { crouch: number; polePhase: number }) {
    this.avatar.root.position.copy(p);
    const n = this.L.near.normal(p.x, p.z, this.v2);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, n);
    this.avatar.root.quaternion.copy(q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, heading)));
    this.avatar.pose({ crouch: o.crouch, lean: 0, tuck: 0, pole: 0, polePhase: o.polePhase, mode: 'ski', t: this.t });
  }

  snapCamera() {
    const sk = this.skier, f = sk.forward(this.v1);
    this.camPos.set(sk.pos.x - f.x * 5, sk.pos.y + 2.2, sk.pos.z - f.z * 5);
    this.camOff.set(-f.x * 5, 2.2, -f.z * 5);
    this.camLook.copy(sk.pos);
  }

  updateCamera(dt: number) {
    const sk = this.skier, cam = this.camera, hf = this.L.near, inp = this.input;
    const speed = this.mode === 'ski' ? sk.speed : 0;
    const fx = settings.speedFx;
    // orbite libre autour du skieur (souris, stick droit), recentrage progressif quand on lâche
    this.camYaw += inp.orbitX;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + inp.orbitY, -0.45, 1.1);
    if (inp.zoom) { settings.camDistance = THREE.MathUtils.clamp(settings.camDistance * (inp.zoom > 0 ? 1.1 : 1 / 1.1), 0.5, 3); saveSettings(); }
    if (inp.orbitX || inp.orbitY) this.orbitIdle = 0; else this.orbitIdle += dt;
    if (inp.hit('camReset')) { this.camYaw = 0; this.camPitch = 0; }
    if (settings.camAutoCenter && !inp.orbiting && this.orbitIdle > 1.5 && (speed > 3 || this.mode === 'lift')) {
      const k = 1 - Math.exp(-dt * 1.4);
      this.camYaw = Math.atan2(Math.sin(this.camYaw), Math.cos(this.camYaw)) * (1 - k);
      this.camPitch *= 1 - k;
    }
    let dir: THREE.Vector3;
    if (this.mode === 'ski' && speed > 3 && !sk.airborne) dir = this.dir.copy(sk.vel).setY(0).normalize();
    else dir = sk.forward(this.dir);
    // mélange vitesse / cap pour anticiper les virages
    const f = sk.forward(this.v2);
    dir.lerp(f, 0.35).normalize();
    dir.applyAxisAngle(UP, this.camYaw);
    const p = this.trick ? sk.pos : this.avatar.root.position;
    // à haute vitesse la caméra se rapproche et descend : le sol défile plus près
    const sv = Math.min(1, speed / 30) * Math.min(1, fx);
    let back = 4.6 - sv * 0.9, up = 1.75 - sv * 0.4, look = 1.2;
    if (this.mode === 'lift') {
      const drag = this.ride && (this.ride.lift.kind === 'drag' || this.ride.lift.kind === 'carpet');
      back = drag ? 4.6 : 5; up = drag ? 1.8 : 2.4; look = 1.1;
      if (this.camMode !== 1 && this.ride?.phase === 'ride') dir.applyAxisAngle(UP, drag ? 0.32 : 0.72);
      // en attente au portillon : vue de trois quarts arrière pour voir arriver le siège
      if (this.ride?.phase === 'approach') { dir.applyAxisAngle(UP, 2.3); back = 6; up = 2.0; look = 1.0; }
    }
    if (this.camMode === 0 && this.mode === 'ski') up += 1.05;
    if (this.camMode === 2) { back *= 2.4; up *= 2.6; }
    const dist = Math.hypot(back, up) * settings.camDistance;
    const pitch = THREE.MathUtils.clamp(Math.atan2(up, back) + this.camPitch, -0.2, 1.4);
    const want = this.v1.copy(p).addScaledVector(dir, -dist * Math.cos(pitch)).addScaledVector(UP, dist * Math.sin(pitch));
    if (this.camMode === 1) {
      this.avatar.eyePose(this.camPos, cam.quaternion);
      cam.rotateY(Math.PI + this.camYaw);
      cam.rotateX(-this.camPitch);
      this.camLook.copy(p).addScaledVector(UP, look).addScaledVector(dir, 3);
    } else {
      // ne pas traverser les bâtiments : rapprocher la caméra du joueur
      if (this.mode === 'ski') {
        const head = this.v2.copy(p).addScaledVector(UP, 1.4);
        const probe = new THREE.Vector3();
        for (let t = 0.1; t <= 1.0001; t += 0.06) {
          probe.lerpVectors(head, want, t);
          if (this.buildings.collide(probe.clone(), 0.6)) { want.lerpVectors(head, want, Math.max(0.05, t - 0.12)); break; }
        }
      }
      const k = 1 - Math.exp(-dt * (this.orbitIdle < 0.3 ? 18 : this.mode === 'lift' ? 3 : 5.5));
      // on lisse le décalage par rapport au skieur (pas la position absolue) : aucun retard à haute vitesse
      this.camOff.lerp(want.sub(p), k);
      this.camPos.copy(p).add(this.camOff);
      const g = hf.height(this.camPos.x, this.camPos.z) + 0.6;
      if (this.camPos.y < g) this.camPos.y = g;
      this.camLook.lerp(this.v2.copy(p).addScaledVector(UP, look).addScaledVector(dir, this.mode === 'lift' ? 2 : 3), 1 - Math.exp(-dt * 10));
    }
    cam.position.copy(this.camPos);
    // vibrations : vitesse, dérapage, réception
    if (this.mode === 'ski' && this.camMode !== 1) {
      this.snowPhase += speed * dt * 2.4;
      const vibration = sk.airborne ? 0 : (sv * sv * (0.014 + sk.powder * 0.01) + sk.skid * 0.018) * fx;
      cam.position.y += vibration * (Math.sin(this.snowPhase) + 0.4 * Math.sin(this.snowPhase * 1.73)) - sk.landed * 0.12;
    }
    if (this.camMode !== 1) cam.lookAt(this.camLook);
    // la caméra accompagne l'inclinaison dans les virages
    const roll = this.mode === 'ski' && this.camMode !== 2 ? this.lean * 0.12 * Math.min(1, speed / 12) * fx : 0;
    this.camRoll += (roll - this.camRoll) * Math.min(1, dt * 4);
    if (this.camMode !== 1) cam.rotateZ(-this.camRoll);
    const helmet = this.camMode === 1 && this.mode === 'ski';
    const fov = settings.fov + (helmet ? 10 : 0) + (helmet ? 15 : 24) * Math.min(1, speed / 28) ** 1.2 * fx;
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
    cam.updateProjectionMatrix();
  }

  updateHUD(dt: number) {
    const sk = this.skier;
    this.jumpReadout = Math.max(0, this.jumpReadout - dt);
    const jump = $('jump-height');
    jump.classList.toggle('hidden', this.mode !== 'ski' || (!sk.airborne && !this.jumpReadout));
    if (sk.airborne) {
      const clearance = Math.max(0, sk.pos.y - this.L.near.height(sk.pos.x, sk.pos.z));
      jump.textContent = `Saut ${fmt(clearance, 2)} m · Max ${fmt(Math.max(sk.drop, clearance), 2)} m`;
    } else if (this.jumpReadout) jump.textContent = `Hauteur du saut : ${fmt(sk.drop, 2)} m`;
    const hudSpeed = this.ride ? (this.ride.phase === 'approach' ? 0 : this.ride.lift.data.speed) : sk.speed;
    $('spd').textContent = String(Math.round(hudSpeed * 3.6));
    $('spd').classList.toggle('fast', sk.speed * 3.6 > 70);
    $('alt').textContent = `${fmt(Math.round(sk.pos.y))} m`;
    $('vmax').textContent = `max ${Math.round(sk.maxSpeed * 3.6)} km/h`;
    // jauge d'énergie (bâtons) et de saut
    const en = $('energy');
    en.classList.toggle('show', this.mode === 'ski' && (sk.stamina < 0.995 || sk.poling > 0 || sk.jumpCharge > 0));
    ($('energy-fill') as HTMLElement).style.width = `${(sk.jumpCharge > 0 ? sk.jumpCharge : sk.stamina) * 100}%`;
    en.classList.toggle('low', sk.jumpCharge <= 0 && sk.stamina < 0.25);
    $('energy-label').textContent = sk.jumpCharge > 0 ? 'Saut' : 'Énergie';
    $('dist').textContent = `${fmt(sk.distance / 1000, 1)} km`;
    const pEl = $('piste');
    pEl.classList.toggle('hidden', this.mode === 'lift');
    if (this.mode === 'ski') {
      const inPark = this.park.contains(sk.pos.x, sk.pos.z);
      const n = inPark ? null : this.pistes.nearest(sk.pos.x, sk.pos.z);
      const name = inPark ? 'Snowpark' : n ? (n.piste.name ?? (n.piste.kind === 'connection' ? 'Liaison' : 'Piste')) : 'Hors-piste';
      (pEl.querySelector('i') as HTMLElement).style.background = inPark ? '#35caff' : n ? DIFF_COLOR[n.piste.difficulty] : 'rgba(255,255,255,0.35)';
      pEl.querySelector('b')!.textContent = name;
      pEl.querySelector('small')!.textContent = inPark ? 'Freestyle' : n ? (n.piste.kind === 'connection' ? 'Liaison' : `Piste ${DIFF_NAME[n.piste.difficulty].toLowerCase()}`) : 'Neige non damée';
      // bandeau quand on entre sur une autre piste (après une seconde dessus, pour éviter les clignotements)
      const key = n?.piste.name ?? '';
      if (key !== this.pisteCand) { this.pisteCand = key; this.pisteCandT = 0; }
      this.pisteCandT += dt;
      if (key && key !== this.lastPiste && this.pisteCandT > 0.8 && this.mode === 'ski') {
        this.lastPiste = key;
        const b = $('banner'); b.querySelector('b')!.textContent = key;
        b.querySelector('small')!.textContent = n!.piste.kind === 'connection' ? 'Liaison' : `Piste ${DIFF_NAME[n!.piste.difficulty].toLowerCase()}`;
        (b.querySelector('i') as HTMLElement).style.background = DIFF_COLOR[n!.piste.difficulty];
        b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
        this.bannerT = 3;
      }
      this.curPiste = n?.piste ?? null;
    }
    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) $('banner').classList.remove('show'); }
    const cp = this.mode === 'ski' ? this.curPiste : null;
    this.map.drawMini(this.miniCtx, sk.pos.x, sk.pos.z, sk.heading, 900, cp ? { pts: cp.pts, color: DIFF_COLOR[cp.difficulty] } : undefined);
    this.pistes.update(sk.pos, settings.pisteHelpers && this.mode === 'ski');
    if (this.toastTimer > 0) { this.toastTimer -= dt; if (this.toastTimer <= 0) $('toast').classList.remove('show'); }
  }

  updateAudio(dt: number) {
    void dt;
    const a = this.audio; if (!a.ctx) return;
    const playing = this.state === 'play' || this.state === 'pause' || this.state === 'map';
    const sk = this.skier;
    const skiing = playing && this.mode === 'ski' && !sk.airborne && sk.fallen <= 0;
    const v = playing ? this.mode === 'drone' ? this.drone.velocity.length() : sk.speed : 0;
    const vn = Math.min(1, v / 25);
    a.set('menu', this.state === 'menu' ? settings.music * 0.7 : 0, 1, 0.6);
    a.set('wind', playing ? (this.mode === 'lift' ? 0.18 : 0.03 + vn * vn * 0.9) : 0, 0.8 + vn * 0.5);
    a.set('glide', skiing ? Math.min(0.5, v / 12) * (1 - sk.powder) * 0.8 : 0, 0.8 + vn * 0.5);
    a.set('carve', skiing ? sk.carveLoad * Math.min(1, v / 10) * (1 - sk.powder) * 0.9 : 0, 0.9 + vn * 0.3);
    a.set('powder', skiing ? sk.powder * Math.min(1, v / 8) * 0.8 : 0, 0.9 + vn * 0.2);
    a.set('chairlift', playing && this.mode === 'lift' && this.ride?.lift.kind !== 'drag' ? 0.55 : 0, 1, 0.4);
    a.set('draglift', playing && this.mode === 'lift' && this.ride?.lift.kind === 'drag' ? 0.55 : 0, 1, 0.4);
    // ambiance : station près des bâtiments, haute montagne ailleurs
    const merlette = this.L.world.places.find(p => p.name === 'Orcières-Merlette');
    const listener = this.mode === 'drone' ? this.drone.pos : sk.pos;
    const dm = merlette ? Math.hypot(listener.x - merlette.x, listener.z - merlette.z) : 9999;
    const resort = playing ? Math.max(0, 1 - dm / 600) * 0.5 : 0;
    a.set('resort', resort, 1, 0.8);
    a.set('alpine', playing ? 0.35 * (1 - resort) : 0, 1, 0.8);
    if (skiing && sk.skid > 0.45 && Math.random() < sk.skid * 0.06) a.play('skid', 0.25 + sk.skid * 0.4, 0.9 + Math.random() * 0.2);
    if (playing && sk.airborne && sk.airTime > 0.2 && sk.airTime < 0.22) a.play('whoosh', 0.6);
    if (skiing && sk.poling && Math.random() < 0.03) a.play('pole', 0.5);
  }
}

const game = new Game();
game.load().catch(e => {
  console.error(e);
  $('load-label').textContent = `Erreur de chargement : ${e.message ?? e}`;
});
(window as unknown as { game: Game }).game = game;
