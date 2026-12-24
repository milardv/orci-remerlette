import { ask, ready } from './cloud';
import { cleanName, validCode, MAX_PLAYERS } from './party';

/** Skieur seul ou groupe à rejoindre : `name`, celui qui l'a ouvert ; `with`, ceux qui l'accompagnent. */
export interface Room { code: string; name: string; count: number; with: string[]; }

const BUSY = 45000, LOOKING = 7000;                // entre deux signes de vie : en jeu, puis quand la liste est à l'écran (ms)
const me = Array.from(crypto.getRandomValues(new Uint8Array(10)), v => (v % 36).toString(36)).join('');

/** Joueurs connectés et parties ouvertes, tenus par le service en ligne. */
export class Lobby {
  /** Joueurs connectés, nous compris ; `null` tant que le service n'a pas répondu. */
  online: number | null = null;
  rooms: Room[] = [];
  onChange: () => void = () => { };
  private timer = 0; private asking = false; private again = false; private last = 0; private misses = 0;

  /** `mine` : partie que l'on annonce ; `looking` : la liste est affichée. */
  constructor(private mine: () => Room | null, private looking: () => boolean) {
    if (!ready) return;
    addEventListener('pagehide', () => { clearTimeout(this.timer); void ask('/presence', { moi: me, fin: true }); });
    addEventListener('pageshow', e => { if (e.persisted) void this.beat(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) this.refresh(); });
    void this.beat();
  }

  /** L'écran ou la partie a changé : on redemande, sans insister. */
  refresh() { if (!ready) return; clearTimeout(this.timer); this.timer = window.setTimeout(() => void this.beat(), Math.max(150, 2500 - (performance.now() - this.last))); }

  private async beat() {
    if (this.asking) { this.again = true; return; }
    this.asking = true; this.last = performance.now(); clearTimeout(this.timer);
    const room = this.mine(), { status, data } = await ask('/presence', { moi: me, ...(room && { partie: { code: room.code, nom: room.name, n: room.count, avec: room.with } }) });
    this.asking = false;
    if (status === 200 && data) {
      const list = Array.isArray(data.parties) ? data.parties as Record<string, unknown>[] : [];
      this.misses = 0; this.online = Math.max(1, Math.floor(Number(data.joueurs)) || 1);
      this.rooms = list.slice(0, 40).map(r => ({ code: String(r?.code), name: cleanName(r?.nom), count: Math.min(MAX_PLAYERS, Math.max(1, Math.floor(Number(r?.n)) || 1)), with: (Array.isArray(r?.avec) ? r.avec : []).slice(0, MAX_PLAYERS - 1).map(cleanName) })).filter(r => validCode(r.code));
    } else if (++this.misses > 2) { this.online = null; this.rooms = []; }
    this.onChange();
    if (this.again) { this.again = false; this.refresh(); } else this.timer = window.setTimeout(() => void this.beat(), this.looking() && !document.hidden ? LOOKING : BUSY);
  }
}
