import { NOON, type SkyName } from './world/meteo';
/** Réglages persistants (graphismes, caméra, commandes, sons). */
export type Action = 'help' | 'left' | 'right' | 'forward' | 'brake' | 'tuck' | 'jump' | 'lift' | 'fast' | 'skip' | 'camera' | 'camReset' | 'map' | 'respawn' | 'drone' | 'skis' | 'spin' | 'flip' | 'front' | 'cork' | 'grab' | 'eagle' | 'daffy' | 'superman' | 'chat';

export const ACTIONS: { id: Action; label: string }[] = [
  { id: 'left', label: 'Virer à gauche' },
  { id: 'right', label: 'Virer à droite' },
  { id: 'tuck', label: 'Schuss, courir à pied' },
  { id: 'forward', label: 'Pas alternatif / bâtons' },
  { id: 'brake', label: 'Freiner' },
  { id: 'jump', label: 'Sauter, boire, planter les skis' },
  { id: 'spin', label: 'Figure de côté en vol' },
  { id: 'flip', label: 'Figure vers le bas en vol' },
  { id: 'front', label: 'Figure vers le haut en vol' },
  { id: 'cork', label: 'Figure en diagonale en vol' },
  { id: 'grab', label: 'Pose simple en vol (tenir)' },
  { id: 'eagle', label: 'Pose vers le bas en vol (tenir)' },
  { id: 'daffy', label: 'Pose de côté en vol (tenir)' },
  { id: 'superman', label: 'Pose vers le haut en vol (tenir)' },
  { id: 'skis', label: 'Chausser / déchausser les skis' },
  { id: 'lift', label: 'Remontée, action à pied' },
  { id: 'fast', label: 'Accélérer la remontée' },
  { id: 'skip', label: 'Arriver en haut' },
  { id: 'camera', label: 'Changer de caméra' },
  { id: 'drone', label: 'Sortir / ranger le drone' },
  { id: 'camReset', label: 'Recentrer la caméra' },
  { id: 'map', label: 'Carte 3D' },
  { id: 'help', label: 'Panneau des commandes' },
  { id: 'chat', label: 'Discuter avec les potes' },
  { id: 'respawn', label: 'Revenir au départ' },
];

export const DEFAULT_BINDINGS: Record<Action, string[]> = {
  drone: ['KeyG', ''],
  spin: ['KeyX', ''], flip: ['KeyB', ''], front: ['KeyN', ''], cork: ['KeyH', ''],
  grab: ['KeyJ', ''], eagle: ['KeyK', ''], daffy: ['KeyL', ''], superman: ['KeyU', ''], skis: ['KeyT', ''],
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  tuck: ['ShiftLeft', 'ShiftRight'], forward: ['ArrowUp', 'KeyW'], brake: ['ArrowDown', 'KeyS'],
  jump: ['Space', ''], lift: ['KeyE', 'Enter'], fast: ['KeyF', ''], skip: ['Tab', ''],
  help: ['KeyI', ''], chat: ['KeyY', ''], camera: ['KeyC', ''], camReset: ['KeyV', ''], map: ['KeyM', ''], respawn: ['KeyR', ''],
};

export interface Settings {
  quality: number;        // 0 légère, 1 équilibrée, 2 élevée
  renderScale: number;    // part de la résolution maximale
  adaptive: boolean;      // baisse la résolution si les images/s chutent
  fps: number;            // images par seconde au plus, 0 : celles de l'écran
  showPerf: boolean;
  shadows: boolean;
  polish: boolean;        // rayons du soleil, creux ombrés, reflets des lacs
  blur: number;           // flou de mouvement
  pisteHelpers: boolean;  // bordures de piste lumineuses autour du joueur
  fov: number;
  camDistance: number;    // multiplicateur
  camAutoCenter: boolean;
  mouseSens: number;
  invertY: boolean;
  steerSens: number;      // vitesse de montée de la commande clavier
  speedFx: number;        // intensité des effets de vitesse
  headFx: number;         // secousses et chocs ressentis dans le masque
  slowFall: boolean;      // ralenti pendant les chutes
  ranks: boolean;         // apparaître dans les classements en ligne
  tipsy: boolean;         // ivresse après une bière
  sky: SkyName | 'real'; hour: number; powder: boolean; depth: number;   // ciel du mode libre ; poudreuse sur les pistes aussi, épaisseur (cm)
  wild: boolean;          // verglas, jour blanc et vent en mode histoire
  slowTrick: boolean;     // ralenti et changements de plan pendant les belles figures
  master: number; sfx: number; ambience: number; music: number;
  touchSize: number; touchOpacity: number; touchSwap: boolean;   // boutons à l'écran
  bindings: Record<Action, string[]>;
}

