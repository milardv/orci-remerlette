import type { Career, Save } from '../player/career';
import { TITINE, decode } from '../player/look';
import { settings } from '../settings';
import { ask, ready } from './cloud';

/** `total`, `piste:<nom>` ou `saut:<haut|long|points>`. */
export type BoardId = 'total' | `piste:${string}` | `saut:${'haut' | 'long' | 'points'}`;
/** Une place du classement ; `v` : secondes, mètres ou points, `le` : date du résultat, 0 si elle n'est pas connue. */
export interface Place { rang: number; nom: string; v: number; le: number; moi?: boolean; tenue?: string; titres?: number; epreuves?: number; }
export interface Board { total: number; lignes: Place[]; moi?: number; avant?: number; autour?: Place[]; }

const KEY = 'om.classement';
type Kept = Record<string, Record<string, [number, number]>>;
const read = (): Kept => { try { const v = JSON.parse(localStorage.getItem(KEY) ?? '{}'); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const less = (id: string) => id.startsWith('piste:');

/** Classements entre tous les joueurs. Un résultat obtenu hors ligne attend ici et garde sa date. */
export class Ranks {
  readonly ready = ready;
  private kept = read();
  constructor(private career: Career) { }

  add(id: BoardId, v: number) {
    if (!settings.ranks || !(v > 0)) return;
    const mine = this.kept[this.career.me.id] ??= {}, old = mine[id]; if (old && (less(id) ? old[0] <= v : old[0] >= v)) return;
    mine[id] = [Math.round(v * 100) / 100, Date.now()]; this.store();
  }
  private store() { try { localStorage.setItem(KEY, JSON.stringify(this.kept)); } catch { /* stockage refusé */ } }

  private async send(me: Save, more: object, records?: { t: string; v: number; le: number }[]) {
    const waiting = { ...this.kept[me.id] }, list = records ?? Object.entries(waiting).map(([t, [v, le]]) => ({ t, v, le })), on = settings.ranks;
    const look = decode(me.look), { status, data } = await ask('/classement', { moi: me.id, nom: me.name, tenue: look.body === TITINE ? '' : me.look, ...(on ? { records: list } : { retirer: true }), ...more });
    if (status === 200) { const mine = this.kept[me.id]; if (mine) { for (const t in waiting) if (mine[t]?.[0] === waiting[t][0]) delete mine[t]; if (!Object.keys(mine).length) delete this.kept[me.id]; this.store(); } }
    return status === 200 ? data : null;
  }

  /** Envoie ce qui attend, puis rend cinquante places à partir de `from` ; null sans réponse. */
  async see(id: BoardId, from = 0) {
    if (!ready) return null;
    const data = await this.send(this.career.me, { voir: id, de: from }); return Array.isArray(data?.lignes) ? data as unknown as Board : null;
  }

  /** Tous les records du perso, dont ceux d'avant les classements. */
  async sync() {
    const { me } = this.career; if (!ready) return;
    const { best, height, far } = me.stats, list = Object.entries(me.story.best).map(([run, v]) => ({ t: `piste:${run}`, v: v / 100, le: 0 })), waiting = this.kept[me.id] ?? {};
    for (const [t, v] of [['saut:haut', height], ['saut:long', far], ['saut:points', best]] as const) if (v) list.push({ t, v, le: 0 });
    const all = [...Object.entries(waiting).map(([t, [v, le]]) => ({ t, v, le })), ...list];
    if (all.length || !settings.ranks) await this.send(me, {}, all);
  }
}
