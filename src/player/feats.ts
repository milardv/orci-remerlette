import { FIGURE_IDS, FIGURES } from './figures';
import type { Save, Stats } from './career';
import { downIn, starsIn, stepIn, STEPS, tiersIn, TOTAL } from './story';

/** Le répertoire complet se fait sans boire. */
const SOBER = FIGURE_IDS.filter(id => !FIGURES[id].drunk);

export interface Feat { id: string; group: string; title: string; note: string; goal: number; value: (s: Save) => number; unit?: string; /** Succès qui se suivent, du plus facile au plus dur. */ line?: string; }

const stat = (id: string, group: string, key: keyof Stats, goal: number, title: string, note: string, unit = '', line: string = key): Feat => ({ id, group, title, note, goal, unit, line, value: s => s.stats[key] });

export const GROUPS = ['Histoire', 'Chrono', 'Vitesse', 'Figures', 'Speed riding', 'Gamelles', 'Domaine', 'Secours', 'Avec des potes', 'Remontées', 'Pistes'];

/** Tous les succès du jeu : ceux écrits ici, puis un par remontée et un par piste. */
export function feats(lifts: { name: string; label: string }[], runs: string[]): Feat[] {
  return [
    { id: 'h1', group: 'Histoire', title: 'Forfait étendu', note: 'Ouvre une deuxième remontée en mode histoire', goal: 1, value: stepIn, line: 'forfait' },
    { id: 'h5', group: 'Histoire', title: 'La moitié du domaine', note: 'Ouvre cinq paliers du mode histoire', goal: 5, value: stepIn, line: 'forfait' },
    { id: 'h10', group: 'Histoire', title: 'Forfait saison', note: 'Ouvre toutes les remontées en mode histoire', goal: STEPS.length - 1, value: stepIn, line: 'forfait' },
    { id: 'hp', group: 'Histoire', title: 'Plan complet', note: 'Descends les 60 pistes en mode histoire', goal: TOTAL, value: downIn },
    { id: 'he30', group: 'Histoire', title: 'Trente étoiles', note: 'Gagne 30 étoiles en mode histoire', goal: 30, value: starsIn, line: 'etoiles' },
    { id: 'he90', group: 'Histoire', title: 'Ciel étoilé', note: 'Gagne 90 étoiles en mode histoire', goal: 90, value: starsIn, line: 'etoiles' },
    { id: 'he180', group: 'Histoire', title: 'Le ciel entier', note: 'Gagne 180 étoiles en mode histoire', goal: 180, value: starsIn, line: 'etoiles' },
    { id: 'hj3', group: 'Histoire', title: 'Week-end prolongé', note: 'Réussis le défi du jour trois jours de suite', goal: 3, value: s => s.story.streak, line: 'jours' },
    { id: 'hj7', group: 'Histoire', title: 'Une semaine à la neige', note: 'Réussis le défi du jour sept jours de suite', goal: 7, value: s => s.story.streak, line: 'jours' },

    { id: 'tr1', group: 'Chrono', title: 'Dans les temps', note: 'Bats le temps de référence d\'une piste', goal: 1, value: s => tiersIn(s, 0), line: 'reference' },
    { id: 'tr10', group: 'Chrono', title: 'Réglé comme une horloge', note: 'Bats le temps de référence de 10 pistes', goal: 10, value: s => tiersIn(s, 0), line: 'reference' },
    { id: 'tr60', group: 'Chrono', title: 'Chronométreur officiel', note: 'Bats le temps de référence des 60 pistes', goal: TOTAL, value: s => tiersIn(s, 0), line: 'reference' },
    { id: 'to1', group: 'Chrono', title: 'Première en or', note: 'Décroche l\'or sur une piste', goal: 1, value: s => tiersIn(s, 3), line: 'or' },
    { id: 'to15', group: 'Chrono', title: 'Ruée vers l\'or', note: 'Décroche l\'or sur 15 pistes', goal: 15, value: s => tiersIn(s, 3), line: 'or' },
    { id: 'td1', group: 'Chrono', title: 'Diamant brut', note: 'Décroche le diamant sur une piste', goal: 1, value: s => tiersIn(s, 4), line: 'diamant' },
    { id: 'td20', group: 'Chrono', title: 'Maître des pistes', note: 'Décroche le diamant sur 20 pistes', goal: 20, value: s => tiersIn(s, 4), line: 'diamant' },

    stat('v50', 'Vitesse', 'speed', 50, 'Ça glisse', 'Atteins 50 km/h', 'km/h'),
    stat('v70', 'Vitesse', 'speed', 70, 'Bien lancé', 'Atteins 70 km/h', 'km/h'),
    stat('v90', 'Vitesse', 'speed', 90, 'Les yeux qui pleurent', 'Atteins 90 km/h', 'km/h'),
    stat('v110', 'Vitesse', 'speed', 110, 'Les skis qui chantent', 'Atteins 110 km/h', 'km/h'),
    stat('v130', 'Vitesse', 'speed', 130, 'Comme sur l\'autoroute', 'Atteins 130 km/h', 'km/h'),
    stat('v150', 'Vitesse', 'speed', 150, 'Fusée du Champsaur', 'Atteins 150 km/h', 'km/h'),

    stat('f1', 'Figures', 'tricks', 1, 'Première figure', 'Réussis une figure'),
    stat('f50', 'Figures', 'tricks', 50, 'Acrobate', 'Réussis 50 figures'),
    stat('f250', 'Figures', 'tricks', 250, 'Tête en l\'air', 'Réussis 250 figures'),
    stat('c2', 'Figures', 'combo', 2, 'Deux pour le prix d\'un', 'Enchaîne 2 figures dans un saut'),
    stat('c3', 'Figures', 'combo', 3, 'Trio gagnant', 'Enchaîne 3 figures dans un saut'),
    stat('b1500', 'Figures', 'best', 1500, 'Impressionnant', 'Marque 1 500 points en un saut', 'pts'),
    stat('b4000', 'Figures', 'best', 4000, 'Spectaculaire', 'Marque 4 000 points en un saut', 'pts'),
    stat('b9000', 'Figures', 'best', 9000, 'On en parlera au bar', 'Marque 9 000 points en un saut', 'pts'),
    stat('a15', 'Figures', 'air', 1.5, 'Décollage', 'Reste 1,5 s en l\'air', 's'),
    stat('a25', 'Figures', 'air', 2.5, 'Permis de voler', 'Reste 2,5 s en l\'air', 's'),
    stat('a35', 'Figures', 'air', 3.5, 'Vue sur la vallée', 'Reste 3,5 s en l\'air : va voir le Grand Saut', 's'),
    stat('h4', 'Figures', 'height', 4, 'Premier étage', 'Saute à 4 m de haut', 'm'),
    stat('h8', 'Figures', 'height', 8, 'Troisième étage', 'Saute à 8 m de haut', 'm'),
    stat('h15', 'Figures', 'height', 15, 'Cinquième étage', 'Saute à 15 m de haut', 'm'),
    stat('b15000', 'Figures', 'best', 15000, 'Légende du Grand Saut', 'Marque 15 000 points en un saut', 'pts'),
    stat('gl1', 'Figures', 'passes', 1, 'Premier passage', 'Réussis un passage de la Grande Ligne', '', 'ligne'),
    stat('gl7', 'Figures', 'lines', 1, 'D\'une traite', 'Enchaîne les huit passages de la Grande Ligne', '', 'ligne'),
    stat('gl20', 'Figures', 'lines', 5, 'Chez soi dans la face', 'Enchaîne la Grande Ligne cinq fois', '', 'ligne'),
    ...FIGURE_IDS.filter(id => FIGURES[id].fun).map((id): Feat => ({ id: 'x-' + id, group: 'Figures', title: FIGURES[id].name, note: `${FIGURES[id].note}. À réussir une fois`, goal: 1, value: s => s.figures[id] ?? 0 })),
    { id: 'tout', group: 'Figures', title: 'Répertoire complet', note: 'Réussis chaque figure au moins une fois', goal: SOBER.length, value: s => SOBER.filter(id => s.figures[id]).length },

    stat('sr5', 'Speed riding', 'soar', 5, 'Les skis qui pendent', 'Vole 5 s sous la voile', 's'),
    stat('sr20', 'Speed riding', 'soar', 20, 'Entre neige et ciel', 'Vole 20 s d\'affilée', 's'),
    stat('sr60', 'Speed riding', 'soar', 60, 'Voisin des choucas', 'Vole une minute d\'affilée', 's'),
    stat('sb1', 'Speed riding', 'rolls', 1, 'La voile sous les pieds', 'Réussis un tonneau'),
    stat('sb20', 'Speed riding', 'rolls', 20, 'Machine à laver', 'Réussis 20 tonneaux'),

    stat('g1', 'Gamelles', 'falls', 1, 'Premier gadin', 'Tombe une fois'),
    stat('g25', 'Gamelles', 'falls', 25, 'Abonné à la neige', 'Tombe 25 fois'),
    stat('r1', 'Gamelles', 'botched', 1, 'Mauvaise réception', 'Rate la réception d\'une figure'),
    stat('r15', 'Gamelles', 'botched', 15, 'Toujours trop gourmand', 'Rate 15 réceptions'),
    stat('j1', 'Gamelles', 'shaky', 1, 'Tout juste', 'Rattrape une réception limite'),
    stat('s1', 'Gamelles', 'trees', 1, 'Bonjour l\'arbre', 'Heurte un sapin'),
    stat('s10', 'Gamelles', 'trees', 10, 'Garde forestier', 'Heurte 10 sapins'),
    stat('k1', 'Gamelles', 'crashes', 1, 'Pardon, pardon', 'Percute un autre skieur'),
    stat('k10', 'Gamelles', 'crashes', 10, 'Jeu de quilles', 'Percute 10 skieurs'),
    stat('t80', 'Gamelles', 'tumble', 80, 'Gamelle de champion', 'Tombe à plus de 80 km/h', 'km/h'),
    stat('p1', 'Gamelles', 'lost', 1, 'La perche s\'en va', 'Lâche un téléski en route'),

    stat('d10', 'Domaine', 'distance', 10000, 'Échauffement', 'Skie 10 km', 'm'),
    stat('d42', 'Domaine', 'distance', 42195, 'Marathon', 'Skie 42 km', 'm'),
    stat('d150', 'Domaine', 'distance', 150000, 'Orcières-Marseille', 'Skie 150 km', 'm'),
    stat('n1', 'Domaine', 'drop', 1000, 'Mille mètres plus bas', 'Descends 1 000 m de dénivelé', 'm'),
    stat('n4', 'Domaine', 'drop', 4806, 'Le Mont Blanc à l\'envers', 'Descends 4 806 m de dénivelé', 'm'),
    stat('n8', 'Domaine', 'drop', 8849, 'L\'Everest à l\'envers', 'Descends 8 849 m de dénivelé', 'm'),
    stat('o2', 'Domaine', 'powder', 2000, 'Hors des clous', 'Skie 2 km hors-piste', 'm'),
    stat('q1', 'Domaine', 'perfect', 1, 'Levé pile à l\'heure', 'Réussis un départ parfait du télésiège'),
    stat('q10', 'Domaine', 'perfect', 10, 'Horloge suisse', 'Réussis 10 départs parfaits'),
    stat('z1', 'Domaine', 'beers', 1, 'Pause bien méritée', 'Finis une bière au restaurant'),
    stat('w1', 'Domaine', 'flights', 1, 'Vu d\'en haut', 'Fais décoller le drone'),
    stat('m60', 'Domaine', 'time', 3600, 'Forfait rentabilisé', 'Skie pendant une heure', 's'),
    { id: 'lifts', group: 'Domaine', title: 'Tout le réseau', note: 'Prends chaque remontée', goal: lifts.length, value: s => lifts.filter(l => s.lifts[l.name]).length },
    { id: 'runs', group: 'Domaine', title: 'Tout le plan des pistes', note: 'Skie chaque piste', goal: runs.length, value: s => runs.filter(r => s.runs[r]).length },

    stat('se1', 'Secours', 'rescues', 1, 'Première intervention', 'Secours une personne en motoneige'),
    stat('se10', 'Secours', 'rescues', 10, 'Pisteur-secouriste', 'Secours 10 personnes en motoneige'),
    stat('se30', 'Secours', 'rescues', 30, 'Ange gardien du domaine', 'Secours 30 personnes en motoneige'),
    stat('sc5', 'Secours', 'clean', 5, 'Sang-froid', 'Réussis 5 interventions sans faute'),
    stat('mo1', 'Secours', 'stunts', 1, 'Permis moto, option vol', 'Réussis une figure en motoneige'),
    stat('mo30', 'Secours', 'stunts', 30, 'Freestyle à chenille', 'Réussis 30 figures en motoneige'),
    stat('mob', 'Secours', 'loops', 1, 'Trois cents kilos à l\'envers', 'Réussis un backflip en motoneige'),

    stat('y1', 'Avec des potes', 'mates', 1, 'On est deux', 'Skie avec un pote'),
    stat('y4', 'Avec des potes', 'mates', 4, 'La bande', 'Skie à cinq'),
    stat('u1', 'Avec des potes', 'shared', 1, 'Pousse-toi un peu', 'Partage un siège avec un pote'),
    stat('i1', 'Avec des potes', 'races', 1, 'Sur la ligne', 'Termine une course', '', 'course'),
    stat('i2', 'Avec des potes', 'wins', 1, 'Premier en bas', 'Gagne une course', '', 'course'),

    ...lifts.map((l): Feat => ({ id: 'l-' + l.name, group: 'Remontées', title: l.name, note: l.label, goal: 1, value: s => s.lifts[l.name] ?? 0 })),
    ...runs.map((r): Feat => ({ id: 'p-' + r, group: 'Pistes', title: r, note: 'Skie la piste', goal: 1, value: s => s.runs[r] ?? 0 })),
  ];
}

/** Grade selon le nombre de succès. */
export const GRADES: [number, string][] = [[0, 'Débutant'], [4, 'Ourson'], [10, 'Flocon'], [18, '1re étoile'], [28, '2e étoile'], [40, '3e étoile'], [55, 'Étoile de bronze'], [75, 'Étoile d\'or'], [105, 'Chamois d\'or'], [140, 'Légende d\'Orcières']];
export const gradeOf = (n: number) => { let i = 0; while (GRADES[i + 1] && n >= GRADES[i + 1][0]) i++; return i; };
