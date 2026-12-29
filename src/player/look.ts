/** Apparence d'un skieur : une suite de petits numéros, tenue en une courte chaîne pour le stockage et le réseau. */
export const PALETTE = ['#f3f6f7', '#a9b4bd', '#333c45', '#15181c', '#223c63', '#1f6fd1', '#1f9fc4', '#1fc7b6', '#2f9e4f', '#a8e21a', '#6b7042', '#ffc21a',
  '#e8f52a', '#ff7a1a', '#e02a1c', '#7b1c2b', '#ff5fa8', '#e0259c', '#7a3cc4', '#b9a5ea', '#d9c6a0', '#7a5234', '#c58f4e', '#ff9d8a', '#d98412', '#e997af'];
export const COLOR_NAMES = ['Blanc', 'Gris', 'Anthracite', 'Noir', 'Marine', 'Bleu', 'Glacier', 'Turquoise', 'Vert', 'Vert fluo', 'Olive', 'Jaune', 'Jaune fluo', 'Orange', 'Rouge', 'Bordeaux', 'Rose', 'Fuchsia', 'Violet', 'Lavande', 'Beige', 'Marron', 'Bois', 'Saumon', 'Ocre', 'Rose poudré'];
export const SKINS = ['#f3cfb3', '#e4b18b', '#cd9468', '#a66d43', '#7a4a2b', '#4f2f1d'];
export const HAIRS = ['#17120f', '#3b2417', '#6d4426', '#a9713a', '#dcb573', '#b5472a', '#9a9ea3', '#ece9e2', '#e0259c', '#1f9fc4'];

type Kind = 'choice' | 'color' | 'skin' | 'hair';
interface Slot { id: string; label: string; kind: Kind; options?: string[]; }
const pick = (id: string, label: string, options: string[]): Slot => ({ id, label, kind: 'choice', options });
const tint = (id: string, label: string, kind: Kind = 'color'): Slot => ({ id, label, kind });

/** Onglets du profil ; l'ordre des réglages fixe celui de la chaîne : ajouter à la fin d'une version à l'autre. */
export const SECTIONS: { id: string; label: string; slots: Slot[] }[] = [
  { id: 'body', label: 'Silhouette', slots: [
    pick('body', 'Personne', ['Homme', 'Femme', 'Enfant', 'Titine']), tint('skin', 'Peau', 'skin'), pick('hair', 'Coiffure', ['Courte', 'Longue', 'Queue de cheval', 'Nuque longue', 'Tresses', 'Rasée']),
    tint('hairColor', 'Couleur des cheveux', 'hair'), pick('beard', 'Barbe', ['Aucune', 'Moustache', 'Barbe'])] },
  { id: 'top', label: 'Haut', slots: [
    pick('top', 'Modèle', ['Veste freeride', 'Doudoune', 'Pull ou combi', 'Débardeur']), pick('topMotif', 'Motif', ['Freeride', 'Uni', 'Rétro 80', 'Jacquard', 'Rayures', 'Course', 'Moniteur', 'Damier', 'Camouflage', 'Survêtement', 'Léopard', 'Brasier', 'Paillettes', 'Squelette', 'Voie lactée', 'Or', 'Bicolore']),
    tint('top1', 'Couleur principale'), tint('top2', 'Deuxième couleur'), tint('top3', 'Détails')] },
  { id: 'bottom', label: 'Bas', slots: [
    pick('bottom', 'Modèle', ['Pantalon ample', 'Fuseau', 'Short']), pick('bottomMotif', 'Motif', ['Renforts', 'Uni', 'Bande latérale', 'Damier', 'Camouflage', 'Jean', 'Léopard', 'Brasier', 'Paillettes', 'Squelette', 'Voie lactée', 'Or']), tint('bottom1', 'Couleur principale'), tint('bottom2', 'Deuxième couleur')] },
  { id: 'extras', label: 'Accessoires', slots: [
    pick('hat', 'Tête', ['Casque', 'Bonnet à pompon', 'Bob', 'Bandeau', 'Casquette', 'Rien', 'Bonnet']), tint('hat1', 'Couleur'), tint('hat2', 'Deuxième couleur'),
    pick('eyes', 'Yeux', ['Masque', 'Lunettes de soleil', 'Lunettes rondes', 'Rien']), tint('eyes1', 'Reflet du verre'),
    pick('back', 'Bagage', ['Sac à dos', 'Banane', 'Rien']), tint('back1', 'Couleur du bagage'), pick('neck', 'Cou et buste', ['Rien', 'Écharpe', 'Dossard']), tint('neck1', 'Couleur')] },
  { id: 'boots', label: 'Chaussures', slots: [pick('boots', 'Modèle', ['Quatre crochets', 'Entrée arrière', 'Cuir à lacets']), tint('boots1', 'Coque'), tint('boots2', 'Boucles')] },
  { id: 'skis', label: 'Skis', slots: [
    pick('ski', 'Modèle', ['Piste', 'Freeride large', 'Longs et droits', 'Course']), pick('skiMotif', 'Décor', ['Bandes', 'Chevrons', 'Bois', 'Flammes', 'Damier', 'Éclairs', 'Léopard', 'Brasier', 'Paillettes', 'Squelette', 'Voie lactée', 'Or']), tint('ski1', 'Couleur principale'), tint('ski2', 'Deuxième couleur')] },
  { id: 'ride', label: 'Engin', slots: [pick('ride', 'Engin', ['Skis', 'Snowboard', 'Snowscoot', 'Yooner', 'Airboard', 'Speed riding'])] },
  { id: 'build', label: 'Corpulence', slots: [pick('build', 'Corpulence', ['Mince', 'Moyenne', 'Athlétique', 'Ronde', 'Obèse'])] },
];
const SLOTS = SECTIONS.flatMap(s => s.slots);
const count = (s: Slot) => s.options?.length ?? (s.kind === 'skin' ? SKINS : s.kind === 'hair' ? HAIRS : PALETTE).length;
export type Look = Record<string, number>;

