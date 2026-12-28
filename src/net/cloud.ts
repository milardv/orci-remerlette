import { cleanSave, merge, slug, type Save } from '../player/career';

/** Adresse du service qui garde les persos (dossier `serveur`) ; sans elle, ils restent dans le navigateur. */
const HOST = (import.meta.env.VITE_PERSOS as string | undefined) ?? '';
export const ready = HOST !== '';

export const ask = async (path: string, body: object) => {
  const stop = new AbortController(), late = setTimeout(() => stop.abort(), 9000);
  try { const r = await fetch(HOST + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: stop.signal, keepalive: true }); const data = await r.json().catch(() => null) as Record<string, unknown> | null; return { status: data ? r.status : 0, data }; }
  catch { return { status: 0, data: null }; } finally { clearTimeout(late); }
};
export const why = (status: number, name: string) => status === 404 ? `Aucun perso nommé « ${name} » en ligne.` : status === 401 ? 'Ce nom existe, mais le code ne correspond pas.' : status === 409 ? 'Un autre de tes persos porte déjà ce nom en ligne : reprends-le avec son code, ou change de nom.' : status === 429 ? 'Trop d\'essais : réessaie dans une heure.' : 'Le service ne répond pas. Réessaie dans un moment.';

/** Dernière réponse du service pour un perso : 'ok' veut dire que son nom et son code ont été acceptés. */
type Link = 'wait' | 'ok' | 'away' | 'refused';
const links = new Map<string, { link: Link; at: number }>(); let heard: () => void = () => { };
export const state = (s: Save) => links.get(s.id) ?? { link: 'wait' as Link, at: 0 };
export const onState = (f: () => void) => { heard = f; };
export function mark(s: Save, status: number) { links.set(s.id, { link: status === 200 ? 'ok' : status === 401 || status === 409 ? 'refused' : 'away', at: Date.now() }); heard(); }

export async function load(name: string, code: string): Promise<{ save: Save } | { error: string }> {
  const { status, data } = await ask('/ouvrir', { nom: slug(name), code });
  const save = status === 200 ? cleanSave(data?.perso) : null;
  return save ? { save } : { error: why(status, name) };
}

/** Réponse du service : 401 si le nom est pris avec un autre code, 409 si c'est un autre perso du même joueur. */
export async function put(save: Save, code: string) {
  const { code: old, ...perso } = save; return (await ask('/garder', { nom: slug(save.name), code: old || code, nouveau: code, perso })).status;
}

/** Enregistre en ligne ; rend un message en cas d'échec. */
export async function keep(save: Save, code = save.code): Promise<string> {
  const status = await put(save, code);
  // un autre code essayé et refusé ne change rien au compte en cours
  if (status === 200 || code === save.code) mark(save, status);
  return status === 200 ? '' : status === 401 ? `Le nom « ${save.name} » est déjà pris en ligne avec un autre code. Change de nom ou entre son code.` : why(status, save.name);
}

/** Version en ligne du même skieur, avec ce qui a été gagné sur un autre appareil. */
export async function sync(save: Save): Promise<Save | null> {
  const { status, data } = await ask('/ouvrir', { nom: slug(save.name), code: save.code }), there = status === 200 ? cleanSave(data?.perso) : null;
  if (status === 404) return null;               // pas encore enregistré sous ce nom
  mark(save, there && there.id !== save.id ? 409 : status);
  return there?.id === save.id ? there : null;
}
