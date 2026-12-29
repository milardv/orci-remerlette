import { BASIC, FIGURES, isSpin, turnOf, type FigureId, type Slot, type Spin, type SpinSlot, type StyleSlot } from './figures';
import { airFor } from './tricks';

/** Ce que fait le corps pendant la figure. */
const BODY: Record<FigureId, string> = {
  front: 'Menton rentré, genoux à la poitrine, tu roules vers l\'avant. À mi-tour la tête se relève et cherche la neige.',
  crepe: 'Bras et jambes en étoile, le corps reste à plat et bascule trois fois vers l\'avant.',
  broche: 'À plat ventre, bras tendus, le corps roule trois fois sur sa longueur.',
  lincoln: 'L\'épaule plonge sur le côté et les skis passent au-dessus de la tête, comme une roue.',
  flip: 'Le bassin monte, la tête part en arrière, les skis passent devant le ciel. Le corps s\'ouvre dès que la neige revient en vue.',
  dflip: 'Deux tours en arrière sans s\'ouvrir entre les deux : le corps reste en boule jusqu\'au bout.',
  laid: 'Un salto arrière corps tendu, bras en croix. Moins ramassé, il tourne lentement et demande plus de hauteur.',
  spin: 'Les épaules partent les premières, le regard passe par-dessus, les skis suivent à plat.',
  spin720: 'Le même geste que le 360°, plus ramassé pour boucler deux tours.',
  cork3: 'Couché sur le côté, skis croisés, un seul tour très lent. La tête ne passe jamais en bas.',
  helico: 'Couché en étoile, le corps fait cinq tours à l\'horizontale.',
  cork: 'L\'épaule tombe pendant que le corps tourne : l\'axe penche et les deux tours se font en biais.',
  rodeo: 'Un salto arrière jeté par-dessus l\'épaule, qui vrille de deux tours.',
  dcork: 'Trois tours en biais dans le même élan ; la tête passe deux fois en bas.',
  dspin: 'Lancé par-dessus l\'épaule, le corps vrille deux fois pendant un seul salto.',
  toupie: 'Penché, le corps tourne trois fois autour d\'un axe qui chavire.',
  tournee: 'Chope levée, le corps part en vrille autour d\'un axe qui titube : il accélère, hésite, puis repart, trois tours en tout. Elle ne marche qu\'ivre : finis une bière au restaurant de Rocherousse, tu as trois minutes. Chaque verre de plus la fait rapporter davantage, et te fait tituber davantage.',
  grab: 'Genoux remontés, une main attrape le ski opposé devant la chaussure.',
  sieste: 'Allongé sur le dos, mains derrière la tête, skis au repos.',
  tail: 'Les talons remontent, la main arrière les attrape, l\'autre pointe le ciel.',
  eagle: 'Bras et jambes s\'ouvrent d\'un coup, skis écartés de chaque côté.',
  poulet: 'Coudes pliés, tu bats des ailes tant que tu tiens la touche.',
  croise: 'Les jambes se croisent, les skis dessinent un X et les bras s\'ouvrent.',
  daffy: 'Un grand pas dans le vide : un ski devant, un ski derrière.',
  velo: 'Les jambes pédalent, un ski après l\'autre.',
  shifty: 'Les skis pivotent d\'un côté, les épaules de l\'autre. Tout se remet en face avant la neige.',
  superman: 'Le corps s\'allonge à plat ventre, bras tendus devant, skis derrière.',
  truck: 'Jambes tendues devant, une main attrape chaque spatule, comme un grand volant.',
  crawl: 'À plat ventre, les bras nagent l\'un après l\'autre.',
};

/** `{jump}`, `{up}`… : touches à dessiner. `phase` : moment de la démonstration. */
export type Phase = 'load' | 'go' | 'turn' | 'land';
export interface Step { phase: Phase; title: string; text: string; }
export interface Lesson { body: string; steps: Step[]; }

const KEYS: Record<Slot, string> = {
  front: 'appuie une fois sur {up}', flip: 'appuie une fois sur {down}', spin: 'appuie une fois sur {left} ou {right}, selon le côté où tu veux tourner', cork: 'appuie sur {up} et {right} en même temps. Toutes les diagonales marchent : gauche ou droite donne le sens',
  superman: '{up}', eagle: '{down}', daffy: '{left} ou {right}', grab: '',
};
const SWIPES: Record<Slot, string> = {
  front: 'vers le haut', flip: 'vers le bas', spin: 'vers la gauche ou la droite, selon le côté où tu veux tourner', cork: 'en diagonale : gauche ou droite donne le sens',
  superman: 'vers le haut', eagle: 'vers le bas', daffy: 'sur le côté', grab: '',
};
const seconds = (s: number) => `${(Math.ceil(s * 10) / 10).toLocaleString('fr-FR')} s`;
/** Sauts assez longs, d'après les vols mesurés : 1,2 s bien chargé sur piste, 1,4 à 2,1 s au Snowpark, près de 4 s au Grand Saut. */
const place = (air: number) => air < 0.95 ? 'un saut bien chargé sur la piste suffit' : air < 1.15 ? 'charge à fond en vitesse, ou va au Snowpark' : 'va au Snowpark ou au Grand Saut';

/** Comment lancer une figure, du chargement à la réception, au clavier ou au pouce. */
export function lessonOf(id: FigureId, touch: boolean): Lesson {
  const { slot } = FIGURES[id], steps: Step[] = [{
    phase: 'load', title: 'Charge le saut',
    text: `Tiens ${touch ? 'le bouton Saut' : '{jump}'} jusqu'à remplir la jauge, puis relâche en haut de la bosse. Sur un tremplin, le saut part tout seul.`,
  }];
  if (isSpin(id)) {
    const air = airFor(id), { time } = turnOf(id), basic = BASIC[slot];
    steps.push(
      { phase: 'go', title: 'Lance la rotation', text: touch ? `Dès que les skis quittent la neige, glisse le pouce ${SWIPES[slot as SpinSlot]}.` : `Dès que les skis quittent la neige, ${KEYS[slot as SpinSlot]}.` },
      { phase: 'turn', title: 'Laisse tourner', text: `Ne touche plus à rien : la figure se termine seule en ${seconds(time)}.` },
      { phase: 'land', title: 'Finis avant la neige', text: `Il faut ${seconds(air)} de vol : ${place(air)}. ${id === basic ? 'Si tu touches la neige avant la fin du tour, tu tombes.' : `Si le saut est trop court, ${shorter(basic as Spin)} part à la place.`}` },
    );
  } else {
    const way = slot === 'grab' ? '' : touch ? `, puis glisse-le ${SWIPES[slot as StyleSlot]} sans le lever` : `, puis appuie sur ${KEYS[slot as StyleSlot]} sans le lâcher`;
    steps.push(
      { phase: 'go', title: 'Prends la pose', text: `En l'air, ${touch ? 'garde le pouce appuyé' : 'tiens {jump}'}${way}.${way ? '' : ' Un appui trop bref lance une rotation.'}` },
      { phase: 'turn', title: 'Tiens-la', text: 'Elle compte à partir d\'un quart de seconde. Chaque seconde de plus rapporte 300 points.' },
      { phase: 'land', title: 'Relâche avant la neige', text: `${touch ? 'Lève le pouce' : 'Lâche {jump}'} dès que le sol approche : si tu tiens encore la pose en touchant la neige, tu tombes. Un saut chargé suffit.` },
    );
  }
  return { body: BODY[id], steps };
}
const shorter = (id: Spin) => `un simple ${turnOf(id).name.toLowerCase()}`;