export const encode = (l: Look) => SLOTS.map(s => (l[s.id] ?? 0).toString(36)).join('');
/** Lit une apparence reçue d'ailleurs : tout numéro inconnu retombe sur la tenue d'origine. */
export function decode(text: unknown): Look {
  const raw = typeof text === 'string' ? text : '';
  return Object.fromEntries(SLOTS.map((s, i) => { const v = parseInt(raw[i] ?? '', 36); return [s.id, v >= 0 && v < count(s) ? v : BASE[s.id]]; }));
}
export const cleanLook = (text: unknown) => typeof text === 'string' && text ? encode(decode(text.slice(0, 64))) : '';

const BASE: Look = {
  body: 0, skin: 0, hair: 0, hairColor: 1, beard: 0, top: 0, topMotif: 0, top1: 14, top2: 4, top3: 0, bottom: 0, bottomMotif: 0, bottom1: 4, bottom2: 2,
  hat: 0, hat1: 0, hat2: 3, eyes: 0, eyes1: 13, back: 0, back1: 6, neck: 0, neck1: 14, boots: 0, boots1: 6, boots2: 11, ski: 0, skiMotif: 0, ski1: 6, ski2: 11, ride: 0, build: 1,
};
export const DEFAULT = BASE;
export const TITINE = 3;
export const TITINE_LOOK: Look = {
  ...BASE, body: TITINE, skin: 2, hair: 1, hairColor: 1, hat: 5, hat1: 25, hat2: 0, eyes: 3, eyes1: 7,
  top: 3, bottom: 2, top1: 25, top2: 25, bottom1: 25, back: 2, boots1: 0, boots2: 25, ski1: 25, ski2: 15, skiMotif: 1,
};

