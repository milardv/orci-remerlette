import '@fontsource/barlow-condensed/600.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/barlow-condensed/800.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import './style.css';
import './patch';
import * as THREE from 'three';
import { Kickers } from './world/kickers';
import { Exits } from './world/exits';
import { loadWorld, type Loaded, type Piste } from './world/data';
import { Terrain, FarTerrain } from './world/terrain';
import { Atmosphere } from './world/sky';
import { Forest } from './world/trees';
import { Buildings } from './world/buildings';
import { LiftSystem, barHandle, type LiftRuntime } from './world/lifts';
import { village } from './world/village';
import { Chalet, prepareSite, toWorld, worldHeading, CHALET } from './world/chalet';
import { Rocks, natureModels } from './world/rocks';
import { PisteNetwork, DIFF_COLOR, DIFF_NAME } from './world/pistes';
import { Skier } from './player/skier';
import { Avatar } from './player/avatar';
import { Fall } from './player/fall';
import { PRIZES, SERRE, gradeName, inSerre, type Prize } from './player/prizes';
import { Victims } from './player/victims';
import { Rescue } from './player/rescue';
import type { Spill } from './player/sled';
import { STUNTS } from './player/stunts';
import { Paths } from './world/paths';
import { RescueBoard } from './ui/rescue';
import { OutingBoard, OUTINGS } from './ui/outings';
import type { Outing, OutingId, Skis, Terrain as Playground } from './player/outings/outing';
import { Zip, ZipLine } from './player/outings/zip';
import { Snake } from './player/outings/snake';
import { Tubes } from './player/outings/tubes';
import { Dogs } from './player/outings/dogs';
import { Torches } from './player/outings/torches';
import { Groomer } from './player/outings/groomer';
import { Patrol } from './player/outings/patrol';
import { Chopper } from './world/saga';
import { Effects } from './player/effects';
import { Input } from './input';
import { Audio } from './audio';
import { Drone } from './player/drone';
import { Crowd } from './world/crowd';
import { Slalom } from './world/slalom';
import { Goggles } from './ui/goggles';
import { Helm } from './player/helm';
import { BigAir } from './world/bigair';
import { Line } from './world/line';
import { PassRun } from './ui/passes';
import { Saga } from './world/saga';
import { Marmots } from './world/marmots';
import { Snowpark } from './world/snowpark';
import { Details } from './world/details';
import { SnowCover } from './world/snow';
import { SnowTracks } from './player/tracks';
import type { Rest } from './player/gear';
import { raiseMug, Visit, type Prompt } from './player/visit';
import { DOCK, DOCK_SPEED, STAND, Tandem } from './player/tandem';
import { Attendant } from './world/attendant';
import { Queues } from './world/queue';
import { fade, freeze, updateTiles, View } from './world/tiles';
import { Display, type Lens } from './display';
import { prepareShading } from './world/shading';
import { Gleam } from './world/gleam';
import { Lakes } from './world/lakes';
import { imageHeight, lighten, shadowGrain, spare } from './world/lighten';
import { matteAll, singlePass, sortMaterials } from './world/matte';
import { Tow } from './player/tow';
import { Gesture } from './player/gesture';
import { Tricks } from './player/tricks';
import { Crew } from './ui/crew';
import { Lounge } from './ui/lounge';
import { Profile, savedLook, TITINE_CODE } from './ui/profile';
import { rideOf } from './player/rides';
import { buildOf, rigOf } from './player/build';
import { decode, encode, PALETTE, TITINE } from './player/look';
import { Bearing } from './player/bearing';
import { buildCourses, buildRuns, LINE, type Course } from './world/courses';
import { Track } from './world/track';
import { Race, type RaceMode } from './net/race';
import { RaceBoard, clock } from './ui/raceboard';
import { Form, type Cue } from './player/form';
import { Compass, StuntRing } from './ui/compass';
import { Demo } from './ui/demo';
import { TOUCH, UPRIGHT, stayFull, TouchPad, type PadMode } from './ui/touch';
import { installable } from './ui/install';
import { Updates } from './ui/update';
import { COLORS, onHeap, pack, type Local } from './net/friends';
import { put } from './ui/dom';
import { PisteMap, type Access } from './ui/map';
import { Map3D, type Guide, type Spot } from './ui/map3d';
import { StoryBoard, starRow } from './ui/story';
import { Trial } from './player/trial';
import { Ghost, loadTape, Recorder, saveTape } from './player/ghost';
import { chronoPage, TrialBoard } from './ui/trial';
import { ENOUGH, Tipsy } from './player/tipsy';
import { Welcome } from './player/welcome';
import { Weather } from './world/weather';
import { Ambience } from './world/ambience';
import { Meteo, NOON, SKIES, stationHour, type Sky } from './world/meteo';
import { skyCard, skyControls } from './ui/sky';
import { CLEAN, CONDITIONS, STEPS, Story, TOTAL } from './player/story';
import { Career, packCard } from './player/career';
import * as cloud from './net/cloud';
import { Ranks, type BoardId } from './net/ranks';
import { Podium } from './ui/podium';
import { boardView, leapCard, RankPage, type Snap } from './ui/ranks';
import { Director } from './player/director';
import { alias, DRUNK, FIGURES, STYLES, turnOf } from './player/figures';
import { CareerBoard } from './ui/career';
import { Hello } from './ui/hello';
import { Canopy } from './player/canopy';
import { PACE, ROOM } from './player/wing';
import { Commands, keys, type Command, type Reminder } from './ui/commands';
import { settings, saveSettings, onSettings, resetBindings, keyLabel, ACTIONS, type Action, span, widen } from './settings';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
// un seul formateur par précision : les recréer à chaque image coûtait plus cher que la physique
const FORMATS = [0, 1, 2].map(d => new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }));
const fmt = (n: number, d = 0) => FORMATS[d].format(n);

const Q = settings.quality;
const UP = THREE.Object3D.DEFAULT_UP, STILL = new THREE.Vector3();
const kbd = (a: Action) => `<kbd>${keyLabel(settings.bindings[a][0])}</kbd>`;
// petit écran très dense : on peut viser plus fin qu'un moniteur
const SHARP = TOUCH ? [1.25, 1.6, 2] : [0.75, 1, 1.5];
/** Place plate, dégagée et au soleil, en vue de Drouvet 1. */
const SNOWFRONT = [684, 379];
// se lever du siège : écart au bon moment et durée du geste (s)
const PERFECT = 0.25, GOOD = 0.55, SAFE = 0.9, AHEAD = 3, RISE = 0.38;
/** Ce qui a fait tomber le pilote de la motoneige. */
const SPILLS: Record<Spill, [string, string]> = {
  dive: ['Nez planté', 'Remets les gaz en l\'air pour lever le nez'], rear: ['Trop cabrée', 'Un coup de frein en l\'air ramène le nez vers le bas'], side: ['Réception en travers', 'Relâche plus tôt pour revenir droit'],
  hard: ['Trop haut', 'Vise la pente, pas le plat'], off: ['Pas revenu en selle', 'Relâche la figure avant de toucher la neige'], wall: ['Obstacle percuté', 'Freine plus tôt'],
};
const SLOW = 1.9;         // durée du ralenti d'une chute (s)
const fullScale = () => Math.min(devicePixelRatio, SHARP[Q]);
const maxScale = () => fullScale() * settings.renderScale;
/** Netteté tenue à la partie précédente : on y revient d'emblée au lieu de ramer les dix premières secondes. */
const SCALE_KEY = 'om.nettete';
const keepScale = (s: number) => { try { localStorage.setItem(SCALE_KEY, String(s / maxScale())); } catch { /* stockage refusé */ } };
const startScale = () => {
  let part = 1; try { part = Number(localStorage.getItem(SCALE_KEY)) || 1; } catch { /* stockage refusé */ }
  return maxScale() * (settings.adaptive && !location.search.includes('fixed') ? THREE.MathUtils.clamp(part, 0.5, 1) : 1);
};

if (TOUCH) stayFull();

type State = 'loading' | 'menu' | 'play' | 'pause' | 'map' | 'options' | 'party' | 'race' | 'profile' | 'career';
type Mode = 'ski' | 'lift' | 'drone' | 'walk' | 'sled' | 'outing';

/** Pourquoi on est tombé, et quoi changer. */
const FALLS: Record<'hard' | 'cross' | 'hit', [string, string]> = {
  hard: ['Réception trop dure', 'Vise la pente, ou arrive moins vite'],
  cross: ['Skis en travers', 'Remets-les dans l\'axe avant de toucher'],
  hit: ['Obstacle percuté', 'Regarde loin devant'],
};
class Game {
  renderer: THREE.WebGLRenderer; display: Display;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  L!: Loaded;
  terrain!: Terrain; atmo!: Atmosphere; forest!: Forest; buildings!: Buildings; lifts!: LiftSystem; pistes!: PisteNetwork; details!: Details;
  skier!: Skier; avatar!: Avatar; fx!: Effects; map!: PisteMap;
  input: Input; audio = new Audio();
  state: State = 'loading';
  mode: Mode = 'ski';
  drone = new Drone();
  crowd!: Crowd;
  slalom!: Slalom;
  park!: Snowpark; bigair!: BigAir; line!: Line; kickers!: Kickers; private exits!: Exits; private porch = 0;
  town!: THREE.Group; private fronts!: Awaited<ReturnType<typeof village>>['fronts']; chalet!: Chalet; visit!: Visit; rocks!: Rocks; relief: Map3D | null = null;
  private lakes!: Lakes; private range!: THREE.Group; private gleam: Gleam | null = null;
  snow!: SnowCover; tracks!: SnowTracks;
  private victims!: Victims;
  private rescue!: Rescue; private sos!: RescueBoard; private chase = new THREE.Vector3(); private chaseYaw = 0;
  crew!: Crew; private updates?: Updates; private lounge!: Lounge; private tandem!: Tandem; private pad: TouchPad | null = null; private promptKey = ''; private partyFrom: State = 'menu';
  private profile!: Profile; private profileFrom: State = 'menu';
  private courses!: Course[]; private race!: Race; private track!: Track; private raceUi!: RaceBoard; private raceFrom: State = 'menu'; private lining = false;
  private lift = 0;               // hauteur des skis dans la couche de neige
  private tricks = new Tricks(); private gesture = new Gesture(); private compass!: Compass; private ring!: StuntRing;
  private career!: Career; private story!: Story; private tale!: StoryBoard; private welcome!: Welcome; private weather!: Weather; readonly tipsy = new Tipsy(); private stray = 0; private onIt = 0; private cruise = 0; private progress!: CareerBoard; private careerFrom: State = 'menu'; private commands: Commands | null = null;
  private director = new Director((eye, at) => this.inSight(eye, at), (x, z) => this.L.near.height(x, z) + this.snow.surface(x, z, 0));
  private kept = 0;               // champ de vision à retrouver après un plan de figure
  private form = new Form((x, z) => this.L.near.height(x, z) + this.snow.surface(x, z, 0));
  private fall!: Fall; private slowed = 0; private real = 0; private shock = 0; private orbit = 0; private fallSide = 1; private plough = 0;
  private still = 0;              // temps passé à l'arrêt, skis aux pieds
  private jumpReadout = 0;
  private passCooldown = 0;
  private view3d = new View();
  private queues!: Queues; private attendant!: Attendant;
  private helped: LiftRuntime | null = null; private helpFor = 0; private trouble = 0;   // perchman : remontée où passer devant, durées (s)
  private bench = -1; private apart = 0;       // voisins de siège, le temps de s'écarter au débarquement (s)
  private bumped = 0; private steady = 0;     // délai entre deux chocs, équilibre d'un bon départ (s)
  ride: { lift: LiftRuntime; phase: 'approach' | 'ride'; idx: number; t: number; from: THREE.Vector3; spot: THREE.Vector3; sR: number; vR: number; off: number; sit: number; slot: number; fromH: number; tow: Tow | null; bar: number; barMove: number; barT: number; fast: boolean; up: number; stand: number; exit: number; sq: number; passed: boolean } | null = null;
  private loosePole: Tow | null = null;   // perche lâchée qui finit de se balancer
  private gathered = 0;                   // bâtons réunis dans la main gauche, 0..1
  private polesAt = new THREE.Vector3(0.33, 1.0, 0.16); private polesTilt = 0.72;
  camMode = 0; private fallEye = new THREE.Vector3();
  snowPhase = 0;
  camPos = new THREE.Vector3(); camLook = new THREE.Vector3();
  camYaw = 0; camPitch = 0; orbitIdle = 9; camRoll = 0; camOff = new THREE.Vector3(0, 2, -5);
  private incline = 0;                    // pente devant et derrière le skieur, > 0 en descente
  optionsFrom: State = 'menu';
  respawn = { x: 0, z: 0, h: 0, foot: false };
  lastPiste = ''; pisteCand = ''; pisteCandT = 0; bannerT = 0; curPiste: import('./world/data').Piste | null = null;
  t = 0; lean = 0; air = 0;
  menuAngle = 0;
  miniCtx: CanvasRenderingContext2D;
  private even = false; toastTimer = 0; private hudT = 0;
  fpsAcc = 0; fpsN = 0; fps = 60;
  private v1 = new THREE.Vector3(); private v2 = new THREE.Vector3(); private dir = new THREE.Vector3();

  constructor() {
    this.renderer = new THREE.WebGLRenderer({ canvas: $('gl') as unknown as HTMLCanvasElement, antialias: false, powerPreference: 'high-performance', logarithmicDepthBuffer: false, reversedDepthBuffer: true } as THREE.WebGLRendererParameters);
    this.input = new Input($('gl'));
    this.display = new Display(this.renderer, Q > 0 ? 4 : 0, Q > 0); prepareShading(Q); this.fit();
    // attendre le compte rendu d'un programme fige l'image où il sert pour la première fois
    this.renderer.debug.checkShaderErrors = import.meta.env?.DEV ?? false;
    this.renderer.toneMapping = THREE.NeutralToneMapping;
    this.renderer.toneMappingExposure = 0.74;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.camera = new THREE.PerspectiveCamera(settings.fov, innerWidth / innerHeight, 0.3, 90000);
    this.miniCtx = ($('minimap') as HTMLCanvasElement).getContext('2d')!;
    addEventListener('resize', () => {
      this.fit();
      this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.aside();
    });
  }

