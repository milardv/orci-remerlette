import { PASSES } from '../world/line';
import type { Skier } from '../player/skier';

export interface Step { kind: 'made' | 'missed' | 'whole' | 'end'; name: string; sub: string; count: number; }
const WALL = 6;            // hauteur à prendre sur la paroi, mesurée en écart à droite (m)

/** Suit la descente de la Grande Ligne : passage à venir, passages réussis, chrono. */
export class PassRun {
  private box = document.createElement('div'); private name = document.createElement('b'); private note = document.createElement('small'); private marks: HTMLElement[] = [];
  private done: (boolean | null)[] = []; private next = 0; private on = false; private time = 0; private fell = false; private over = false; private full = false; private wall = 0; private away = 0; private text = '';

  constructor(hud: HTMLElement) {
    const row = document.createElement('i'); this.box.className = 'passes hidden';
    for (const _ of PASSES) { const s = document.createElement('s'); this.marks.push(s); row.append(s); }
    this.box.append(this.name, this.note, row); hud.append(this.box);
  }

  /** Distance à l'avalanche (m), affichée tant qu'elle menace. */
  alert: number | null = null;
  reset() { this.on = false; this.box.classList.add('hidden'); }

  /** `at` : avancée et écart sur la ligne, rien si on en est loin. */
  update(dt: number, at: [number, number] | null, sk: Skier): Step | null {
    const a = at?.[0] ?? -1, near = !!at && Math.abs(at[1]) < 20 && a > 1 && a < PASSES[PASSES.length - 1].at + 60;
    if (!near) { if (this.on && (this.away += dt) > 1.5) this.reset(); return null; }
    this.away = 0;
    if (!this.on) {
      if (a > PASSES[PASSES.length - 1].from) return null;
      this.on = true; this.done = PASSES.map(() => null); this.time = 0; this.fell = this.over = false; this.full = a < 30; this.wall = 0;
      this.next = PASSES.findIndex(p => a < p.from); this.box.classList.remove('hidden');
    }
    if (sk.speed > 1) this.time += dt;
    if (sk.fallen > 0) this.fell = true;
    const p = PASSES[this.next]; let step: Step | null = null;
    if (p) {
      if (a > 352 && a < 430) this.wall = Math.max(this.wall, at![1]);
      // au-dessus de la machine ou des planches, il faut voler
      if (p.name === 'La Dameuse' && Math.abs(a - 679) < 3 && !sk.airborne || p.name === 'La Barrière' && Math.abs(a - 809) < 0.5 && !sk.airborne) this.over = true;
      if (a >= p.at) {
        const wall = p.name === 'La Paroi' && this.wall < WALL, ok = !this.fell && !this.over && !wall;
        this.done[this.next++] = ok; this.fell = this.over = false;
        const count = this.done.filter(Boolean).length, all = this.next === PASSES.length, clock = `${Math.floor(this.time / 60)} min ${String(Math.floor(this.time % 60)).padStart(2, '0')}`;
        if (all) step = count === PASSES.length && this.full ? { kind: 'whole', name: 'D\'une traite !', sub: `Les ${PASSES.length} passages en ${clock}`, count } : { kind: 'end', name: 'La Grande Ligne', sub: `${count} passage${count > 1 ? 's' : ''} sur ${PASSES.length} · ${clock}`, count };
        else step = { kind: ok ? 'made' : 'missed', name: p.name, sub: ok ? `${count} sur ${PASSES.length}` : wall ? 'Il fallait monter sur le mur' : 'Passage raté', count };
      }
    }
    this.draw(a);
    return step;
  }
  /** Le dernier passage compte lui aussi, même quand il clôt la descente. */
  get last() { return this.done[this.next - 1] === true; }

  private draw(a: number) {
    const p = PASSES[this.next], left = p ? Math.max(0, Math.ceil((p.from + 25 - a) / 10) * 10) : 0;
    const text = p ? `${p.name}|${left ? `dans ${left} m` : p.hint}` : 'Rocherousse|Laisse glisser jusqu\'au télésiège', near = this.alert === null ? '' : `Avalanche à ${Math.max(1, Math.round(this.alert))} m`, key = text + near + this.done.join();
    if (key === this.text) return; this.text = key;
    [this.name.textContent, this.note.textContent] = text.split('|'); if (near) this.note.textContent = near; this.note.className = near ? 'alert' : '';
    this.marks.forEach((m, i) => { m.className = this.done[i] ? 'made' : this.done[i] === false ? 'missed' : i === this.next ? 'now' : ''; });
  }
}