/** Tenues toutes faites ; chacune garde la silhouette, la peau et les cheveux, sauf quand le style les impose. */
export const STYLES: { name: string; note: string; set: Look }[] = [
  { name: 'Freerider', note: 'Veste rouge, sac à dos', set: { top: 0, topMotif: 0, top1: 14, top2: 4, top3: 0, bottom: 0, bottomMotif: 0, bottom1: 4, bottom2: 2, hat: 0, hat1: 0, hat2: 3, eyes: 0, eyes1: 13, back: 0, back1: 6, neck: 0, boots: 0, boots1: 6, boots2: 11, ski: 0, skiMotif: 0, ski1: 6, ski2: 11, beard: 0 } },
  { name: 'Beauf', note: 'Débardeur, bob et moustache', set: { top: 3, topMotif: 1, top1: 0, top2: 14, top3: 5, bottom: 2, bottomMotif: 5, bottom1: 5, bottom2: 0, hat: 2, hat1: 11, hat2: 5, eyes: 1, eyes1: 3, back: 1, back1: 17, neck: 0, boots: 1, boots1: 0, boots2: 14, ski: 2, skiMotif: 3, ski1: 3, ski2: 13, hair: 3, hairColor: 2, beard: 1 } },
  { name: 'Fluo 80', note: 'Combinaison à chevrons', set: { top: 0, topMotif: 2, top1: 17, top2: 12, top3: 7, bottom: 0, bottomMotif: 2, bottom1: 17, bottom2: 12, hat: 3, hat1: 12, hat2: 17, eyes: 1, eyes1: 17, back: 1, back1: 7, neck: 0, boots: 1, boots1: 0, boots2: 17, ski: 2, skiMotif: 1, ski1: 12, ski2: 17, hair: 3, hairColor: 4, beard: 0 } },
  { name: 'Années 60', note: 'Jacquard, fuseau et skis en bois', set: { top: 2, topMotif: 3, top1: 14, top2: 0, top3: 4, bottom: 1, bottomMotif: 1, bottom1: 3, bottom2: 3, hat: 1, hat1: 14, hat2: 0, eyes: 2, eyes1: 21, back: 2, back1: 21, neck: 1, neck1: 0, boots: 2, boots1: 21, boots2: 20, ski: 2, skiMotif: 2, ski1: 22, ski2: 14, beard: 0 } },
  { name: 'Survêt', note: 'Prêt pour le camping', set: { top: 2, topMotif: 9, top1: 18, top2: 0, top3: 7, bottom: 0, bottomMotif: 2, bottom1: 18, bottom2: 0, hat: 4, hat1: 0, hat2: 5, eyes: 1, eyes1: 11, back: 1, back1: 3, neck: 0, boots: 1, boots1: 13, boots2: 3, ski: 2, skiMotif: 5, ski1: 0, ski2: 18, hair: 3, hairColor: 3, beard: 1 } },
  { name: 'Moniteur', note: 'Tout en rouge', set: { top: 0, topMotif: 6, top1: 14, top2: 0, top3: 4, bottom: 0, bottomMotif: 2, bottom1: 14, bottom2: 0, hat: 1, hat1: 14, hat2: 0, eyes: 1, eyes1: 5, back: 1, back1: 4, neck: 0, boots: 0, boots1: 0, boots2: 14, ski: 3, skiMotif: 0, ski1: 14, ski2: 0, beard: 0 } },
  { name: 'Course', note: 'Combinaison et dossard', set: { top: 2, topMotif: 5, top1: 5, top2: 0, top3: 14, bottom: 1, bottomMotif: 2, bottom1: 5, bottom2: 14, hat: 0, hat1: 5, hat2: 0, eyes: 0, eyes1: 5, back: 2, neck: 2, neck1: 14, boots: 0, boots1: 3, boots2: 14, ski: 3, skiMotif: 4, ski1: 14, ski2: 0, beard: 0 } },
  { name: 'Après-ski', note: 'Doudoune et grosse écharpe', set: { top: 1, topMotif: 1, top1: 20, top2: 21, top3: 0, bottom: 1, bottomMotif: 1, bottom1: 3, bottom2: 3, hat: 1, hat1: 0, hat2: 20, eyes: 1, eyes1: 21, back: 2, back1: 21, neck: 1, neck1: 0, boots: 1, boots1: 0, boots2: 20, ski: 0, skiMotif: 0, ski1: 0, ski2: 20, beard: 0 } },
  // d'après les images de ses films, sans les marques
  { name: 'Candide · Forêt', note: 'Candide Thovex, 2015 : ocre et skis vert fluo', set: { top: 0, topMotif: 1, top1: 24, top2: 24, top3: 11, bottom: 0, bottomMotif: 1, bottom1: 4, bottom2: 4, hat: 6, hat1: 3, hat2: 3, eyes: 0, eyes1: 13, back: 2, neck: 0, boots: 0, boots1: 3, boots2: 2, ski: 1, skiMotif: 0, ski1: 9, ski2: 9 } },
  { name: 'Candide · Chamonix', note: 'Candide Thovex, 2010 : bleu, jaune et dossard', set: { top: 0, topMotif: 16, top1: 5, top2: 11, top3: 1, bottom: 0, bottomMotif: 1, bottom1: 5, bottom2: 5, hat: 0, hat1: 10, hat2: 3, eyes: 0, eyes1: 13, back: 0, back1: 3, neck: 2, neck1: 14, boots: 0, boots1: 3, boots2: 0, ski: 1, skiMotif: 0, ski1: 3, ski2: 7 } },
  { name: 'Candide · Muraille', note: 'Candide Thovex sur la Grande Muraille : blanc et noir', set: { top: 0, topMotif: 1, top1: 0, top2: 0, top3: 1, bottom: 0, bottomMotif: 1, bottom1: 3, bottom2: 3, hat: 6, hat1: 3, hat2: 3, eyes: 0, eyes1: 14, back: 2, neck: 0, boots: 0, boots1: 3, boots2: 2, ski: 1, skiMotif: 0, ski1: 0, ski2: 3 } },
  { name: 'Camile Ricou', note: 'Hommage au fondateur de la station, façon 1962', set: { top: 2, topMotif: 1, top1: 4, top2: 14, top3: 0, bottom: 1, bottomMotif: 1, bottom1: 2, bottom2: 2, hat: 6, hat1: 14, hat2: 0, eyes: 2, eyes1: 21, back: 2, neck: 0, boots: 2, boots1: 21, boots2: 20, ski: 2, skiMotif: 2, ski1: 22, ski2: 14 } },
];
