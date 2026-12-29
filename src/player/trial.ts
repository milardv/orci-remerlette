import { Course, LINE, type Run } from '../world/courses';
import { Hoops, setHoops, type Hoop, type Jump } from '../world/hoops';

export const AWAY = 4;                        // temps toléré hors de la piste (s)
const SIDE = 6, SLACK = 1.2;                  // neige au bord qui compte encore comme la piste, marge autour du cerceau (m)

export type Phase = 'off' | 'ready' | 'run' | 'done' | 'lost';
/** Cerceau manqué : à côté, ou trop bas pour un cerceau suspendu. */
export type Miss = 'hoop' | 'low';
export const FINE = 3;                        // un cerceau manqué coûte autant qu'une porte du slalom (s)
type Mark = { x: number; y: number; z: number };

/** Contre-la-montre sur une piste : partir de la ligne, traverser les cerceaux, ne pas quitter la piste, couper l'arrivée. */
export class Trial {
  readonly hoops = new Hoops();
  phase: Phase = 'off'; name = ''; course: Course | null = null; list: Hoop[] = [];
  /** Chrono (s), cerceaux franchis, temps passé hors de la piste, avancement sur le tracé (m). */
  time = 0; next = 0; away = 0; s = 0; splits: number[] = [];
  /** Cerceaux manqués, déjà comptés dans le temps. */
  missed = 0;
  private last: Mark = { x: 0, y: 0, z: 0 }; private made = new Map<string, { course: Course; list: Hoop[] }>();
  onGo: () => void = () => { };
  onHoop: (index: number) => void = () => { };
  onMiss: (why: Miss, index: number) => void = () => { };
  onLost: () => void = () => { };
  onDone: () => void = () => { };

  constructor(private runs: Run[], private ground: (x: number, z: number) => number, private free: (x: number, z: number) => boolean, private jumps: Jump[]) { }

  get active() { return this.phase === 'ready' || this.phase === 'run'; }
  get(name: string) {
    let it = this.made.get(name); if (it) return it;
    const r = this.runs.find(r => r.name === name); if (!r) return null;
    const course = new Course(name, r.difficulty, r.half, r.pts, 0); this.made.set(name, it = { course, list: setHoops(course, LINE, this.ground, this.free, this.jumps) }); return it;
  }
  /** Départ de piste à portée. */
  near(x: number, z: number, reach = 45) {
    let best = '', d = reach; const seen = new Set<string>();
    for (const r of this.runs) { if (seen.has(r.name)) continue; seen.add(r.name); const p = r.pts[3], e = Math.hypot(p[0] - x, p[1] - z); if (e < d) { d = e; best = r.name; } }
    return best;
  }

  /** En place sur la ligne ; rend le point de départ. */
  arm(name: string) {
    const it = this.get(name); if (!it) return null;
    Object.assign(this, it, { phase: 'ready', name, time: 0, next: 0, away: 0, missed: 0, s: LINE - 2, splits: [] });
    const p = it.course.at(LINE - 2); this.last = { x: p.x, y: 0, z: p.z }; this.hoops.show(it.list);
    return { x: p.x, z: p.z, h: Math.atan2(p.dx, p.dz) };
  }
  stop() { this.phase = 'off'; this.hoops.hide(); }

  update(dt: number, at: Mark) {
    const { course: c } = this; if (!c || !this.active) return;
    const near = c.project(at.x, at.z, this.s - 40, this.s + 60), off = near.d - c.half - SIDE;
    if (off < 25) this.s = near.s;
    if (this.phase === 'ready') {
      if (this.s >= LINE) { this.phase = 'run'; this.onGo(); } else { this.keep(at); return; }
    }
    this.time += dt;
    const h = this.list[this.next];
    if (h) {
      const before = (this.last.x - h.x) * h.dx + (this.last.z - h.z) * h.dz, after = (at.x - h.x) * h.dx + (at.z - h.z) * h.dz, k = after > before ? -before / (after - before) : 0;
      const wide = Math.hypot(this.last.x + (at.x - this.last.x) * k - h.x, this.last.z + (at.z - this.last.z) * k - h.z), tall = h.air ? this.last.y + (at.y - this.last.y) * k + 0.9 - h.y - h.up : 0;
      if (before < 0 && after >= 0 && Math.hypot(wide, tall) < h.r + (h.air ? 0.4 : SLACK)) {
        this.splits.push(this.time); this.hoops.pass(++this.next); this.onHoop(this.next);
      } else if (this.s > h.s + 9 || (h.air && before < 0 && after >= 0)) {
        this.time += FINE; this.missed++; this.splits.push(this.time); this.hoops.pass(++this.next, false); this.onMiss(h.air && wide < h.r + 2 && tall < 0 ? 'low' : 'hoop', this.next);
      }
    }
    this.keep(at);
    this.away = off > 0 ? this.away + dt : 0;
    if (this.away > AWAY) { this.lose(); return; }
    if (this.s >= c.finish && this.next === this.list.length) { this.phase = 'done'; this.hoops.hide(); this.onDone(); }
  }
  private keep(at: Mark) { this.last = { x: at.x, y: at.y, z: at.z }; }
  private lose() { this.phase = 'lost'; this.hoops.hide(); this.onLost(); }
}
