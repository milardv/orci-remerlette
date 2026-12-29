import type { Save } from './career';

/** Direction du geste ou touche qui lance une rotation, une pose. */
export type SpinSlot = 'front' | 'flip' | 'spin' | 'cork';
export type StyleSlot = 'superman' | 'eagle' | 'daffy' | 'grab';
export type Slot = SpinSlot | StyleSlot;

/** Ce qui débloque une figure ; `from` : la figure dont elle découle, ou l'endroit du domaine où elle se gagne. */
interface Unlock { text: string; goal: number; from: string; value: (s: Save) => number; }
/** Endroits qui mènent à une figure : nom, indice, dessin de médaille. */
export const SOURCES: Record<string, [string, string, string]> = {
  ligne: ['Grande Ligne', 'Le hors-piste du Drouvet', 'runs'], rates: ['Réceptions', 'Les ratées comptent aussi', 'crossed'], resto: ['Restaurant', 'Une table à Rocherousse', 'beer'],
  sapins: ['Sapins', 'De très près', 'tree'], reseau: ['Remontées', 'Fais le tour du domaine', 'cabin'],
};
interface Figure { slot: Slot; name: string; short?: string; points: number; note: string; how?: Unlock; fun?: boolean; /** Ne se tente qu'ivre, à la place de la figure choisie. */ drunk?: boolean; }
/** `whole` : la tête passe en bas une seule fois, rien ne se pose avant la fin. */
interface Turn extends Figure { slot: SpinSlot; time: number; turns: number; whole?: boolean; part?: (n: number) => string; }
interface Hold extends Figure { slot: StyleSlot; }

const after = (id: string, goal: number, text: string): Unlock => ({ text, goal, from: id, value: s => s.figures[id] ?? 0 });

/** Rotations : une à la fois, à finir avant de toucher la neige. La première de chaque direction est connue d'emblée. */
export const SPINS = {
  front: { slot: 'front', name: 'Salto avant', time: 0.87, turns: 1, points: 550, note: 'Tête la première' },
  crepe: { slot: 'front', name: 'Triple crêpe', time: 1.45, turns: 3, points: 2200, fun: true, note: 'Trois tours à plat, comme à la Chandeleur', how: after('front', 5, 'Réussis 5 saltos avant'), part: n => n > 1 ? 'Double crêpe' : 'Crêpe simple' },
  broche: { slot: 'front', name: 'Tournebroche', time: 1.25, turns: 3, points: 1700, fun: true, note: 'À l\'horizontale, bien doré de tous les côtés', how: { text: 'Rate 8 réceptions', from: 'rates', goal: 8, value: s => s.stats.botched } },
  lincoln: { slot: 'front', name: 'Lincoln loop', time: 1.0, turns: 1, points: 750, note: 'Une roue sur le côté, l\'épaule d\'abord', how: { text: 'Franchis 3 passages de la Grande Ligne', from: 'ligne', goal: 3, value: s => s.stats.passes } },
  flip: { slot: 'flip', name: 'Salto arrière', time: 0.87, turns: 1, points: 500, note: 'Les skis passent devant le ciel' },
  dflip: { slot: 'flip', name: 'Double salto', time: 1.3, turns: 2, points: 1400, note: 'Deux saltos arrière d\'affilée', how: after('flip', 5, 'Réussis 5 saltos arrière'), part: () => 'Salto arrière' },
  laid: { slot: 'flip', name: 'Salto posé', time: 1.2, turns: 1, points: 800, note: 'Corps étendu, bras en croix, tout en lenteur', how: after('flip', 3, 'Réussis 3 saltos arrière') },
  spin: { slot: 'spin', name: '360°', time: 0.72, turns: 1, points: 360, note: 'Un tour, regard par-dessus l\'épaule' },
  spin720: { slot: 'spin', name: '720°', time: 1.05, turns: 2, points: 850, note: 'Deux tours', how: after('spin', 5, 'Réussis 5 fois le 360°'), part: () => '360°' },
  cork3: { slot: 'spin', name: 'Cork 360 flotté', short: 'Cork 360', time: 1.0, turns: 1, points: 700, whole: true, note: 'Couché dans le vide, skis croisés', how: after('spin', 3, 'Réussis 3 fois le 360°') },
  helico: { slot: 'spin', name: 'Hélicoptère', short: 'Hélico', time: 1.35, turns: 5, points: 1900, fun: true, note: 'Couché en étoile, cinq tours de pales', how: after('spin720', 3, 'Réussis 3 fois le 720°'), part: () => 'Hélicoptère en panne' },
  cork: { slot: 'cork', name: 'Cork 720', time: 1.12, turns: 2, points: 900, note: 'Deux tours désaxés', part: () => 'Cork 360' },
  rodeo: { slot: 'cork', name: 'Rodéo 720', time: 1.2, turns: 2, points: 1150, note: 'Désaxé vers l\'arrière', how: after('cork', 4, 'Réussis 4 corks 720'), part: () => 'Rodéo 360' },
  dcork: { slot: 'cork', name: 'Double cork 1080', short: 'Double cork', time: 1.5, turns: 3, points: 2000, note: 'Trois tours, tête en bas deux fois', how: after('rodeo', 3, 'Réussis 3 rodéos 720'), part: n => `Cork ${n * 360}` },
  dspin: { slot: 'cork', name: 'D-spin 720', short: 'D-spin', time: 1.3, turns: 2, points: 1700, whole: true, note: 'Lancé par-dessus l\'épaule, deux vrilles dans un salto', how: { text: 'Descends la Grande Ligne d\'une traite', from: 'lincoln', goal: 1, value: s => s.stats.lines } },
  toupie: { slot: 'cork', name: 'Toupie bourrée', short: 'Toupie', time: 1.3, turns: 3, points: 1600, fun: true, note: 'L\'axe ne sait plus où il habite', how: { text: 'Finis 2 bières au restaurant', from: 'resto', goal: 2, value: s => s.stats.beers }, part: () => 'Toupie fatiguée' },
  tournee: { slot: 'cork', name: 'Tournée générale', short: 'Tournée', time: 1.1, turns: 3, points: 3000, fun: true, drunk: true, note: 'Trois tours de guingois, chope levée. Seulement ivre', how: { text: 'Finis une bière, puis lance-la dans les 3 minutes', from: 'resto', goal: 1, value: s => s.figures.tournee ?? 0 }, part: () => 'Tournée renversée' },
} satisfies Record<string, Turn>;

