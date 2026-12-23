import { GRADES } from './feats';
import { DEFAULT, STYLES, type Look } from './look';

/** Récompense d'un grade : une tenue, une station où skier ou une couleur de neige soulevée. */
export interface Prize { id: string; grade: number; kind: 'style' | 'place' | 'snow'; name: string; note: string; set?: Look; }

const free = STYLES[0].set, wild = (id: string, grade: number, name: string, note: string, motif: number, set: Look): Prize =>
  ({ id, grade, kind: 'style', name, note, set: { ...free, topMotif: 10 + motif, bottomMotif: 6 + motif, skiMotif: 6 + motif, bottom: 0, back: 2, neck: 0, beard: DEFAULT.beard, ...set } });

/** Une par grade, dans l'ordre. */
export const PRIZES: Prize[] = [
  wild('leopard', 1, 'Léopard', 'La reine du télésiège', 0, { top: 1, top1: 22, top2: 3, top3: 21, bottom: 1, bottom1: 22, bottom2: 3, hat: 1, hat1: 3, hat2: 22, eyes: 1, eyes1: 11, boots1: 3, boots2: 22, ski: 1, ski1: 22, ski2: 3 }),
  { id: 'serre', grade: 2, kind: 'place', name: 'Serre-Eyraud', note: 'La petite station voisine : 530 m de dénivelé, deux téléskis' },
  wild('flammes', 3, 'Tout feu tout flamme', 'Ne pas approcher du vin chaud', 1, { top: 0, top1: 3, top2: 14, top3: 11, bottom1: 3, bottom2: 14, hat: 0, hat1: 14, hat2: 3, eyes: 0, eyes1: 13, boots1: 3, boots2: 13, ski: 3, ski1: 3, ski2: 14 }),
  wild('disco', 4, 'Boule disco', 'Des paillettes de la tête aux skis', 2, { top: 2, top1: 1, top2: 0, top3: 17, bottom1: 17, bottom2: 16, hat: 3, hat1: 17, hat2: 0, eyes: 1, eyes1: 17, boots: 1, boots1: 0, boots2: 17, ski: 2, ski1: 17, ski2: 0 }),
  wild('squelette', 5, 'Squelette', 'Pour compter ses côtes après une gamelle', 3, { top: 2, top1: 3, top2: 0, top3: 3, bottom: 1, bottom1: 3, bottom2: 0, hat: 0, hat1: 0, hat2: 3, eyes: 0, eyes1: 14, boots1: 3, boots2: 0, ski: 0, ski1: 3, ski2: 0 }),
  wild('galaxie', 6, 'Voie lactée', 'Un ciel d\'altitude sur le dos', 4, { top: 0, top1: 4, top2: 18, top3: 7, bottom1: 4, bottom2: 18, hat: 0, hat1: 18, hat2: 4, eyes: 0, eyes1: 7, boots1: 4, boots2: 7, ski: 1, ski1: 4, ski2: 17 }),
  wild('or', 7, 'Tout en or', 'Modeste, comme toujours', 5, { top: 1, top1: 11, top2: 22, top3: 0, bottom: 0, bottom1: 11, bottom2: 22, hat: 0, hat1: 11, hat2: 22, eyes: 0, eyes1: 11, boots1: 11, boots2: 0, ski: 3, ski1: 11, ski2: 0 }),
  { id: 'neige-or', grade: 8, kind: 'snow', name: 'Neige dorée', note: 'Tes skis soulèvent de la poudre d\'or' },
  { id: 'neige-arc', grade: 9, kind: 'snow', name: 'Neige arc-en-ciel', note: 'Toutes les couleurs dans ton sillage' },
];
export const SERRE = PRIZES[1];
/** Téléskis de Serre-Eyraud : qui les a déjà pris garde l'accès. */
export const SERRE_LIFTS = ['Louret', 'La Croix du Louret'];
/** La vallée de Serre-Eyraud, à l'ouest du domaine. */
export const inSerre = (x: number, z: number) => x < -1700 && z > 2200;
export const gradeName = (p: Prize) => GRADES[p.grade][1];
/** Nombre de succès à avoir. */
export const needOf = (p: Prize) => GRADES[p.grade][0];
/** Premier motif réservé aux récompenses, par réglage. */
export const RARE: Record<string, number> = { topMotif: 10, bottomMotif: 6, skiMotif: 6 };
