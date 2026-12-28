import { state } from '../net/cloud';
import type { Save } from '../player/career';

export interface Account { tone: 'ok' | 'wait' | 'warn' | 'local'; title: string; sub: string; act: string; }
const ago = (t: number) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h`; };

/** Qui joue, et où vont ses progrès. */
export function account(me: Save): Account {
  if (me.name === 'Skieur') return { tone: 'local', title: 'Pas de compte', sub: 'Progrès gardés sur cet appareil seulement', act: 'Créer mon compte' };
  if (!me.code) return { tone: 'local', title: me.name, sub: 'Sans compte en ligne : gardé sur cet appareil seulement', act: 'Créer mon compte' };
  const s = state(me);
  if (s.link === 'ok') return { tone: 'ok', title: me.name, sub: `Connecté, sauvegardé en ligne ${ago(s.at)}`, act: 'Mon compte' };
  if (s.link === 'refused') return { tone: 'warn', title: me.name, sub: 'Non connecté : le code de ce compte est refusé', act: 'Me reconnecter' };
  if (s.link === 'away') return { tone: 'warn', title: me.name, sub: 'Hors ligne : gardé ici, envoyé au retour du réseau', act: 'Mon compte' };
  return { tone: 'wait', title: me.name, sub: 'Connexion au compte…', act: 'Mon compte' };
}

/** Pastille du compte : initiale, nom, état. */
export function badge(box: HTMLElement, me: Save, short = false) {
  const a = account(me), face = document.createElement('i'), text = document.createElement('span'), b = document.createElement('b'), small = document.createElement('small');
  box.dataset.tone = a.tone; box.title = a.sub; face.textContent = me.name === 'Skieur' ? '?' : me.name[0].toUpperCase(); b.textContent = a.title; small.textContent = short ? { ok: 'Connecté, sauvegardé en ligne', wait: 'Connexion…', warn: a.sub.split(' : ')[0], local: 'Sur cet appareil seulement' }[a.tone] : a.sub;
  text.append(b, small); box.replaceChildren(face, text); return a;
}