/** Figures tenues : elles rapportent tant que la pose dure, seules ou pendant une rotation. */
export const STYLES = {
  grab: { slot: 'grab', name: 'Mute grab', points: 200, note: 'Une main sur le ski opposé' },
  sieste: { slot: 'grab', name: 'La sieste', points: 380, fun: true, note: 'Sur le dos, mains derrière la tête', how: { text: 'Prends 8 remontées différentes', from: 'reseau', goal: 8, value: s => Object.keys(s.lifts).length } },
  tail: { slot: 'grab', name: 'Tail grab', points: 280, note: 'Main arrière sur les talons, l\'autre au ciel', how: after('grab', 4, 'Réussis 4 mute grabs') },
  eagle: { slot: 'eagle', name: 'Aigle écarté', points: 150, note: 'Bras et jambes grands ouverts' },
  poulet: { slot: 'eagle', name: 'Le poulet', points: 400, fun: true, note: 'Bat des ailes sans aucun effet sur la portance', how: { text: 'Heurte 3 sapins', from: 'sapins', goal: 3, value: s => s.stats.trees } },
  croise: { slot: 'eagle', name: 'Skis croisés', points: 300, note: 'Un grand X sous les pieds, bras ouverts', how: after('eagle', 4, 'Réussis 4 aigles écartés') },
  daffy: { slot: 'daffy', name: 'Daffy', points: 200, note: 'Un ski devant, un ski derrière' },
  velo: { slot: 'daffy', name: 'Le vélo', points: 350, fun: true, note: 'Pédale dans le vide', how: after('daffy', 4, 'Réussis 4 daffys') },
  shifty: { slot: 'daffy', name: 'Shifty', points: 260, note: 'Les skis d\'un côté, les épaules de l\'autre', how: after('daffy', 2, 'Réussis 2 daffys') },
  superman: { slot: 'superman', name: 'Superman', points: 300, note: 'À plat ventre, bras tendus' },
  truck: { slot: 'superman', name: 'Truck driver', points: 320, note: 'Une main sur chaque spatule, comme au volant', how: after('superman', 2, 'Réussis 2 supermans') },
  crawl: { slot: 'superman', name: 'Le crawl', points: 450, fun: true, note: 'Nage vers la vallée', how: after('superman', 4, 'Réussis 4 supermans') },
} satisfies Record<string, Hold>;

export type Spin = keyof typeof SPINS;
export type Style = keyof typeof STYLES;
export type FigureId = Spin | Style;
export const SPIN_IDS = Object.keys(SPINS) as Spin[], STYLE_IDS = Object.keys(STYLES) as Style[];
export const SPIN_SLOTS: SpinSlot[] = ['front', 'flip', 'spin', 'cork'], STYLE_SLOTS: StyleSlot[] = ['superman', 'eagle', 'daffy', 'grab'];
export const FIGURES: Record<FigureId, Figure> = { ...SPINS, ...STYLES };
export const FIGURE_IDS = [...SPIN_IDS, ...STYLE_IDS] as FigureId[];
export const turnOf = (id: Spin): Turn => SPINS[id];
/** Difficulté, de 0 à 3 : le temps de vol qu'une rotation demande ; une pose se tient sur n'importe quel saut. */
export const LEVELS = ['Facile', 'Moyen', 'Difficile', 'Expert'];
/** Figures qui découlent d'une figure ou d'un endroit. */
export const nextOf = (from: string) => FIGURE_IDS.filter(id => FIGURES[id].how?.from === from);
export const levelOf = (id: FigureId) => id in SPINS ? [1, 1.25, 1.45].filter(s => SPINS[id as Spin].time >= s).length : 0;
/** Figure réservée à l'ivresse. */
export const DRUNK: Spin = 'tournee';
export const isSpin = (id: FigureId): id is Spin => id in SPINS;

/** Figure choisie pour chaque direction. */
export type Kit = Record<Slot, FigureId>;
export const BASIC: Kit = { front: 'front', flip: 'flip', spin: 'spin', cork: 'cork', superman: 'superman', eagle: 'eagle', daffy: 'daffy', grab: 'grab' };

let aliases: Partial<Record<Slot, string>> = {};
/** Sur un engin, les poses tenues portent leur propre nom. */
export const alias = (names: Partial<Record<StyleSlot, string>>) => { aliases = names; };
export const labelOf = (id: FigureId) => aliases[FIGURES[id].slot] ?? FIGURES[id].name;
export const shortOf = (id: FigureId) => aliases[FIGURES[id].slot] ?? FIGURES[id].short ?? FIGURES[id].name;