  async load() {
    if (this.renderer.capabilities.maxTextureSize < 4097) throw new Error('la carte graphique de cet appareil est trop limitée pour ce relief.');
    this.L = await loadWorld((f, label) => {
      $('load-fill').style.width = `${Math.round(f * 70)}%`;
      $('load-label').textContent = `Chargement : ${label}`;
    });
    const step = async (f: number, label: string, fn: () => void | Promise<void>) => {
      $('load-fill').style.width = `${f}%`; $('load-label').textContent = label;
      await new Promise(r => setTimeout(r, 0)); await fn();
    };
    const L = this.L;
    await step(72, 'Ciel de février…', () => { const shadow = Q === 2 ? 4096 : Q === 1 ? 2048 : 1024; const span = Q ? 70 : 45; shadowGrain(2 * span / shadow); this.atmo = new Atmosphere(this.scene, this.renderer, L.world.sun, shadow, span); });
    await step(76, 'Relief IGN…', () => {
      prepareSite(L); this.lakes = new Lakes(L); this.exits = new Exits(L);
      this.park = new Snowpark(L.near);
      this.bigair = new BigAir(L.near);
      this.line = Line.carve(L);
      this.kickers = new Kickers(L, (x, z) => this.park.contains(x, z) || this.bigair.claims(x, z, 6) || this.line.claims(x, z, 8));
      this.scene.add(this.park.group, this.bigair.group, this.line.group, this.kickers.group);
      const mid = new THREE.Box3().setFromObject(this.park.group).getBoundingSphere(new THREE.Sphere()); fade(this.park.group, mid.center, mid.radius, 1.2);
      this.snow = new SnowCover(L, (x, z) => this.park.contains(x, z) ? 1 : Math.max(this.lakes.smoothed(x, z), 0.85 * Math.max(this.kickers.smoothed(x, z), this.exits.smoothed(x, z), this.bigair.smoothed(x, z), this.line.smoothed(x, z))));
      this.snow.glaze = (x, z) => this.lakes.crust(x, z);
      this.tracks = new SnowTracks(this.renderer);
      this.snow.uniforms.uTrack.value = this.tracks.target.texture;
      this.snow.uniforms.uTrackC.value = this.tracks.center;
      this.terrain = new Terrain(L, this.park.markers, this.snow, Q); this.scene.add(this.terrain.group);
      this.scene.add(this.range = new FarTerrain(L, Q).mesh, this.lakes.build(Q > 0).group);
    });
    await step(82, `${fmt(L.trees.length / 6)} arbres et rochers…`, async () => {
      const models = await natureModels();
      this.forest = new Forest(L, this.renderer, Q, models);
      this.rocks = new Rocks(L, models, Q);
      this.line.dress(this.rocks, tone(models.get('Roche0')!));
      this.saga = new Saga(this.line, L.near); this.scene.add(this.saga.group); this.bindSaga();
      this.scene.add(this.forest.group, this.rocks.group);
    });
    await step(88, `${fmt(L.world.buildings.length)} bâtiments…`, async () => {
      const { group, ids, walls, fronts } = await village(!Q);
      this.town = walls; this.fronts = fronts;
      this.buildings = new Buildings(L, ids);
      this.chalet = await Chalet.load();
      this.scene.add(this.buildings.mesh, group, this.chalet.group, this.chalet.hero);
    });
    await step(92, 'Remontées mécaniques…', async () => { this.lifts = await LiftSystem.load(L); this.scene.add(this.lifts.group); });
    await step(95, 'Balisage des pistes…', () => { 
      this.pistes = new PisteNetwork(L);
      this.details = new Details(L, this.lifts.models, this.lifts.lifts, this.pistes, (x, z, r) => this.park.contains(x, z) || this.bigair.claims(x, z, r) || this.line.claims(x, z, r) || !!this.forest.hit(x, z, r) || !!this.rocks.hit(x, z, r)
        || !!this.buildings.collide(this.v1.set(x, L.near.height(x, z), z), r) || this.kickers.list.some(k => Math.hypot(k.x - x, k.z - z) < 14 + r));
      this.scene.add(this.pistes.group, this.details.group);
    });
    await step(98, 'Plan des pistes…', () => { this.map = new PisteMap(L, this.lifts.lifts); });
    this.skier = new Skier({
      hf: L.near,
      groomed: (x, z) => {
        if (this.park.contains(x, z)) return 1;
        // une fine couche soufflée se skie presque comme une piste, une congère freine
        const made = Math.max(this.kickers.smoothed(x, z), this.exits.smoothed(x, z), this.bigair.smoothed(x, z), this.line.smoothed(x, z));
        return 1 - (1 - Math.max(this.pistes.grooming(x, z) * (1 - 0.6 * (this.terrain.uniforms.uFresh.value as number)), made)) * (0.55 + 0.45 * this.snow.depth(x, z)) * Math.min(1, this.snow.powder / 0.2);
      },
      loose: () => this.snow.powder,
      takeoff: (from, position, velocity) => this.park.takeoff(from, position, velocity) || this.bigair.takeoff(from, position, velocity) || this.line.takeoff(from, position, velocity) || this.kickers.takeoff(from, position, velocity),
      snow: (x, z) => this.snow.surface(x, z, 0.95),
      soft: (x, z) => Math.max(this.bigair.soft(x, z), this.line.soft(x, z)),
      deep: (x, z) => this.line.deep(x, z),
      slick: (x, z) => Math.max(this.weather?.slick(x, z) ?? 0, this.lakes.slick(x, z)),
      lip: (position, velocity) => this.park.lip(position, velocity) || this.bigair.lip(position, velocity) || this.line.lip(position, velocity) || this.kickers.lip(position, velocity),
      obstacle: (p, r) => {
        const tree = this.forest.hit(p.x, p.z, r), t = tree ?? this.rocks.hit(p.x, p.z, r) ?? this.details.hit(p.x, p.z, r) ?? this.queues?.hit(p.x, p.z, r);
        if (tree && p === this.skier?.pos && this.skier.speed > 2.5 && this.t > this.barked) { this.barked = this.t + 2.5; this.career.add('trees'); }
        if (t) {
          const nx = p.x - t.x, nz = p.z - t.z, d = Math.hypot(nx, nz) || 1;
          p.x = t.x + nx / d * (r + t.trunk); p.z = t.z + nz / d * (r + t.trunk);
          return new THREE.Vector3(nx / d, 0, nz / d);
        }
        return this.line.hit(p, r) ?? this.buildings.collide(p, r);
      },
      aloft: (p, r) => {
        const t = this.forest.hit(p.x, p.z, r);
        if (!t || p.y > t.top) return this.buildings.collide(p, r);
        const n = new THREE.Vector3(p.x - t.x, 0, p.z - t.z).normalize(); p.x = t.x + n.x * (r + t.trunk); p.z = t.z + n.z * (r + t.trunk); return n;
      },
    });
    this.career = new Career([...new Map(this.lifts.lifts.map(l => [l.data.name, { name: l.data.name, label: l.label }])).values()],
      [...new Set(L.world.pistes.flatMap(p => p.name && p.kind === 'downhill' ? [p.name] : []))].sort((a, b) => a.localeCompare(b, 'fr')));
    this.story = new Story(this.career, buildRuns(L));
    this.profile = new Profile(new THREE.Vector3(...L.world.sun));
    this.avatar = await Avatar.load(this.profile.look);
    this.visit = new Visit(this.chalet, this.avatar, this.audio, {
      height: (x, z) => L.near.height(x, z) + this.snow.surface(x, z, 0.85),
      soft: (x, z) => this.snow.depth(x, z) * (1 - this.pistes.grooming(x, z)),
      block: (p, radius) => {
        const t = this.forest.hit(p.x, p.z, radius) ?? this.rocks.hit(p.x, p.z, radius) ?? this.details.hit(p.x, p.z, radius);
        if (t) { const k = (radius + t.trunk) / (t.d || 1); p.x = t.x + (p.x - t.x) * k; p.z = t.z + (p.z - t.z) * k; }
        this.buildings.collide(p, radius, CHALET);
      },
      solid: (p, radius) => !!this.buildings.collide(this.v1.copy(p), radius, CHALET),
      ski: (x, z) => L.near.height(x, z) + this.snow.surface(x, z, 0.95),
      normal: (x, z, out) => L.near.normal(x, z, out),
      puff: (p, count) => this.fx.puff(p, count),
      trace: (x, z, dx, dz) => this.tracks.stamp(x, z, dx, dz, 1, 0.05, 0.95, 0.45),
      print: (x, z, dx, dz) => this.tracks.stamp(x, z, dx, dz, 0.17, 0.09, 0.85, 0.35),
    }, this.tipsy);
    this.fall = new Fall({
      hf: L.near, height: (x, z) => L.near.height(x, z) + this.snow.surface(x, z, 0.6), powder: (x, z) => 1 - this.pistes.grooming(x, z),
      obstacle: (p, r) => {
        const t = this.forest.hit(p.x, p.z, r) ?? this.rocks.hit(p.x, p.z, r) ?? this.details.hit(p.x, p.z, r); if (!t) return this.line.hit(p, r) ?? this.buildings.collide(p, r);
        const n = new THREE.Vector3(p.x - t.x, 0, p.z - t.z).normalize();
        p.x = t.x + n.x * (r + t.trunk); p.z = t.z + n.z * (r + t.trunk); return n;
      },
    }, this.avatar, this.visit.gear.pieces, this.visit.gear.group);
    this.queues = new Queues(L.near, this.lifts, (x, z) => { const q = this.v1.set(x, L.near.height(x, z), z); return this.lifts.shed(x, z, 0.35) || !!this.skier.env.obstacle(q, 0.5); });
    this.crowd = new Crowd(L, this.lifts, this.forest, this.buildings, this.queues);
    this.attendant = new Attendant(this.scene, L.near, this.lifts, this.queues, (x, z) => this.snow.surface(x, z, 0.85));
    this.scene.add(this.queues.group);
    this.slalom = new Slalom(L, $('slalom'));
    Demo.mug = this.chalet.hero.clone(); $('tipsy').onclick = () => { if (this.state === 'play') this.tutor(); };
    this.victims = new Victims(this.skier.env, {
      hf: L.near, height: (x, z) => L.near.height(x, z) + this.snow.surface(x, z, 0.6), powder: (x, z) => 1 - this.pistes.grooming(x, z),
      obstacle: (p, r) => this.buildings.collide(p, r),
    }, (x, z) => L.near.height(x, z) + this.snow.surface(x, z, 0.95));
    this.victims.onHit = (at, force) => { this.fx.puff(at, 4 + Math.round(force * 14)); if (force > 0.2) this.audio.play('fall-hit-3', 0.35 * force, 0.95 + Math.random() * 0.2); };
    this.crowd.fallen = id => this.victims.find(id)?.pos;
    this.crowd.fans = this.saga.fans;
    this.scene.add(this.crowd.group, this.slalom.group, this.victims.group);
    this.scene.add(this.avatar.root, this.visit.gear.group);
    this.scene.add(this.drone.model);
    this.fx = new Effects(this.scene, L.near, this.tracks);
    this.climate = new Ambience(this.scene, this.atmo, this.terrain, L, this.renderer, Q); this.scene.add(this.climate.group); this.meteo = new Meteo(() => { if (!$('panel-story').classList.contains('hidden')) this.tale?.menu(); }); this.dawn(true);
    this.weather = new Weather(this.climate, this.atmo, this.fx, (x, z) => L.near.height(x, z) + this.snow.surface(x, z, 0.5)); this.scene.add(this.weather.group);
    this.marmots = new Marmots({
      pistes: L.world.pistes, height: (x, z) => L.near.height(x, z) + this.snow.surface(x, z, 0.15), normal: (x, z, out) => L.near.normal(x, z, out), free: (x, z, r) => L.near.inside(x, z, 60) && this.clear(x, z, r) && !this.details.hit(x, z, r), barred: (a, b) => this.details.fenced(a, b),
      print: (x, z, dx, dz) => this.tracks.stamp(x, z, dx, dz, 0.07, 0.03, 0.8, 0.2), puff: (p, count) => this.fx.puff(p, count), whistle: (vol, pan) => this.audio.whistle(vol, pan),
    }, Q);
    if (!Q) matteAll(this.scene);
    singlePass(this.scene);
    for (const o of [this.lifts.group, this.town.parent!, this.details.group, this.chalet.group, this.pistes.group, this.park.group, this.bigair.group]) sortMaterials(o);
    lighten(this.scene);
    if (Q) { this.gleam = new Gleam(this.renderer, this.atmo); this.climate.update(0, this.camera, false, false, 720); this.gleam.update(9); this.gleam.add(this.scene, [this.terrain.group, this.range, this.forest.group, this.rocks.group]); }
    this.renderer.compile(this.scene, this.camera);
    for (const o of [this.terrain.group, this.forest.group, this.rocks.group, this.buildings.mesh, this.town.parent!, this.pistes.group, this.details.group, this.kickers.group, this.bigair.group, this.line.group]) freeze(o);
    $('stat-pistes').textContent = String(new Set(L.world.pistes.filter(p => p.name && p.kind === 'downhill').map(p => p.name)).size);
    $('stat-lifts').textContent = String(this.lifts.lifts.length);
    $('sources').textContent = L.world.sources + '. Sons : ElevenLabs. Météo : Open-Meteo.com (CC BY 4.0).';
    this.crew = new Crew(this.scene, this.lifts);
    this.tandem = new Tandem(this.crew, this.lifts);
    this.crew.notify = (title, sub) => { if (this.state === 'play') this.toast(title, sub); };
    this.crew.onClose = () => this.setState(this.partyFrom);
    this.crew.onVisit = f => this.join(f);
    this.crew.party.onBump = (p, x, z) => this.struck(p.name, x, z);
    this.lounge = new Lounge(this.crew);
    this.lounge.onClick = () => this.audio.play('click', 0.5);
    this.lounge.onEnter = code => { if (this.state !== 'party') this.openParty(); this.crew.enter(code); };
    $('live-new').onclick = () => { this.audio.play('click', 0.5); this.openParty(); };
    this.bindProfile(); this.bindCareer(); this.bindStory(); this.bindRanks(); this.bindTrial(); this.bindPrizes();
    this.map.mates = () => { const t = this.mode === 'sled' ? this.rescue.target : null; return t ? [...this.crew.marks, { x: t.x, z: t.z, heading: 0, color: this.rescue.phase === 'back' ? '#2f9e4f' : '#e02a1c', name: '+' }] : this.crew.marks; };
    this.bindRace(); this.bindRescue(); this.bindOutings();
    this.crew.focus = () => { this.input.clear(); this.pad?.release(); };
    this.compass = new Compass(); this.compass.press = TOUCH ? 'Appui' : keyLabel(settings.bindings.jump[0]);
    this.ring = new StuntRing(TOUCH ? 'Appui' : keyLabel(settings.bindings.jump[0])); (TOUCH ? $('touch') : $('freestyle')).append(this.compass.el, this.ring.el);
    if (TOUCH) {
      this.pad = new TouchPad(this.input, $('touch'));
      document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.pad!.awake(); });
    }
    // seul, on retrouve le jeu en pause et non en pleine pente ; sur ordinateur, une partie continue
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.state === 'play' && (TOUCH || !this.crew.party.players.size)) this.setState('pause'); });
    this.bindPrompt();
    installable($<HTMLButtonElement>('install'), $('install-how'));
    this.updates = new Updates([$<HTMLButtonElement>('update'), $<HTMLButtonElement>('pause-update')], () => this.state === 'menu' && !this.hello.shown && this.crew.party.shown === 'off', () => this.career.save(true));
    this.buildStarts();
    this.bindUI();
    $('loading').classList.add('hidden');
    this.welcome = new Welcome(this.marmots); this.welcome.onEnd = () => { this.story.tale.met = true; this.career.touch(); this.career.save(); };
    this.scene.add(this.marmots.group); void this.renderer.compileAsync(this.trial.hoops.group, this.camera, this.scene); this.marmots.load(group => this.renderer.compileAsync(group, this.camera, this.scene)).catch(e => console.warn('Marmottes indisponibles', e));
    this.setState('menu'); this.victims.warm(true); requestAnimationFrame(() => requestAnimationFrame(() => this.victims.warm(false)));
    if (this.crew.asked) this.setState('party');
    else if (!/^#perso=/.test(location.hash)) this.hello.open();
    this.arrive(); addEventListener('hashchange', () => this.arrive());
    let last = 0, ticks = 0, from = 0;
    this.renderer.setAnimationLoop(now => {
      ticks++;
      if (now - from > 1000) { if (now - from < 1500) this.refresh = Math.max(this.refresh, ticks * 1000 / (now - from)); ticks = 0; from = now; }
      // un écran rapide ne fait pas travailler l'appareil pour rien : une image sur deux, sur trois…
      if (now - last < 1000 / this.goal - 500 / this.refresh) return;
      last = now; this.frame();
    });
  }

  // ------------------------------------------------------------ tenue du skieur
  private bindProfile() {
    const { profile, crew: { party } } = this, field = $<HTMLInputElement>('party-name');
    party.me.look = savedLook(); this.mountUp();
    profile.onLook = look => { this.avatar.dress(look); this.mountUp(); this.canopy?.dress(look); party.present(party.me.name, encode(look)); };
    profile.onName = name => { field.value = name; party.present(name, party.me.look); };
    profile.onClick = () => this.audio.play('click', 0.4);
    profile.onClose = () => this.setState(this.profileFrom);
    let sequence = '', screen = '';
    addEventListener('keydown', e => {
      const current = this.hello?.shown ? 'hello' : this.state;
      if (current !== screen) sequence = '';
      screen = current;
      if (!['hello', 'profile', 'career'].includes(current) || e.target instanceof HTMLInputElement ||
          e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
      sequence = (sequence + e.key.toLowerCase()).slice(-TITINE_CODE.length);
      if (sequence !== TITINE_CODE || !Avatar.hasTitine) return;
      sequence = '';
      if (this.hello.shown) this.hello.close();
      if (this.state !== 'profile') this.openProfile();
      profile.unlock();
    });
    document.querySelectorAll<HTMLButtonElement>('.look-open').forEach(b => { b.onclick = () => { this.audio.play('click', 0.5); this.openProfile(); }; });
  }
  /** La glisse, le geste et les textes suivent l'engin choisi. */
  private mountUp() { const rig = rigOf(this.avatar.look); this.skier.rig = rig; this.form.poles = rig.poles; alias(rideOf(this.avatar.look).figures); }
  // ------------------------------------------------------------ progrès
  private bindCareer() {
    const { career, crew } = this, board = this.progress = new CareerBoard(career), { party } = crew;
    const tints = new Map(this.L.world.pistes.flatMap(p => p.name ? [[p.name, p.difficulty > 2 ? '#dfe7ee' : DIFF_COLOR[p.difficulty]] as const] : [])); board.tint = run => tints.get(run) ?? '';
    board.onClick = () => this.audio.play('click', 0.4);
    board.onClose = () => this.setState(this.careerFrom);
    board.onShow = n => n.kind === 'lock' ? this.audio.play('click', 0.6) : this.audio.play(n.kind === 'feat' ? 'gate' : 'cheer', n.kind === 'feat' ? 0.5 : 0.6);
    board.rivals = () => [...party.players.values()].map(p => ({ name: p.name, color: COLORS[Math.max(0, p.color) % COLORS.length], card: crew.cards.get(p.uid) ?? null }));
    career.onNews = n => board.announce(n);
    career.onKit = () => this.learnt();
    career.onSwap = () => { this.profile.wear(); this.profile.onName(career.me.name === 'Skieur' ? '' : career.me.name); this.tricks.reset(); this.cloudAt = 0; this.dyeBack(); this.buildStarts(); this.story.descents.clear(); this.redraw(); board.linked(); if (cloud.ready && career.me.code) void cloud.keep(career.me); void this.ranks?.sync(); };
    party.card = () => packCard(career.card); crew.onCards = () => board.refresh(); crew.onStats = () => this.openCareer('stats');
    this.learnt();
    const hello = this.hello = new Hello(career), told = () => { board.linked(); hello.refresh(); }; hello.onClick = () => this.audio.play('click', 0.4); hello.onClose = () => this.updates?.settle();
    cloud.onState(told); told(); void this.link(true); setInterval(() => { if (this.state === 'menu') told(); }, 30e3); addEventListener('online', () => void this.link());
    // on quitte le jeu : ce qui n'est pas encore en ligne part tout de suite
    document.addEventListener('visibilitychange', () => { const { me } = career, s = cloud.state(me); if (document.hidden && cloud.ready && me.code && s.link !== 'refused' && me.seen > s.at) void cloud.keep(me); });
    if (!TOUCH) this.commands = new Commands(() => this.actions(), a => { this.input.touch(a, true); this.input.touch(a, false); });
  }
  private hello!: Hello;
  /** Reprend ce qui a été gagné ailleurs, puis enregistre. Un code refusé n'est pas réessayé : trop d'essais bloqueraient le compte. */
  private async link(start = false) {
    const { career } = this, { me } = career; if (!cloud.ready || !me.code || cloud.state(me).link === 'refused') return;
    const there = await cloud.sync(me); if (me !== career.me) return;
    if (there && start && there.seen > career.since + 2000 && this.under === 'menu') { me.seen = Math.min(me.seen, career.since); career.adopt(there); return; }
    if (there) career.gather(there);
    const { link } = cloud.state(me); if (link !== 'refused' && link !== 'away') await cloud.keep(me);
  }
  // ------------------------------------------------------------ classements
  private ranks!: Ranks; private rankPage!: RankPage; private podium: Podium | null = null; private prints = new Map<string, string>();
  /** Photos à faire, une étape par image du jeu. */
  private darkroom: (() => void)[] = [];
  private photo: Snap = (codes, img) => {
    const key = codes.join('|'), old = this.prints.get(key); if (old) { img.src = old; return; }
    codes.forEach((c, i) => this.darkroom.push(() => (this.podium ??= new Podium()).seat(i, c)));
    this.darkroom.push(() => {
      const p = this.podium!, { domElement: from } = this.renderer, ratio = TOUCH ? 3.8 : 2.2, w = Math.min(from.width, from.height * ratio), h = w / ratio, out = document.createElement('canvas'); out.height = 400; out.width = Math.round(400 * ratio);
      p.frame(from.width, from.height, ratio); this.display.render(p.scene, p.camera); out.getContext('2d')!.drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, out.width, 400);
      const url = out.toDataURL('image/jpeg', 0.88); this.prints.set(key, url); img.src = url;
    });
  };
  private bindRanks() {
    const { career, progress: board, story } = this, ranks = this.ranks = new Ranks(career), click = () => this.audio.play('click', 0.5);
    const page = this.rankPage = new RankPage(ranks, () => [...new Set(story.lines.map(l => l.name))].sort((a, b) => a.localeCompare(b, 'fr')), this.photo, run => { click(); this.toTrial(run); }, () => career.me.name, () => { click(); board.open('heroes'); });
    board.ranks = () => page.view(); $('leap').onclick = () => { click(); this.toRanks(this.leapt); };
    if (ranks.ready) { setTimeout(() => void ranks.sync(), 5000); addEventListener('online', () => void ranks.sync()); }
  }
  private toRanks(id: BoardId) { this.rankPage.id = id; $('leap').classList.remove('show'); this.openCareer('ranks'); }

  private leaps = new Set<BoardId>(); private leapIn = 0; private leapt: BoardId = 'saut:haut'; private leapGone = 0;
  /** Record de saut battu : il part au classement, et la place obtenue s'affiche si le saut en vaut la peine. */
  private leap(id: BoardId, v: number, worth: number) { this.ranks.add(id, v); if (this.ranks.ready && v >= worth) { this.leaps.add(id); this.leapIn = Math.max(this.leapIn, 1.4); } }
  private updateLeap(dt: number) {
    if (this.leapGone > 0 && (this.leapGone -= dt) <= 0) $('leap').classList.remove('show');
    if (!this.leaps.size || (this.leapIn -= dt) > 0) return;
    const ids = [...this.leaps]; this.leaps.clear(); if (this.race.active || this.trial.phase !== 'off') return;
    this.leapIn = 12;
    void (async () => {
      let best: { id: BoardId; card: HTMLElement[]; rank: number } | null = null;
      for (const id of ids) { const b = await this.ranks.see(id), card = b && leapCard(id, b); if (b?.moi && card && (!best || b.moi < best.rank)) best = { id, card, rank: b.moi }; }
      if (!best || this.state !== 'play' || this.trial.phase !== 'off') return;
      this.leapt = best.id; $('leap').replaceChildren(...best.card); $('leap').classList.add('show'); this.leapGone = 8;
    })();
  }

  // ------------------------------------------------------------ contre-la-montre
  private trial!: Trial; private ghost!: Ghost; private timed!: TrialBoard; private recorder = new Recorder(); private arming = false; private tail = 0;
  private get ghostKey() { return `${this.career.me.id}/${this.trial.name}`; }
  private bindTrial() {
    const hf = this.L.near, spot = new THREE.Vector3(), { story, audio } = this;
    const trial = this.trial = new Trial(story.lines, (x, z) => hf.height(x, z) + this.snow.surface(x, z, 0.5), (x, z) => !this.lifts.shed(x, z, 1) && !this.skier.env.obstacle(spot.set(x, hf.height(x, z), z), 0.7), this.kickers.jumps(hf));
    this.ghost = new Ghost(this.scene); this.scene.add(trial.hoops.group);
    const ui = this.timed = new TrialBoard();
    ui.onAgain = () => { audio.play('click', 0.5); this.toTrial(trial.name); };
    ui.onClose = () => { audio.play('click', 0.5); this.endTrial(); };
    ui.onRanks = () => { audio.play('click', 0.5); this.toRanks(`piste:${trial.name}`); };
    this.progress.hold = () => this.trial.phase === 'run' || (this.state === 'play' && this.timed.open); this.progress.laps = () => chronoPage(story, run => this.progress.tint(run), run => { audio.play('click', 0.5); this.toTrial(run); });
    trial.onGo = () => { this.recorder.reset(); audio.beep(true); };
    trial.onHoop = n => { audio.play('gate', 0.7, 0.92 + 0.36 * n / trial.list.length); navigator.vibrate?.(15); const seen = this.ghost.tape?.splits, old = seen?.length === trial.list.length ? seen[n - 1] : undefined; ui.split(n, trial.list.length, old === undefined ? null : trial.time - old); };
    trial.onMiss = why => { audio.play('click', 0.8, 0.8); navigator.vibrate?.([30, 40, 30]); ui.miss(why); };
    trial.onLost = () => { this.track.hide(); this.ghost.hide(); audio.play('click', 0.8); ui.lost(); this.tail = 9; };
    trial.onDone = () => {
      const { name, time, splits } = trial, step = story.timed(name, time), key = this.ghostKey, tape = this.recorder.tape(time, splits, this.career.me.look);
      void loadTape(key).then(old => { if (!old || time < old.time) saveTape(key, tape); });
      this.track.hide(); this.ghost.hide(); audio.play(step.won.length || step.record ? 'cheer' : 'gate', 0.9); navigator.vibrate?.(step.won.length ? [40, 60, 40, 60, 120] : 40);
      this.ranks.add(`piste:${name}`, Math.max(1, Math.floor(time * 100 + 1e-6)) / 100);
      ui.done(name, step, this.ranks.ready ? boardView(this.ranks, `piste:${name}`, this.photo) : undefined, trial.missed); this.tail = Infinity; this.career.save();
    };
  }
  /** Sur la ligne de départ d'une piste, avec soi-même au meilleur temps pour adversaire. */
  toTrial(name: string) {
    const at = this.trial.arm(name); if (!at) return;
    this.arming = true; this.begin(at.x, at.z, at.h, false, true); this.arming = false;
    this.track.show(this.trial.course!, false); this.recorder.reset(); this.ghost.set(null);
    const best = this.story.best(name), key = this.ghostKey; this.timed.start(name, best);
    this.toast(name, TOUCH ? 'Traverse les cerceaux' : 'Passe la ligne pour lancer le chrono', true);
    void loadTape(key).then(tape => { if (this.trial.name === name && this.trial.active && this.ghostKey === key) { this.ghost.set(tape); this.timed.versus(!!tape); } });
  }
  /** Piste dont le départ est juste là. */
  private offered(p: THREE.Vector3) { const name = this.trial.near(p.x, p.z); return name && (!this.story.on || this.story.state(name)) ? name : ''; }
  private endTrial() { if (this.trial.phase === 'off') return; if (!this.race.active) this.track.hide(); this.trial.stop(); this.ghost.hide(); this.timed.hide(); this.tail = 0; }
  private updateTrial(dt: number) {
    const { trial, skier: sk } = this; trial.hoops.update(dt); if (trial.phase === 'off') return;
    if (this.mode !== 'ski') { this.endTrial(); return; }
    trial.update(dt, sk.pos);
    if (trial.active) {
      if (trial.phase === 'run') this.recorder.add(trial.time, () => pack(this.local()));
      this.track.update(dt, trial.s); this.ghost.update(trial.time, this.camera.position, sk.pos);
    } else if ((this.tail -= dt) <= 0) { this.endTrial(); return; }
    this.timed.live(trial);
  }

  // ------------------------------------------------------------ mode histoire
  private bindStory() {
    const { story, career, progress: board, audio } = this, { pistes } = this.L.world, ui = this.tale = new StoryBoard(story, this.lifts.lifts, run => board.tint(run));
    // liaisons et bouts sans nom : au plan en même temps que les pistes qu'ils touchent
    const ends = (p: Piste) => [p.pts[0], p.pts[p.pts.length - 1]], beside = new Map<Piste, string[]>();
    for (const p of pistes) if (!p.name) beside.set(p, [...new Set(pistes.filter(o => o.name && o.kind === 'downhill' && o.pts.some(([x, z]) => ends(p).some(([a, b]) => Math.hypot(a - x, b - z) < 45))).map(o => o.name!))]);
    this.access = { key: '', lift: name => story.opens(name), run: p => p.name ? story.state(p.name) : (beside.get(p)!.length ? Math.max(...beside.get(p)!.map(n => story.state(n))) : 0) as 0 | 1 | 2 };
    career.hushed = f => story.on && (f.group === 'Pistes' || f.group === 'Remontées');
    board.tale = () => ui.page();
    story.onAward = a => { ui.celebrate(a); this.redraw(); career.save(); };
    ui.onClick = () => audio.play('click', 0.5);
    ui.onShow = big => audio.play(big ? 'cheer' : 'gate', big ? 0.7 : 0.6);
    ui.onMap = () => this.setState('map');
    ui.sky = () => skyCard(this.meteo.sky, this.storyHour);
    ui.onContinue = () => this.fresh ? this.greet() : this.toLift(story.tale.from);
    ui.onLift = name => this.fresh ? this.greet() : (story.on = true, this.toQueue(this.liftOf(name)));
    ui.onRun = name => { story.on = true; if (story.mask(name)) this.atTop(pistes.find(p => p.name === name)!); else this.toQueue(this.liftOf(story.liftFor(name)), name); };
    ui.onRace = name => this.toTrial(name); ui.hold = () => this.trial.active || this.trial.phase === 'done';
    ui.onSpot = id => { story.on = true; if (id === 'restaurant') this.goToChalet(); else if (id === 'line') this.goToLine(); else if (id === 'slalom') this.begin(this.slalom.start.x, this.slalom.start.z, this.slalom.heading, true); else { const s = id === 'jump' ? this.bigair : this.park; this.begin(s.start.x, s.start.z, s.heading); } };
    document.querySelectorAll<HTMLButtonElement>('#map-mode button').forEach(b => { b.onclick = () => { audio.play('click', 0.5); story.on = b.dataset.mode === 'story'; this.openMap(false); }; });
    this.redraw();
  }
  private access!: Access;
  /** Plans remis à jour après un déblocage ou un changement de mode. */
  private redraw() {
    const { story, map } = this; if (!this.access) return;
    this.access.key = `${story.step} ${Object.keys(story.tale.runs).join()}`; map.access = story.on ? this.access : null; this.relief?.refresh();
  }
  /** Tout premier départ, avant les présentations. */
  private get fresh() { return !this.story.down && !this.story.tale.met; }
  /** Au pied de la première remontée, skis sur l'épaule : une marmotte explique le principe et les gestes. */
  private greet() {
    this.story.on = true; this.redraw();
    const l = this.lifts.lifts.find(l => l.data.name === STEPS[0].lifts[0])!, [x, z] = SNOWFRONT, h = Math.atan2(l.board.x - x, l.board.z - z);
    this.begin(x, z, h, false, true, true); this.near = l; this.welcome.start(x, z, h, l.exit, l.exitDir);
  }
  private updateWelcome(dt: number) {
    const { welcome, story, skier: sk } = this; if (!welcome.on) return;
    if (!story.on || this.under === 'menu' || this.race.active || this.trial.active || this.mode === 'drone') { welcome.stop(); return; }
    const walk = this.mode === 'walk';
    welcome.update(this.state === 'play' ? dt : 0, { walk, ride: this.mode === 'lift' && this.ride?.phase !== 'approach', wait: this.ride?.phase === 'approach', pos: walk ? this.visit.pos : sk.pos, vel: sk.vel, eye: this.camera.position, down: story.down, busy: this.tale.busy, opened: STEPS[story.step].lifts[0], left: TOTAL - story.down });
  }
  private liftOf(name: string) { return this.lifts.lifts.find(l => l.data.name === name)!; }
  /** Départ au pied d'une remontée ouverte, face au portillon. */
  private toLift(name: string) {
    this.story.on = true; this.redraw();
    const l = this.liftOf(name), first = !this.story.down;
    const [x, z, h] = this.foot(l);
    this.begin(x, z, h, false, true); this.near = l; this.skier.heading = h; this.snapCamera();
    this.toast(l.data.name, first ? 'Monte, puis descends une piste jusqu\'en bas' : `${l.label} · ${fmt(l.data.length)} m`);
  }
  /** Remontée choisie dans un menu ou sur le plan : on est déjà dans la file. `run` : piste visée en haut. */
  private toQueue(l: LiftRuntime, run = '') {
    const [x, z, h] = this.foot(l), first = this.story.on && !this.story.down, sk = this.skier;
    this.redraw(); this.begin(x, z, h, false, true); this.near = l; this.board(l);
    const r = this.ride!;
    if (r.phase === 'approach') {
      const shift = l.kind === 'drag' ? 0 : this.seatShift(r); this.queues.mine = r;
      const heading = this.queues.place(l, r.sq = this.queues.join(l, r.idx), shift, this.v2);
      sk.place(this.v2.x, this.v2.z, heading); r.from.copy(sk.pos); r.fromH = heading; r.t = 1.8;
    }
    this.snapCamera();
    this.toast(run || l.data.name, run ? `${l.label} ${l.data.name}, puis descends-la` : first ? 'Monte, puis descends une piste jusqu\'en bas' : `${l.label} · ${fmt(l.data.length)} m`);
  }
  private near: LiftRuntime | null = null;
  /** Remontée devant laquelle on vient d'être déposé : on la prend sans devoir pousser jusqu'à la file. */
  private beside(p: THREE.Vector3) { const { near } = this; if (near && Math.hypot(near.board.x - p.x, near.board.z - p.z) > 34) this.near = null; return this.near; }
  private boarding(p: THREE.Vector3) { const near = this.beside(p), l = this.lifts.nearestBoarding(p); return l && (!near || this.story.opens(l.data.name)) ? l : near; }
  /** Devant la remontée, à découvert : ni gare, ni chalet, ni file entre le skieur et l'embarquement, ni dans la caméra. */
  private foot(l: LiftRuntime): [number, number, number] {
    const [a, b] = l.data.pts, d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, ux = (b[0] - a[0]) / d, uz = (b[2] - a[2]) / d, q = new THREE.Vector3();
    const clear = (x: number, z: number) => { q.set(x, this.L.near.height(x, z), z); return !this.lifts.shed(x, z, 1) && !this.skier.env.obstacle(q, 1.6); };
    const flat = (x: number, z: number) => Math.hypot(this.L.near.smooth(x + 3, z) - this.L.near.smooth(x - 3, z), this.L.near.smooth(x, z + 3) - this.L.near.smooth(x, z - 3)) < 0.55;
    for (const pass of [true, false]) for (const back of l.kind === 'chair' || l.kind === 'gondola' ? [20, 24, 28, 16] : [11, 14, 18]) for (const side of [0, 5, -5, 10, -10, 15, -15]) {
      const x = l.board.x - ux * back - uz * side, z = l.board.z - uz * back + ux * side, h = Math.atan2(l.board.x - x, l.board.z - z); let ok = !pass || flat(x, z);
      for (let s = -8; s <= Math.min(9, back - 5) && ok; s += 1.5) ok = clear(x + Math.sin(h) * s, z + Math.cos(h) * s);
      if (ok) return [x, z, h];
    }
    return [l.board.x - ux * 11, l.board.z - uz * 11, Math.atan2(ux, uz)];
  }
  /** Un pote déjà à la remontée fait passer tout le monde. */
  private guest(l: LiftRuntime) {
    const i = this.lifts.lifts.indexOf(l);
    for (const f of this.crew.friends.values()) if (f.present && (f.riding ? f.riding.lift === i && (f.riding.waiting || f.riding.s < l.sBoard + 60) : Math.hypot(f.pos.x - l.board.x, f.pos.z - l.board.z) < 30)) return f.player.name;
    return '';
  }
  private refused(l: LiftRuntime) {
    const { story } = this, s = STEPS[story.stepOf(l.data.name, 'lifts')], n = s.need - story.down;
    return `S'ouvre dans ${n} piste${n > 1 ? 's' : ''}`;
  }
  /** Fiche d'un point du plan en mode histoire. */
  private guide({ x, z, run }: Spot): Guide | null {
    const { story } = this;
    if (!story.on) {
      if (!run?.name || !this.trial.get(run.name)) return null;
      const name = run.name; return { name, sub: `Piste ${DIFF_NAME[run.difficulty].toLowerCase()}. Chrono : ${story.goal(name)}`, go: [['Partir d\'ici', () => this.dropAt({ x, z, run })], ['Du sommet de la piste', () => this.atTop(run)], ['Contre la montre', () => this.toTrial(name)]] };
    }
    const free: [string, () => void] = ['Passer en libre et partir d\'ici', () => { story.on = false; this.redraw(); this.dropAt({ x, z, run }); }], name = run?.name; if (!name || !story.state(name)) return { name: 'Hors-piste', sub: 'En histoire, on part d\'une remontée ouverte ou d\'une piste descendue', go: [free] };
    const mask = story.mask(name), more = document.createElement('p'), lift = story.liftFor(name); more.className = 'stars'; more.innerHTML = starRow(mask);
    const wild = settings.wild ? story.wildOn(name) : null, race: [string, () => void] = ['Contre la montre', () => this.toTrial(name)], up: [string, () => void] = [`Prendre ${lift}`, () => this.toQueue(this.liftOf(lift), name)];
    return { name, sub: `Piste ${DIFF_NAME[run!.difficulty].toLowerCase()}. ${wild ? `${CONDITIONS[wild.kind].name} aujourd'hui${wild.won ? '' : ', une étoile sans chute'}. ` : ''}${mask ? `${mask & CLEAN ? '' : 'Reste à la descendre sans chute. '}Chrono : ${story.goal(name)}` : 'Descends-la jusqu\'en bas pour l\'ajouter à ton plan'}`, more, go: mask ? [race, ['Repartir du sommet', () => this.atTop(run!)], up] : [up] };
  }
  /** Ce que la descente en cours ajoute à l'histoire. */
  private follow(dt: number) {
    const { story, skier: sk } = this; if (!story.on || this.race.active) return;
    story.descents.update(dt, { x: sk.pos.x, z: sk.pos.z, vx: sk.vel.x, vz: sk.vel.z, fallen: sk.fallen > 0 });
  }
  // ------------------------------------------------------------ ciel
  private climate!: Ambience; private meteo!: Meteo; private storyHour = NOON; private dusted: [Sky, Sky] | null = null; private powdered = false;
  /** Vraie météo en histoire, ciel choisi en libre. */
  private dawn(sharp = false) {
    const story = this.story.on, { sky } = this.meteo, asked = settings.sky; let want: Sky = story || asked === 'real' ? sky ?? SKIES.sun : SKIES[asked] ?? SKIES.sun;
    if (!story && settings.powder && want.fresh < 1) { if (this.dusted?.[0] !== want) this.dusted = [want, { ...want, fresh: 1 }]; want = this.dusted![1]; }
    // les objets se posent sur le relief nu : la poudreuse épaisse n'arrive qu'une fois le domaine construit
    const depth = story ? 0.3 : settings.depth / 100, all = !story && settings.powder, { snow, skier: sk } = this, { near } = this.L;
    if (!sharp && (depth !== snow.powder || all !== snow.all || !this.powdered)) {
      const was = near.over?.(sk.pos.x, sk.pos.z) ?? 0; this.powdered = true; snow.fill(depth, all); near.over = depth > 0.3 ? snow.heap : null; onHeap(snow.heap);
      sk.pos.y += (near.over?.(sk.pos.x, sk.pos.z) ?? 0) - was;
    }
    const booked = this.outing?.hour ?? null; if (booked !== null) want = SKIES.sun; const hour = booked ?? (story ? this.storyHour : settings.hour); if (sharp || want !== this.climate.sky || hour !== this.climate.hour) this.climate.set(want, hour, sharp);
  }
  /** Conditions du jour de la piste sous les skis ; jamais pendant un chrono ni une course. */
  private updateWeather(dt: number) {
    const { story, weather, skier: sk } = this, name = this.pistes.nearest(sk.pos.x, sk.pos.z)?.piste.name ?? '', wild = name && settings.wild && story.on && !this.race.active && !this.trial.active ? story.wildOn(name) : null;
    this.onIt = wild ? this.onIt + dt : 0;
    if (wild) {
      this.stray = 0;
      if (this.onIt > 0.8 && weather.run !== name) { weather.set(story.lines.find(l => l.name === name)!, wild.kind); story.exposed = name; this.toast(CONDITIONS[wild.kind].name, CONDITIONS[wild.kind].tip); }
    } else if (weather.run && (this.stray += dt) > (name ? 1.5 : 4)) weather.set(null, null);
    weather.update(dt, sk, this.camera.position, [0.6, 0.75, 1, 1][this.curPiste?.difficulty ?? 1] ?? 1);
    const box = $('gust'), on = weather.warn || weather.gust > 0.05; box.classList.toggle('show', on);
    if (on) { box.classList.toggle('left', weather.side > 0); box.classList.toggle('blow', weather.gust > 0.25); }
  }
  /** Piste à découvrir la plus proche, en contrebas ou à hauteur : cap à l'écran et distance. */
  private lead: { name: string; x: number; z: number } | null = null; private leadT = 0;
  private toward() {
    const { story, skier: sk } = this; this.leadT -= 1;
    if (this.leadT <= 0) {
      this.leadT = 30; let best = 900; this.lead = null;
      for (const l of story.lines) if (story.state(l.name) === 1) { const [x, z] = l.pts[0], d = Math.hypot(x - sk.pos.x, z - sk.pos.z); if (d < best && this.L.near.smooth(x, z) < sk.pos.y + 6) { best = d; this.lead = { name: l.name, x, z }; } }
    }
    const { lead } = this; if (!lead) return null;
    const dx = lead.x - sk.pos.x, dz = lead.z - sk.pos.z, look = this.camera.getWorldDirection(this.v1);
    return { name: lead.name, far: Math.hypot(dx, dz), turn: Math.atan2(look.x, look.z) - Math.atan2(dx, dz) };
  }
  private showQuest() {
    const { story } = this, name = this.mode === 'ski' ? this.pistes.nearest(this.skier.pos.x, this.skier.pos.z)?.piste.name ?? null : null, trip = name ? story.descents.on(name) : null;
    this.tale.live(story.on && !this.race.active && this.trial.phase === 'off' && this.mode === 'ski', { name, share: trip?.share ?? 0, falls: trip?.falls ?? 0, points: trip?.points ?? 0, ended: trip?.ended ?? false, lead: !name && story.on && this.mode === 'ski' ? this.toward() : null });
  }

  // ------------------------------------------------------------ récompenses
  private bindPrizes() {
    const { career, progress: board, profile } = this, shots = new Map<string, string>();
    // deux skieurs se relaient : celui qui attend garde les matériaux compilés
    const pair: Avatar[] = []; let shift = 0; const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(24, 1, 0.1, 30), key = new THREE.DirectionalLight(0xfff0dc, 4.2), rim = new THREE.DirectionalLight(0x7fc4ff, 3.4);
    key.position.set(2.5, 4, 5); rim.position.set(-4, 3, -3.5); scene.add(new THREE.HemisphereLight(0xc4d8ff, 0x3a4658, 1.5), key, rim); scene.background = new THREE.Color(0x27445f);
    // chaque tenue est photographiée une fois sur le skieur du joueur
    const queue: (() => void)[] = [], turn = () => { queue.shift()?.(); if (queue.length) setTimeout(turn, 30); };
    const later = (id: string, img: HTMLImageElement, take: () => string) => {
      const old = shots.get(id); if (old) { img.src = old; return; }
      // une photo à la fois, pour que l'écran s'ouvre tout de suite
      queue.push(() => { let url = shots.get(id); if (!url) shots.set(id, url = take()); img.src = url; }); if (queue.length === 1) setTimeout(turn, 30);
    };
    /** Carré du milieu de l'image rendue. */
    const crop = (size: number) => {
      const from = this.renderer.domElement, side = Math.min(from.width, from.height), out = document.createElement('canvas'); out.width = out.height = size;
      out.getContext('2d')!.drawImage(from, (from.width - side) / 2, (from.height - side) / 2, side, side, 0, 0, size, size); return out.toDataURL('image/jpeg', 0.86);
    };
    /** Même image resserrée sur le skieur, repéré par sa différence avec le fond. */
    const tight = (size: number) => {
      const from = this.renderer.domElement, side = Math.min(from.width, from.height), n = 96, eye = document.createElement('canvas'), g = eye.getContext('2d', { willReadFrequently: true })!, X = (from.width - side) / 2, Y = (from.height - side) / 2; eye.width = eye.height = n;
      g.drawImage(from, X, Y, side, side, 0, 0, n, n); const { data } = g.getImageData(0, 0, n, n); let l = n, r = 0, t = n, b = 0;
      for (let i = 0; i < n * n; i++) if (Math.abs(data[i * 4] - data[0]) + Math.abs(data[i * 4 + 1] - data[1]) + Math.abs(data[i * 4 + 2] - data[2]) > 36) { const x = i % n, y = i / n | 0; l = Math.min(l, x); r = Math.max(r, x); t = Math.min(t, y); b = Math.max(b, y); }
      const k = side / n, w = r < l ? side : (Math.max(r - l, b - t) + 3) * k * 1.06, out = document.createElement('canvas'), q = out.getContext('2d')!; out.width = out.height = size; q.fillStyle = `rgb(${data[0]},${data[1]},${data[2]})`; q.fillRect(0, 0, size, size);
      q.drawImage(from, X + (l + r + 1) / 2 * k - w / 2, Y + (t + b + 1) / 2 * k - w / 2, w, w, 0, 0, size, size); return out.toDataURL('image/jpeg', 0.86);
    };
    let studio: Demo | undefined;
    board.snap = (f, img) => {
      const code = encode(profile.look), look = decode(code);
      later(`${f} ${code}`, img, () => { const { width, height } = this.renderer.domElement; studio ??= new Demo(); studio.still(f, look, width, height); this.display.render(studio.scene, studio.camera); return tight(200); });
    };
    board.picture = (p, img) => {
      if (!p.set) { img.src = `data/${p.id}.jpg`; return; }
      const look = { ...decode(encode(profile.look)), ...(profile.look.body === TITINE ? { body: 1 } : {}), ...p.set, ride: 0 }, id = encode(look); later(id, img, () => shoot(look));
    };
    const shoot = (look: ReturnType<typeof decode>) => {
      const k = shift++ % 2; if (pair[k]) pair[k].dress(look); else { pair[k] = new Avatar(look); scene.add(pair[k].root); }
      const model = pair[k]; pair.forEach(a => { a.root.visible = a === model; });
      model.root.rotation.y = -0.5; model.pose({ mode: 'ski', crouch: 0.16, lean: 0, tuck: 0, pole: 0, t: 1 });
      const from = this.renderer.domElement, side = Math.min(from.width, from.height);
      cam.aspect = from.width / from.height; cam.fov = 2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(11)) * from.height / side) * 180 / Math.PI; cam.position.set(0, 1.25, 5.4); cam.lookAt(0, 1.0, 0); cam.updateProjectionMatrix();
      this.display.render(scene, cam); return crop(420);
    };
    const wears = (p: Prize) => profile.look.body !== TITINE && !!p.set && Object.entries(p.set).every(([k, v]) => profile.look[k] === v);
    board.using = p => p.kind === 'snow' ? this.fx.dye === p.id : wears(p);
    board.onPrize = p => {
      if (p.kind === 'place') { this.goToSerre(); return; }
      if (p.set) { profile.put(p.set); career.save(true); return; }
      this.fx.dye = this.fx.dye === p.id ? '' : p.id; try { localStorage.setItem('om.neige', this.fx.dye); } catch { /* stockage refusé */ }
    };
    board.demo = (id, canvas) => {
      this.demo ??= new Demo(); this.demo.onPhase = p => board.beat(p, 0); this.demo.show(id, decode(encode(profile.look)), canvas);
    };
    profile.missing = id => career.missing(id); this.dyeBack();
  }
  private demo: Demo | null = null;
  private get teaching() { return this.state === 'career' && !!this.demo?.on; }
  /** Neige choisie, si le perso l'a gagnée. */
  private dyeBack() { let id = ''; try { id = localStorage.getItem('om.neige') ?? ''; } catch { /* stockage refusé */ } this.fx.dye = PRIZES.some(p => p.kind === 'snow' && p.id === id) && !this.career.missing(id) ? id : ''; }
  private get serreLock() { if (this.story.on || this.story.step === STEPS.length - 1) return this.story.opens('Louret') ? '' : `S'ouvre à ${STEPS[STEPS.length - 1].need} pistes descendues`; const n = this.career.missing(SERRE.id); return n ? `Grade ${gradeName(SERRE)}, encore ${n} succès` : ''; }
  private goToSerre() {
    if (this.serreLock) { this.progress.announce({ title: 'Serre-Eyraud est fermée', sub: this.serreLock, kind: 'lock' }); return; }
    const l = this.lifts.lifts.find(l => l.data.name === 'La Croix du Louret')!;
    this.begin(l.exit.x, l.exit.z, Math.atan2(-l.exitDir.x, -l.exitDir.z)); this.toast('Serre-Eyraud', `${fmt(Math.round(l.exit.y))} m, 530 m à descendre`);
  }

  /** Perso apporté par un lien. */
  private arrive() { if (/^#perso=/.test(location.hash)) void this.progress.receive(location.hash).then(() => { if (this.state !== 'career') { this.careerFrom = this.under; this.setState('career'); } }); }
  private openCareer(tab?: 'stats' | 'story' | 'heroes' | 'ranks') { this.careerFrom = this.state === 'party' ? this.partyFrom : this.state; this.setState('career'); this.progress.open(tab); }
  private barked = 0; private runFor = new Map<string, number>(); private sharedOn: object | null = null; private told = ''; private tellIn = 0; private cloudAt = 0;

  /** Compte ce qui se passe à ski, puis tient les potes et la sauvegarde au courant. */
  private count(dt: number, before: { y: number; s: number }) {
    const { career, skier: sk, curPiste: p } = this, moved = sk.distance - before.s, down = before.y - sk.pos.y;
    if (sk.fallen > 0 || moved < 0 || moved > 6) return;
    if (sk.speed > 1) career.add('time', dt);
    career.add('distance', moved); if (down > 0 && down < 4) career.add('drop', down);
    career.most('speed', Math.floor(sk.speed * 3.6));
    if (sk.airborne) return;
    if (!p && !this.park.contains(sk.pos.x, sk.pos.z) && !this.bigair.contains(sk.pos.x, sk.pos.z)) career.add('powder', moved);
    else if (p?.name && p.kind === 'downhill') { const d = (this.runFor.get(p.name) ?? 0) + moved; this.runFor.set(p.name, d); if (d >= 120 && d - moved < 120) career.count('runs', p.name); }
  }
  private share(dt: number) {
    const { career, crew: { party, friends } } = this;
    career.tick(dt);
    if ((this.tellIn -= dt) > 0) return;
    this.tellIn = 4;
    if (party.status === 'on') {
      let near = 0; for (const f of friends.values()) if (f.present) near++; if (this.state === 'play') career.most('mates', near);
      const now = [...party.players.keys()].sort().join() + JSON.stringify(party.card()); if (now !== this.told) { this.told = now; party.shareCard(); }
    } else this.told = '';
    // compte en ligne : au plus une fois toutes les deux minutes
    if (cloud.ready && career.me.code && this.t > this.cloudAt) { this.cloudAt = this.t + 120; void this.link(); }
  }

  /** Rien entre la caméra et le skieur. */
  private inSight(eye: THREE.Vector3, at: THREE.Vector3) {
    const q = this.v1;
    for (const t of [0.35, 0.6, 0.8, 1]) {
      q.copy(at); q.y += 0.9; q.lerp(eye, t); const over = q.y - this.L.near.height(q.x, q.z);
      if (over < 0.3 || (over < 14 && this.forest.hit(q.x, q.z, 0.7)) || this.buildings.collide(this.v2.copy(q), 0.5)) return false;
    }
    return true;
  }

  /** Actions du panneau des commandes, selon ce que fait le skieur. */
  private actions(): { actions: Command[]; held: Reminder[] } {
    const { mode, ride } = this, on = this.crew.party.shown === 'on', racing = this.race.racing || this.race.held, all: Command[] = [{ label: 'Changer de vue', key: 'camera' }, { label: 'Recentrer la caméra', key: 'camReset' }], held: Reminder[] = [];
    if (mode === 'ski') {
      if (!racing) all.push({ label: 'Sortir le drone', key: 'drone' }, { label: rideOf(this.avatar.look).off, key: 'skis' });
      all.push({ label: racing ? 'Revenir sur la piste' : 'Revenir au départ', key: 'respawn', run: () => { this.sure = true; } });
      if (this.skier.wing.out) held.push(['Tourner, incliner la voile', keys('left', 'right')], ['Prendre de l\'élan, piquer en vol', keys('forward')], ['Schuss', keys('tuck')], ['Tirer : décoller, remonter, arrondir', `${keys('jump')} 1 à 2 s`], ['Freiner, ralentir en vol', keys('brake')], ['Tonneau', `${keys('left')} ${keys('left')} ou ${keys('right')} ${keys('right')}`]);
      else held.push(['Tourner', keys('left', 'right')], [this.form.poles ? 'Pousser sur les bâtons' : 'Prendre de l\'élan', keys('forward')], ['Schuss', keys('tuck')], ['Freiner', keys('brake')], ['Sauter, plus haut si tu tiens', keys('jump')], ['Figure en vol', '← ↑ ↓ →'], ['Pose en vol', `${keys('jump')} tenu, puis ← ↑ ↓ →`]);
    } else if (mode === 'lift') {
      if (ride) all.push({ label: ride.phase === 'approach' ? 'Quitter la file' : ride.tow ? 'Lâcher la perche' : 'Barre du siège', key: 'lift' }, { label: ride.phase === 'approach' ? 'Passer devant' : 'Arriver en haut', key: 'skip' });
      held.push(['Accélérer', keys('fast')]); if (ride?.tow) held.push(['Se déplacer', keys('left', 'right')], ['Sauter', keys('jump')]); else held.push(['Se lever en haut', keys('jump')]);
    } else if (mode === 'walk') {
      all.push({ label: rideOf(this.avatar.look).on, key: 'skis' }, { label: 'Revenir au départ', key: 'respawn' });
      held.push(['Marcher', keys('forward', 'brake', 'left', 'right')], ['Courir', keys('tuck')], ['Agir', keys('lift')], ['Boire ou manger', keys('jump')]);
    } else if (mode === 'outing') {
      all.push({ label: 'Recommencer', key: 'respawn', run: () => { this.sure = true; } }, { label: 'Reprendre les skis', key: 'skis' });
      for (const [what, key] of OUTINGS.find(c => c.id === this.outing!.id)!.how) held.push([what, key]);
    } else if (mode === 'sled') {
      all.push({ label: 'Demander une intervention', key: 'fast' }, { label: 'Reprendre les skis', key: 'skis' }, { label: 'Revenir à la base', key: 'respawn', run: () => { this.sure = true; } });
      held.push(['Accélérer', keys('forward')], ['Freiner, reculer', keys('brake')], ['Tourner', keys('left', 'right')], ['En l\'air, nez haut ou bas', keys('forward', 'brake')], ['Figure en vol', `${keys('jump')} + ← ↑ ↓ →`], ['Avertisseur', keys('jump')], ['Agir sur place', keys('lift')]);
    } else {
      all.push({ label: 'Ranger le drone', key: 'drone' });
      held.push(['Avancer, reculer', keys('forward', 'brake')], ['Tourner', keys('left', 'right')], ['Monter, descendre', keys('jump', 'tuck')], ['Accélérer', keys('fast')]);
    }
    all.push({ label: 'Carte 3D', key: 'map' }, on ? { label: 'Discuter', key: 'chat' } : { label: 'Inviter des potes', run: () => this.openParty() }, { label: 'Progrès', run: () => this.openCareer() }, ...(this.ranks.ready ? [{ label: 'Classements', run: () => this.openCareer('ranks') }] : []), { label: 'Pause', key: 'Escape', run: () => this.setState('pause') });
    held.push(['Regarder autour', 'glisser la souris']);
    return { actions: all, held };
  }

  private openProfile() { this.profileFrom = this.state; this.setState('profile'); this.profile.open(); }
  /** Écran sous les fenêtres ouvertes les unes sur les autres. */
  private get under(): State {
    let s = this.state;
    if (s === 'profile') s = this.profileFrom;
    if (s === 'career') s = this.careerFrom;
    return s === 'options' ? this.optionsFrom : s === 'party' ? this.partyFrom : s === 'race' ? this.raceFrom : s;
  }

  // ------------------------------------------------------------ course entre amis
  private bindRace() {
    this.courses = buildCourses(this.L, this.kickers);
    this.track = new Track((x, z) => this.L.near.height(x, z) + this.snow.surface(x, z, 0.5)); this.scene.add(this.track.group);
    const race = this.race = new Race(this.crew.party, this.courses, uid => {
      if (uid === this.crew.party.me.uid) return this.skier.pos;
      const f = this.crew.friends.get(uid); return f?.present ? f.pos : null;
    });
    const board = this.raceUi = new RaceBoard(race, this.courses, this.map);
    board.onClick = () => { void this.audio.init().then(() => this.audio.applyVolumes()); this.audio.play('click', 0.5); };
    board.onStart = (c, mode: RaceMode) => race.open(c, mode);
    board.onClose = () => this.setState(this.raceFrom);
    board.onSetup = () => this.openRace();
    board.onWinner = (title, sub, mine) => {
      if (mine) this.career.add('wins');
      this.audio.play(mine ? 'cheer' : 'gate', mine ? 0.9 : 0.6);
      if (this.state === 'play') this.toast(title, sub);
    };
    race.notify = (title, sub) => { if (this.state === 'play') this.toast(title, sub); };
    race.onPlace = (c, slot) => {
      // côte à côte, du milieu vers les bords
      const at = c.at(LINE - 1.5), off = Math.ceil(slot / 2) * (slot % 2 ? 2.3 : -2.3);
      board.reset(); this.track.show(c);
      this.lining = true; this.begin(at.x + at.dz * off, at.z - at.dx * off, Math.atan2(at.dx, at.dz), false, true); this.lining = false;
      this.toast(c.name, race.mode === 'time' ? 'Le premier en bas gagne' : 'Le meilleur score de figures gagne');
    };
    race.onCount = left => { this.raceUi.count(left); this.audio.beep(!left); };
    race.onFinish = r => {
      if (r === race.me) { if (!r.out) { this.audio.play('gate', 0.9); this.career.add('races'); } return; }
      race.notify(r.name, r.out ? 'abandonne la course' : race.mode === 'time' ? `arrive en ${clock(r.time, 2)}` : `termine avec ${fmt(r.points)} pts`);
    };
    race.onEnd = () => { this.track.hide(); this.skier.hold = 0; };
    $('party-race').onclick = () => { this.audio.play('click', 0.5); this.openRace(); };
  }

  private openRace() { if (this.state !== 'party') this.raceFrom = this.state; else this.raceFrom = this.partyFrom; this.setState('race'); this.raceUi.open(); }

  /** Remis sur le tracé, là où il a été quitté. */
  private backOnTrack() {
    const r = this.race, me = r.me; if (!me || !r.racing) return;
    const at = r.course!.at(me.progress.s);
    this.skier.place(at.x, at.z, Math.atan2(at.dx, at.dz)); r.strayed = 0;
    this.tricks.clear(); this.gesture.reset(); this.air = this.still = 0; this.snapCamera();
  }

  private updateRace(dt: number) {
    const { race, skier: sk } = this;
    race.update(dt, sk.airborne);
    sk.hold = race.brake;
    let turn = 0;
    if (race.racing) {
      const s = race.me!.progress.s, p = race.course!.at(s + 14), v = this.camera.getWorldDirection(this.v1);
      this.track.update(dt, s);
      turn = Math.atan2(v.x * (p.z - sk.pos.z) - v.z * (p.x - sk.pos.x), v.x * (p.x - sk.pos.x) + v.z * (p.z - sk.pos.z));
    } else this.track.update(dt, LINE);
    this.raceUi.update(dt, turn, this.state === 'play');
  }

  // ------------------------------------------------------------ départs
  startPoints() {
    const L = this.L, out: { name: string; sub: string; alt: number; x: number; z: number; h: number; foot?: boolean }[] = [];
    // front de neige : bas de la remontée la plus proche de Merlette
    const merlette = L.world.places.find(p => p.name === 'Orcières-Merlette') ?? { x: 0, z: 0 };
    const big = this.lifts.lifts.filter(l => l.kind === 'chair' || l.kind === 'gondola');
    const base = big.slice().sort((a, b) => Math.hypot(a.board.x - merlette.x, a.board.z - merlette.z) - Math.hypot(b.board.x - merlette.x, b.board.z - merlette.z))[0];
    const yaw = (l: LiftRuntime) => Math.atan2(-l.exitDir.x, -l.exitDir.z);
    if (base) {
      const p = this.snowfront(base.board);
      out.push({ name: 'Front de neige', sub: `À pied, skis sur l'épaule · pied du ${base.label.toLowerCase()} ${base.data.name}`, alt: base.board.y, x: p.x, z: p.z, h: Math.atan2(base.exitDir.x, base.exitDir.z), foot: true });
    }
    for (const l of big.sort((a, b) => b.exit.y - a.exit.y)) {
      out.push({ name: `Sommet ${l.data.name}`, sub: `Arrivée ${l.label.toLowerCase()} · ${fmt(l.data.length)} m`, alt: l.exit.y, x: l.exit.x, z: l.exit.z, h: yaw(l) });
    }
    return out;
  }

  /** Au pied des pistes : du plat dégagé, à l'écart des gares de remontée. */
  snowfront(board: THREE.Vector3) {
    const p = new THREE.Vector3();
    for (let r = 20; r < 110; r += 5) for (let a = 0; a < 6.28; a += 0.3) {
      p.set(board.x + Math.cos(a) * r, 0, board.z + Math.sin(a) * r);
      const n = this.L.near.normal(p.x, p.z, this.v1, 5);
      if (Math.hypot(n.x, n.z) > 0.14 || !this.pistes.nearest(p.x, p.z)) continue;
      if (this.buildings.collide(p.clone(), 9) || this.forest.hit(p.x, p.z, 6) || this.rocks.hit(p.x, p.z, 4)) continue;
      if (this.lifts.lifts.some(l => Math.min(Math.hypot(l.board.x - p.x, l.board.z - p.z), Math.hypot(l.exit.x - p.x, l.exit.z - p.z)) < 19)) continue;
      return p;
    }
    return this.freeSpot(board.x, board.z);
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
      b.onclick = () => { this.audio.play('click', 0.6); this.begin(s.x, s.z, s.h, false, false, s.foot); };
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
    freestyle.innerHTML = '<div><b>Snowpark · Freestyle</b><small>Trois tremplins pour travailler tes figures</small></div><span>Figures</span>';
    freestyle.onclick = () => this.begin(this.park.start.x, this.park.start.z, this.park.heading);
    box.insertBefore(freestyle, box.children[2]);
    const big = document.createElement('button');
    big.className = 'start';
    big.innerHTML = '<div><b>Le Grand Saut</b><small>Quatre secondes en l\'air pour enchaîner tes figures</small></div><span>Figures</span>';
    big.onclick = () => this.begin(this.bigair.start.x, this.bigair.start.z, this.bigair.heading);
    box.insertBefore(big, box.children[2]);
    const line = document.createElement('button');
    line.className = 'start';
    line.innerHTML = '<div><b>La Grande Ligne</b><small>Une avalanche aux trousses, huit passages d\'une traite</small></div><span>Engagé</span>';
    line.onclick = () => this.goToLine();
    box.insertBefore(line, box.children[2]);
    const lunch = document.createElement('button');
    lunch.className = 'start';
    lunch.innerHTML = '<div><b>Restaurant de Rocherousse</b><small>Bière, frites et panini en terrasse face au soleil</small></div><span>2 280 m</span>';
    lunch.onclick = () => this.goToChalet();
    box.insertBefore(lunch, box.children[5]);
    const next = document.createElement('button'), shut = this.serreLock;
    next.className = shut ? 'start locked' : 'start';
    next.innerHTML = '<div><b>Serre-Eyraud</b><small></small></div><span></span>';
    next.querySelector('small')!.textContent = shut || 'La petite station voisine, départ au sommet'; next.querySelector('span')!.textContent = shut ? 'À débloquer' : '1 995 m';
    next.onclick = () => this.goToSerre();
    box.insertBefore(next, box.children[6]);
  }

  private goToLine() { this.begin(this.line.start.x, this.line.start.z, this.line.heading); }

  /** `race` : départ de course ; la première mesure qui suit, faussée par le chargement du décor, est ignorée. */
  begin(x: number, z: number, h: number, race = false, exact = false, foot = false) {
    this.storyHour = stationHour(); void this.meteo.refresh();
    this.story.descents.drop(); this.story.exposed = ''; this.weather.clear(); if (!this.arming) this.endTrial();
    if (this.race.active && !this.lining) { if (this.race.me?.done) this.raceUi.dismiss(); else this.race.quit(); }
    if (this.mode === 'walk') this.offFoot();
    if (this.mode === 'drone') this.stopDrone();
    if (this.mode === 'sled') this.stopSled();
    this.stopOuting();
    this.slalom.reset(race);
    const { park, bigair, line } = this, bigStart = x === bigair.start.x && z === bigair.start.z, lineStart = x === line.start.x && z === line.start.z, parkStart = bigStart || lineStart || (x === park.start.x && z === park.start.z);
    this.tricks.reset(); this.gesture.reset(); this.passes.reset(); this.saga.reset(); this.hold = Math.max(this.hold, 1);
    this.air = this.still = 0;
    this.jumpReadout = 0;
    if (this.ride) this.ride.lift.mult = 1;
    this.tandem.reset();
    $('ride').classList.add('hidden');
    this.respawn = { x, z, h, foot };
    this.mode = 'ski'; this.ride = null;
    if (foot) {
      this.skier.place(x, z, h);
      this.setState('play');
      this.onFoot();
      this.toast('Orcières Merlette', 'Chausse tes skis quand tu es prêt');
      return;
    }
    // départ sur une pente : descendre jusqu'à trouver un peu d'inclinaison
    for (let k = 0; !race && !parkStart && !exact && k < 30; k++) {
      const n = this.L.near.normal(x, z, this.v1, 3);
      if (Math.hypot(n.x, n.z) > 0.12) break;
      const l = Math.hypot(n.x, n.z) || 1;
      const nx = x + n.x / l * 3, nz = z + n.z / l * 3;
      if (this.buildings.collide(new THREE.Vector3(nx, 0, nz), 3)) break;
      x = nx; z = nz;
    }
    this.skier.place(x, z, race || parkStart || exact ? h : this.downhillHeading(x, z, h));
    this.snapCamera();
    this.setState('play');
    if (bigStart) this.toast('Le Grand Saut', TOUCH ? 'Tout droit, puis enchaîne les gestes en l\'air' : 'Tout schuss, puis enchaîne les figures en l\'air');
    else if (lineStart) this.toast('La Grande Ligne', 'Suis les bambous, saute la corniche');
    else if (parkStart) this.toast('Snowpark', 'Garde le cap · Décollage automatique');
    else this.toast(race ? 'Slalom du Goulet' : 'Orcières Merlette', race ? this.slalom.label : 'Bonne glisse');
    this.faint = !race && !bigStart && !lineStart && !parkStart;   // l'annonce du lieu précis la remplace aussitôt
  }

  /** Rejoint un ami : à côté de lui, sur son siège s'il reste une place, sinon en haut de sa remontée. */
  private join(f: import('./net/friends').Friend) {
    const l = f.lift, name = f.player.name;
    if (this.sitWith(f)) { this.toast(name, 'est assis à côté de toi'); return; }
    if (l) this.begin(l.exit.x, l.exit.z, Math.atan2(-l.exitDir.x, -l.exitDir.z));
    else {
      const p = f.pos.clone().add(this.v1.set(Math.cos(f.heading) * 3 - Math.sin(f.heading) * 3, 0, -Math.sin(f.heading) * 3 - Math.cos(f.heading) * 3));
      this.buildings.collide(p, 1.5);
      this.begin(p.x, p.z, f.heading, false, true);
    }
    this.toast(name, l ? `arrive par ${l.label.toLowerCase()} ${l.data.name}` : 'est juste devant toi');
  }

  /** S'assoit sur le siège d'un ami, s'il reste une place et assez de trajet. */
  private sitWith(f: import('./net/friends').Friend) {
    const k = f.riding, l = k && this.lifts.lifts[k.lift];
    if (!k || !l || k.waiting || (l.kind !== 'chair' && l.kind !== 'gondola') || k.s < l.sBoard || k.s > l.up.length - 80) return false;
    const taken = this.crew.aboard(l, f.guest?.s ?? k.s).map(m => m.guest!.slot);
    const slot = Array.from({ length: l.data.occupancy }, (_, i) => i).filter(i => !taken.includes(i)).sort((a, b) => Math.abs(a - k.slot) - Math.abs(b - k.slot))[0];
    if (slot === undefined) return false;
    const bar = f.guest?.bar ?? 0, p = l.up.at(k.s, new THREE.Vector3(), this.dir);
    this.begin(p.x, p.z, Math.atan2(this.dir.x, this.dir.z), false, true);
    this.board(l);
    const r = this.ride!, { idx } = this.lifts.closest(l, k.s);
    this.lifts.setCarrier(l, idx, k.s);
    Object.assign(r, { phase: 'ride', idx, slot, sR: k.s, t: 1, sit: 1, bar: bar > 0.5 ? 1 : 0 });
    this.mateBar = r.bar;
    this.updateRide(0);
    this.snapCamera();
    return true;
  }

  /** Ce que les autres joueurs voient de nous. */
  private local(): Local {
    const r = this.ride, sk = this.skier, walk = this.mode === 'walk', gear = this.visit.gear;
    const rests = walk && this.chalet && Math.hypot(this.visit.pos.x - this.chalet.group.position.x, this.visit.pos.z - this.chalet.group.position.z) < 22;
    return {
      avatar: this.avatar, pieces: gear.pieces, loose: gear.group.visible,
      activity: this.mode === 'outing' ? 2 : this.mode === 'sled' ? 7 : this.mode === 'drone' ? 3 : rests ? 6 : walk ? 2 : r ? 1 : sk.fallen > 0 ? 5 : sk.airborne ? 4 : 0,
      speed: walk ? 0 : sk.speed, paused: this.state !== 'play', away: this.under === 'menu',
      ride: r && { lift: this.lifts.lifts.indexOf(r.lift), s: r.lift.carriers ? this.lifts.carrierS(r.lift, r.idx) % this.lifts.loopLen(r.lift) : r.sR, slot: r.slot, bar: r.bar, waiting: r.phase === 'approach', fast: r.fast, hook: r.phase === 'ride' ? r.tow?.hook : undefined },
    };
  }

  /** Devant l'entrée du restaurant, skis aux pieds. */
  goToChalet() {
    const p = toWorld(-13, 0, 21), h = worldHeading(2.75);
    this.begin(p.x, p.z, h, false, true);
    this.toast('Rocherousse', 'Déchausse devant le restaurant');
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
    const panels = ['story', 'play', 'fun', 'rescue', 'credits'];
    $('me').onclick = () => { this.audio.play('click', 0.5); this.hello.open(); };
    document.querySelectorAll<HTMLButtonElement>('.menu-nav button').forEach(b => b.onclick = () => {
      this.audio.init().then(() => this.audio.applyVolumes());
      this.audio.play('click', 0.5);
      const a = b.dataset.action!;
      if (a === 'options') { this.openOptions(); return; }
      if (a === 'party') { this.openParty(); return; }
      if (a === 'profile') { this.openProfile(); return; }
      if (a === 'career') { this.openCareer(); return; }
      if (a === 'race') { this.openRace(); return; }
      document.querySelectorAll('.menu-nav button').forEach(x => x.classList.toggle('on', x === b));
      if (a === 'play') { this.story.on = false; this.redraw(); this.buildStarts(); $('free-sky').replaceChildren(skyControls(() => this.meteo.sky, () => this.audio.play('click', 0.4), true)); }
      if (a === 'fun') this.funBoard.menu($('fun-body'), (id, o) => void this.goOuting(id, o), () => { void this.rescue.load(); this.sos.menu($('rescue-body'), (base, calls) => void this.goRescue(base, calls), this.career.me.stats); $('panel-fun').classList.add('hidden'); $('panel-rescue').classList.remove('hidden'); });
      if (a === 'story') { this.story.on = true; this.storyHour = stationHour(); void this.meteo.refresh(); this.redraw(); this.tale.menu(); }
      for (const p of panels) $(`panel-${p}`).classList.toggle('hidden', p !== a);
      $('live').classList.add('hidden');
    });
    // flèches du clavier : d'une ligne à l'autre
    $('pause').onkeydown = e => {
      const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!step) return;
      const all = [...document.querySelectorAll<HTMLElement>('.pause-box button')].filter(b => b.offsetParent), i = all.indexOf(document.activeElement as HTMLElement);
      all[(i + step + all.length) % all.length].focus();
    };
    document.querySelectorAll<HTMLButtonElement>('.pause-box [data-action]').forEach(b => b.onclick = () => {
      this.audio.play('click', 0.5);
      const a = b.dataset.action;
      if (a === 'resume') this.setState('play');
      if (a === 'options') this.openOptions();
      if (a === 'sky') this.openOptions('sky');
      if (a === 'map') this.setState('map');
      if (a === 'party') this.openParty();
      if (a === 'profile') this.openProfile();
      if (a === 'career') this.openCareer();
      if (a === 'tale') this.openCareer('story');
      if (a === 'race') this.openRace();
      if (a === 'forfeit') { this.race.quit(); this.setState('play'); }
      if (a === 'respawn' && this.outing) { void this.goOuting(this.outing.id, this.outing.option); return; }
      if (a === 'respawn' && this.mode === 'sled') { void this.goRescue(this.rescue.home, this.rescue.calls); return; }
      if (a === 'respawn' && this.race.racing) { this.backOnTrack(); this.setState('play'); }
      else if (a === 'respawn' && this.trial.phase !== 'off') this.toTrial(this.trial.name);
      else if (a === 'respawn') { this.begin(this.respawn.x, this.respawn.z, this.respawn.h, this.slalom.active, false, this.respawn.foot); }
      if (a === 'quit') this.setState('menu');
    });
    document.querySelectorAll<HTMLButtonElement>('#opt-tabs button').forEach(b => b.onclick = () => {
      this.audio.play('click', 0.4);
      document.querySelectorAll('#opt-tabs button').forEach(x => x.classList.toggle('on', x === b));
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
    if (this.compass && !TOUCH) this.compass.press = keyLabel(settings.bindings.jump[0]);
    this.commands?.label();
    if (this.atmo) this.atmo.sun.castShadow = settings.shadows;
    if (!settings.adaptive || this.pixelScale > maxScale()) this.setScale(maxScale());
    $('ride-hint').innerHTML = `${kbd('fast')} accélérer · ${kbd('skip')} arriver en haut · glisser la souris : regarder autour`;
  }

  openParty() { this.partyFrom = this.state; this.setState('party'); }

  openOptions(tab = '') {
    if (this.state !== 'options') this.optionsFrom = this.state;
    this.setState('options'); if (tab) document.querySelectorAll<HTMLElement>('#opt-tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    const on = document.querySelector<HTMLButtonElement>('#opt-tabs button.on')!;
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
    const toggle = (label: string, key: BoolKey, then = () => { }) => {
      const b = document.createElement('button'); b.className = 'switch'; b.setAttribute('role', 'switch');
      const sync = () => { b.setAttribute('aria-checked', String(settings[key])); b.textContent = settings[key] ? 'Oui' : 'Non'; };
      b.onclick = () => { settings[key] = !settings[key]; sync(); saveSettings(); then(); this.audio.play('click', 0.3); };
      sync(); row(label, b);
    };
    const hint = (text: string) => { const p = document.createElement('p'); p.className = 'hint'; p.textContent = text; body.append(p); };
    const pct = (v: number) => `${Math.round(v * 100)} %`;
    if (tab === 'sky') {
      if (this.story.on) { body.append(skyCard(this.meteo.sky, this.storyHour)); hint('En mode histoire, le ciel suit la vraie météo de la station. En mode libre, tu choisis le temps et l\'heure.'); }
      else body.append(skyControls(() => this.meteo.sky, () => this.audio.play('click', 0.4)));
    } else if (tab === 'gfx') {
      const q = document.createElement('select');
      q.innerHTML = '<option value="0">Légère' + (TOUCH ? ' · conseillée sur téléphone' : '') + '</option><option value="1">Équilibrée</option><option value="2">Élevée</option>';
      q.value = String(settings.quality);
      const reload = document.createElement('button'); reload.className = 'link'; reload.textContent = 'Recharger'; reload.hidden = true;
      q.onchange = () => { settings.quality = +q.value; saveSettings(); reload.hidden = settings.quality === Q; };
      reload.onclick = () => location.reload();
      row('Qualité (forêt, anticrénelage)', q, reload);
      slider('Résolution de rendu', 'renderScale', 0.5, 1, 0.05, pct);
      const f = document.createElement('select');
      f.innerHTML = `<option value="30">30 · économise la batterie</option><option value="60">60</option><option value="0">Celles de l'écran</option>`;
      f.value = String(settings.fps); f.onchange = () => { settings.fps = +f.value; saveSettings(); };
      row('Images par seconde', f);
      toggle('Résolution adaptative', 'adaptive');
      toggle('Afficher les performances', 'showPerf');
      toggle('Ombres', 'shadows');
      if (Q) { toggle('Reflets, rayons et creux ombrés', 'polish'); slider('Flou de mouvement', 'blur', 0, 1, 0.05, pct); }
      toggle('Bordures de piste lumineuses', 'pisteHelpers');
      slider('Champ de vision', 'fov', 50, 90, 1, v => `${v}°`);
      slider('Effets de vitesse', 'speedFx', 0, 1.5, 0.05, pct);
      slider('Secousses dans le masque', 'headFx', 0, 1.5, 0.05, pct);
      toggle('Ralenti pendant les chutes', 'slowFall');
      toggle('Ralenti et caméras sur les belles figures', 'slowTrick');
      toggle('Ivresse après une bière', 'tipsy');
      if (this.ranks.ready) toggle('Apparaître dans les classements', 'ranks', () => void this.ranks.sync());
      toggle('Verglas, jour blanc et vent en mode histoire', 'wild');
      hint('La qualité s\'applique au rechargement. La résolution adaptative baisse la définition quand le jeu ralentit. Si l\'appareil chauffe, choisir 30 images par seconde.');
    } else if (tab === 'cam') {
      slider('Distance de la caméra', 'camDistance', 0.5, 3, 0.05, v => `× ${v.toFixed(2).replace('.', ',')}`);
      slider('Sensibilité de la souris', 'mouseSens', 0.2, 3, 0.05, pct);
      toggle('Inverser l\'axe vertical', 'invertY');
      toggle('Recentrage automatique', 'camAutoCenter');
      hint(`Glisser avec la souris (ou stick droit) pour tourner autour du skieur, molette pour la distance, ${keyLabel(settings.bindings.camReset[0])} pour recentrer, ${keyLabel(settings.bindings.camera[0])} pour changer de vue.`);
    } else if (tab === 'keys' && TOUCH) {
      slider('Taille des boutons', 'touchSize', 0.8, 1.3, 0.05, pct);
      slider('Opacité des boutons', 'touchOpacity', 0.3, 1, 0.05, pct);
      slider('Vitesse du regard', 'mouseSens', 0.2, 3, 0.05, pct);
      slider('Réactivité de la direction', 'steerSens', 0.5, 2, 0.05, pct);
      toggle('Manche à droite (gaucher)', 'touchSwap');
      hint('Manche : gauche et droite pour virer, vers le haut pour pousser, à fond pour le schuss ou courir, vers le bas pour freiner. Glisse ailleurs sur l\'écran pour regarder, écarte deux doigts pour rapprocher la caméra. En l\'air, glisse le pouce droit vers une figure, laisse-le posé pour une pose, ou touche brièvement pour une figure automatique.');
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
      hint('Cliquer une touche puis appuyer sur la nouvelle ; Retour efface, Échap annule. Manette : stick gauche, gâchette droite (schuss), gauche (frein), A sauter, B remontée, X bâtons, stick droit caméra, croix bas chausser. En vol : X, B, Y et clic du stick droit pour les rotations, A et croix pour les figures tenues. Au clavier, pendant un grand saut, les touches de direction lancent les rotations (deux ensemble : Cork 720) ; la touche de saut, tenue, fait une pose que les directions changent ; brève, elle laisse le jeu choisir.');
    } else {
      slider('Volume général', 'master', 0, 1, 0.05, pct);
      slider('Effets (glisse, vent, remontées)', 'sfx', 0, 1.5, 0.05, pct);
      slider('Ambiance (station, montagne)', 'ambience', 0, 1.5, 0.05, pct);
      slider('Musique du menu', 'music', 0, 1, 0.05, pct);
    }
  }

  setState(s: State) {
    // retour au menu : on y voit d'abord qui est en ligne
    if (s === 'menu' && (this.state === 'play' || this.state === 'pause')) { for (const p of ['story', 'play', 'fun', 'rescue', 'credits']) $(`panel-${p}`).classList.add('hidden'); $('live').classList.remove('hidden'); document.querySelectorAll('.menu-nav button.on').forEach(b => b.classList.remove('on')); }
    if (s === 'menu' && this.mode === 'drone') this.stopDrone();
    if (s === 'menu' && this.mode === 'sled') this.stopSled();
    if (s === 'menu') this.stopOuting();
    if (s === 'menu' && this.race?.active) this.race.quit();
    if (s !== 'play') { this.pad?.release(); this.crew?.rest(); }
    else if (this.state === 'menu' || this.state === 'party' || this.state === 'race' || this.state === 'pause') void this.pad?.immerse();
    this.state = s;
    $('menu').classList.toggle('hidden', s !== 'menu');
    $('hud').classList.toggle('hidden', s !== 'play');
    $('crew').onclick = TOUCH ? () => this.openParty() : null;
    $('pause').classList.toggle('hidden', s !== 'pause');
    $('bigmap').classList.toggle('hidden', s !== 'map');
    $('options').classList.toggle('hidden', s !== 'options');
    $('party').classList.toggle('hidden', s !== 'party');
    $('profile').classList.toggle('hidden', s !== 'profile');
    $('career').classList.toggle('hidden', s !== 'career');
    $('race-setup').classList.toggle('hidden', s !== 'race');
    document.body.classList.toggle('paused', s === 'pause'); this.aside();
    if (s === 'pause') {
      const { racing, held } = this.race; this.summary();
      document.querySelector<HTMLElement>('.pause-box [data-action=forfeit]')!.hidden = !racing && !held;
      const back = document.querySelector<HTMLElement>('.pause-box [data-action=respawn]')!; back.hidden = held; $('pause-back').textContent = this.outing ? 'Recommencer l\'activité' : this.mode === 'sled' ? 'Revenir à la base' : this.trial.phase !== 'off' ? 'Recommencer le chrono' : racing ? 'Revenir sur la piste' : 'Revenir au départ';
      if (!TOUCH) document.querySelector<HTMLElement>('.pause-box .go')!.focus();
    }
    // Échap : on coupe les sons du jeu (la musique du menu reste)
    this.audio.setPaused(s !== 'play' && this.under !== 'menu');
    if (s === 'map') this.openMap();
    if (s === 'menu' || s === 'party') this.lounge?.lobby.refresh();
    if (s === 'menu') this.updates?.settle();
  }

  /** En pause, le skieur est recentré dans la place laissée par le menu. */
  private aside() {
    if (!this.camera) return;
    const wide = this.state === 'pause' ? document.querySelector('.pause-box')!.clientWidth : 0;
    if (wide && innerWidth - wide > 260) this.camera.setViewOffset(innerWidth, innerHeight, -wide / 2, 0, innerWidth, innerHeight); else this.camera.clearViewOffset();
  }

  /** Où l'on est et la sortie en cours, en tête du menu pause. */
  private summary() {
    const sk = this.skier, p = this.curPiste, lift = this.ride?.lift, foot = this.mode === 'walk', big = !lift && !foot && this.bigair.contains(sk.pos.x, sk.pos.z), park = big || (!lift && !foot && this.park.contains(sk.pos.x, sk.pos.z)), on = !lift && !foot && !park && p;
    $('pause-place').textContent = this.outing ? OUTINGS.find(c => c.id === this.outing!.id)!.name : this.mode === 'sled' ? 'Secours' : lift ? lift.data.name : foot ? 'À pied' : big ? 'Le Grand Saut' : park ? 'Snowpark' : on ? p.name ?? (p.kind === 'connection' ? 'Liaison' : 'Piste') : 'Hors-piste';
    $('pause-where').textContent = `${this.outing ? 'Activité' : this.mode === 'sled' ? 'Motoneige' : lift ? lift.label : foot ? 'Skis déchaussés' : park ? 'Freestyle' : on ? p.kind === 'connection' ? 'Liaison' : `Piste ${DIFF_NAME[p.difficulty].toLowerCase()}` : 'Neige non damée'} · ${fmt(Math.round(this.here.y))} m`;
    $('pause-mark').style.setProperty('--c', on ? DIFF_COLOR[p.difficulty] : park ? '#35caff' : 'transparent');
    const stat = (label: string, value: string, unit: string) => { const d = document.createElement('div'), t = document.createElement('dt'), v = document.createElement('dd'), u = document.createElement('small'); t.textContent = label; u.textContent = unit; v.append(value, u); d.append(t, v); return d; };
    $('pause-stats').replaceChildren(stat('Distance', fmt(sk.distance / 1000, 1), 'km'), stat('Vitesse max', fmt(Math.round(sk.maxSpeed * 3.6)), 'km/h'), stat('Figures', fmt(this.tricks.points), 'pts'));
    $('pause-map').textContent = this.tale.mapKey = keyLabel(settings.bindings.map[0]); this.timed.key = $('pause-respawn').textContent = keyLabel(settings.bindings.respawn[0]);
    document.querySelector<HTMLElement>('.pause-box [data-action=tale]')!.hidden = !this.story.on; $('pause-tale').textContent = `${this.story.down} / ${TOTAL} pistes`;
    $('pause-feats').textContent = `${this.career.done} / ${this.career.feats.length}`;
    const { party } = this.crew, n = party.players.size; $('pause-crew').textContent = party.shown !== 'on' ? '' : n ? `${n} avec toi` : 'en attente'; if (party.shown !== 'on') $('pause-crew').textContent = this.lounge.summary;
  }

  private pending: [string, string] | null = null; private faint = false;
  /** Annonce en haut de l'écran. La précédente reste le temps d'être lue. */
  toast(title: string, sub = '', now = false) {
    if (!now && !this.faint && this.toastTimer > 1.4 && title !== $('toast').firstChild?.textContent) { this.pending = [title, sub]; return; }
    this.pending = null; this.faint = false;
    const t = $('toast'); t.innerHTML = ''; t.append(title);
    if (sub) { const s = document.createElement('small'); s.textContent = sub; t.append(s); }
    t.classList.add('show'); this.toastTimer = 2.6;
  }
  private toasting(dt: number) {
    if (this.toastTimer <= 0) return;
    this.toastTimer -= dt;
    if (this.pending && this.toastTimer <= 1.4) { const [title, sub] = this.pending; this.toast(title, sub); }
    else if (this.toastTimer <= 0) $('toast').classList.remove('show');
  }

  // ------------------------------------------------------------ grande carte
  bindBigMap() {
    $('mini').onclick = () => { this.audio.play('click', 0.5); this.setState('map'); };
    $('map-close').onclick = () => this.setState('play');
    $('map-legend').innerHTML = DIFF_NAME.slice(0, 4).map((n, i) => `<span style="--c:${DIFF_COLOR[i]}">${n}</span>`).join('');
  }

  /** `entering` : on arrive sur le plan ; sinon on vient d'y changer de mode. */
  openMap(entering = true) {
    if (entering) this.tale.hide(); this.redraw();
    document.querySelector('#map-close kbd')!.textContent = keyLabel(settings.bindings.map[0]);
    // construite à la première ouverture
    if (!this.relief) {
      this.relief = new Map3D(this.L, this.lifts.lifts, this.map, [this.buildings.mesh, this.town], this.chalet, this.bigair.start, this.line.spot(260), new THREE.Vector3(...this.L.world.sun), $('map-view'), $('map-tags'));
      this.relief.guide = s => this.guide(s); this.relief.patrol(this.rescue.bases); this.relief.fun(OUTINGS.map(c => ({ id: c.id, name: c.name, sub: c.tag, ...this.outings.get(c.id)!.gate }))); this.relief.onReveal = () => this.audio.play('cheer', 0.6);
      this.relief.closed = d => this.story.on && ('base' in d || 'outing' in d ? true : 'jump' in d ? !this.story.spot('jump') : 'line' in d ? !this.story.spot('line') : 'restaurant' in d ? !this.story.opens('Rocherousse') : 'serre' in d ? !this.story.opens('Louret') : false);
      this.relief.onGo = d => {
        this.audio.play('click', 0.6);
        if ('outing' in d) { void this.goOuting(d.outing); return; }
        if ('base' in d) { void this.goRescue(d.base, this.rescue.calls); return; }
        if ('restaurant' in d) { this.goToChalet(); return; }
        if ('serre' in d) { this.goToSerre(); return; }
        const spot = 'spot' in d ? d.spot : 'lift' in d ? d.lift.board : 'run' in d ? { x: d.run.pts[0][0], z: d.run.pts[0][1] } : null;
        if (spot && inSerre(spot.x, spot.z) && this.serreLock) { this.goToSerre(); return; }
        if ('line' in d) { this.goToLine(); return; }
        if ('jump' in d) { this.begin(this.bigair.start.x, this.bigair.start.z, this.bigair.heading); return; }
        if ('friend' in d) { this.join(d.friend); return; }
        if ('run' in d) { this.atTop(d.run); return; }
        if ('spot' in d) { this.dropAt(d.spot); return; }
        this.toQueue(d.lift);
      };
    }
    const p = this.mode === 'walk' ? this.visit.pos : this.skier.pos;
    this.relief.lock(this.serreLock); this.relief.aid(this.mode === 'sled' ? this.rescue.target : null, this.rescue.phase === 'back' ? this.rescue.post.name : this.rescue.mission?.case.title ?? '');
    this.relief.open(p, this.mode === 'walk' ? this.visit.heading : this.skier.heading, this.mode === 'drone' ? this.drone.pos : null);
    const { story } = this, { on, tale, step } = story, bar = $('map-tale'); document.querySelectorAll<HTMLElement>('#map-mode button').forEach(b => { const mine = (b.dataset.mode === 'story') === on; b.classList.toggle('on', mine); b.setAttribute('aria-checked', String(mine)); });
    bar.hidden = !on; $('map-help').hidden = on;
    if (on) { bar.innerHTML = `<b>${story.down} / ${TOTAL} pistes</b><b>${starRow(1).slice(0, starRow(1).indexOf('</svg>') + 6)}${story.stars}</b><span></span>`; bar.lastElementChild!.textContent = story.next ? `${story.next.lifts[0]} dans ${story.left} piste${story.left > 1 ? 's' : ''}` : 'Toutes les remontées sont ouvertes'; }
    // ce qui a ouvert depuis la dernière visite se dessine sous les yeux
    if (on && step > tale.shown) { const since = STEPS.slice(tale.shown + 1, step + 1); tale.shown = step; this.career.touch(); this.relief.reveal(STEPS[step].lifts[0], since.flatMap(s => s.runs)); }
  }

  /** Ni sapin, ni rocher, ni mur à moins de `r` mètres. */
  private clear(x: number, z: number, r: number) {
    const q = this.v2, y = this.L.near.height(x, z);
    return !this.forest.hit(x, z, r) && !this.rocks.hit(x, z, r) && !this.lifts.shed(x, z, r) && !this.line.hit(q.set(x, y, z), r) && !this.buildings.collide(q.set(x, y, z), r);
  }

  /** Départ au point choisi sur le plan, ou juste à côté si un sapin, un rocher ou un mur occupe la place. */
  private dropAt({ x, z, run }: Spot) {
    const hf = this.L.near, free = (x: number, z: number) => this.clear(x, z, 1.6);
    look: for (let r = 0; r <= 60; r += 2) for (let i = 0, n = r ? Math.ceil(r * 1.6) + 6 : 1; i < n; i++) { const a = i / n * Math.PI * 2, X = x + Math.sin(a) * r, Z = z + Math.cos(a) * r; if (free(X, Z)) { x = X; z = Z; break look; } }
    const n = hf.normal(x, z, this.v1, 6), h = Math.hypot(n.x, n.z) < 0.05 ? this.skier.heading : Math.atan2(n.x, n.z);
    this.begin(x, z, h, false, true);
    this.toast(run ? run.name ?? 'Piste sans nom' : 'Hors-piste', `Départ à ${fmt(Math.round(hf.height(x, z)))} m`);
  }

  /** Départ en haut d'une piste, d'après le plus élevé de ses tronçons. */
  private atTop(picked: Piste) {
    const hf = this.L.near, parts = picked.name ? this.L.world.pistes.filter(p => p.name === picked.name) : [picked];
    let top = -Infinity, line = picked.pts;
    for (const { pts, area } of parts) for (let i = 0; i < pts.length; i += area ? 1 : Math.max(1, pts.length - 1)) {
      const y = hf.smooth(pts[i][0], pts[i][1]); if (y <= top) continue;
      // un secteur est un contour : on part du bord vers son centre
      top = y; line = area ? [pts[i], [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length]] : i ? pts.slice().reverse() : pts;
    }
    let left = 6, x = line[0][0], z = line[0][1], h = 0;
    for (let i = 1; i < line.length && left > 0; i++) {
      const dx = line[i][0] - x, dz = line[i][1] - z, l = Math.hypot(dx, dz); if (l < 0.1) continue;
      const k = Math.min(1, left / l); x += dx * k; z += dz * k; h = Math.atan2(dx, dz); left -= l;
    }
    this.begin(x, z, h, false, true);
    this.toast(picked.kind === 'connection' && !picked.name ? 'Liaison' : picked.name ?? 'Piste sans nom', `Piste ${DIFF_NAME[picked.difficulty].toLowerCase()} · départ à ${fmt(Math.round(top))} m`);
  }

  // ------------------------------------------------------------ boucle
  frame() {
    this.clock.update(); const raw = this.clock.getDelta(); const dt = Math.min(0.05, raw);
    this.t += dt;
    if (this.dim || this.goal !== this.paced) { this.fpsAcc = this.fpsN = this.late = this.work = this.worst = 0; this.paced = this.goal; } else { this.fpsAcc += raw; this.fpsN++; if (raw * Math.min(60, this.goal) > 1.5) this.late++; }
    if (this.fpsAcc > 2) { this.fps = this.fpsN / this.fpsAcc; this.jerk = this.late / this.fpsN; this.report(); this.fpsAcc = this.fpsN = this.late = 0; this.adaptResolution(); }
    const began = performance.now();
    this.input.update(dt);
    const inp = this.input;

    if (inp.hitCode('Escape')) {
      if (this.hello.shown) this.hello.close(); else
      if (this.crew.open && !TOUCH) this.crew.hush();
      else if (this.state === 'career') this.setState(this.careerFrom);
      else if (this.state === 'play' && this.commands?.open) this.commands.toggle(false);
      else if (this.state === 'play') this.setState('pause');
      else if (this.state === 'pause' || this.state === 'map') this.setState('play');
      else if (this.state === 'options') this.closeOptions();
      else if (this.state === 'party') this.setState(this.partyFrom);
      else if (this.state === 'profile') this.setState(this.profileFrom);
      else if (this.state === 'race') this.setState(this.raceFrom);
    }
    if (inp.hit('map') && (this.state === 'play' || this.state === 'map')) this.setState(this.state === 'map' ? 'play' : 'map');

    if (this.state === 'play') { if (inp.hit('help')) this.commands?.toggle(); this.commands?.update(); }

    this.updateRace(dt); this.share(dt); this.updateLeap(dt);
    if (this.state === 'profile') {
      this.crew.send(dt, () => this.local());
      this.crew.update(dt, this.here, this.tracks);
      this.profile.update(dt, innerWidth, innerHeight);
      this.updateAudio(dt);
      this.display.render(this.profile.scene, this.profile.camera);
      inp.endFrame();
      return;
    }
    // l'écran des progrès couvre tout : seule la démonstration est dessinée
    if (this.state === 'career') {
      this.crew.send(dt, () => this.local());
      this.crew.update(dt, this.here, this.tracks);
      this.updateAudio(dt);
      if (this.teaching) {
        const demo = this.demo!; demo.update(dt); this.progress.beat(demo.phase, demo.charge); demo.frame(innerWidth, innerHeight);
        this.display.render(demo.scene, demo.camera); demo.copy(this.renderer.domElement);
      } else this.darkroom.shift()?.();
      inp.endFrame();
      return;
    }
    if (this.state === 'map') {
      this.crew.send(dt, () => this.local());
      this.crew.update(dt, this.here, this.tracks);
      this.relief!.mates(this.crew.marks);
      this.relief!.update(dt, innerWidth, innerHeight);
      this.updateAudio(dt);
      this.display.render(this.relief!.scene, this.relief!.camera);
      inp.endFrame();
      return;
    }

    if (this.state === 'play' || this.state === 'menu') this.lifts.advance(dt, this.ride?.lift);
    if (this.state === 'play' && !(TOUCH && UPRIGHT.matches)) { this.real = dt; this.updatePlay(this.pace(dt)); this.reel(dt); }
    else if (this.under === 'menu') { this.updateMenuCam(dt); if (this.canopy) this.canopy.group.visible = false; }

    const ride = this.ride?.phase === 'ride' ? this.ride : null;
    if (this.loosePole && (this.state !== 'play' || !this.loosePole.recoil(dt))) this.loosePole = null;
    this.crew.send(dt, () => this.local());
    this.crew.update(dt, this.here, this.tracks);
    this.details.update(this.camera.position);
    updateTiles(this.camera.position); this.fronts.update(this.camera.position); this.view3d.set(this.camera);
    this.lifts.update(this.camera.position, ride ? { lift: ride.lift, idx: ride.idx, hook: ride.tow?.hook, bar: ride.tow ? undefined : ride.bar }
      : this.loosePole && { lift: this.loosePole.lift, idx: this.loosePole.idx, hook: this.loosePole.hook }, this.view3d);
    if (this.state === 'play') {
      this.crew.label(this.camera, this.here, this.mode === 'drone' ? null : this.avatar.root.position);
      this.crew.talk(dt);
      this.pad?.update(this.padMode, { drink: this.visit.level > 0, eat: this.visit.item !== 'beer', chat: this.crew.party.shown === 'on' });
    }
    if (inp.hit('chat') && (this.state === 'play' || this.state === 'pause')) this.crew.toggle();
    const focus = this.under === 'menu' ? this.camLook : this.here;
    if (this.under !== 'menu') this.tracks.update(focus);
    this.terrain.update(this.camera, focus, Q > 0 && this.under !== 'menu');
    const live = this.state === 'play' || this.state === 'menu' ? dt : 0;
    this.queues.mine = this.ride?.phase === 'approach' ? this.ride : null; this.crowd.own = this.ride;
    this.queues.update(live, focus);
    this.victims.update(live); this.crowd.update(live, focus, this.view3d);
    this.watch(live, focus);
    if (this.under !== 'menu') this.marmots.update(this.state === 'play' ? dt : 0, { pos: focus, vel: this.mode === 'ski' ? this.skier.vel : STILL, look: this.camera.getWorldDirection(this.marmotLook), ear: this.camera.position }, this.mode !== 'drone' && !this.ride && !this.race.active && !this.welcome.on, this.view3d);
    this.updateWelcome(dt);
    if (this.state === 'play') {
      this.passCooldown -= dt;
      if (this.mode === 'ski' && this.crowd.nearest < 4 && this.passCooldown <= 0) {
        this.audio.play('swing', 0.3);
        this.passCooldown = 2;
      }
    }
    this.forest.update(this.camera.position, focus);
    this.rocks.update(focus, this.camera.position);
    this.chalet.update(this.state === 'play' || this.state === 'menu' ? dt : 0, this.camera.position, focus);
    this.dawn(); this.climate.update(dt, this.camera, this.mode === 'walk' && this.visit.inside, this.mode === 'lift' && this.ride?.lift.kind === 'gondola', this.renderer.domElement.height); this.fx.shine(this.climate.level); this.fx.sparkle(this.camera, this.atmo.sunDir, this.climate.mood, this.visit.inside && this.mode === 'walk', this.pixelScale * innerHeight);
    this.atmo.follow(focus); this.gleam?.update(dt);
    this.updateAudio(dt); this.darkroom.shift()?.();
    this.lakes.tint(this.atmo.dome); if (!settings.polish || this.eased) this.lakes.still();
    else if (this.lakes.reflect(this.renderer, this.scene, this.camera, this.terrain, focus, this.mirrored ??= [this.terrain.group, this.range, this.atmo.sky, this.atmo.clouds.mesh, this.avatar.root], innerWidth * this.pixelScale, innerHeight * this.pixelScale)) this.terrain.update(this.camera, focus, Q > 0 && this.under !== 'menu');
    this.display.rich = settings.polish && !this.eased;
    this.display.render(this.scene, this.camera, Q ? this.lens(dt, focus) : undefined);
    inp.endFrame();
    const spent = performance.now() - began; this.work += spent; this.worst = Math.max(this.worst, raw * 1000);
  }
  private mirrored: THREE.Object3D[] | null = null;
  private shot: Lens | null = null;
  /** Ce que la finition de l'image doit savoir du moment. */
  private lens(dt: number, focus: THREE.Vector3) {
    const l = this.shot ??= { sun: this.atmo.sunDir, color: this.atmo.sun.color, shadow: this.atmo.sun.shadow, body: new THREE.Vector3(), clear: 1, shaded: true, thick: 0, clearance: 2, blur: 0, dt: 0, gold: 0, night: 0, grey: 0 };
    Object.assign(l, this.climate.mood); l.body.copy(focus).y += 1; l.clearance = this.mode === 'sled' || this.mode === 'outing' ? 3.4 : 2;
    l.shaded = settings.shadows; l.dt = dt; l.blur = this.state === 'play' && this.mode !== 'walk' ? settings.blur : 0; return l;
  }
  /** Images en retard, et leur part dans la dernière mesure : une bonne moyenne peut cacher des à-coups. */
  private late = 0; private jerk = 0;
  private work = 0; private worst = 0; private chip = '';
  /** Ligne de mesures, pour savoir ce qui freine un appareil. */
  private report() {
    const el = $('perf'), render = this.display.drawn; el.classList.toggle('hidden', !settings.showPerf);
    if (settings.showPerf) {
      if (!this.chip) { const gl = this.renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info'); this.chip = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)).slice(0, 60); }
      put(el, `${Math.round(this.fps)}/${Math.round(this.goal)} i/s · pire ${Math.round(this.worst)} ms · calcul ${fmt(this.work / this.fpsN, 1)} ms · ${['légère', 'équilibrée', 'élevée'][Q]}, netteté ${Math.round(100 * this.pixelScale / maxScale())} %${settings.adaptive ? '' : ' fixe'} · ${render.calls} objets · ${Math.round(render.triangles / 1000)}k · ${this.spared ? 'économe · ' : ''}${this.chip}`);
    }
    this.work = this.worst = 0;
  }
  /** Lieu suivi par la caméra. */
  private get here() { return this.mode === 'drone' ? this.drone.pos : this.mode === 'walk' ? this.visit.pos : this.skier.pos; }
  clock = new THREE.Timer();
  /** Jeu presque immobile : assombri derrière une fenêtre, ou téléphone tenu debout. */
  private get dim() { return this.state === 'pause' || this.state === 'options' || this.state === 'party' || this.state === 'race' || this.state === 'career' || (this.state === 'play' && TOUCH && UPRIGHT.matches); }

  /** Rafraîchissements par seconde de l'écran, au mieux de ce qui a été vu. */
  private refresh = 60;
  /** Le téléphone ne tient pas 60 images/s : 30 régulières valent mieux que 40 en dents de scie. */
  private calm = false; private paced = 0;
  /** Cadence visée, un diviseur de celle de l'écran. */
  private get goal() {
    const cap = this.teaching ? 40 : this.dim ? 20 : TOUCH && (this.state === 'menu' || this.state === 'profile') ? 30 : Math.min(settings.fps || 999, this.calm ? 30 : 999);
    return this.refresh / Math.max(1, Math.ceil(this.refresh / cap - 0.2));
  }

  /** Résolution adaptative : suit la cadence visée, sans dépasser 60 images/s. */
  pixelScale = startScale();
  setScale(s: number) { if (Math.abs(s - this.pixelScale) > 0.01) { this.pixelScale = s; keepScale(s); this.fit(); } }
  private fit() { const s = this.pixelScale; if (Q < 2 && s < maxScale() * 0.85) this.display.smooth(2); this.display.resize(innerWidth, innerHeight, fullScale(), s); imageHeight(innerHeight * s); this.fx?.fine(this.display.ratio); }
  adaptResolution() {
    if (!settings.adaptive || document.hidden || this.state === 'loading' || location.search.includes('fixed')) return;
    if (this.hold > 0) { this.hold--; return; }
    const max = maxScale(), min = (TOUCH || this.spared ? 0.5 : 0.65) * max, goal = Math.min(60, this.goal), s = this.pixelScale, { slow } = this;
    const relax = () => { if (TOUCH && goal > 40) { this.calm = true; this.slow = null; this.roof = Infinity; } };
    // entre 48 et 60 images le défilement saccade déjà : l'agrandissement net se voit moins
    if (this.fps < goal * (TOUCH ? 0.8 : 0.92) || (!TOUCH && this.jerk > 0.05 && s > min + 0.01)) {
      this.easy = 0;
      // creux, rayons et miroirs partent avant la netteté
      if (Q && settings.polish && !this.eased) { this.eased = true; this.eases++; this.hold = 1; return; }
      if (s > min + 0.01) {
        this.slow ??= { fps: this.fps, scale: s }; this.roof = s;
        this.setScale(Math.max(min, s - (this.fps < goal * 0.6 ? 0.2 : 0.1)));
      } else {
        // moins de pixels n'a rien changé : la netteté n'y est pour rien, on la rend
        if (slow && this.fps < slow.fps * 1.08) { this.setScale(slow.scale); this.hold = 30; this.slow = null; }
        // d'abord moins d'objets au loin, ensuite seulement 30 images par seconde
        if (!this.spared) { this.spared = true; spare(0.65); this.display.smooth(2); this.hold = 1; } else relax();
        if (TOUCH && Q > 0 && settings.quality > 0) { settings.quality = 0; saveSettings(); this.toast('Qualité légère au prochain lancement', 'Cet appareil peine avec la qualité choisie'); }
      }
      return;
    }
    this.slow = null;
    // tout va bien à pleine netteté : les effets reviennent, une fois seulement
    if (this.eased && !this.spared && this.eases < 2 && s > max - 0.01 && this.fps > goal * 0.97 && this.jerk < 0.02) { if (++this.rested > 12) { this.rested = 0; this.eased = false; this.hold = 1; } } else this.rested = 0;
    // remonter doucement, et longtemps après un échec : un téléphone chaud ne refroidit pas en deux secondes
    if (this.fps > goal * 0.95 && this.jerk < 0.02 && s < max && ++this.easy >= (s + 0.1 >= this.roof ? 150 : 4)) { this.easy = 0; this.setScale(Math.min(max, s + 0.1)); }
  }
  private spared = false; private eased = false; private eases = 0; private rested = 0;
  private slow: { fps: number; scale: number } | null = null; private roof = Infinity; private easy = 0; private hold = 0;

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

  // ------------------------------------------------------------ secours en motoneige
  private bindRescue() {
    const { L, audio } = this, q = new THREE.Vector3(), ground = (x: number, z: number) => L.near.height(x, z) + this.snow.surface(x, z, 0.75);
    const free = (x: number, z: number, r: number) => L.near.inside(x, z, 60) && this.clear(x, z, r) && !this.details.hit(x, z, r);
    const r = this.rescue = new Rescue({
      height: ground, normal: (x, z, out) => L.near.normal(x, z, out), groomed: (x, z) => this.skier.env.groomed(x, z), loose: () => this.snow.powder, half: L.near.half, paths: new Paths(L.world.pistes.filter(p => p.kind === 'downhill' && !p.area && p.pts.length > 1).map(p => p.pts), (x, z) => L.near.height(x, z)), runs: buildRuns(L).filter(run => run.length > 250 && !/slalom/i.test(run.name)), clear: free,
      block: (p, radius) => this.skier.env.obstacle(p, radius), stamp: (...a) => this.tracks.stamp(...a), spray: (p, v) => this.fx.blown(p, v), takeoff: (from, to, v) => !!this.skier.env.takeoff?.(from, to, v), around: () => this.crowd.around, strike: (id, x, z) => this.crowd.strike(id, x, z, false), allowed: (x, z) => !inSerre(x, z),
    });
    // on part des chalets de pisteurs, en haut des remontées, et du poste du front de neige
    const near = (x: number, z: number, from: number) => { let best: [number, number] | null = null, flat = 9; for (let d = from; d < from + 16; d += 2) for (let a = 0; a < 6.28; a += 0.35) { const X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (!free(X, Z, 4) || this.details.crowded(X, Z, 7)) continue; const n = L.near.normal(X, Z, q, 4), s = Math.hypot(n.x, n.z) + (d - from) * 0.006; if (s < flat) { flat = s; best = [X, Z]; } } return best; };
    // cap de départ : là où la voie est libre, si possible vers une piste et vers le bas
    const way = (x: number, z: number) => { let best = 0, most = -9; for (let a = 0; a < 6.28; a += 0.2) { const s = Math.sin(a), c = Math.cos(a); let d = 3; while (d < 36 && free(x + s * d, z + c * d, 1.8)) d += 2.5; let back = 3; while (back < 11 && free(x - s * back, z - c * back, 1) && !this.details.crowded(x - s * back, z - c * back, 3)) back += 2; const X = x + s * Math.min(d, 30), Z = z + c * Math.min(d, 30), v = d / 12 + back / 5 + this.pistes.grooming(X, Z) - Math.max(-0.4, (L.near.height(X, Z) - L.near.height(x, z)) / 20) ; if (v > most) { most = v; best = a; } } return best; };
    const add = (name: string, sub: string, at: [number, number] | null, h?: number, list = r.bases) => { if (!at) return; list.push({ name, sub, x: at[0], z: at[1], y: L.near.height(...at), h: h ?? way(at[0], at[1]) }); };
    const front = this.startPoints()[0]; add('Front de neige', 'Poste de secours, au pied des pistes', near(front.x, front.z, 0), front.h); r.posts.push(r.bases[0]);
    for (const l of this.lifts.lifts) if (l.kind === 'gondola') for (const p of [l.board, l.exit]) if (r.posts.every(q => Math.hypot(q.x - p.x, q.z - p.z) > 200) && !inSerre(p.x, p.z)) add(`${l.data.name}, gare du ${p === l.exit ? 'haut' : 'bas'}`, '', near(p.x, p.z, 12), undefined, r.posts);
    const { park } = this; add('Snowpark', 'Trois tremplins, pour les figures', [park.start.x, park.start.z], park.heading);
    for (const { x, z, name } of this.details.huts) add(name, 'Chalet des pisteurs, prêt à descendre', near(x, z, 9));
    this.scene.add(r.group); this.sos = new RescueBoard(r); this.sos.onClick = () => audio.play('click', 0.5);
    r.chopper = () => new Chopper(); r.onSay = (title, sub) => this.toast(title, sub); r.onRadio = open => { audio.play('radio', open ? 0.7 : 0.45, open ? 1 : 1.12); if (open) navigator.vibrate?.([30, 50, 30]); };
    r.onCue = (cue, force, pan) => { if (cue === 'care') audio.play('ski-grab', 0.5 * force, 0.8); else if (cue === 'load') { audio.play('land-soft', 0.6); audio.play('ski-in', 0.5, 0.85, 0, 0.25); } else if (cue === 'shout') audio.pipe(force, pan); else audio.horn(); };
    r.onDone = n => { this.career.add('rescues'); if (n === 3) this.career.add('clean'); this.career.save(); audio.play(n > 1 ? 'cheer' : 'gate', 0.8); };
    r.onBlink = () => { const b = $('sos-blink'); b.classList.remove('on'); void b.offsetWidth; b.classList.add('on'); };
  }
  /** Prend la motoneige à une base. */
  async goRescue(base: number, calls: boolean) {
    const r = this.rescue; if (this.race.held || this.race.racing) { this.toast('Motoneige indisponible', 'Termine d\'abord la course'); return; }
    try { if (!r.sled) { this.toast('Motoneige', 'Le moteur chauffe…'); await r.load(); await this.renderer.compileAsync(r.group, this.camera, this.scene); } } catch { this.toast('Motoneige indisponible', 'Vérifie ta connexion et réessaie'); return; }
    const b = r.bases[base]; if (this.story.on) { this.story.on = false; this.redraw(); }
    this.begin(b.x, b.z, b.h, false, true); this.mode = 'sled'; r.start(base, calls); this.camYaw = this.camPitch = 0; this.chaseYaw = b.h; this.chase.set(0, 0, 0); if (this.camMode === 2) this.camMode = 0;
    $('hud').classList.add('sledding'); this.compass.el.hidden = true; this.ring.el.hidden = false; $('freestyle').classList.add('hidden'); $('speedfx').style.opacity = '0'; $('jump-height').classList.add('hidden'); this.showPrompt(null);
    this.toast(b.name, calls ? 'Radio allumée, balade-toi en attendant un appel' : 'Balade libre, le domaine est à toi', true);
  }
  stopSled() {
    this.fall.stop(); this.skier.fallen = 0; this.compass.el.hidden = false; this.ring.el.hidden = true; $('freestyle').classList.add('hidden');
    this.mode = 'ski'; this.rescue.stop(); this.sos.hide(); $('hud').classList.remove('sledding'); this.showPrompt(null); this.avatar.equipped = true; this.avatar.worn = { skis: true, poles: true }; this.skier.speed = 0; this.skier.vel.set(0, 0, 0);
  }

  private patrol(dt: number) {
    const inp = this.input, r = this.rescue, s = r.sled!, sk = this.skier;
    if (inp.hit('camera')) { this.camMode = (this.camMode + 1) % 3; $('cam-label').textContent = ['Caméra poursuite', 'Dans le masque', 'Caméra large'][this.camMode]; setTimeout(() => $('cam-label').textContent = '', 1500); }
    if (this.again(dt)) { void this.goRescue(r.home, r.calls); return; }
    if (inp.hit('jump')) { if (!s.airborne) this.audio.horn(); else if (!r.solo && s.air.t + s.air.left > 0.85) this.toast('Pas de figure ici', r.phase === 'back' ? 'Quelqu\'un compte sur toi' : 'Seulement sans traîneau, en balade libre'); }
    const asked = !!r.panel?.choices.length; this.sos.keys(a => inp.hit(a), c => inp.hitCode(c), inp.aim);
    if (!asked) {
      if (inp.hit('lift')) r.act(); else if (inp.hit('fast')) r.ask();
      else if (inp.hit('skis') && r.driving) { if (Math.abs(s.speed) > 1.2) this.toast('Trop vite pour descendre', 'Arrête-toi d\'abord'); else if (r.phase === 'back') this.toast('Quelqu\'un compte sur toi', 'Rejoins d\'abord le poste de secours'); else { const x = s.pos.x + Math.cos(s.heading) * 1.8, z = s.pos.z - Math.sin(s.heading) * 1.8; this.begin(x, z, s.heading, false, true); this.toast('Skis aux pieds', 'Bonne glisse'); return; } }
    }
    const flew = s.airborne, away = r.stunts.away; r.update(dt, r.steer(dt, inp), this.avatar); this.vault(dt, s, r, flew, away);
    // le reste du jeu suit la position du skieur
    if (!r.thrown) { sk.pos.copy(s.pos); sk.vel.copy(s.vel); } sk.speed = Math.abs(s.speed); sk.heading = s.heading; sk.airborne = false; sk.jumpCharge = 0; sk.normal.copy(s.normal);
    if (s.hit > 2) { this.shock = Math.max(this.shock, Math.min(1, s.hit / 9)); this.audio.play('fall-hit-3', Math.min(0.8, s.hit * 0.1), 0.85); navigator.vibrate?.(40); } else if (s.bump > 0.7) this.shock = Math.max(this.shock, s.bump * 0.35);
    const idle = Math.abs(s.speed) < 1.2, t = r.target, gap = t ? Math.hypot(t.x - s.pos.x, t.z - s.pos.z) : 0;
    this.showPrompt(r.panel || r.report || r.thrown ? null : r.ready ? { title: r.phase === 'back' ? 'Confier aux secours' : 'Prendre en charge', sub: '', key: 'lift' } : t && gap < 16 && !idle ? { title: '', sub: r.phase === 'back' ? 'Arrête-toi dans le cercle' : 'Arrête-toi au-dessus de la personne, pour la protéger' } as Prompt
      : r.phase === 'free' && idle ? { title: 'Demander une intervention', sub: '', key: 'fast', alt: { title: 'Reprendre les skis', key: 'skis' } } : null);
    this.avatar.root.visible = this.avatar.body.visible = true; this.avatar.first = this.camMode === 1 && r.driving && !r.thrown;
    this.trail(dt, s, r); this.fx.layer = 0; this.fx.update(dt, sk, false); this.fx.updateAir(dt, this.camera.position, s.vel, settings.speedFx * 0.6);
    const look = this.camera.getWorldDirection(this.v1); const lead = t && r.driving ? r.lead : null; this.sos.update(lead ? Math.atan2(look.x, look.z) - Math.atan2(lead.x - s.pos.x, lead.z - s.pos.z) : 0, s.pos, lead?.far ?? 0);
    this.hudT += dt; if (!TOUCH || this.hudT >= 0.05) { this.updateHUD(this.hudT); this.hudT = 0; }
  }

  private hop = 0; private hopText = '';
  /** Saut en motoneige : réception, points, ou chute du pilote. */
  private vault(dt: number, s: import('./player/sled').Sled, r: Rescue, flew: boolean, away: number) {
    const { fall, skier: sk, audio } = this, box = $('freestyle'), { stunts } = r, { air } = s;
    if (r.thrown) {
      if (!fall.active) { sk.pos.copy(s.pos); sk.vel.copy(s.thrown); sk.heading = s.heading; sk.fallen = 1; }
      this.tumble(dt); if (fall.phase === 'tumble' || fall.phase === 'lie') { this.skiless(); fall.pose(); } else if (fall.active) { fall.stop(); sk.fallen = 0; s.pos.x = sk.pos.x; s.pos.z = sk.pos.z; r.remount(); this.snapChase(s); }
    }
    if (flew && !s.airborne) {
      if (air.t > 0.3) { const f = Math.min(1, s.slam / 11); audio.play(f > 0.45 ? 'land-hard' : 'land-soft', 0.35 + 0.6 * f, 0.8); this.shock = Math.max(this.shock, f * 0.9); if (f > 0.2) { this.fx.blast(this.v1.copy(s.pos), s.vel, f); navigator.vibrate?.(Math.round(20 + 60 * f)); } }
      if (!s.spill && away > 0.5 && s.solo) { s.eject('off'); r.thrown = true; }
      if (air.t > 0.8) { this.hop = 3; this.hopText = `Saut ${fmt(air.t, 1)} s · ${fmt(air.far)} m · Haut ${fmt(air.high, 1)} m`; }
      if (r.thrown) stunts.reset();
      else { const j = stunts.land(s); if (j.made) { this.toast(j.title, `+${fmt(j.points)} pts`); this.career.add('stunts', j.made); if (j.loops) this.career.add('loops', j.loops); audio.play('cheer', Math.min(0.9, 0.3 + j.points / 4000)); } }
    }
    const why = s.spill ?? (r.thrown && s.wrecked && flew && !s.airborne ? 'off' : null); if (why) this.toast(...SPILLS[why]);
    this.hop = Math.max(0, this.hop - dt); this.ring.update(stunts.now); box.classList.toggle('hidden', TOUCH || !stunts.open); put(box.firstElementChild!, stunts.now ? STUNTS[stunts.now].name : '');
  }
  /** Le pilote tombe sans skis. */
  private skiless() { this.avatar.worn = { skis: false, poles: false }; for (const g of this.visit.gear.pieces) g.visible = false; }
  private snapChase(s: import('./player/sled').Sled) { this.chase.set(0, 0, 0); this.chaseYaw = s.heading; }

  /** Caméra de la motoneige : derrière en route, autour du blessé pendant les soins. */
  private trail(dt: number, s: import('./player/sled').Sled, r: Rescue) {
    const inp = this.input, cam = this.camera, scene = r.scene, v = Math.abs(s.speed), wide = this.camMode === 2 ? 1.75 : 1;
    this.camYaw += inp.orbitX; this.camPitch = THREE.MathUtils.clamp(this.camPitch + inp.orbitY, -0.35, 1.1);
    if (inp.zoom) { settings.camDistance = THREE.MathUtils.clamp(settings.camDistance * (inp.zoom > 0 ? 1.1 : 1 / 1.1), 0.5, 3); saveSettings(); }
    if (inp.orbitX || inp.orbitY) this.orbitIdle = 0; else this.orbitIdle += dt;
    if (inp.hit('camReset')) this.camYaw = this.camPitch = 0;
    if (settings.camAutoCenter && !inp.orbiting && this.orbitIdle > 1.5 && v > 3) { const k = 1 - Math.exp(-dt * 1.6); this.camYaw = Math.atan2(Math.sin(this.camYaw), Math.cos(this.camYaw)) * (1 - k); this.camPitch *= 1 - k; }
    this.shock *= Math.exp(-dt * 5);
    if (this.camMode === 1 && !scene && !r.thrown) {
      this.avatar.eyePose(this.camPos, cam.quaternion); cam.quaternion.copy(s.quat); cam.rotateY(Math.PI + this.camYaw); cam.rotateX(-this.camPitch - 0.12); this.camPos.addScaledVector(s.normal, 0.04); cam.position.copy(this.camPos); cam.fov += (settings.fov + 12 * widen() - cam.fov) * Math.min(1, dt * 5);
    } else {
      this.chaseYaw += Math.atan2(Math.sin(s.heading - this.chaseYaw), Math.cos(s.heading - this.chaseYaw)) * (1 - Math.exp(-dt * (2 + v * 0.22))); const heli = r.phase === 'air', at = scene ?? (r.thrown ? this.fall.center : s.pos);
      const yaw = (scene ? r.mission!.heading + 0.75 + 0.05 * Math.sin(this.t * 0.4) : this.chaseYaw) + this.camYaw, dist = (scene ? heli ? 19 : 4.9 : (s.towing ? 8.2 : 6.6) + v * 0.05 + (s.airborne ? Math.min(1.6, s.air.t * 2) : 0)) * span() * (scene ? 1 : wide), tilt = THREE.MathUtils.clamp((scene ? heli ? 0.07 : 0.36 : 0.3 - s.slope * (s.slope < 0 ? 0.75 : 0.4)) + this.camPitch, -0.15, 1.35), side = scene ? 1 : -1;
      const want = this.v1.set(Math.sin(yaw) * Math.cos(tilt) * dist * side, Math.sin(tilt) * dist + 0.8, Math.cos(yaw) * Math.cos(tilt) * dist * side), k = this.chase.lengthSq() ? 1 - Math.exp(-dt * (this.orbitIdle < 0.3 ? 16 : scene ? 2.4 : 7)) : 1; this.chase.lerp(want, k);
      cam.position.copy(at).add(this.chase); const low = this.L.near.height(cam.position.x, cam.position.z) + this.snow.surface(cam.position.x, cam.position.z, 0) + 0.7; if (cam.position.y < low) cam.position.y = low;
      this.buildings.collide(cam.position, 0.5); const aim = this.v2.copy(at); if (scene) { aim.y += 0.55; if (r.sky) { const up = this.v1.copy(r.sky).sub(at), l = up.length(); aim.addScaledVector(up, Math.min(9, l * 0.5) / (l || 1)); } } else { aim.addScaledVector(s.forward, 2.2 + v * 0.12); aim.y += 1.05 + Math.min(0, s.slope) * 1.6; } this.camLook.lerp(aim, this.camLook.distanceToSquared(aim) > 900 ? 1 : 1 - Math.exp(-dt * (scene ? 4 : 14)));
      if (this.shock > 0.01) { cam.position.x += Math.sin(this.t * 71) * this.shock * 0.12; cam.position.y += Math.sin(this.t * 83 + 1) * this.shock * 0.12; }
      cam.up.set(0, 1, 0); cam.lookAt(this.camLook); this.camPos.copy(cam.position); cam.fov += (settings.fov + (scene ? heli ? 4 : -8 : 16 * Math.min(1, v / 34) * settings.speedFx * widen()) - cam.fov) * Math.min(1, dt * 4);
    }
    cam.updateProjectionMatrix();
  }

  // ------------------------------------------------------------ activités de la station
  private outings = new Map<OutingId, Outing>(); private outing: Outing | null = null; private camBefore: number | null = null; private funBoard = new OutingBoard();
  private bindOutings() {
    const { L, audio } = this, w: Playground = {
      height: (x, z) => L.near.height(x, z) + this.snow.surface(x, z, 0.75), normal: (x, z, out, e) => L.near.normal(x, z, out, e), groomed: (x, z) => this.skier.env.groomed(x, z), loose: () => this.snow.powder, half: L.near.half,
      block: (p, r) => this.skier.env.obstacle(p, r), clear: (x, z, r) => L.near.inside(x, z, 60) && this.clear(x, z, r) && !this.details.hit(x, z, r), crust: (x, z, press) => L.near.height(x, z) + this.snow.surface(x, z, press), stamp: (...a) => this.tracks.stamp(...a), spray: (p, v) => this.fx.blown(p, v), puff: (p, n) => this.fx.puff(p, n), runs: buildRuns(L).filter(r => r.length > 250),
      play: (...a) => audio.play(...a), toast: (a, b) => this.toast(a, b), shake: k => { this.shock = Math.max(this.shock, k); navigator.vibrate?.(Math.round(20 + 60 * k)); }, eye: this.camera.position, light: TOUCH,
    };
    const line = new ZipLine(w); this.scene.add(line.group);
    for (const o of [new Zip(w, line), new Snake(w), new Tubes(w), new Dogs(w), new Torches(w), new Groomer(w), new Patrol(w)] as Outing[]) this.outings.set(o.id, o);
    const b = this.funBoard; b.onClick = () => audio.play('click', 0.5); b.onAgain = () => { const o = this.outing; if (o) void this.goOuting(o.id, o.option); }; b.onLeave = () => this.leaveOuting();
    b.onOther = () => { this.setState('menu'); document.querySelector<HTMLElement>('.menu-nav [data-action=fun]')!.click(); };
  }
  async goOuting(id: OutingId, option = 0) {
    const o = this.outings.get(id); if (!o) return; if (this.race.held || this.race.racing) { this.toast('Activité indisponible', 'Termine d\'abord la course'); return; }
    this.since = this.asked = 0; void this.audio.more();
    try { this.toast('Un instant', 'On prépare le matériel'); await o.load(); } catch { this.toast('Activité indisponible', 'Vérifie ta connexion et réessaie'); return; }
    if (this.story.on) { this.story.on = false; this.redraw(); }
    const { x, z, h } = o.gate; this.begin(x, z, h, false, true); this.outing = o; if (!o.skis) this.mode = 'outing'; this.scene.add(o.group); o.start(option, this.avatar);
    this.camYaw = this.camPitch = 0; this.chase.set(0, 0, 0); this.chaseYaw = o.frame.yaw; this.camBefore ??= this.camMode; this.camMode = o.inside ? 1 : this.camMode === 1 && !o.skis ? 0 : this.camMode;
    $('hud').classList.add('outing'); $('hud').classList.toggle('riding', !o.skis); if (!o.skis) this.compass.el.hidden = true; $('freestyle').classList.add('hidden'); $('speedfx').style.opacity = '0'; $('jump-height').classList.add('hidden'); this.showPrompt(null); this.crowd.asleep = o.quiet; this.funBoard.open(o); const pads = OUTINGS.find(c => c.id === id)!.pads; if (pads) this.pad?.name('outing', pads);
    const c = OUTINGS.find(c => c.id === id)!; this.toast(c.name, c.place, true); this.dawn(true);
  }
  private stopOuting() {
    const o = this.outing; if (!o) return; this.outing = null; o.stop(this.avatar); o.group.removeFromParent(); this.funBoard.hide(); this.crowd.asleep = false; this.compass.el.hidden = false; $('hud').classList.remove('outing', 'riding'); this.showPrompt(null);
    if (o.inside && this.camMode === 1) this.camMode = this.camBefore ?? 0; this.camBefore = null; this.mode = 'ski'; this.avatar.equipped = true; this.avatar.worn = { skis: true, poles: true }; this.avatar.first = false; this.skier.speed = 0; this.skier.vel.set(0, 0, 0); this.dawn(true);
  }
  private leaveOuting() { const o = this.outing; if (!o) return; const { x, z, h } = o.exit; this.begin(x, z, h, false, true); this.toast('Skis aux pieds', 'Bonne glisse'); }
  /** Commandes communes, repère du but et résultat. */
  private outingBoard(dt: number, o: Outing) {
    const look = this.camera.getWorldDirection(this.v1), to = o.status?.to, at = o.skis ? this.skier.pos : o.pos; this.funBoard.update(dt, o, to ? Math.atan2(look.x, look.z) - Math.atan2(to.x - at.x, to.z - at.z) : 0);
  }
  /** Une image d'activité vécue skis aux pieds. */
  private guided(dt: number, o: Outing) {
    if (this.input.hit('skis')) { this.leaveOuting(); return; }
    this.still = 0; o.update(dt, this.input, this.avatar, this.skier as Skis); const a = o.ask; this.showPrompt(a && !o.result ? { title: a.title, sub: a.sub ?? '', key: a.key } : null); this.outingBoard(dt, o);
  }
  /** Ce que le lieu propose au skieur : remontée, chrono, restaurant, déchausser. */
  private offers(dt: number, racing: boolean) {
    const inp = this.input, sk = this.skier;
    // remontée à proximité ?
    const lift = !racing && !this.trial.active && this.trial.phase !== 'done' && sk.speed < 7 && sk.fallen <= 0 ? this.boarding(sk.pos) : null;
    const chrono = !lift && !racing && this.trial.phase === 'off' && !this.slalom.active && sk.speed < 6 && !sk.airborne && sk.fallen <= 0 ? this.offered(sk.pos) : '';
    const near = !lift && !chrono && !racing && !this.story.on && this.trial.phase === 'off' && !this.slalom.active && sk.speed < 5 && !sk.airborne && sk.fallen <= 0 ? OUTINGS.find(c => { const g = this.outings.get(c.id)!.gate; return Math.hypot(g.x - sk.pos.x, g.z - sk.pos.z) < 9; }) : undefined;
    // l'arrêt propose toujours de déchausser, à côté de l'action du lieu
    const alt = this.still > 0.3 ? { title: this.form.poles || this.avatar.mount?.ride.id === 'snowboard' ? 'Déchausser' : 'Mettre pied à terre', key: 'skis' as const } : undefined;
    if (lift) {
      const shut = !this.story.opens(lift.data.name), host = shut ? this.guest(lift) : '';
      this.showPrompt({ title: `${lift.label} ${lift.data.name}`, sub: shut ? host ? `${host} te fait passer avec son forfait` : this.refused(lift) : `${fmt(lift.data.length)} m · +${fmt(lift.data.rise)} m · ${Math.ceil(lift.up.length / lift.data.speed / 60)} min`, alt });
      if (inp.hit('lift')) { if (shut && !host) { this.audio.play('click', 0.6); this.toast('Forfait refusé', this.refused(lift)); } else this.board(lift); }
    } else if (chrono) {
      this.showPrompt({ title: 'Contre la montre', sub: `${chrono}, ${this.story.goal(chrono)}`, alt }); if (inp.hit('lift')) this.toTrial(chrono);
    } else if (near) {
      this.showPrompt({ title: near.name, sub: near.tag, alt }); if (inp.hit('lift')) { void this.goOuting(near.id); return; }
    } else if (this.fall.ready) this.showPrompt({ title: 'Se relever', sub: '', key: 'jump' });
    else if (this.trial.active && sk.speed < 1 && !sk.airborne && sk.fallen <= 0 && this.still > 1.2) this.showPrompt({ title: this.form.poles ? 'Pousser sur les bâtons' : 'Prendre de l\'élan', sub: '', key: 'forward' });
    else if (this.still > 0.3 && this.visit.near(sk.pos)) this.showPrompt({ title: rideOf(this.avatar.look).off, sub: 'Restaurant de Rocherousse', key: 'skis' });
    else if (this.still > 2.5 && this.trial.phase === 'off') this.showPrompt({ title: rideOf(this.avatar.look).off, sub: '', key: 'skis' });
    else this.showPrompt(null);
    const reading = !$('race-result').classList.contains('hidden');
    this.still = !reading && !inp.push && sk.speed < (this.still > 0 ? 2 : 1.2) && !sk.airborne && sk.fallen <= 0 && !this.slalom.active && !racing ? this.still + dt : 0;
    if (this.mode === 'ski' && !sk.airborne && (inp.hit('skis') || (!lift && !chrono && !near && this.still > 0.3 && inp.hit('lift')))) this.takeOffSkis();
  }
  private asked = 0; private since = 0; private sure = false;
  /** Retour au départ. Loin ou en pleine activité, la touche se tient : un appui à côté ne coûte pas la descente. */
  private again(dt: number) {
    const inp = this.input, { x, z } = this.respawn, sk = this.skier, o = this.outing; this.since += dt;
    const dear = o ? !o.result && this.since > 12 : this.mode === 'sled' ? !['free', 'call', 'report'].includes(this.rescue.phase) : this.trial.phase === 'off' && !this.race.racing && !this.slalom.active && Math.hypot(sk.pos.x - x, sk.pos.z - z) > 120;
    if (this.sure) { this.sure = false; this.asked = this.since = 0; return true; }
    if (!dear) { this.asked = 0; if (!inp.hit('respawn')) return false; this.since = 0; return true; }
    if (inp.hit('respawn')) { this.asked = 0.001; this.toastTimer = 0; this.toast(o ? 'Recommencer ?' : 'Revenir au départ ?', `Garde ${keyLabel(settings.bindings.respawn[0])} appuyé`); }
    if (!this.asked) return false;
    if (!inp.held('respawn')) { this.asked = 0; return false; }
    if ((this.asked += dt) < 0.6) return false;
    this.asked = this.since = 0; return true;
  }
  /** Une image d'activité, hors skis. */
  private outdoors(dt: number) {
    const o = this.outing!, inp = this.input, sk = this.skier, before = this.camMode;
    if (inp.hit('camera')) { do this.camMode = (this.camMode + 1) % 3; while (this.camMode === 1 && !o.eye(this.camPos, this.camera.quaternion)); if (this.camMode !== before) { $('cam-label').textContent = ['Caméra poursuite', 'Dans le masque', 'Caméra large'][this.camMode]; setTimeout(() => $('cam-label').textContent = '', 1500); this.chase.set(0, 0, 0); } }
    if (this.again(dt)) { void this.goOuting(o.id, o.option); return; }
    if (inp.hit('skis')) { this.leaveOuting(); return; }
    o.update(dt, inp, this.avatar, sk as Skis);
    sk.pos.copy(o.pos); sk.vel.copy(o.vel); sk.speed = Math.abs(o.speed); sk.maxSpeed = Math.max(sk.maxSpeed, sk.speed); sk.heading = o.heading; sk.airborne = false; sk.jumpCharge = 0;
    this.avatar.root.visible = this.avatar.body.visible = true; this.avatar.first = this.camMode === 1; const a = o.ask; this.showPrompt(a && !o.result ? { title: a.title, sub: a.sub ?? '', key: a.key } : null);
    this.shoot(dt, o); this.fx.layer = 0; this.fx.update(dt, sk, false); this.fx.updateAir(dt, this.camera.position, o.vel, settings.speedFx * 0.7); $('speedfx').style.opacity = (THREE.MathUtils.smoothstep(o.speed * 3.6, 45, 125) * settings.speedFx).toFixed(3); this.outingBoard(dt, o);
    this.hudT += dt; if (!TOUCH || this.hudT >= 0.05) { this.updateHUD(this.hudT); this.hudT = 0; }
  }
  /** Caméra des activités, selon le cadrage que chacune demande. */
  private shoot(dt: number, o: Outing) {
    const inp = this.input, cam = this.camera, f = o.frame, v = Math.abs(o.speed), jolt = this.shock *= Math.exp(-dt * 5);
    this.camYaw += inp.orbitX; this.camPitch = THREE.MathUtils.clamp(this.camPitch + inp.orbitY, -0.6, 1.1); if (inp.zoom) { settings.camDistance = THREE.MathUtils.clamp(settings.camDistance * (inp.zoom > 0 ? 1.1 : 1 / 1.1), 0.5, 3); saveSettings(); }
    if (inp.orbitX || inp.orbitY) this.orbitIdle = 0; else this.orbitIdle += dt; if (inp.hit('camReset')) this.camYaw = this.camPitch = 0;
    if (settings.camAutoCenter && !inp.orbiting && this.orbitIdle > 1.5 && v > 2) { const k = 1 - Math.exp(-dt * 1.6); this.camYaw = Math.atan2(Math.sin(this.camYaw), Math.cos(this.camYaw)) * (1 - k); this.camPitch *= 1 - k; }
    const goal = settings.fov + (f.fov * settings.speedFx + (this.camMode === 1 ? 10 : 0)) * widen(); cam.fov += (goal - cam.fov) * Math.min(1, dt * 4);
    if (this.camMode === 1 && o.eye(this.camPos, cam.quaternion)) { cam.rotateY(Math.PI + this.camYaw); cam.rotateX(-this.camPitch); cam.position.copy(this.camPos); }
    else {
      this.chaseYaw += Math.atan2(Math.sin(f.yaw - this.chaseYaw), Math.cos(f.yaw - this.chaseYaw)) * (1 - Math.exp(-dt * (2.2 + v * 0.2))); const yaw = this.chaseYaw + this.camYaw, tilt = THREE.MathUtils.clamp(f.tilt + this.camPitch, -0.9, 1.35), dist = f.dist * span() * (this.camMode === 2 ? 1.8 : 1);
      const want = this.v1.set(-Math.sin(yaw) * Math.cos(tilt) * dist, Math.sin(tilt) * dist + f.up, -Math.cos(yaw) * Math.cos(tilt) * dist); this.chase.lerp(want, this.chase.lengthSq() ? 1 - Math.exp(-dt * (this.orbitIdle < 0.3 ? 16 : 7)) : 1); cam.position.copy(f.at).add(this.chase);
      const low = this.L.near.height(cam.position.x, cam.position.z) + this.snow.surface(cam.position.x, cam.position.z, 0) + 0.7; if (cam.position.y < low) cam.position.y = low; this.buildings.collide(cam.position, 0.5);
      const aim = this.v2.copy(f.at); aim.x += Math.sin(f.yaw) * f.ahead; aim.z += Math.cos(f.yaw) * f.ahead; aim.y += f.up; this.camLook.lerp(aim, this.camLook.distanceToSquared(aim) > 900 ? 1 : 1 - Math.exp(-dt * 14)); cam.up.set(0, 1, 0); cam.lookAt(this.camLook); this.camPos.copy(cam.position);
    }
    if (jolt > 0.01) { cam.position.x += Math.sin(this.t * 71) * jolt * 0.1; cam.position.y += Math.sin(this.t * 83 + 1) * jolt * 0.1; } cam.updateProjectionMatrix();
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
    put($('flight-mode'), drone.launching ? 'DÉCOLLAGE' : drone.chase ? 'DRONE · POURSUITE' : 'DRONE · VUE EMBARQUÉE');
    put($('flight-data'), `${fmt(drone.velocity.length() * 3.6)} km/h · Sol +${fmt(height)} m · Alt. ${fmt(pos.y)} m · Skieur à ${fmt(pos.distanceTo(sk.pos))} m`);
    this.map.drawMini(this.miniCtx, pos.x, pos.z, drone.yaw, 900);
    this.terrain.uniforms.uGlow.value.z = 0;
    this.fx.update(dt, sk, false);
    this.fx.updateAir(dt, this.camera.position, this.v2.set(0, 0, 0), 0);
  }

  /** Impulsion et réception ressenties : tête, caméra, souffle, vibrations. */
  private feel(wasFlying: boolean) {
    const { skier: sk, helm, audio } = this, inside = this.camMode === 1;
    if (sk.airborne && !wasFlying) {
      const high = THREE.MathUtils.smoothstep(sk.airLeft, 0.35, 1.5);
      helm.leap(sk.lifted ? 0.3 * high : high);
      if (inside && sk.airLeft > 0.7) audio.breathe(true, high);
      if (inside && sk.airLeft > 1.3 && !sk.wing.out) audio.heart(sk.airLeft);
    } else if (!sk.airborne && wasFlying && sk.fallen <= 0 && this.flown > 0.15) {
      const hit = sk.impact * THREE.MathUtils.smoothstep(this.flown, 0.1, 0.5);
      helm.land(hit);
      if (hit < 0.3) return;
      const hard = THREE.MathUtils.smoothstep(hit, 0.3, 1);
      this.shock = Math.max(this.shock, 0.38 * hard); audio.thud(hard);
      if (inside && this.flown > 0.6) audio.breathe(false, 0.4 + 0.6 * hard, 0.06);
      navigator.vibrate?.(Math.round(12 + 45 * hard)); this.input.rumble(0.25 + 0.75 * hard, 90 + 160 * hard);
    }
  }

  private canopy: Canopy | null = null; private rolled = 0; private hands = 0; private rig = { straps: [new THREE.Vector3(), new THREE.Vector3()], hands: [new THREE.Vector3(), new THREE.Vector3()], up: new THREE.Vector3(), forward: new THREE.Vector3(), fill: 0, left: 0, right: 0 };
  /** Speed riding : la voile s'ouvre en glisse libre et reste au sac sur un parcours chronométré, une activité ou la Grande Ligne. */
  private sail(racing: boolean) {
    const sk = this.skier, { wing } = sk, kit = !!rideOf(this.avatar.look).sail, ski = this.mode === 'ski';
    const free = kit && ski && !racing && this.trial.phase === 'off' && !this.slalom.active && !this.outing && !this.line.contains(sk.pos.x, sk.pos.z);
    if (wing.out === free || (wing.out && kit && ski && (sk.airborne || sk.fallen > 0))) return;
    wing.out = free; this.tricks.reset(); this.gesture.reset(); this.rolled = 0;
    if (!free) { wing.reset(); if (kit && ski) this.toast('Voile au sac', 'Ici, on reste sur les skis'); return; }
    if (this.taught) return; this.taught = true; const k = (a: Action) => keyLabel(settings.bindings[a][0]);
    this.toast('Speed riding', `Prends de la vitesse, la voile se gonfle. À 50 km/h, ${TOUCH ? 'Tirer' : k('jump')} te fait décoller`);
  }
  private taught = false;
  /** Tissu et suspentes, une fois le corps posé. */
  private hoist(dt: number) {
    const sk = this.skier, { wing } = sk, on = this.mode === 'ski' && wing.fill > 0.02; if (!on) { if (this.canopy) this.canopy.group.visible = false; return; }
    if (!this.canopy) { this.canopy = new Canopy(this.avatar.look); this.scene.add(this.canopy.group); }
    const { rig, avatar, canopy } = this; avatar.root.updateMatrixWorld(true);
    for (const i of [0, 1]) { avatar.strap(i, rig.straps[i]); rig.hands[i].setFromMatrixPosition(avatar.grip(i)); }
    rig.up.copy(wing.up); rig.fill = wing.fill; rig.right = this.tug(0); rig.left = this.tug(1); if (sk.speed > 2) rig.forward.copy(sk.vel).normalize(); else sk.forward(rig.forward);
    canopy.group.visible = true; canopy.update(this.t, rig, this.crust); void dt;
  }
  private crust = (x: number, z: number) => this.L.near.height(x, z) + this.snow.surface(x, z, 0);
  /** Traction d'une main, 0..1. */
  private tug(i: number) { const { pull, side, fill } = this.skier.wing; return THREE.MathUtils.lerp(0.85, THREE.MathUtils.clamp(0.8 * pull + 0.7 * Math.max(0, i ? -side : side), 0, 1), THREE.MathUtils.smoothstep(fill, 0, 0.8)); }
  /** Vol sous voile : départ, tonneaux et bilan. Il a ses propres records, à part de ceux des sauts. */
  private mushy = false;
  private soar(wasFlying: boolean) {
    const sk = this.skier, { wing } = sk, { career, audio } = this; $('freestyle').classList.add('hidden');
    if (sk.airborne) {
      if (!wasFlying) { this.rolled = 0; audio.play('swing', 0.6, 0.7); }
      this.flown = sk.airTime;
      if (wing.rolls > this.rolled) { this.rolled = wing.rolls; career.add('rolls'); audio.play('gate', 0.5); navigator.vibrate?.(30); this.toast(this.rolled > 1 ? `${this.rolled} tonneaux` : 'Tonneau', 'Repose-toi en douceur'); }
      if (wing.stalled > 0.5 && !this.mushy) { this.mushy = true; audio.play('swing', 0.6, 0.6); navigator.vibrate?.(60); this.toast('Décrochage', 'Trop lent : lâche les poignées, la voile replonge'); } else if (wing.stalled < 0.1) this.mushy = false;
      if (wing.low) { wing.low = false; this.toast('Pas encore de tonneau', sk.speed >= PACE ? `Prends ${ROOM} m de hauteur` : 'Pique pour prendre de la vitesse'); }
      return;
    }
    if (!wasFlying) return;
    this.jumpReadout = 3; const { flown, rolled } = this; if (sk.fallen > 0) return;
    this.feel(true); if (wing.flying) career.most('soar', Math.round(flown * 10) / 10);
    if (flown > 4) this.toast(`${fmt(flown)} s de vol`, `${fmt(sk.far)} m de long · ${fmt(sk.drop)} m au-dessus de la neige${rolled ? ` · ${rolled} tonneau${rolled > 1 ? 'x' : ''}` : ''}`);
  }

  private freestyle(dt: number, wasFlying: boolean) {
    if (this.skier.wing.out) { this.soar(wasFlying); return; }
    const sk = this.skier, tr = this.tricks, inPark = this.park.contains(sk.pos.x, sk.pos.z) || this.bigair.contains(sk.pos.x, sk.pos.z) || this.line.contains(sk.pos.x, sk.pos.z);
    // les gestes gardent leur rythme pendant un ralenti
    this.gesture.plain = this.trial.active || (this.race.racing && this.race.mode === 'time');
    this.gesture.update(this.real || dt, sk, this.input, tr);
    const landing = tr.update(dt, sk, this.input, this.gesture, wasFlying);
    const { career } = this, { height, far, best } = career.me.stats, rare = !!tr.started && !career.me.figures[tr.started];
    if (tr.started && settings.slowTrick && this.camMode !== 1 && !this.race.active && !this.trial.active && this.slowed <= 0 && this.director.consider(tr.stake + (FIGURES[tr.started].fun ? 600 : 0), rare, sk)) this.audio.play('fall-deep', 0.22);
    if (tr.started) this.audio.play(tr.started === 'grab' ? 'ski-grab' : 'swing', tr.started === 'grab' ? 0.8 : 0.5, 0.95 + Math.random() * 0.2);
    if (wasFlying && !sk.airborne) { this.jumpReadout = 3; if (sk.fallen <= 0) { career.most('air', Math.round(this.flown * 10) / 10); career.most('height', Math.round(sk.drop * 10) / 10); career.most('far', Math.round(sk.far * 10) / 10); } }
    if (wasFlying && !sk.airborne && this.flown > 0.3) this.goggles.splash(sk.fallen > 0 ? 1 : (0.15 + 0.85 * sk.powder) * sk.impact);
    this.feel(wasFlying);
    if (sk.airborne) this.flown = sk.airTime;
    if (landing) {
      if (!landing.ok) career.add('botched'); else if (landing.shaky) career.add('shaky');
      if (landing.made.length) { career.add('tricks', landing.made.length); career.most('combo', landing.made.length); for (const id of landing.made) career.count('figures', id); if (landing.made.includes(DRUNK)) { this.tipsy.won = true; this.audio.play('cheer', 0.8); this.audio.play('joy', 0.7, 1, 0, 0.5); navigator.vibrate?.([40, 60, 40, 60, 120]); } }
      if (landing.score) { if (landing.ok) this.story.descents.score(landing.score); career.add('points', landing.score); if (landing.score > career.me.stats.best) career.me.bestName = landing.title; career.most('best', landing.score); }
      const counted = !landing.ok || !landing.score || this.race.trick(landing.score);
      this.toast(landing.title, !counted ? 'Ne compte pas : avance d\'abord sur la piste' : landing.score && this.race.racing && this.race.mode === 'tricks' ? `+${fmt(landing.score)} pts · Total ${fmt(this.race.me!.points)} pts` : landing.sub);
      if (landing.shaky) { this.shock = Math.max(this.shock, 0.5); this.audio.play('swing', 0.45, 0.8); this.fx.puff(sk.pos, 14); }
      if (landing.score >= 800 && (inPark || this.crowd.nearest < 40)) this.audio.play('cheer', 0.55);
    }
    if (career.me.stats.height > height) this.leap('saut:haut', career.me.stats.height, 2);
    if (career.me.stats.far > far) this.leap('saut:long', career.me.stats.far, 15);
    if (career.me.stats.best > best) this.leap('saut:points', career.me.stats.best, 500);
    const hud = $('freestyle');
    // sur téléphone la boussole est sous le pouce : seul le nom de la figure s'affiche en haut
    const flying = this.gesture.open && !this.gesture.plain, charge = TOUCH || sk.airborne ? 0 : sk.jumpCharge, show = tr.label !== '' || (TOUCH ? inPark && tr.points > 0 : flying || charge > 0 || inPark);
    hud.classList.toggle('hidden', !show);
    hud.classList.toggle('idle', !flying && !charge && !tr.label);
    if (show) put(hud.firstElementChild!, tr.label || (inPark || tr.points ? `${fmt(tr.points)} pts` : ''));
    if (!show && !flying) return;
    this.compass.update(tr.spin && turnOf(tr.spin).slot, tr.style && STYLES[tr.style].slot, (this.gesture.style ?? tr.style) !== null, id => !flying || this.gesture.fits(id, sk, tr));
    if (!TOUCH) this.compass.load(charge, sk.airborne);
  }

  private passes = new PassRun($('hud')); private bore = 0; private caved = 0;
  private saga!: Saga;
  private marmots!: Marmots; private marmotLook = new THREE.Vector3();
  private bindSaga() {
    const { saga, audio } = this, filmed = () => settings.slowTrick && this.camMode !== 1 && this.slowed <= 0 && !this.director.rolling;
    saga.onBreak = () => {
      audio.crack(); this.shock = 1; navigator.vibrate?.([60, 40, 220]); this.toast('Avalanche !', 'Tout droit, ne te retourne pas');
      if (filmed()) this.director.play({ from: [2.6, 0.1, 7.5], to: [1.4, 0.9, 9.5], fov: 54 }, 2.1, 0.3, this.skier);
    };
    saga.onCaught = () => { if (this.skier.fallen > 0) return; this.skier.crash(); this.toast('Rattrapé', 'L\'avalanche était plus rapide que toi'); };
    // vu d'en bas : la glace, et l'avalanche qui se déverse derrière
    saga.onDrop = () => { if (filmed()) this.director.play({ from: [4.5, -5.5, 15], to: [2.5, -7, 12], fov: 62 }, 2.3, 0.3, this.skier); };
    saga.onLeap = () => { if (filmed()) { this.director.play({ from: [8, 7, -6], to: [6.5, 7.2, -2], fov: 64 }, 2.2, 0.3, this.skier); audio.play('fall-deep', 0.22); } };
    saga.onFinish = () => { audio.play('cheer', 0.8); };
  }
  private epic(dt: number) {
    const { saga, skier: sk, audio } = this, on = this.mode === 'ski' && !this.race.active;
    saga.update(dt, { pos: sk.pos, vel: sk.vel, airborne: sk.airborne, fallen: sk.fallen, at: on ? this.line.along(sk.pos.x, sk.pos.z) : null });
    this.passes.alert = saga.gap; this.shock = Math.max(this.shock, saga.roar * 0.3);
    audio.set('slide', saga.roar * 0.95); audio.set('rotor', saga.beat * 0.75, 1, 0.06);
  }

  /** La Grande Ligne : annonce le passage suivant et compte ceux qui sont réussis. */
  private followLine(dt: number) {
    const { skier: sk, career, passes, race } = this;
    if (race.active || this.skier.wing.out) { passes.reset(); return; }
    const step = passes.update(dt, this.line.along(sk.pos.x, sk.pos.z), sk); if (!step) return;
    if (passes.last) career.add('passes');
    if (step.kind === 'whole') { career.add('lines'); this.audio.play('cheer', 0.8); }
    else this.audio.play(step.kind === 'missed' ? 'click' : 'gate', 0.6);
    if (this.toastTimer < 1.6 || step.kind === 'whole') this.toast(step.name, step.sub);
  }

  updatePlay(dt: number) {
    const inp = this.input, sk = this.skier, racing = this.race.held || this.race.racing;
    this.sail(racing); if (this.mode !== 'ski' && this.canopy) this.canopy.group.visible = false;
    if (inp.hit('drone')) {
      if (this.mode === 'drone') this.stopDrone();
      else if (racing) this.toast('Drone indisponible', 'Termine d\'abord la course');
      else if (this.outing) this.toast('Drone indisponible', 'Termine d\'abord l\'activité');
      else if (this.mode === 'sled') this.toast('Drone indisponible', 'Garde les mains sur le guidon');
      else if (this.mode !== 'ski' || sk.airborne || sk.fallen > 0) this.toast('Drone indisponible', 'Reviens sur tes skis au sol');
      else {
        this.mode = 'drone';
        sk.vel.set(0, 0, 0);
        sk.speed = sk.edge = sk.jumpCharge = sk.skid = sk.carveLoad = 0;
        sk.polePhase = -1;
        this.avatar.root.position.copy(sk.pos);
        this.avatar.root.quaternion.setFromAxisAngle(UP, sk.heading);
        this.drone.launch(sk.heading); this.career.add('flights');
        $('hud').classList.add('flying');
        this.pending = null; $('toast').classList.remove('show');
      }
    }
    if (this.mode === 'drone') { this.fly(dt); return; }
    if (this.mode === 'sled') { this.patrol(dt); return; }
    if (this.mode === 'outing') { this.outdoors(dt); return; }
    if (this.mode === 'walk') {
      if (inp.hit('respawn')) this.begin(this.respawn.x, this.respawn.z, this.respawn.h, false, !this.respawn.foot, this.respawn.foot);
      if (this.mode === 'walk') { this.walk(dt); return; }
    }
    if (inp.hit('camera')) { this.camMode = (this.camMode + 1) % 3; $('cam-label').textContent = ['Caméra poursuite', 'Dans le masque', 'Caméra large'][this.camMode]; setTimeout(() => $('cam-label').textContent = '', 1500); }
    const back = this.again(dt);
    if (back && this.outing) { void this.goOuting(this.outing.id, this.outing.option); return; }
    if (back && racing) this.backOnTrack();
    else if (back && this.trial.phase !== 'off') this.toTrial(this.trial.name);
    else if (back && this.mode === 'ski') this.begin(this.respawn.x, this.respawn.z, this.respawn.h, this.slalom.active, false, this.respawn.foot);

    if (this.mode === 'ski') {
      const wasFlying = sk.airborne, before = { y: sk.pos.y, s: sk.distance };
      const ski = this.gesture.steer(inp);
      // sur la ligne de départ on attend, une fois l'arrivée franchie on freine
      if (this.race.me?.done && !$('race-result').classList.contains('hidden')) Object.assign(ski, { brake: true, push: false, tuck: false, jumpHeld: false });
      if (this.outing?.result) Object.assign(ski, { brake: sk.speed > 0.4, push: false, tuck: false, jumpHeld: false });
      if (this.trial.phase === 'done') Object.assign(ski, { brake: sk.speed > 1, push: false, tuck: false, jumpHeld: false });
      if (this.tipsy.k) ski.steer = this.tipsy.steer(ski.steer, dt);
      sk.nerve = this.tipsy.k;
      if (!this.race.held) sk.update(dt, ski);
      sk.wing.hang(dt, sk); this.count(dt, before); this.updateTrial(dt); this.follow(dt); this.updateWeather(dt);
      this.freestyle(dt, wasFlying);
      this.followLine(dt);
      const result = this.slalom.update(dt, sk.pos);
      if (result) this.audio.play(result === 'miss' ? 'click' : 'gate', 0.55);
      if (result === 'finish') this.buildStarts();
      if (!this.race.held) this.contacts(dt);
      this.tumble(dt);
      if (this.outing) this.guided(dt, this.outing); else this.offers(dt, racing);
    } else if (this.ride) {
      this.updateRide(dt);
    }

    // avatar
    if (this.mode === 'ski' && this.fall.limp) { this.fall.pose(); this.lift = this.snow.surface(sk.pos.x, sk.pos.z, 0.75); this.lean = this.air = 0; }
    else if (this.mode === 'ski') {
      const rising = this.fall.up;
      this.avatar.root.position.copy(sk.pos);
      const lift = sk.airborne ? 0 : this.snow.surface(sk.pos.x, sk.pos.z, sk.press);
      this.lift += sk.shift; sk.shift = 0;
      this.lift += (lift - this.lift) * (1 - Math.exp(-dt * 16));
      this.avatar.root.position.y += this.lift;
      // en vol, le corps suit la trajectoire, puis se cale sur la pente de réception
      let n = sk.normal;
      if (sk.airborne) {
        const flat = Math.hypot(sk.vel.x, sk.vel.z), climb = Math.atan2(sk.vel.y, Math.max(flat, 4)) * 0.45, k = flat > 2 ? Math.sin(climb) / flat : 0;
        const meet = this.L.near.normal(sk.touch.x, sk.touch.z, this.v1).lerp(this.v2.set(-sk.vel.x * k, Math.cos(climb), -sk.vel.z * k), THREE.MathUtils.smoothstep(sk.airLeft, 0.12, 0.65));
        // sous voile, le corps pend dans l'axe des suspentes
        if (sk.wing.flying) meet.lerp(sk.wing.up, THREE.MathUtils.smoothstep(sk.airLeft, 0.05, 0.6)).normalize();
        n = this.perch.lerp(meet, 1 - Math.exp(-dt * (sk.wing.roll >= 0 ? 40 : 7))).normalize(); this.perched = 0.25;
      } else if (this.perched > 0) { this.perched -= dt; n = this.perch.lerp(sk.normal, 1 - Math.exp(-dt * 26)).normalize(); }
      else this.perch.copy(n);
      const f = sk.forward(this.v2);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
      const yaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.atan2(f.x, f.z));
      this.avatar.root.quaternion.copy(q.multiply(yaw)); if (sk.airborne && sk.wing.flying) this.dangle(n, f);
      this.form.poles = sk.rig.poles && !sk.wing.fill; this.hands = THREE.MathUtils.clamp(this.hands + (sk.wing.fill ? dt : -dt) * 4, 0, 1);
      this.form.update(this.t, dt, sk, this.gesture.steer(inp), this.avatar.root, this.audio.lead);
      for (const c of this.form.cues) this.sound(c);
      for (const tip of this.form.touched) this.fx.puff(tip, 5);
      this.tricks.apply(this.avatar.root);
      // inclinaison vers l'intérieur : physique en carving, visible aussi à basse vitesse
      const form = this.form;
      this.lean = form.lean;
      this.air += ((sk.airborne && sk.airTime > 0.12 ? 1 : 0) - this.air) * Math.min(1, dt * 8);
      const { posture } = this.tricks;
      this.upright(q, dt, (1 - this.air) * (1 - THREE.MathUtils.smoothstep(sk.speed, 1.5, 7) * (inp.brake ? 0.4 : 1)));
      this.avatar.pose({
        crouch: this.fall.active ? 0.95 * (1 - THREE.MathUtils.smoothstep(rising, 0.4, 1)) + 0.1 : form.flex, lean: this.lean + this.tipsy.roll * (1 - this.air), reel: this.tipsy.arms * (1 - this.air) * (1 - sk.tuckAmt), joy: this.tricks.active || this.fall.active ? 0 : this.tipsy.joy, tuck: sk.tuckAmt * (1 - this.air), pole: 0,
        twist: form.twist, gaze: form.gaze + (THREE.MathUtils.clamp(this.bearing.from(sk.heading), -0.95, 0.95) - form.gaze) * 0.75 * (1 - this.air), wedge: form.wedge, spread: form.spread, load: form.load, coil: form.coil, toss: form.toss, absorb: form.absorb, shake: form.shake, cross: this.cross * (1 - this.air), along: this.along,
        speed: sk.speed, verticalSpeed: sk.vel.y, polePhase: sk.polePhase, stride: sk.stride, step: sk.stepping ? sk.stepAngle / (Math.PI * 2) % 1 : -1, air: this.air, mode: 'ski', t: this.t,
        ...posture,
        nod: posture.nod + this.tipsy.nod, handles: this.hands ? { k: this.hands, right: this.tug(0), left: this.tug(1) } : undefined,
      });
      raiseMug(this.chalet.hero, this.avatar, this.fall.active ? 0 : posture.cheers);
      if (this.avatar.mount?.trod) this.fx.puff(this.avatar.mount.tread, 5);
      const cave = this.line.inside(sk.pos.x, sk.pos.z); if (cave !== this.caved) { this.caved = cave; this.avatar.shade(1 - 0.55 * cave); }
      if (this.fall.active) this.fall.blend();
      else if (this.gathered <= 0) for (const i of [0, 1]) this.avatar.plant(i, form.tipOf(i, this.avatar.root, this.v1), form.sticks[i].weight);
      this.polesAt.set(0.35, 0.98, 0.12); this.polesTilt = 0.74;
      if (this.gathered > 0) this.gatherPoles(dt, false);
      if (this.loosePole && this.loosePole.free >= 0 && !this.fall.active) this.loosePole.follow(this.avatar);
    }
    if (this.mode === 'ski') this.outing?.late(dt, this.avatar, this.fall.active);
    this.hoist(dt);
    this.avatar.root.visible = this.avatar.body.visible = true; const inside = this.avatar.first = this.camMode === 1 && !this.fall.active; if (this.avatar.mount) this.avatar.mount.near = inside;
    this.epic(dt);
    this.fx.layer = Math.max(0, this.lift);
    this.fx.update(dt, sk, this.mode === 'ski' || this.towed);
    this.updateCamera(this.slowed > 0 || this.director.rolling ? this.real : dt); this.stage();
    this.fx.updateAir(dt, this.camera.position, this.mode === 'ski' ? sk.vel : this.v1.set(0, 0, 0), settings.speedFx);
    const sv = this.mode === 'ski' ? THREE.MathUtils.smoothstep(sk.speed * 3.6, 35, 95) * settings.speedFx : 0;
    $('speedfx').style.opacity = sv.toFixed(3);
    // sur téléphone, compteurs et mini-carte vingt fois par seconde suffisent
    this.hudT += dt; if (!TOUCH || this.hudT >= 0.05) { this.updateHUD(this.hudT); this.hudT = 0; }
  }

  /** Pendu sous la voile : le repère du corps tourne sans à-coup, même la tête en bas ; en tonneau, il tourne autour d'un point entre les deux. */
  private dangle(up: THREE.Vector3, ahead: THREE.Vector3) {
    const root = this.avatar.root, { roll } = this.skier.wing, z = new THREE.Vector3().copy(ahead).addScaledVector(up, -ahead.dot(up)).normalize();
    root.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(up, z), up, z));
    if (roll >= 0) { const k = 2.6 * THREE.MathUtils.smoothstep(roll, 0, 0.2) * (1 - THREE.MathUtils.smoothstep(roll, 0.8, 1)); root.position.y += k; root.position.addScaledVector(up, -k); }
  }

  /** Pendant une belle figure, la caméra passe d'un angle à l'autre. */
  private stage() {
    const { director, camera: cam, tricks: tr } = this, on = director.rolling && this.mode === 'ski', shot = on && director.frame(this.skier.pos);
    $('hud').classList.toggle('staged', shot); if (shot) put($('cine').firstElementChild!, tr.label.replace(/ \d+ %/, ''));
    if (!on && director.rolling) director.stop();
    if (!shot) return;
    this.kept = cam.fov; cam.position.copy(director.eye); cam.up.set(0, 1, 0); cam.lookAt(director.aim); cam.fov = director.fov; cam.updateProjectionMatrix();
  }
  private flown = 0; private perch = new THREE.Vector3(0, 1, 0); private perched = 0;

  /** Contact avec un autre skieur : on se repousse, et plus on arrive vite plus on risque de tomber. */
  private contacts(dt: number) {
    const sk = this.skier, REACH = 0.58;
    this.bumped -= dt; this.steady -= dt; this.apart -= dt;
    if (sk.fallen > 0) return;
    const touch = (x: number, y: number, z: number, vx: number, vz: number, hit: (ix: number, iz: number, force: number, luck: number) => void, them = 82) => {
      const dx = x - sk.pos.x, dz = z - sk.pos.z, d = Math.hypot(dx, dz);
      if (d > REACH || d < 0.01 || Math.abs(y - sk.pos.y) > 1.3 || sk.fallen > 0) return;
      const nx = dx / d, nz = dz / d, mine = 1.2 * them / (them + sk.rig.mass), theirs = 1.2 - mine, own = sk.vel.x * nx + sk.vel.z * nz, closing = own - vx * nx - vz * nz;
      sk.pos.x -= nx * (REACH - d); sk.pos.z -= nz * (REACH - d);
      // chacun prend sa part du choc : on ralentit de ce que l'autre reçoit
      if (closing > 0) { sk.vel.x -= nx * closing * mine; sk.vel.z -= nz * closing * mine; }
      // bousculé à l'arrêt, on reste debout
      if (this.bumped > 0 || closing < 0.8) return;
      this.bumped = 1.2; if (own > 0.6) this.career.add('crashes');
      const luck = Math.random(), risk = THREE.MathUtils.smoothstep(closing * mine / 0.6, 0.8, 5.5) * (this.steady > 0 ? 0.6 : 1);
      hit(nx * closing * theirs, nz * closing * theirs, closing * theirs / 0.6, luck);
      this.shock = Math.max(this.shock, 0.5); this.fx.puff(sk.pos, 12);
      if (own > 0.6 && luck < risk) { sk.crash(); this.toast('Collision', 'Garde tes distances'); }
      else { sk.landed = 0.5; sk.impact = 0.6; this.audio.play('fall-hit-3', 0.4, 1.1); this.toast('Accrochage', 'Rattrapé de justesse'); }
    };
    for (const o of this.crowd.around) if (this.apart <= 0 || o.id >> 3 !== this.bench) touch(o.x, o.y, o.z, o.vx, o.vz, (ix, iz, force, luck) => {
      // surpris, l'autre tombe un peu plus facilement que nous
      const vel = new THREE.Vector3(o.vx + ix, 0, o.vz + iz), at = new THREE.Vector3(o.x, o.y, o.z);
      const down = o.loose && luck < THREE.MathUtils.smoothstep(force, 0.6, 4.8) && this.victims.start({ ...o, at, vel });
      this.crowd.strike(o.id, ix, iz, down);
    });
    // en course, les positions reçues ont trop de retard pour faire tomber quelqu'un
    if (!this.race.racing) for (const f of this.crew.friends.values()) if (f.present && !f.lift) touch(f.pos.x, f.pos.y, f.pos.z, Math.sin(f.heading) * f.speed / 3.6, Math.cos(f.heading) * f.speed / 3.6, (ix, iz) => this.crew.party.bump(f.player.uid, ix, iz), f.mass);
  }

  /** Un pote nous rentre dedans : il l'a vu chez lui, on encaisse ici. */
  private struck(name: string, x: number, z: number) {
    const sk = this.skier, force = Math.hypot(x, z) / 0.6;
    if (this.bumped > 0 || this.state !== 'play' || this.mode !== 'ski' || sk.fallen > 0 || this.race.racing || force < 0.8) return;
    this.bumped = 1.2; this.shock = Math.max(this.shock, 0.5); sk.vel.x += x; sk.vel.z += z; this.fx.puff(sk.pos, 12);
    if (Math.random() < THREE.MathUtils.smoothstep(force, 0.6, 4.8)) { sk.crash(); this.toast('Collision', `${name} t'est rentré dedans`); }
    else { sk.landed = 0.5; sk.impact = 0.6; this.audio.play('fall-hit-3', 0.4, 1.1); this.toast('Accrochage', `${name} t'a bousculé`); }
  }

  /** Chute en cours : corps, bruits et neige aux instants des chocs. */
  /** Une touche d'élan abrège la fin d'une chute ; elle ne prépare pas de saut. */
  private hasty() {
    const inp = this.input, go = this.fall.ready && (inp.hit('jump') || inp.hit('forward')); if (go) this.gesture.swallow(); return go;
  }
  private tumble(dt: number) {
    const { fall, skier: sk, audio: a } = this;
    if (sk.fallen <= 0) { fall.stop(); return; }
    if (!fall.active) {
      fall.start(sk); if (sk.cause && this.toastTimer < 2.5) this.toast(...FALLS[sk.cause], true); sk.cause = null; this.career.add('falls'); this.career.most('tumble', Math.round(sk.vel.length() * 3.6));
      this.fallSide = Math.random() < 0.5 ? -1 : 1;
      if (settings.slowFall && sk.vel.length() > 6) { this.slowed = SLOW; a.play('fall-deep', 0.3); }
      a.play('slam', 0.55 + 0.45 * fall.force, 0.92 + Math.random() * 0.12); if (fall.force > 0.3) a.play('fall-oof', 0.35, 0.95 + Math.random() * 0.15, 0, 0.09);
      if (fall.released) a.play('fall-ski', 0.5 + 0.3 * fall.force, 0.95 + Math.random() * 0.1, 0, 0.05);
      for (const h of fall.hits) this.fx.blast(h.at, sk.vel, h.force);
      this.shock = Math.max(this.shock, fall.force); navigator.vibrate?.(Math.round(40 + 120 * fall.force));
      return;
    }
    fall.update(dt, sk, (x, z) => this.downhillHeading(x, z, sk.heading) + Math.PI / 2 * this.fallSide, this.hasty());
    for (const h of fall.hits) {
      this.fx.blast(h.at, sk.vel, h.force * 0.75);
      a.play(h.force > 0.45 ? 'slam' : 'fall-hit-3', 0.25 + 0.7 * h.force, (this.slowed > 0 ? 0.8 : 1) * (0.92 + Math.random() * 0.16));
      this.shock = Math.max(this.shock, h.force * 0.8);
    }
    // neige soulevée par la glissade
    this.plough += fall.slide * 260 * dt; const flakes = Math.floor(this.plough); this.plough -= flakes;
    if (flakes) this.fx.blast(fall.center, sk.vel, 0.22 * fall.slide, flakes);
    if (fall.clicked) { a.play('ski-in', 0.7); this.fx.puff(sk.pos, 8); }
  }

  /** Le temps ralentit au premier choc, puis reprend. */
  private pace(dt: number) {
    if (this.slowed <= 0 || !this.fall.active) { this.slowed = 0; const k = this.director.pace(dt, this.skier); this.audio.muffle(this.director.k * 0.55); return dt * k; }
    this.director.stop();
    this.slowed -= dt;
    const k = THREE.MathUtils.smoothstep(this.slowed, 0, 0.55) * THREE.MathUtils.smoothstep(SLOW - this.slowed, 0, 0.09);
    this.audio.muffle(k);
    return dt * THREE.MathUtils.lerp(1, 0.2, k);
  }

  showPrompt(p: Prompt | null) {
    const el = $('prompt'); el.classList.toggle('hidden', !p);
    if (!p) return;
    el.classList.toggle('bare', !p.title);
    // inchangée : on garde les boutons en place, un doigt est peut-être dessus
    const key = JSON.stringify(p); if (key === this.promptKey) return;
    this.promptKey = key;
    const part = (action: Action, title: string, sub: string) => {
      const b = document.createElement('button'); b.type = 'button'; b.dataset.action = action;
      b.innerHTML = kbd(action);
      const t = document.createElement('b'); t.textContent = title; b.append(t);
      if (sub) { const s = document.createElement('small'); s.textContent = sub; b.append(s); }
      return b;
    };
    const note = (text: string) => { const s = document.createElement('small'); s.textContent = text; return s; };
    el.replaceChildren(...[p.title ? part(p.key ?? 'lift', p.title, p.sub) : '', !p.title && p.sub ? note(p.sub) : '', ...[p.alt ?? []].flat().map(a => part(a.key, a.title, ''))].filter(Boolean));
  }

  /** Au doigt, l'invite est elle-même le bouton. */
  private bindPrompt() {
    const el = $('prompt'); let held: Action | null = null;
    el.addEventListener('pointerdown', e => {
      const b = (e.target as HTMLElement).closest('button'); if (!b) return;
      e.preventDefault(); navigator.vibrate?.(8);
      held = b.dataset.action as Action; this.input.touch(held, true);
    });
    const end = () => { if (held) this.input.touch(held, false); held = null; };
    addEventListener('pointerup', end); addEventListener('pointercancel', end);
  }

  private get padMode(): PadMode {
    if (this.mode === 'sled') return this.rescue.stunts.open ? 'air' : 'sled';
    if (this.mode === 'outing') return 'outing';
    if (this.mode === 'drone' || this.mode === 'walk') return this.mode;
    if (this.ride) return this.ride.phase === 'approach' ? 'wait' : this.ride.tow ? 'tow' : 'chair';
    return this.skier.wing.out ? 'wing' : this.gesture.open ? 'air' : 'ski';
  }

  /** Déchausse sur place ; près du restaurant, les skis finissent plantés, ailleurs sur l'épaule. */
  takeOffSkis() {
    const sk = this.skier;
    if (this.slalom.active || this.race.held || this.race.racing || sk.fallen > 0) return;
    if (sk.speed > 1.2) { this.toast('Trop vite pour déchausser', 'Arrête-toi d\'abord'); return; }
    if (!this.visit.room(sk.pos, sk.heading, 1)) { this.toast('Pas la place ici', 'Écarte-toi des obstacles'); return; }
    this.onFoot(this.visit.near(sk.pos) ? 'planted' : 'shoulder');
  }

  onFoot(off?: Rest) {
    const sk = this.skier;
    this.mode = 'walk';
    this.lift = this.still = this.gathered = 0;
    sk.vel.set(0, 0, 0); sk.speed = sk.edge = sk.skid = sk.carveLoad = 0; sk.polePhase = -1;
    this.visit.start(sk.pos, sk.heading, off);
    if (this.camMode === 2) this.camMode = 0;
    this.camYaw = this.camPitch = 0;
    $('hud').classList.add('walking'); $('visit').classList.remove('hidden'); $('freestyle').classList.add('hidden'); $('prompt').classList.add('hidden');
    $('speedfx').style.opacity = '0';
    $('visit-keys').innerHTML = `${kbd('forward')}${kbd('brake')}${kbd('left')}${kbd('right')} marcher · ${kbd('tuck')} courir · ${kbd('camera')} vue<span class="eat"> · ${kbd('jump')} <u></u></span>`;
  }

  offFoot() {
    this.visit.stop();
    this.mode = 'ski';
    $('hud').classList.remove('walking'); $('visit').classList.add('hidden'); $('prompt').classList.add('hidden');
  }

  walk(dt: number) {
    const v = this.visit, inp = this.input;
    if (inp.hit('camera')) this.camMode = this.camMode === 1 ? 0 : 1;
    v.update(dt, inp);
    if (v.leaving) {
      const { spot, heading: h } = v.gear;
      this.offFoot();
      this.skier.place(spot.x, spot.z, h);
      this.lift = spot.y - this.skier.pos.y;
      this.respawn = { x: spot.x, z: spot.z, h, foot: false };
      // la caméra repart d'où elle est
      this.camYaw = this.camPitch = 0;
      this.camPos.copy(this.camera.position); this.camOff.copy(this.camPos).sub(spot);
      this.camLook.copy(spot).addScaledVector(UP, 1.4).addScaledVector(this.skier.forward(this.v1), 1.2);
      this.toast(this.form.poles ? 'Skis aux pieds' : 'C\'est parti', 'Bonne glisse');
      return;
    }
    if (v.message) { this.toast(v.message.title, v.message.sub); if (v.message.drunk) { this.career.add('beers'); if (settings.tipsy) this.toasted(); } }
    this.showPrompt(v.prompt);
    $('visit').classList.toggle('dry', v.level <= 0); $('visit').dataset.item = v.item; put($('visit-keys').querySelector('.eat u')!, v.item === 'beer' ? 'boire' : 'manger');
    $('beer').style.height = `${Math.round(v.level * 30)}px`;
    this.camYaw += inp.orbitX;
    this.camPitch = THREE.MathUtils.clamp(this.camPitch + inp.orbitY, -0.6, 1.1);
    if (inp.zoom) { settings.camDistance = THREE.MathUtils.clamp(settings.camDistance * (inp.zoom > 0 ? 1.1 : 1 / 1.1), 0.5, 3); saveSettings(); }
    if (inp.orbitX || inp.orbitY) this.orbitIdle = 0; else this.orbitIdle += dt;
    if (inp.hit('camReset') || (inp.push && !inp.orbiting && this.orbitIdle > 1.2)) {
      const k = inp.hit('camReset') ? 1 : 1 - Math.exp(-dt * 2.5);
      this.camYaw = Math.atan2(Math.sin(this.camYaw), Math.cos(this.camYaw)) * (1 - k); this.camPitch *= 1 - k;
    }
    this.avatar.root.visible = true;
    v.view(this.camera, dt, this.camYaw, this.camPitch, span(), this.camMode === 1);
    this.camera.fov += (settings.fov - this.camera.fov) * Math.min(1, dt * 4); this.camera.updateProjectionMatrix();
    this.fx.update(dt, this.skier, false);
    this.fx.updateAir(dt, this.camera.position, this.v1.set(0, 0, 0), 0);
    this.map.drawMini(this.miniCtx, v.pos.x, v.pos.z, v.heading, 500);
    this.terrain.uniforms.uGlow.value.z = 0;
    this.toasting(dt);
  }

  /** Figures à la portée du moment : ivre, la diagonale lance la Tournée générale. */
  private learnt() { const { kit } = this.career.me, on = this.tipsy.left > 0; this.tricks.kit = on ? { ...kit, cork: DRUNK } : kit; this.tricks.stakeUp = this.tipsy.stake; this.compass?.show(this.tricks.kit, on); }

  /** Verre fini : trois minutes pour tenter la figure, avec son tuto à portée de main. */
  private toasted() {
    const { tipsy } = this, box = $('dare'), [from, title, text, acts] = box.children, act = (key: Action | null, label: string, run: () => void) => { const b = document.createElement('button'); b.type = 'button'; if (key && !TOUCH) { const k = document.createElement('kbd'); k.textContent = keyLabel(settings.bindings[key][0]); b.append(k); } b.append(label); b.onclick = () => { this.audio.play('click', 0.4); box.classList.add('hidden'); run(); }; return b; };
    tipsy.drink(); this.learnt(); const n = tipsy.glasses; this.audio.play('cheer', 0.5);
    from.textContent = n === 1 ? 'Joyeux, courageux, et plus très droit' : n >= ENOUGH ? `${n} verres : tu tiens à peine debout` : `${n} verres : tu tangues de plus en plus`;
    title.textContent = 'Tu as 3 minutes pour réussir la Tournée générale'; text.textContent = `Une figure faisable seulement ivre. Elle vaut ${fmt(turnOf(DRUNK).points * tipsy.stake)} points${n > 1 ? `, grâce à tes ${n} verres` : ', et davantage à chaque verre'}.`;
    const go = act('fast', 'Voir le tuto', () => this.tutor()); go.className = 'go'; acts.replaceChildren(go, act(null, 'J\'y vais', () => { })); box.classList.remove('hidden'); this.dared = 16;
  }
  private dared = 0;
  private tutor() { this.openCareer(); this.progress.lesson(DRUNK); }

  /** Ivresse : joie, courage et équilibre incertain, avec le temps qui reste pour la figure. */
  private reel(dt: number) {
    const { tipsy, skier: sk } = this, box = $('tipsy'), card = $('dare'), was = tipsy.left > 0, sober = () => { tipsy.sober(); sk.nerve = 0; this.learnt(); };
    if (was && (!settings.tipsy || buildOf(this.avatar.look).child)) sober();
    if (!card.classList.contains('hidden')) {
      if (this.input.hit('fast')) { (card.querySelector('.go') as HTMLElement).click(); return; }
      if ((this.dared -= dt) < 0 || this.mode !== 'walk' || !tipsy.left) card.classList.add('hidden');
    }
    const skiing = this.mode === 'ski' && !sk.airborne && sk.fallen <= 0 && !this.fall.active && sk.speed > 4, foot = this.mode === 'walk' && !this.visit.seated && !this.visit.gear.busy, { won } = tipsy;
    if (tipsy.update(dt, skiing || foot, this.input.steer)) { sober(); this.toast('Dégrisé', won ? 'Les jambes répondent à nouveau' : 'Tournée générale manquée. Un autre verre relance 3 minutes'); }
    if (tipsy.hic) this.audio.hiccup();
    if (tipsy.whoop) this.audio.play('joy', 0.6, (buildOf(this.avatar.look).woman ? 1.16 : 0.96) + 0.06 * Math.random());
    if (tipsy.over && skiing && sk.speed > 7) { sk.crash(); this.toast('Perdu l\'équilibre', 'Contre l\'embardée avec la direction opposée'); }
    box.classList.toggle('hidden', !tipsy.left); if (!tipsy.left) return;
    const s = Math.ceil(tipsy.left), [mugs, time, note] = box.children; put(time, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`);
    if (mugs.childElementCount !== ENOUGH) mugs.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h11v14H5zM16 10h4v7h-4"/></svg>'.repeat(ENOUGH);
    [...mugs.children].forEach((m, i) => m.classList.toggle('on', i < tipsy.glasses));
    box.classList.toggle('won', tipsy.won); box.classList.toggle('hurry', s <= 30 && !tipsy.won);
    put(note, tipsy.won ? 'Tournée générale réussie' : this.mode === 'ski' ? TOUCH ? 'En l\'air, pouce en diagonale' : `En l'air, ${keyLabel(settings.bindings.forward[0])} et ${keyLabel(settings.bindings.right[0])} ensemble` : TOUCH ? 'Voir le tuto' : 'Tournée générale : voir le tuto');
  }

  /** Tiré par un téléski : les skis glissent vraiment sur la neige. */
  private get towed() { return this.ride?.phase === 'ride' && !!this.ride.tow; }

  /** On se présente au portillon : on attend le prochain siège ou la prochaine perche. */
  board(lift: LiftRuntime) {
    this.story.descents.settle();
    $('freestyle').classList.add('hidden');
    this.slalom.reset(false);
    this.mode = 'lift';
    const sk = this.skier;
    const carpet = lift.kind === 'carpet';
    const next = carpet ? { idx: -1, t: 0 } : this.pickCarrier(lift);
    const spot = lift.up.at(lift.sBoard, new THREE.Vector3(), this.dir);
    spot.y = this.L.near.height(spot.x, spot.z);
    const tow = lift.kind === 'drag' ? new Tow(lift, next.idx, this.lifts) : null;
    if (tow) spot.addScaledVector(lift.right, Tow.STAND);
    this.loosePole = null;
    this.tandem.reset();
    this.ride = { lift, fast: false, phase: carpet ? 'ride' : 'approach', idx: next.idx, t: 0, from: sk.pos.clone(), spot, sR: lift.sBoard, vR: 0, off: 0, sit: 0, slot: Math.floor((lift.data.occupancy - 1) / 2), fromH: sk.heading, tow, bar: 0, barMove: 0, barT: 0, up: -1, stand: 0, exit: 0, sq: 0, passed: false };
    const ways = `${tow ? `${kbd('left')}${kbd('right')} se déplacer · ${kbd('jump')} sauter · ${kbd('lift')} lâcher · ` : carpet ? '' : `${kbd('jump')} se lever en haut · `}${kbd('fast')} accélérer · ${kbd('skip')} arriver en haut`;
    $('ride-hint').innerHTML = carpet ? ways : `${kbd('lift')} quitter la file · ${kbd('fast')} presser · ${kbd('skip')} passer devant`;
    this.ways = ways;
    sk.vel.set(0, 0, 0);
    $('prompt').classList.add('hidden');
    $('ride').classList.remove('hidden');
    $('ride-name').textContent = `${lift.label} ${lift.data.name}`;
    if (carpet) this.toast(lift.data.name, `${lift.label} · ${fmt(lift.data.length)} m`);
  }

  /** Le perchman surveille l'embarquement : il vient aider après une chute ou une perche perdue, puis fait passer devant. */
  private watch(dt: number, focus: THREE.Vector3) {
    const sk = this.skier, down = this.mode === 'ski' && sk.fallen > 0;
    this.helpFor -= dt; this.trouble -= dt;
    if (this.helpFor <= 0) this.helped = null;
    const l = this.attendant.lift, near = !!l && this.state === 'play' && this.mode === 'ski' && l.board.distanceTo(sk.pos) < 17;
    if (near && down && this.trouble <= 0) this.toast('Le perchman arrive', 'Il ralentit la remontée et vient t\'aider');
    if (near && down) this.trouble = 7;
    const called = near && this.trouble > 0 && this.helped !== l;
    if (l && !this.ride) l.mult = called ? 0.3 : 1;
    this.attendant.update(dt, focus, called ? sk.pos : null);
    if (called && this.attendant.arrived && !down) {
      this.helped = l; this.helpFor = 40; this.trouble = 0; l!.mult = 1;
      this.toast('Perchman', 'Rien de cassé ? Passe devant, la prochaine est pour toi');
    }
  }

  /** Prochain véhicule : le siège d'un ami qui attend s'il reste de la place, jamais sa perche. */
  private pickCarrier(l: LiftRuntime) {
    const drag = l.kind === 'drag', wait = this.queues.delay(l, this.helped === l), go = this.queues.goTime(l), count = (i: number) => this.crew.aboard(l, this.lifts.carrierS(l, i)).length;
    if (!drag) {
      const shared = this.lifts.nextCarrier(l, go, i => { const n = count(i); return n === 0 || n >= l.data.occupancy; });
      if (shared.t < 18) return shared;
    }
    return this.lifts.nextCarrier(l, wait, i => count(i) >= (drag ? 1 : l.data.occupancy));
  }

  /** Décalage de la place occupée sur le siège, vers la gauche (m). */
  private seatShift(r: { lift: LiftRuntime; slot: number }) { return (r.slot - (r.lift.data.occupancy - 1) / 2) * 0.55; }

  /** Amis sur le même siège : chacun sa place, et une seule barre pour tous. */
  private shareSeat() {
    const r = this.ride!, l = r.lift, mates = this.crew.aboard(l, this.lifts.carrierS(l, r.idx));
    const uid = this.crew.party.me.uid, n = l.data.occupancy;
    if (r.phase === 'approach' && mates.some(f => f.guest!.slot === r.slot && (!f.guest!.waiting || f.player.uid < uid))) {
      const mid = Math.floor((n - 1) / 2), free = Array.from({ length: n }, (_, i) => i).sort((a, b) => Math.abs(a - mid) - Math.abs(b - mid)).find(i => !mates.some(f => f.guest!.slot === i));
      if (free !== undefined) r.slot = free;
    }
    if (r.phase === 'ride' && this.sharedOn !== r && mates.some(f => !f.guest!.waiting)) { this.sharedOn = r; this.career.add('shared'); }
    const bar = mates.reduce((v, f) => f.guest!.waiting ? v : Math.max(v, f.guest!.bar ?? 0), 0);
    const pull = r.phase === 'ride' && r.sit > 0.98 && !r.barMove ? bar > 0.1 && this.mateBar <= 0.1 && r.bar === 0 ? 1 : bar < 0.9 && this.mateBar >= 0.9 && r.bar === 1 ? -1 : 0 : 0;
    this.mateBar = bar;
    if (pull) { r.barMove = pull; r.barT = 0; }
  }
  private mateBar = 0; private ways = '';

  /** Fin de trajet ou chute : on repart à ski. */
  leaveLift(pos: THREE.Vector3, dir: THREE.Vector3, speed: number, summit: boolean, note = '') {
    const l = this.ride!.lift;
    this.mode = 'ski'; this.ride = null; l.mult = 1;
    this.tandem.reset();
    $('ride').classList.add('hidden'); $('prompt').classList.add('hidden'); $('stand').classList.add('hidden');
    const sk = this.skier;
    sk.place(pos.x, pos.z, Math.atan2(dir.x, dir.z));
    sk.vel.copy(dir).setY(0).normalize().multiplyScalar(speed);
    if (summit) {
      if (this.story.on && this.story.opens(l.data.name) && l.kind !== 'carpet') { this.story.tale.from = l.data.name; this.career.touch(); }
      this.career.add('rides'); this.career.count('lifts', l.data.name); if (note === 'Départ parfait') this.career.add('perfect');
      this.respawn = { x: pos.x, z: pos.z, h: this.downhillHeading(pos.x, pos.z, sk.heading), foot: false };
      const place = `Sommet ${l.data.name} · ${fmt(Math.round(pos.y))} m`;
      if (note) this.toast(note, place); else this.toast(`${fmt(Math.round(pos.y))} m`, `Sommet ${l.data.name}`);
    }
  }

  updateRide(dt: number) {
    const r = this.ride!, l = r.lift, inp = this.input, hf = this.L.near, sk = this.skier;
    const chair = l.kind === 'chair' || l.kind === 'gondola';
    const yawUp = (d: THREE.Vector3) => Math.atan2(d.x, d.z);
    // en haut, on ne file pas avec la barre baissée
    const free = r.phase === 'ride' && !(chair && r.sR > l.up.length - (r.bar > 0 ? 60 : 40)) && !r.barMove;
    r.fast = free && inp.fast;
    // dans la file aussi, on peut presser le mouvement
    l.mult = r.fast ? 8 : r.phase === 'approach' && inp.fast ? 3 : 1;
    r.t += dt;
    const loop = this.lifts.loopLen(l);
    if (chair) { this.shareSeat(); l.mult = this.tandem.pace(r, l.mult, free) * (r.phase === 'ride' ? this.docking(l, l.up.length - r.sR) : 1); }

    if (r.phase === 'approach') {
      // annuler
      if (inp.hit('lift') || inp.brake) { this.mode = 'ski'; this.ride = null; this.tandem.reset(); l.mult = 1; $('ride').classList.add('hidden'); return; }
      const go = this.queues.goTime(l);
      const sC = this.lifts.carrierS(l, r.idx);
      const sm = ((sC % loop) + loop) % loop;
      const tArr = (((l.sBoard - sm) % loop) + loop) % loop / (l.data.speed * l.mult);
      if (inp.hit('skip') && tArr > go + 0.5) { this.lifts.setCarrier(l, r.idx, l.sBoard - go * l.data.speed); this.queues.hurry(l, r.idx); }
      // on prend sa place dans la file, on avance à son tour, on passe la borne puis on se présente
      const k = THREE.MathUtils.smoothstep(r.t, 0, 1.8), sq = this.queues.progress(l, r.idx), moving = r.sq - sq > 0.35 * dt;
      const heading = this.queues.place(l, sq, chair ? this.seatShift(r) : 0, this.v2), rank = this.queues.ahead(l, r.idx);
      r.sq = sq;
      if (!r.passed && r.t > 1 && sq < this.queues.gateAt(l) + 0.3) { r.passed = true; this.audio.play('gate', 0.7); this.toast('Forfait validé', 'Avance jusqu\'à la ligne'); navigator.vibrate?.(20); }
      const p = new THREE.Vector3().lerpVectors(r.from, this.v2, k); p.y = hf.height(p.x, p.z);
      let dh = heading - r.fromH; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      sk.pos.copy(p); sk.heading = r.fromH + dh * k;
      this.poseOnGround(p, sk.heading, { crouch: 0.1 + (tArr < 1 && chair ? 0.25 : 0), polePhase: k < 1 || (moving && sq > 1) ? (r.t * 1.2) % 1 : -1, look: k < 1 || sq > 0.5 ? 0 : THREE.MathUtils.smoothstep(2.4 - tArr, 0, 0.8) });
      this.lift = this.snow.surface(p.x, p.z, 0.95); this.avatar.root.position.y += this.lift;
      this.polesAt.set(0.33, 1.0, 0.16); this.polesTilt = 0.72;
      this.gatherPoles(dt, r.t > 1.9 && sq < 1);
      r.tow?.wait(this.avatar, tArr);
      put($('ride-eta'), `${tArr > go && rank > 0 ? `${rank} devant toi · ` : ''}${chair ? 'Siège' : 'Perche'} dans ${Math.max(1, Math.ceil(tArr))} s`);
      $('ride-fill').style.width = '0%';
      // le siège arrive : on s'assoit / on attrape la perche
      if (tArr > loop / l.data.speed - 0.6 || tArr < 0.03) {
        $('ride-hint').innerHTML = this.ways;
        r.phase = 'ride'; r.t = 0; r.sR = l.sBoard; r.vR = 0;
        this.audio.play(r.tow ? 'tow-grab' : 'ski-grab', r.tow ? 0.9 : 0.6); this.helped = null;
        this.toast(l.data.name, `${l.label} · ${fmt(l.data.length)} m · +${fmt(l.data.rise)} m`);
      }
      return;
    }

    if (inp.hit('skip')) {
      if (l.kind === 'carpet') r.sR = l.up.length - 3;
      // barre baissée : on s'arrête un peu avant, le temps de la relever
      else if (chair && r.bar > 0) this.lifts.setCarrier(l, r.idx, Math.max(((this.lifts.carrierS(l, r.idx) % loop) + loop) % loop, l.up.length - 8 * l.data.speed - 14));
      else if (chair) this.lifts.setCarrier(l, r.idx, Math.max(((this.lifts.carrierS(l, r.idx) % loop) + loop) % loop, l.up.length - DOCK));
      else if (r.tow) {
        // assez loin du bout pour avoir le temps de lâcher
        const at = Math.max(((this.lifts.carrierS(l, r.idx) % loop) + loop) % loop, l.up.length - 16);
        this.lifts.setCarrier(l, r.idx, at); r.tow.s = at - Tow.LAG; r.tow.v = l.data.speed;
      }
    }

    if (chair) {
      const s = this.lifts.carrierS(l, r.idx);
      const sm = ((s % loop) + loop) % loop;
      const p = l.up.at(sm, this.v1, this.dir);
      const remaining = l.up.length - sm;
      r.sR = sm;
      if (r.up < 0) this.standUp(remaining); else r.up += dt;
      const risen = r.up < 0 ? 0 : THREE.MathUtils.smoothstep(r.up, 0, RISE);
      r.sit = THREE.MathUtils.smoothstep(r.t, 0, 0.55) * (1 - risen);
      const yaw = yawUp(this.dir) - r.exit * risen;
      this.avatar.root.position.copy(p);
      this.avatar.root.position.addScaledVector(l.right, -this.seatShift(r));
      this.avatar.root.position.y = THREE.MathUtils.lerp(hf.height(p.x, p.z), p.y - 2.81 + 0.52 * (1 - this.avatar.tall), r.sit);
      this.avatar.root.quaternion.setFromAxisAngle(UP, yaw);
      this.handleBar(dt, remaining, yaw);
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
      // debout : on s'écarte de la ligne, avec l'élan qu'on s'est donné
      if (r.up >= RISE) {
        const g = this.v2.copy(p).addScaledVector(l.right, -this.seatShift(r)); g.y = hf.height(g.x, g.z);
        const out = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw)), { stand } = r, off = Math.abs(stand), pace = Math.min(l.data.speed, DOCK_SPEED);
        const fell = off > SAFE || (off > GOOD && Math.random() < 0.45), side = stand > 0 ? 'Levé trop tôt' : r.stand < -SAFE ? 'Resté assis trop longtemps' : 'Levé trop tard';
        this.audio.play('gate', 0.5);
        this.leaveLift(g, out, pace + (off <= PERFECT ? 3.4 : off <= GOOD ? 1.8 : 0), true, off <= PERFECT ? 'Départ parfait' : off <= GOOD ? 'Bon départ' : side);
        this.bench = this.lifts.lifts.indexOf(l) * 512 + r.idx; this.apart = 1.5;
        this.gesture.swallow(); this.bumped = 0.3; this.steady = off <= PERFECT ? 4 : 0;
        if (off <= GOOD) { sk.popped = 0.3; this.audio.play('swing', 0.5); }
        else if (fell) sk.crash();
        else { sk.landed = 0.55; sk.impact = 0.6; this.shock = Math.max(this.shock, 0.4); }
      }
      return;
    }

    if (r.tow) { this.updateTow(dt, r.tow, ((this.lifts.carrierS(l, r.idx) % loop) + loop) % loop); return; }

    // tapis : on se laisse porter
    r.sR += l.data.speed * l.mult * dt;
    const p = l.up.at(r.sR, this.v1, this.dir);
    p.y = hf.height(p.x, p.z);
    const yaw = yawUp(this.dir);
    this.poseOnGround(p, yaw, { crouch: 0.12, polePhase: -1 });
    sk.pos.copy(p); sk.heading = yaw;
    this.rideHUD(r.sR, l);
    if (r.sR >= l.up.length - 3) this.leaveLift(p, this.dir.clone().setY(0).normalize().applyAxisAngle(UP, -0.45), 2.5, true);
  }

  private gatherPoles(dt: number, together: boolean) {
    this.gathered = THREE.MathUtils.clamp(this.gathered + (together ? dt : -dt) * 2.2, 0, 1);
    this.visit.gear.gather(THREE.MathUtils.smoothstep(this.gathered, 0, 1), this.polesAt, this.polesTilt);
  }

  /** Tiré par la perche : les skis restent libres de se déplacer sur la trace. */
  private updateTow(dt: number, tow: Tow, at: number) {
    const r = this.ride!, l = r.lift, sk = this.skier, hf = this.L.near, inp = this.input;
    const kept = tow.update(dt, inp, at, l.mult);
    const p = new THREE.Vector3(), dir = this.dir, heading = tow.place(p, dir);
    p.y = hf.height(p.x, p.z);
    r.sR = tow.s;
    // le skieur physique suit : mêmes traces, mêmes gerbes, mêmes bruits de glisse
    sk.pos.copy(p); sk.pos.y += tow.hop; sk.heading = heading;
    sk.vel.copy(dir).multiplyScalar(tow.v); sk.speed = tow.v;
    sk.edge = tow.lean; sk.skid = tow.skid; sk.airborne = tow.hop > 0; sk.powder = 1 - this.pistes.grooming(p.x, p.z);
    sk.carveLoad = Math.min(0.6, Math.abs(tow.lean)); sk.polePhase = -1; sk.fallen = 0;
    const height = tow.hop > 0 ? 0 : this.snow.surface(p.x, p.z, sk.press);
    this.lift += (height - this.lift) * (1 - Math.exp(-dt * 16));

    const root = this.avatar.root, n = hf.normal(p.x, p.z, this.v2);
    root.position.copy(sk.pos); root.position.y += this.lift;
    root.quaternion.setFromUnitVectors(UP, n).multiply(new THREE.Quaternion().setFromAxisAngle(UP, heading));
    const chatter = 0.03 * Math.sin(tow.s * 2.1) + 0.02 * Math.sin(tow.s * 5.3 + 1);
    this.upright(root.quaternion, dt, 0);
    this.avatar.pose({ cross: this.cross, crouch: tow.crouch + chatter, lean: tow.lean, tuck: 0, pole: 0, mode: 'drag', twist: tow.turn * 0.8, look: 1 - THREE.MathUtils.smoothstep(r.t, 0.15, 0.8), t: this.t });
    this.polesAt.set(0.35, 0.98, 0.12); this.polesTilt = 0.74;
    this.gatherPoles(dt, true);
    tow.hold(this.avatar);
    if (tow.landed) { this.audio.play('land-soft', 0.5); this.fx.puff(p, 22); }
    this.rideHUD(tow.s, l);

    const near = tow.s > l.up.length - 26, top = near || tow.letting >= 0 && tow.s > l.up.length - 30, end = tow.s >= l.up.length - 3;
    if (tow.letting < 0 && r.t > 0.9 && tow.hop <= 0 && inp.hit('lift')) { tow.letting = 0; this.audio.play('ski-grab', 0.5, 1.1); }
    this.showPrompt(near && tow.letting < 0 ? { title: 'Lâcher la perche', sub: 'Arrivée' } : null);
    if (tow.letting < Tow.LET && !end && kept) return;
    // lâchée à temps, on file sur son élan ; sinon elle s'arrache et déséquilibre
    const torn = tow.letting < 0.3;
    if (!kept && tow.s < 16) this.trouble = 9;
    this.audio.play('tow-release', 0.9, torn ? 1.12 : 1);
    tow.release(); this.loosePole = tow;
    const flex = tow.crouch;
    this.leaveLift(p, new THREE.Vector3(Math.sin(heading), 0, Math.cos(heading)), Math.max(1.2, Math.min(tow.v, l.data.speed * 1.2)), top, torn && top ? 'Perche arrachée' : '');
    sk.crouch = flex;
    if (torn) { sk.vel.multiplyScalar(0.6); sk.landed = 0.55; sk.impact = 0.6; this.shock = Math.max(this.shock, 0.45); }
    if (!top) this.career.add('lost');
    if (!top) this.toast(kept ? 'Perche lâchée' : 'La perche t\'a échappé', TOUCH ? 'Retourne en bas pour la reprendre' : `${keyLabel(settings.bindings.lift[0])} en bas pour la reprendre`);
  }

  /** Le siège ralentit en gare haute. */
  private docking(l: LiftRuntime, remaining: number) {
    return THREE.MathUtils.lerp(Math.min(1, DOCK_SPEED / l.data.speed), 1, THREE.MathUtils.smoothstep(remaining, DOCK + 3, 40));
  }

  /** Tout droit dans l'axe du siège ; un écart vers la droite seulement si quelque chose barre la rampe. */
  private wayOut(l: LiftRuntime, at: number) {
    const hf = this.L.near, p = l.up.at(at, new THREE.Vector3()).addScaledVector(l.right, -this.seatShift(this.ride!)), ahead = Math.atan2(l.exitDir.x, l.exitDir.z);
    const blocked = (h: number) => {
      for (let d = 0.5; d < 15; d += 0.5) {
        const q = this.v2.set(p.x + Math.sin(h) * d, 0, p.z + Math.cos(h) * d); q.y = hf.height(q.x, q.z);
        if (this.skier.env.obstacle(q, 0.7)) return 16 - d;
      }
      return 0;
    };
    let best = 0, least = Infinity;
    for (let a = 0; a <= 1.4; a += 0.1) {
      const cost = a + blocked(ahead - a);
      if (cost < least) { least = cost; best = a; }
    }
    return best;
  }

  /** Arrivée : au joueur de se lever quand ses skis touchent la neige. */
  private standUp(remaining: number) {
    const r = this.ride!, gauge = $('stand'), pace = Math.min(r.lift.data.speed, DOCK_SPEED), early = (remaining - STAND) / pace;
    const ready = remaining < DOCK && r.bar === 0 && !r.barMove && r.t > 0.9;
    gauge.classList.toggle('hidden', !ready);
    if (!ready) return;
    (gauge.firstElementChild as HTMLElement).style.left = `${(THREE.MathUtils.clamp((AHEAD - early) / (AHEAD + SAFE), 0, 1) * 100).toFixed(1)}%`;
    if (!this.input.hit('jump') && early > -SAFE) return;
    r.up = 0; r.stand = early > -SAFE ? early : -9; r.exit = this.wayOut(r.lift, r.lift.up.length - remaining + pace * RISE);
    gauge.classList.add('hidden');
  }

  /** Garde-corps du siège : c'est au joueur de le baisser, puis de le relever avant l'arrivée. */
  private handleBar(dt: number, remaining: number, yaw: number) {
    const r = this.ride!, l = r.lift, { smoothstep: ss, lerp } = THREE.MathUtils, LENGTH = 2;
    const seated = r.sit > 0.98 && r.t > 0.9, arriving = remaining < Math.max(60, 14 * l.data.speed);
    if (seated && !r.barMove && (r.bar > 0 || !arriving) && this.input.hit('lift')) { r.barMove = r.bar > 0 ? -1 : 1; r.barT = 0; }
    let reach = 0, rise = 0, dodge = 0;
    if (r.barMove) {
      const before = r.barT, down = r.barMove > 0; r.barT += dt;
      const t = r.barT, k = ss(t, 0.5, 1.5);
      if (before < (down ? 1.1 : 0.55) && t >= (down ? 1.1 : 0.55)) this.audio.play(down ? 'bar-down' : 'bar-up', 0.9);
      r.bar = down ? k : 1 - k;
      reach = ss(t, 0, 0.45) * (down ? 1 : 1 - ss(t, 1.55, LENGTH));
      rise = reach * (1 - r.bar); dodge = ss(t, 0.35, 0.8) * (1 - ss(t, 1.4, LENGTH));
      if (t >= LENGTH) { r.barMove = 0; r.bar = down ? 1 : 0; }
    } else if (r.bar > 0) reach = 1;
    // barre encore baissée au quai : l'agent arrête la ligne
    if (remaining < 15 && r.bar > 0) {
      l.mult = 0;
      if (!r.barMove && this.toastTimer <= 0) this.toast('Ligne arrêtée', 'Relève la barre pour débarquer');
    }
    if (!seated || r.barMove) this.showPrompt(null);
    else if (r.bar === 0 && !arriving) this.showPrompt({ title: 'Baisser la barre', sub: '' });
    else if (r.bar > 0 && arriving) this.showPrompt({ title: 'Relever la barre', sub: 'Arrivée' });
    else if (r.bar === 0 && remaining < DOCK && r.up < 0) this.showPrompt({ title: 'Se lever', sub: '', key: 'jump' });
    else this.showPrompt(null);

    this.avatar.pose({ crouch: 0, lean: 0, tuck: 0, pole: 0, sit: r.sit, mode: 'chair', t: this.t, rise, dodge, rest: ss(r.bar, 0.85, 1) * (1 - dodge) });
    this.polesAt.set(0.27, lerp(1.0, 0.82, r.sit), lerp(0.16, 0.34, r.sit)); this.polesTilt = lerp(0.72, -0.4, r.sit);
    this.gatherPoles(dt, true);
    if (reach <= 0) return;
    l.up.at(l.up.length - remaining, this.v2);
    this.avatar.reach(0, barHandle(this.seatShift(r) - 0.2, r.bar, this.v1).applyAxisAngle(UP, yaw).add(this.v2), reach);
  }

  rideHUD(s: number, l: LiftRuntime) {
    const remain = Math.max(0, (l.up.length - s) / (l.data.speed * (l.mult || 1)));
    $('ride-fill').style.width = `${Math.min(100, s / l.up.length * 100).toFixed(1)}%`;
    put($('ride-eta'), remain > 60 ? `${Math.floor(remain / 60)} min ${String(Math.floor(remain % 60)).padStart(2, '0')}` : `${Math.ceil(remain)} s`);
  }

  /** Écart entre la pente et l'aplomb, vu du skieur. En descente, il penche avec la pente ; `still` : à l'arrêt ou au frein, il se redresse. */
  private upright(root: THREE.Quaternion, dt: number, still: number) {
    const up = this.v1.copy(UP).applyQuaternion(this.level.copy(root).invert()), k = 1 - Math.exp(-dt * 9);
    this.cross += (THREE.MathUtils.clamp(Math.atan2(-up.x, up.y), -0.85, 0.85) - this.cross) * k;
    this.along += (THREE.MathUtils.clamp(Math.atan2(up.z, up.y), -0.5, 0.5) * still - this.along) * k;
  }
  private cross = 0; private along = 0; private level = new THREE.Quaternion();

  /** Avatar debout au sol (attente au portillon). */
  poseOnGround(p: THREE.Vector3, heading: number, o: { crouch: number; polePhase: number; look?: number }) {
    this.avatar.root.position.copy(p);
    const n = this.L.near.normal(p.x, p.z, this.v2);
    const q = new THREE.Quaternion().setFromUnitVectors(UP, n);
    this.avatar.root.quaternion.copy(q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, heading)));
    this.upright(this.avatar.root.quaternion, 1 / 60, 1);
    this.avatar.pose({ cross: this.cross, along: this.along, crouch: o.crouch, lean: 0, tuck: 0, pole: 0, polePhase: o.polePhase, look: o.look, mode: 'ski', t: this.t });
  }

  /** Pente dans la direction regardée, du recul de la caméra jusqu'à la portion de piste qui arrive. */
  private grade(p: THREE.Vector3, dir: THREE.Vector3, speed: number) {
    const hf = this.L.near, y = hf.smooth(p.x, p.z), at = (d: number) => (y - hf.smooth(p.x + dir.x * d, p.z + dir.z * d)) / d, far = 7 + speed * 0.7;
    return THREE.MathUtils.clamp(at(far) * 0.4 + at(far * 0.5) * 0.25 + at(-5) * 0.35, -0.35, 0.85);
  }

  snapCamera() {
    const sk = this.skier, f = sk.forward(this.v1), up = 3.4 + 5 * Math.max(0, this.incline = this.grade(sk.pos, f, 0));
    this.camPos.set(sk.pos.x - f.x * 5, sk.pos.y + up, sk.pos.z - f.z * 5);
    this.camOff.set(-f.x * 5, up, -f.z * 5);
    this.camLook.copy(sk.pos).addScaledVector(f, 4);
  }

  /** Angle de vue dégagé pendant l'attente : de trois quarts, sans cabane ni pylône devant. */
  private clearView(p: THREE.Vector3, dir: THREE.Vector3) {
    const start = this.ride!.lift.up.pts[0], from = Math.atan2(dir.x, dir.z), probe = new THREE.Vector3();
    const open = (a: number) => [1.5, 3, 4.5, 6, 7.2].every(d => {
      probe.set(p.x - Math.sin(from + a) * d, p.y + 1.5, p.z - Math.cos(from + a) * d);
      return !this.lifts.sheds.some(s => Math.hypot(s.x - probe.x, s.z - probe.z) < s.r + 0.3) && Math.hypot(start.x - probe.x, start.z - probe.z) > 1.7 && !this.buildings.collide(probe, 0.5);
    });
    if (!open(this.view)) this.view = [2.3, -2.3, 1.6, -1.6, 2.9, 0.8, -0.8].find(open) ?? 2.3;
    return this.view;
  }
  private view = 2.3;

  private helm = new Helm(); private aloft = 0; private aim = new THREE.Vector3();
  private bearing = new Bearing(); private swivel = new THREE.Quaternion();
  updateCamera(dt: number) {
    if (this.kept) { this.camera.fov = this.kept; this.kept = 0; }
    const sk = this.skier, cam = this.camera, hf = this.L.near, inp = this.input;
    const speed = this.mode === 'ski' ? sk.speed : 0;
    const fx = settings.speedFx, fall = this.fall, helmetOn = this.camMode === 1 && !fall.active;
    const shakes = settings.headFx, onSnow = this.mode === 'ski' && !fall.active;
    if (onSnow) this.helm.update(dt, sk, shakes); else this.helm.reset();
    // en vol, la caméra extérieure recule et descend : la hauteur se voit
    this.aloft += ((onSnow && sk.airborne ? THREE.MathUtils.smoothstep(sk.clearance, 0.9, 4.5) : 0) - this.aloft) * (1 - Math.exp(-dt * (sk.airborne ? 4 : 3)));
    this.shock *= Math.exp(-dt * 5); this.orbit += ((fall.limp ? 1 : 0) - this.orbit) * (1 - Math.exp(-dt * (fall.limp ? 3.2 : 2)));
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
    if (this.mode === 'ski' && !fall.active) { const yaw = this.bearing.update(dt, Math.atan2(dir.x, dir.z), speed, sk.airborne && !sk.wing.flying); dir.set(Math.sin(yaw), 0, Math.cos(yaw)); } else this.bearing.reset();
    // pendant une chute, la caméra passe sur le côté, bas sur la neige
    if (this.orbit > 0.01) dir.lerp(fall.way, fall.limp ? 1 : 0).normalize().applyAxisAngle(UP, this.orbit * 1.05 * this.fallSide);
    dir.applyAxisAngle(UP, this.camYaw);
    const p = fall.limp ? this.fallEye.copy(fall.center).addScaledVector(UP, -0.7) : this.tricks.active ? sk.pos : this.avatar.root.position;
    // à haute vitesse la caméra se rapproche et descend : le sol défile plus près
    const sv = Math.min(1, speed / 30) * Math.min(1, fx);
    let back = 4.6 - sv * 0.9, up = 1.75 - sv * 0.4, look = 1.2;
    if (this.mode === 'lift') {
      const drag = this.ride && (this.ride.lift.kind === 'drag' || this.ride.lift.kind === 'carpet');
      back = drag ? 4.6 : 5; up = drag ? 1.8 : 2.4; look = 1.1;
      if (this.camMode !== 1 && this.ride?.phase === 'ride') dir.applyAxisAngle(UP, drag ? 0.32 : this.ride.barMove ? 1.5 : 0.72);
      // en attente au portillon : vue de trois quarts arrière pour voir arriver le siège
      if (this.ride?.phase === 'approach') { dir.applyAxisAngle(UP, this.clearView(p, dir)); back = 6; up = 2.0; look = 1.0; }
    }
    // la caméra suit la pente : plus elle descend, plus on se place haut et plus on vise loin en contrebas
    const follows = this.mode === 'ski' ? 1 - this.orbit : 0;
    this.incline += ((follows ? this.grade(p, dir, speed) : 0) - this.incline) * (1 - Math.exp(-dt * 2.6));
    const tilt = Math.atan(this.incline) * follows, reach = this.mode === 'lift' ? 2 : 6 + Math.min(6, speed * 0.25);
    if (this.camMode === 0 && this.mode === 'ski') { up += 1.7; look += 0.1; }
    // assis ou couché, on suit de plus bas
    if (this.mode === 'ski' && !fall.active) { const { low } = rideOf(this.avatar.look); up -= low; look -= low; }
    if (!fall.active) { const short = 1.1 * (1 - this.avatar.tall); up -= short * 0.6; look -= short; back -= short; }
    // sous la roche la caméra se tasse derrière le skieur
    this.bore += ((this.mode === 'ski' ? this.line.inside(p.x, p.z, 9) : 0) - this.bore) * (1 - Math.exp(-dt * 6));
    if (this.bore > 0.01) { back = THREE.MathUtils.lerp(back, 3.7, this.bore); up = THREE.MathUtils.lerp(up, 1.35, this.bore); look = THREE.MathUtils.lerp(look, 1.15, this.bore); }
    // sous le toit d'une gare elle reste basse et proche, le temps d'en sortir
    const porch = this.mode === 'ski' && !fall.active ? this.lifts.porch(p.x, p.z) : 0;
    this.porch = porch > this.porch ? porch : this.porch + (porch - this.porch) * (1 - Math.exp(-dt * 4));
    if (this.porch > 0.01) { back = THREE.MathUtils.lerp(back, 3.6, this.porch); up = THREE.MathUtils.lerp(up, 0.75, this.porch); }
    back = THREE.MathUtils.lerp(back, 4.7, this.orbit); up = THREE.MathUtils.lerp(up, 1.2, this.orbit); look = THREE.MathUtils.lerp(look, 0.75, this.orbit);
    if (this.aloft > 0.01) { back += 1.2 * this.aloft; up -= 0.9 * this.aloft; look -= 0.25 * this.aloft; }
    // la voile tient dans l'image : on recule et on vise plus haut
    if (this.mode === 'ski' && sk.wing.fill > 0) { const k = THREE.MathUtils.smoothstep(sk.wing.fill, 0, 0.55); back += 4.3 * k; up -= 0.2 * k; look += 1.8 * k; }
    if (this.camMode === 2) { back *= 2.4; up *= 2.6; }
    // de près, on vise plus bas : les skis restent dans l'image
    if (this.mode === 'ski' && this.camMode === 0) look -= 1.1 * Math.max(0, 1 - settings.camDistance) * (1 - sk.wing.fill) * (1 - this.orbit);
    const dist = Math.hypot(back, up) * THREE.MathUtils.lerp(this.mode === 'ski' ? THREE.MathUtils.lerp(settings.camDistance, span(), sk.wing.fill) : span(), Math.min(1, span()), this.bore);
    const pitch = THREE.MathUtils.clamp(Math.atan2(up, back) + this.camPitch + tilt * (tilt > 0 ? 0.85 : 0.4), -0.2, 1.4);
    const want = this.v1.copy(p).addScaledVector(dir, -dist * Math.cos(pitch)).addScaledVector(UP, dist * Math.sin(pitch));
    if (helmetOn) {
      this.avatar.eyePose(this.camPos, cam.quaternion);
      // l'œil passe au-dessus du nez de l'engin, et devant les bras qui tiennent un guidon ou un manche
      const kind = this.mode === 'ski' ? this.avatar.mount?.ride.id : undefined, prone = kind === 'airboard';
      const body = this.avatar.root.quaternion;
      if (onSnow) {
        // l'œil pivote autour du cou, avec le regard et non avec le casque
        this.camPos.sub(this.v2.set(0, -0.006, 0.128).applyQuaternion(cam.quaternion));
        this.lookout(dt, body);
        // tête tournée loin de l'axe, l'œil s'avance et passe au-dessus de l'épaule : la veste reste derrière lui
        const { reach, across } = this.helm;
        this.camPos.add(this.v2.set(0, -0.006, 0.128 + 0.2 * reach * (1 - 0.6 * across)).applyQuaternion(cam.quaternion)).add(this.v2.set(0, this.helm.height(shakes) + 0.3 * across, 0.16 * across).applyQuaternion(body));
      }
      if (prone) this.camPos.add(this.v2.set(0, 0.13, 0).applyQuaternion(body)); else if (kind === 'snowscoot' || kind === 'yooner') this.camPos.add(this.v2.set(0, 0.16, 0.2).applyQuaternion(body));
      cam.rotateY(Math.PI + this.camYaw);
      // la tête reste tournée vers la vallée pendant que les skis virent
      if (follows) { const ahead = this.v2.set(0, 0, -1).applyQuaternion(cam.quaternion); cam.quaternion.premultiply(this.swivel.setFromAxisAngle(UP, THREE.MathUtils.clamp(this.bearing.from(Math.atan2(ahead.x, ahead.z) - this.camYaw), -1.3, 1.3) * 0.85 * (1 - this.air) * THREE.MathUtils.smoothstep(speed, 2, 6))); }
      // à l'arrêt on regarde ses spatules, en vitesse on lève les yeux
      cam.rotateX(-this.camPitch - (prone ? -0.04 : this.mode === 'ski' ? 0.4 - 0.2 * THREE.MathUtils.smoothstep(this.skier.speed, 2, 9) : 0) * (1 - this.helm.free));
      if (onSnow) { cam.rotateX(-this.helm.pitch(shakes)); cam.rotateY(this.helm.yaw); cam.rotateZ(this.helm.roll); }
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
      const g = hf.height(this.camPos.x, this.camPos.z) + this.snow.surface(this.camPos.x, this.camPos.z, 0) + 0.6;
      if (this.camPos.y < g) this.camPos.y = g;
      if (this.porch > 0.01) this.camPos.y = Math.min(this.camPos.y, Math.max(g, THREE.MathUtils.lerp(this.camPos.y, p.y + 1.75, this.porch)));
      if (this.bore > 0.01) this.camPos.y = Math.max(g - 0.3, Math.min(this.camPos.y, this.line.roof(this.camPos.x, this.camPos.z)));
      this.camLook.lerp(this.v2.copy(p).addScaledVector(UP, look - this.incline * follows * reach * 0.75).addScaledVector(dir, reach), 1 - Math.exp(-dt * 10));
    }
    cam.position.copy(this.camPos);
    // vibrations : vitesse, dérapage, réception
    if (this.mode === 'ski' && this.camMode !== 1) {
      this.snowPhase += speed * dt * 2.4;
      const vibration = sk.airborne ? 0 : (sv * sv * (0.014 + sk.powder * 0.01) + sk.skid * 0.018) * fx;
      cam.position.y += vibration * (Math.sin(this.snowPhase) + 0.4 * Math.sin(this.snowPhase * 1.73)) - sk.landed * 0.06 + this.helm.y * 2.4;
    }
    if (this.shock > 0.01) { const s = this.shock * 0.16 * fx; cam.position.x += Math.sin(this.t * 71) * s; cam.position.y += Math.sin(this.t * 83 + 1) * s; }
    if (!helmetOn) cam.lookAt(this.camLook);
    // la caméra accompagne l'inclinaison dans les virages
    const roll = this.mode === 'ski' && this.camMode !== 2 ? this.lean * 0.12 * Math.min(1, speed / 12) * fx : 0;
    this.camRoll += (roll - this.camRoll) * Math.min(1, dt * 4);
    if (!helmetOn) cam.rotateZ(-this.camRoll);
    const helmet = helmetOn && this.mode === 'ski';
    const fov = settings.fov + ((helmet ? 20 : 0) + (helmet ? 12 : 24) * Math.min(1, speed / 28) ** 1.2 * fx * (1 - this.orbit) + (helmet ? 5 * this.helm.free * fx : 7 * this.aloft * fx)) * widen() - 9 * this.orbit;
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 3);
    cam.near = helmetOn ? 0.07 : 0.3; cam.updateProjectionMatrix();
    this.wear(dt, helmetOn);
  }

  /** Regard sous le masque : en vol il quitte l'axe du casque et cherche l'endroit où l'on va poser. */
  private lookout(dt: number, body: THREE.Quaternion) {
    const { skier: sk, tricks: { weight: w, spin, side }, camera: cam } = this, flat = Math.hypot(sk.vel.x, sk.vel.z), far = (7 + 0.5 * sk.speed) / Math.max(flat, 1);
    // on vise un peu après le point de chute, jamais ses pieds
    this.aim.copy(sk.touch).sub(this.camPos); this.aim.x += sk.vel.x * far; this.aim.z += sk.vel.z * far; this.aim.y -= 0.12 * far * flat;
    if (flat < 1) this.aim.addScaledVector(sk.forward(this.v2), 6);
    const flying = sk.airborne && !sk.wing.flying && (spin !== null || (sk.airTime > 0.1 && sk.airTime + sk.airLeft > 0.45));
    // une saisie se regarde, puis les yeux reviennent à la neige
    const grip = spin ? 0 : Math.max(w.grab, w.tail, w.truck, w.croise) * THREE.MathUtils.smoothstep(sk.airLeft, 0.35, 0.6);
    this.helm.gaze(dt, body, this.aim.normalize(), cam.quaternion, flying, 0.8 * grip, w.tail > 0.3 ? -side : side);
  }

  private goggles = new Goggles($('goggles')); private glanced = new THREE.Vector3(); private glance = new THREE.Vector3();
  /** Ce que le masque reçoit : soleil dans l'écran, neige soulevée, mouvements de tête. */
  private wear(dt: number, on: boolean) {
    const sk = this.skier, ski = this.mode === 'ski', ahead = this.glance.set(0, 0, -1).applyQuaternion(this.camera.quaternion), old = this.glanced;
    const yaw = Math.atan2(ahead.x * old.z - ahead.z * old.x, ahead.x * old.x + ahead.z * old.z) / Math.max(dt, 0.004), pitch = (ahead.y - old.y) / Math.max(dt, 0.004); old.copy(ahead);
    const sun = { x: 0, y: 0, k: 0 };
    if (on) {
      const facing = ahead.dot(this.atmo.sunDir), s = this.v1.copy(this.atmo.sunDir).applyQuaternion(this.swivel.copy(this.camera.quaternion).invert());
      const reach = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)), z = Math.max(0.2, -s.z);
      sun.x = THREE.MathUtils.clamp(s.x / z / reach / this.camera.aspect, -1.2, 1.2); sun.y = THREE.MathUtils.clamp(s.y / z / reach, -1.2, 1.2); sun.k = THREE.MathUtils.smoothstep(facing, 0.35, 0.9) * this.climate.glare;
    }
    this.goggles.update(dt, { on, speed: ski ? sk.speed : 0, powder: ski ? sk.powder : 0, skid: ski ? sk.skid : 0, airborne: sk.airborne, sun, yaw, pitch, drop: ski ? this.helm.y * settings.headFx : 0 }, PALETTE[this.avatar.look.eyes1] ?? '#ff7a1a');
  }

  updateHUD(dt: number) {
    const sk = this.skier;
    // lancé, il ne reste que l'utile ; le détail revient dès qu'on ralentit
    this.cruise = this.mode === 'ski' && sk.speed > 6 ? Math.min(1.2, this.cruise + dt) : sk.speed < 3 || this.mode !== 'ski' ? 0 : this.cruise; $('hud').classList.toggle('cruise', this.cruise >= 1.2 && !this.commands?.open);
    this.jumpReadout = Math.max(0, this.jumpReadout - dt);
    const jump = $('jump-height');
    const sled = this.mode === 'sled' ? this.rescue.sled! : null, flying = !!sled?.airborne && sled.air.t > 0.35;
    jump.classList.toggle('hidden', sled ? !flying && !this.hop : this.mode !== 'ski' || (!sk.airborne && !this.jumpReadout));
    if (sled) { if (flying) put(jump, `Saut ${fmt(sled.air.t, 1)} s · ${fmt(sled.air.far)} m`); else if (this.hop) put(jump, this.hopText); }
    else if (sk.wing.out && (sk.airborne || this.jumpReadout)) put(jump, sk.airborne ? `Vol ${fmt(sk.airTime)} s · ${fmt(Math.max(0, sk.clearance), sk.clearance < 10 ? 1 : 0)} m` : `Vol : ${fmt(this.flown)} s, ${fmt(sk.far)} m`);
    else if (sk.airborne) {
      const clearance = Math.max(0, sk.clearance);
      put(jump, TOUCH ? `Saut ${fmt(Math.max(sk.drop, clearance), 1)} m` : `Saut ${fmt(clearance, 2)} m · Max ${fmt(Math.max(sk.drop, clearance), 2)} m`);
    } else if (this.jumpReadout) put(jump, TOUCH ? `Saut ${fmt(sk.drop, 1)} m · ${fmt(sk.far)} m` : `Saut : ${fmt(sk.drop, 1)} m de haut, ${fmt(sk.far)} m de long`);
    const hudSpeed = this.ride ? (this.ride.phase === 'approach' ? 0 : this.ride.lift.data.speed * Math.min(1, this.ride.lift.mult)) : sk.speed;
    put($('spd'), String(Math.round(hudSpeed * 3.6)));
    $('spd').classList.toggle('fast', sk.speed * 3.6 > (this.mode === 'sled' && this.rescue.phase === 'back' ? this.rescue.sled!.loaded ? 40 : 60 : this.mode === 'sled' ? 110 : 70));
    put($('alt'), `${fmt(Math.round(sk.pos.y))} m`);
    put($('vmax'), `max ${Math.round(sk.maxSpeed * 3.6)} km/h`);
    // jauge d'énergie (bâtons) et de saut
    const en = $('energy');
    // sur ordinateur, la charge se lit autour de la boussole, à côté du skieur
    const loading = TOUCH && sk.jumpCharge > 0;
    en.classList.toggle('show', this.mode === 'ski' && (sk.stamina < 0.995 || sk.poling > 0 || loading));
    ($('energy-fill') as HTMLElement).style.width = `${(loading ? sk.jumpCharge : sk.stamina) * 100}%`;
    en.classList.toggle('low', !loading && sk.stamina < 0.25);
    put($('energy-label'), loading ? 'Saut' : 'Énergie');
    put($('dist'), `${fmt(sk.distance / 1000, 1)} km`); this.showQuest();
    const pEl = $('piste');
    pEl.classList.toggle('hidden', this.mode === 'lift');
    if (this.mode === 'ski' || this.mode === 'sled') {
      const big = this.bigair.contains(sk.pos.x, sk.pos.z), inPark = big || this.park.contains(sk.pos.x, sk.pos.z);
      const n = inPark ? null : this.pistes.nearest(sk.pos.x, sk.pos.z);
      const loose = Math.round(this.snow.powder * 100), cm = n && !this.snow.all ? `${Math.round((15 + 185 * this.snow.depth(sk.pos.x, sk.pos.z)) / 5) * 5} cm` : n ? `poudreuse ${loose} cm` : `${loose} cm`;
      const name = big ? 'Le Grand Saut' : inPark ? 'Snowpark' : n ? (n.piste.name ?? (n.piste.kind === 'connection' ? 'Liaison' : 'Piste')) : 'Hors-piste';
      (pEl.querySelector('i') as HTMLElement).style.background = inPark ? '#35caff' : n ? DIFF_COLOR[n.piste.difficulty] : 'rgba(255,255,255,0.35)';
      put(pEl.querySelector('b')!, name);
      put(pEl.querySelector('small')!, inPark ? 'Freestyle' : `${n ? (n.piste.kind === 'connection' ? 'Liaison' : `Piste ${DIFF_NAME[n.piste.difficulty].toLowerCase()}`) : loose < 5 ? 'Neige dure' : 'Poudreuse'} · ${name === this.weather.run && this.weather.kind ? CONDITIONS[this.weather.kind].name : cm}`); pEl.classList.toggle('wild', !!this.weather.run && name === this.weather.run);
      // bandeau quand on entre sur une autre piste (après une seconde dessus, pour éviter les clignotements)
      const key = n?.piste.name ?? '';
      if (key !== this.pisteCand) { this.pisteCand = key; this.pisteCandT = 0; }
      this.pisteCandT += dt;
      if (key && key !== this.lastPiste && this.pisteCandT > 0.8 && (this.mode === 'ski' || this.mode === 'sled')) {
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
    const rc = this.race.course, cp = this.mode === 'ski' || this.mode === 'sled' ? this.curPiste : null;
    if (this.even = !this.even) this.map.drawMini(this.miniCtx, sk.pos.x, sk.pos.z, sk.heading, 900, rc ? { pts: rc.pts, color: '#ff5a1f' } : cp ? { pts: cp.pts, color: DIFF_COLOR[cp.difficulty] } : undefined);
    this.terrain.uniforms.uGlow.value.set(sk.pos.x, sk.pos.z, settings.pisteHelpers && (this.mode === 'ski' || this.mode === 'sled') ? 1 : 0);
    this.toasting(dt);
  }

  /** Un geste du skieur, au moment où il a lieu. */
  private sound({ beat, force: f, side, after }: Cue) {
    const a = this.audio, vary = 0.94 + Math.random() * 0.12, soft = this.skier.powder;
    if (beat === 'pole') a.play('pole', (0.25 + 0.5 * f) * (1 - 0.5 * soft), vary, side, after);
    else if (beat === 'bite') a.play('bite', (0.12 + 0.6 * f) * (1 - 0.6 * soft), vary * (1.05 - 0.15 * f), side, after);
    else if (beat === 'step') a.play('step', 0.4 * f + 0.05, vary, side, after);
    else if (beat === 'stop') a.play('ski-stop', 0.2 + 0.6 * f, 1.05 - 0.15 * f, side, after);
    else if (beat === 'pop') a.play('ski-pop', 0.55 * f, vary, side, after);
    else if (beat === 'swing') a.play('swing', 0.2 + 0.4 * f, 0.85 + 0.2 * f, side, after);
    else if (beat === 'bump') a.play('land-soft', 0.12 + 0.35 * f, 1.15 * vary, side, after);
    else {
      a.play('land-soft', 0.45 + 0.35 * f, vary * (1 - 0.1 * f), side, after);
      if (f > 0.3) a.play('land-hard', (f - 0.15) * (1 - 0.6 * soft), vary * (1.05 - 0.12 * f), side, after);
    }
  }

  updateAudio(dt: number) {
    void dt;
    const a = this.audio; if (!a.ctx) return;
    const playing = this.state === 'play' || this.state === 'pause' || this.state === 'map';
    const sk = this.skier;
    const skiing = playing && (this.mode === 'ski' || this.towed) && !sk.airborne && sk.fallen <= 0;
    const v = playing ? this.mode === 'drone' ? this.drone.velocity.length() : sk.speed : 0;
    const vn = Math.min(1, v / 25);
    a.set('menu', this.state === 'menu' ? settings.music * 0.7 : 0, 1, 0.6);
    // en l'air la neige se tait : il ne reste que le vent, plus aigu
    const up = playing && this.mode === 'ski' && sk.airborne ? THREE.MathUtils.smoothstep(sk.airTime, 0.1, 0.5) : 0;
    a.set('wind', playing ? (this.mode === 'lift' ? 0.18 : 0.03 + vn * vn * 0.9 + up * (0.1 + 0.35 * vn)) + 0.6 * this.weather.gust + (this.weather.warn ? 0.18 : 0) + (this.visit.inside ? 0 : 0.02 * Math.min(16, Math.max(0, this.climate.sky.wind - 3))) : 0, 0.8 + vn * 0.5 + 0.22 * up + 0.35 * this.weather.gust);
    // neige sous les skis : mêmes grandeurs que la pose du corps, sans lissage audible
    const firm = 1 - sk.powder, load = sk.carveLoad, skid = Math.max(sk.skid, sk.slick * 0.5, this.mode === 'ski' ? this.form.wedge * 0.45 : 0), quick = 0.018;
    a.set('ski-glide', skiing ? Math.min(0.55, v / 14) * firm * (1 - 0.55 * load) * (1 - 0.8 * skid) : 0, 0.8 + vn * 0.5, quick, 2500 + 12000 * vn);
    a.set('ski-carve', skiing ? load ** 0.8 * Math.min(1, v / 9) * firm * (1 - 0.7 * skid) : 0, 0.82 + vn * 0.35 + load * 0.12, quick, 1800 + 11000 * load * (0.3 + 0.7 * vn));
    a.set('ski-scrape', skiing ? skid * Math.min(1, v / 4) * (0.25 + 0.75 * firm) * (0.55 + 0.6 * vn) : 0, 0.8 + 0.45 * Math.min(1, v / 16), quick, 2200 + 11000 * Math.min(1, v / 14));
    a.set('ski-powder', skiing ? sk.powder * Math.min(1, v / 8) * (0.5 + 0.5 * Math.max(load, skid)) : 0, 0.85 + vn * 0.25 + load * 0.1, quick, 3000 + 9000 * Math.max(vn, load));
    a.set('ski-chatter', skiing && this.mode === 'ski' ? this.form.chatter * 0.5 : 0, this.form.rattle(v), quick, 5000 + 6000 * vn);
    a.set('fall-slide', playing && this.mode === 'ski' ? this.fall.slide * 0.9 : 0, 0.8 + 0.4 * this.fall.slide, 0.05);
    const { wing } = sk, taut = playing && this.mode === 'ski' ? wing.fill : 0; a.set('canopy', taut * (0.08 + 0.5 * Math.min(1, v / 20) ** 1.3 + 0.12 * wing.pull + 0.14 * Math.abs(wing.bank)), 0.75 + 0.35 * vn + 0.12 * wing.pull);
    a.set('chairlift', playing && this.mode === 'lift' && this.ride?.lift.kind !== 'drag' ? 0.55 : 0, 1, 0.4);
    a.set('draglift', playing && this.mode === 'lift' && this.ride?.lift.kind === 'drag' ? 0.55 : 0, 1, 0.4);
    // ambiance : station près des bâtiments, haute montagne ailleurs
    const merlette = this.L.world.places.find(p => p.name === 'Orcières-Merlette');
    const listener = this.mode === 'drone' ? this.drone.pos : this.mode === 'walk' ? this.visit.pos : sk.pos;
    const dm = merlette ? Math.hypot(listener.x - merlette.x, listener.z - merlette.z) : 9999;
    const table = this.mode === 'walk' && this.visit.inside ? 1 : 0.7 * Math.max(0, 1 - listener.distanceTo(this.chalet.group.position) / 60);
    const resort = playing ? Math.max(Math.max(0, 1 - dm / 600) * 0.5, table) : 0;
    const s = this.mode === 'sled' ? this.rescue.sled : null, rpm = s?.rpm ?? 0, push = s?.load ?? 0, trek = s && !s.airborne ? Math.min(1, Math.abs(s.speed) / 26) : 0;
    // 1 700 à 7 250 tr/min, soit 42 à 181 explosions par seconde ; un filtre ouvre le son avec les gaz
    a.set('sled-engine', playing && s ? 0.32 + 0.02 * rpm + 0.11 * push : 0, (42.5 + 138.5 * rpm) / 96 * (1 + 0.006 * Math.sin(this.t * 2.3) + 0.004 * Math.sin(this.t * 5.1)), 0.06, 680 + 180 * rpm + 790 * push);
    a.set('sled-track', playing && s ? 0.26 * trek * (0.75 + 0.25 * s.powder) : 0, 0.75 + 0.4 * trek, 0.09, 900 + 2200 * trek);
    const n = playing ? this.outing?.noise : undefined; if (n) { a.set('ski-glide', Math.max(skiing ? 0.3 : 0, 0.5 * (n.glide ?? 0)), 0.8 + 0.4 * vn, 0.05, 2500 + 9000 * vn); a.set('ski-scrape', 0.6 * (n.scrape ?? 0), 0.9, 0.05, 6000); }
    a.set('zip-line', 0.75 * (n?.zip ?? 0) ** 0.7, 0.6 + 0.62 * (n?.zip ?? 0), 0.08); a.set('dogs-run', 0.8 * (n?.dogs ?? 0), 0.75 + 0.4 * (n?.dogs ?? 0), 0.12); a.set('diesel', 0.6 * (n?.diesel ?? 0), 0.72 + 0.4 * (n?.load ?? 0), 0.15);
    if (s) a.set('rotor', playing ? this.rescue.beat * 0.8 : 0, 1, 0.06);
    a.set('resort', resort, 1, 0.8);
    a.set('alpine', playing ? 0.35 * (1 - resort) : 0, 1, 0.8);
  }
}

/** Teinte moyenne d'un modèle peint. */
function tone(g: THREE.BufferGeometry) {
  const c = g.attributes.color, out = new THREE.Color(0, 0, 0);
  for (let i = 0; i < c.count; i += 7) { out.r += c.getX(i); out.g += c.getY(i); out.b += c.getZ(i); }
  return out.multiplyScalar(7 / c.count);
}

const game = new Game();
game.load().catch(e => {
  console.error(e);
  $('load-label').textContent = `Erreur de chargement : ${e.message ?? e}`;
  const again = document.createElement('button');
  again.className = 'retry'; again.textContent = 'Réessayer'; again.onclick = () => location.reload();
  $('load-label').after(again);
});
(window as unknown as { game: Game }).game = game;
