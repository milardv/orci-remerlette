import * as cloud from '../net/cloud';
import { cleanName } from '../net/party';
import { begun, blend, slug, type Career, type Save } from '../player/career';
import { moveTapes } from '../player/ghost';

export interface Account { tone: 'ok' | 'wait' | 'warn' | 'local'; title: string; sub: string; act: string; }
const ago = (t: number) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'à l\'instant' : m < 60 ? `il y a ${m} min` : `il y a ${Math.floor(m / 60)} h`; };

/** Qui joue, et où vont ses progrès. */
export function account(me: Save): Account {
  if (me.name === 'Skieur') return { tone: 'local', title: 'Pas de compte', sub: 'Progrès gardés sur cet appareil seulement', act: 'Créer mon compte' };
  if (!me.code) return { tone: 'local', title: me.name, sub: 'Sans compte en ligne : gardé sur cet appareil seulement', act: 'Créer mon compte' };
  const s = cloud.state(me);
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

// ------------------------------------------------------------ connexion et création
/** `error` vide : c'est fait. `taken` : ce nom a déjà un compte. */
export interface Answer { error: string; text?: string; taken?: boolean; made?: boolean; }
const fail = (error: string, taken = false): Answer => ({ error, taken });
/** Le skieur actuel tient à un compte dont le code est bon. */
export const linked = (me: Save) => !!me.code && cloud.state(me).link !== 'refused';

/** Skieur de cet appareil dont les progrès n'ont pas de compte et peuvent en rejoindre un. */
export function orphan(career: Career, name: string): Save | null {
  const { me } = career, s = !linked(me) ? me : career.all.find(p => p !== me && !p.code && slug(p.name) === slug(name)); return s && begun(s) ? s : null;
}
/** Même joueur selon toute vraisemblance : sans nom, ou du même nom. */
export const mine = (s: Save, name: string) => s.name === 'Skieur' || slug(s.name) === slug(name);

/** Reprend un compte par son nom et son code. `add` : skieur d'ici dont les progrès rejoignent ce compte. */
export async function connect(career: Career, name: string, code: string, add: Save | null): Promise<Answer> {
  const wanted = cleanName(name), secret = code.trim();
  if (!name.trim()) return fail('Écris ton nom de joueur.'); if (!secret) return fail('Écris ton code secret.');
  if (secret.length < 4) return fail('Le code a au moins 4 caractères.');
  career.save(true);
  const r = await cloud.load(wanted, secret); if ('error' in r) return fail(r.error);
  const from = add && add.id !== r.save.id && career.all.includes(add) ? add : null, save: Save = { ...(from ? blend(r.save, from) : r.save), code: secret };
  cloud.mark(save, 200); career.adopt(save);
  if (from) { career.remove(from); void moveTapes(from.id, save.id, career.runs); }
  return { error: '', text: from ? 'Connecté. Les progrès faits ici ont rejoint ton compte.' : 'Connecté. Tes progrès sont là.' };
}

/** Crée un compte : le skieur sans compte y met tous ses progrès, sinon c'est un nouveau skieur. */
export async function register(career: Career, name: string, code: string): Promise<Answer> {
  const wanted = cleanName(name), secret = code.trim(), { me } = career, other = career.find(wanted);
  if (!name.trim() || wanted === 'Skieur') return fail('Choisis ton nom de joueur.'); if (secret.length < 4) return fail('Choisis un code d\'au moins 4 caractères.');
  const anew = linked(me); career.save(true);
  if (other && (anew || other !== me)) return fail(`${wanted} existe déjà sur cet appareil.`, true);
  if (anew && career.full) return fail('Il y a déjà 12 profils ici : supprimes-en un dans « Progrès et persos ».');
  const who: Save = anew ? career.draft(wanted) : me, status = await cloud.put({ ...who, name: wanted, code: '' }, secret);
  // même nom, même code, autre appareil : c'est son propre compte
  if (status === 409) return connect(career, wanted, secret, anew ? null : me);
  if (status === 401) return fail(`Le nom « ${wanted} » a déjà un compte. Si c'est le tien, connecte-toi ; sinon choisis un autre nom.`, true);
  if (status !== 200) return fail(cloud.why(status, wanted));
  who.code = secret; cloud.mark(who, 200); if (anew) career.adopt(who); else career.rename(wanted);
  return { error: '', made: true, text: anew ? 'Compte créé.' : begun(who) ? 'Compte créé, avec tous tes progrès.' : 'Compte créé.' };
}
