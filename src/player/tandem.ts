import type { Crew } from '../ui/crew';
import type { LiftRuntime, LiftSystem } from '../world/lifts';

interface Seat { lift: LiftRuntime; idx: number; phase: string; bar: number; barMove: number; }

/** Dernière ligne droite du télésiège : distance du quai où l'on se prépare, où l'on se lève (m), et allure maximale (m/s). */
export const DOCK = 17, STAND = 9, DOCK_SPEED = 2.6;

/** Amis assis sur le même siège : la ligne avance au rythme du plus pressé, et tous arrivent ensemble. */
export class Tandem {
  private uids = new Set<string>();
  private goal = 0;            // abscisse la plus avancée connue parmi les voisins (m)
  private told = false;
  constructor(private crew: Crew, private lifts: LiftSystem) { }

  reset() {
    this.uids.clear(); this.goal = 0; this.told = false;
    for (const f of this.crew.friends.values()) f.seat = -1;
  }

  /** Allure de la ligne : `mult` est celle qu'on demande soi-même, `free` dit si rien n'interdit d'accélérer. */
  pace(r: Seat, mult: number, free: boolean) {
    const { crew, lifts } = this, l = r.lift, loop = lifts.loopLen(l), top = l.up.length, speed = l.data.speed;
    const sm = ((lifts.carrierS(l, r.idx) % loop) + loop) % loop;
    let hurried = '', first = '';
    for (const [uid, f] of crew.friends) {
      const k = f.riding;
      if (!k || lifts.lifts[k.lift] !== l) this.uids.delete(uid);
      else if (lifts.gap(l, k.s, sm) < 3) this.uids.add(uid);
      const near = this.uids.has(uid);
      f.seat = near ? r.idx : -1;
      if (!near || !k || k.waiting || r.phase !== 'ride' || k.s > top) continue;
      if (k.fast) hurried = f.player.name;
      if (k.s > this.goal) { this.goal = k.s; first = f.player.name; }
    }
    if (r.phase !== 'ride') return mult;
    // barre baissée : on s'arrête un peu avant le quai, le temps de la relever
    const lead = Math.min(this.goal, r.bar > 0 ? top - 8 * speed - 14 : top - DOCK) - sm;
    if (hurried && !this.told) { this.told = true; crew.notify(hurried, 'accélère pour tout le siège'); }
    if (lead > 45) {
      lifts.setCarrier(l, r.idx, sm + lead);
      if (first) crew.notify(first, 'emmène tout le siège en haut');
      return mult;
    }
    if (hurried && free) mult = 8;
    return lead > 1 && !r.barMove ? Math.min(12, mult + lead / speed) : mult;
  }
}