// un téléphone part sur les réglages légers
const DEFAULTS: Settings = {
  headFx: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0.3 : 1,
  polish: true, blur: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 0.6,
  sky: 'sun', hour: NOON, powder: false, depth: 30, tipsy: true, ranks: true, wild: true, quality: matchMedia('(pointer: coarse)').matches ? 0 : 1, renderScale: 1, adaptive: true, showPerf: false, fps: matchMedia('(pointer: coarse)').matches ? 60 : 0, shadows: true, pisteHelpers: false, fov: 78, camDistance: 0.6, camAutoCenter: true, mouseSens: 1, invertY: false, steerSens: 1, speedFx: 1, slowFall: true, slowTrick: true,
  master: 0.8, sfx: 1, ambience: 0.7, music: 0.5,
  touchSize: 1, touchOpacity: 0.75, touchSwap: false,
  bindings: DEFAULT_BINDINGS,
};

function load(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem('om.settings') ?? '{}');
    if (s.quality === undefined && localStorage.getItem('om.quality')) s.quality = Number(localStorage.getItem('om.quality'));
    // les téléphones repassent une fois en qualité légère : les autres affichent deux à trois fois plus de choses
    if (matchMedia('(pointer: coarse)').matches && !localStorage.getItem('om.leger')) {
      localStorage.setItem('om.leger', '1');
      if (s.quality) { s.quality = 0; s.adaptive = true; localStorage.setItem('om.settings', JSON.stringify(s)); }
    }
    // caméra plus proche et plus large : ceux qui n'avaient touché à rien passent une fois aux nouvelles valeurs
    if (!localStorage.getItem('om.cadre')) {
      localStorage.setItem('om.cadre', '1'); const old = s.fov === 62 || s.camDistance === 1;
      if (s.fov === 62) delete s.fov; if (s.camDistance === 1) delete s.camDistance;
      if (old) localStorage.setItem('om.settings', JSON.stringify(s));
    }
    return { ...DEFAULTS, ...s, bindings: { ...DEFAULT_BINDINGS, ...(s.bindings ?? {}) } };
  } catch { return structuredClone(DEFAULTS); }
}

export const settings: Settings = load();
/** Recul pour ce qui est plus gros qu'un skieur (motoneige, traîneau, voile) : il se rapproche moins vite. */
export const span = () => settings.camDistance < 1 ? Math.sqrt(settings.camDistance) : settings.camDistance;
/** Part de l'élargissement dû à la vitesse : un champ déjà large s'ouvre moins, sans déformer les bords. */
export const widen = () => Math.min(1, Math.max(0.25, (100 - settings.fov) / 38));
const listeners: (() => void)[] = [];
export function saveSettings() { localStorage.setItem('om.settings', JSON.stringify(settings)); listeners.forEach(f => f()); }
export function onSettings(f: () => void) { listeners.push(f); }
export function resetBindings() { settings.bindings = structuredClone(DEFAULT_BINDINGS); saveSettings(); }

/** Libellé d'une touche selon la disposition du clavier (AZERTY affiche Q pour KeyA). */
let layout: Map<string, string> | null = null;
(navigator as unknown as { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard?.getLayoutMap().then(m => { layout = m; }).catch(() => { });
const NAMES: Record<string, string> = {
  ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', Space: 'Espace', ShiftLeft: 'Maj', ShiftRight: 'Maj dr.',
  ControlLeft: 'Ctrl', ControlRight: 'Ctrl dr.', AltLeft: 'Alt', Tab: 'Tab', Enter: 'Entrée', Escape: 'Échap', Backspace: 'Retour',
};
export function keyLabel(code: string): string {
  if (!code) return '—';
  if (NAMES[code]) return NAMES[code];
  const l = layout?.get(code);
  if (l) return l.toUpperCase();
  return code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Pavé ');
}
