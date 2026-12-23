import qrcode from 'qrcode-generator';
import { FIGURES, FIGURE_IDS, SPIN_SLOTS, STYLE_SLOTS, type FigureId, type Slot } from '../player/figures';
import { GRADES, GROUPS, gradeOf } from '../player/feats';
import { seal, unseal, type Card, type Career, type News, type Save, type Stats } from '../player/career';
import { cleanName } from '../net/party';
import * as cloud from '../net/cloud';
import { TOUCH } from './touch';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const fmt = (n: number, d = 0) => n.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const lasting = (s: number) => s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min` : `${Math.floor(s / 3600)} h ${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}`;
const metres = (m: number) => m < 1000 ? `${fmt(Math.round(m))} m` : `${fmt(m / 1000, 1)} km`;
const since = (t: number) => { const d = Math.floor((Date.now() - t) / 86400000); return d < 1 ? 'aujourd\'hui' : d < 2 ? 'hier' : `il y a ${d} jours`; };

/** Lignes du tableau ; `less` : le plus petit gagne, rien : pas de vainqueur. */
const ROWS: [string, (c: Card) => number, (n: number, c: Card) => string, 'top' | ''][] = [
  ['Succès', c => c.done, n => fmt(n), 'top'],
  ['Vitesse max', c => c.stats.speed, n => `${fmt(n)} km/h`, 'top'],
  ['Meilleur saut', c => c.stats.best, (n, c) => n ? `${fmt(n)} pts|${c.bestName}` : '–', 'top'],
  ['Points de figures', c => c.stats.points, n => fmt(n), 'top'],
  ['Figures réussies', c => c.stats.tricks, n => fmt(n), 'top'],
  ['Plus long vol', c => c.stats.air, n => `${fmt(n, 1)} s`, 'top'],
  ['Plus haut saut', c => c.stats.height, n => `${fmt(n, 1)} m`, 'top'],
  ['Distance skiée', c => c.stats.distance, n => metres(n), 'top'],
  ['Dénivelé descendu', c => c.stats.drop, n => `${fmt(Math.round(n))} m`, 'top'],
  ['Temps sur les skis', c => c.stats.time, n => lasting(n), 'top'],
  ['Pistes skiées', c => c.runs, n => fmt(n), 'top'],
  ['Remontées prises', c => c.stats.rides, n => fmt(n), 'top'],
  ['Courses gagnées', c => c.stats.wins, (n, c) => `${fmt(n)} / ${fmt(c.stats.races)}`, 'top'],
  ['Chutes', c => c.stats.falls, n => fmt(n), ''],
  ['Chute la plus rapide', c => c.stats.tumble, n => n ? `${fmt(n)} km/h` : '–', ''],
  ['Réceptions ratées', c => c.stats.botched, n => fmt(n), ''],
  ['Sapins heurtés', c => c.stats.trees, n => fmt(n), ''],
  ['Skieurs percutés', c => c.stats.crashes, n => fmt(n), ''],
  ['Bières finies', c => c.stats.beers, n => fmt(n), ''],
];
const PLACES: Record<Slot, [string, string]> = {
  front: ['Vers le haut', 'rotation'], flip: ['Vers le bas', 'rotation'], spin: ['Sur les côtés', 'rotation'], cork: ['En diagonale', 'rotation'],
  superman: ['Appui, puis vers le haut', 'pose'], eagle: ['Appui, puis vers le bas', 'pose'], daffy: ['Appui, puis sur les côtés', 'pose'], grab: ['Appui tenu', 'pose'],
};
type Tab = 'stats' | 'feats' | 'figures' | 'heroes';
const TABS: [Tab, string][] = [['stats', 'Stats'], ['feats', 'Succès'], ['figures', 'Figures'], ['heroes', 'Persos']];
export interface Rival { name: string; color: string; card: Card | null; }

/** Écran des progrès : chiffres comparés aux potes, succès, figures à choisir, persos gardés. */
export class CareerBoard {
  onClose: () => void = () => { };
  onClick: () => void = () => { };
  rivals: () => Rival[] = () => [];
  private tab: Tab = 'stats'; private queue: News[] = []; private busy = false; private note = '';

  constructor(private career: Career) {
    for (const [id, label] of TABS) {
      const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; b.dataset.tab = id;
      b.onclick = () => { this.onClick(); this.show(id); }; $('career-tabs').append(b);
    }
    $('career-close').onclick = () => { this.onClick(); this.onClose(); };
  }

  open(tab: Tab = this.tab) { this.note = ''; this.show(tab); }
  /** Nouveaux chiffres d'un pote pendant qu'on regarde. */
  refresh() { if (this.tab === 'stats' && !$('career').classList.contains('hidden')) this.show('stats', true); }

  private show(tab: Tab, still = false) {
    const body = $('career-body'), at = still || tab === this.tab ? body.scrollTop : 0, { career } = this, n = career.done, i = gradeOf(n), next = GRADES[i + 1];
    this.tab = tab;
    document.querySelectorAll<HTMLElement>('#career-tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === tab); b.setAttribute('aria-pressed', String(b.dataset.tab === tab)); });
    $('career-name').textContent = career.me.name; $('career-grade').textContent = GRADES[i][1];
    $('career-next').textContent = next ? `${n} succès, ${GRADES[i + 1][1]} à ${next[0]}` : `${n} succès`;
    $('career-fill').style.width = `${next ? (n - GRADES[i][0]) / (next[0] - GRADES[i][0]) * 100 : 100}%`;
    body.replaceChildren(...{ stats: () => this.stats(), feats: () => this.list(), figures: () => this.figures(), heroes: () => this.heroes() }[tab]());
    body.scrollTop = at;
  }

  // ------------------------------------------------------------ chiffres
  private stats() {
    const rivals = this.rivals(), cards = [{ name: rivals.length ? 'Toi' : this.career.me.name, color: '', card: this.career.card as Card | null }, ...rivals];
    const table = el('table', rivals.length ? 'versus' : 'versus solo'), head = el('tr'); head.append(el('th'));
    for (const c of cards) { const th = el('th', '', c.name); if (c.color) th.style.setProperty('--c', c.color); head.append(th); }
    const top = el('thead'), rows = el('tbody'); top.append(head); table.append(top, rows);
    for (const [label, value, show, rule] of ROWS) {
      const tr = el('tr'), th = el('th', '', label), all = cards.map(c => c.card ? value(c.card) : -1), best = Math.max(...all); th.setAttribute('scope', 'row'); tr.append(th);
      cards.forEach((c, i) => {
        const [value, note] = (c.card ? show(all[i], c.card) : '…').split('|'), td = el('td', rule && cards.length > 1 && best > 0 && all[i] === best ? 'best' : '', value);
        if (note) td.append(el('small', '', note)); tr.append(td);
      });
      rows.append(tr);
    }
    const box = el('div', 'versus-box'); box.append(table);
    return [box, el('p', 'hint', rivals.length ? 'Les meilleurs chiffres de la partie sont en orange.' : 'Skie avec des potes pour comparer vos chiffres ici.')];
  }

  // ------------------------------------------------------------ succès
  private list() {
    const { career } = this, { me } = career;
    return GROUPS.map(group => {
      const all = career.feats.filter(f => f.group === group), box = el('section', 'feats'), head = el('h3', '', group), small = group === 'Remontées' || group === 'Pistes';
      head.append(el('span', '', `${all.filter(f => me.done[f.id]).length} / ${all.length}`)); box.append(head);
      const grid = el('div', small ? 'feat-grid small' : 'feat-grid');
      for (const f of all) {
        const got = !!me.done[f.id], now = Math.min(f.goal, f.value(me)), item = el('div', got ? 'feat got' : 'feat'); item.append(el('b', '', f.title));
        if (!small || !got) item.append(el('small', '', small ? f.note === 'Skie la piste' ? 'À skier' : f.note : f.note));
        if (!got && f.goal > 1) {
          const bar = el('i'), fill = el('u'); fill.style.width = `${now / f.goal * 100}%`; bar.append(fill);
          item.append(bar, el('em', '', f.unit === 'm' && f.goal >= 2000 ? `${metres(now)} / ${metres(f.goal)}` : f.unit === 's' && f.goal > 60 ? `${lasting(now)} / ${lasting(f.goal)}` : `${fmt(now, f.goal % 1 ? 1 : 0)} / ${fmt(f.goal, f.goal % 1 ? 1 : 0)} ${f.unit ?? ''}`));
        }
        grid.append(item);
      }
      box.append(grid); return box;
    });
  }

  // ------------------------------------------------------------ figures
  private figures() {
    const { career } = this, { me } = career;
    const intro = el('p', 'hint', TOUCH ? 'En vol, glisse le pouce pour lancer la figure de cette direction. Si le saut est trop court pour elle, la plus simple part à sa place.' : 'En vol, une flèche lance la figure de cette direction. Si le saut est trop court pour elle, la plus simple part à sa place.');
    return [intro, ...[...SPIN_SLOTS, ...STYLE_SLOTS].map(slot => {
      const row = el('section', 'moves'), head = el('h3', '', PLACES[slot][0]); head.append(el('span', '', PLACES[slot][1])); row.append(head);
      const set = el('div', 'move-set'); set.setAttribute('role', 'radiogroup'); set.setAttribute('aria-label', PLACES[slot][0]);
      for (const id of FIGURE_IDS.filter(f => FIGURES[f].slot === slot)) set.append(this.figure(id, me.kit[slot] === id));
      row.append(set); return row;
    })];
  }

  private figure(id: FigureId, on: boolean) {
    const f = FIGURES[id], open = this.career.has(id), n = this.career.me.figures[id] ?? 0, b = el('button', open ? 'move' : 'move locked') as HTMLButtonElement; b.type = 'button';
    b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(on)); b.disabled = !open;
    b.append(el('b', '', f.name), el('small', '', open ? f.note : f.how!.text), el('em', '', open ? `${fmt(f.points)} pts${n ? ` · réussie ${n} fois` : ''}` : `${Math.min(f.how!.goal, Math.floor(f.how!.value(this.career.me)))} / ${f.how!.goal}`));
    b.onclick = () => { this.onClick(); this.career.equip(id); this.show('figures'); };
    return b;
  }

  // ------------------------------------------------------------ persos
  private heroes() {
    const { career } = this, list = el('div', 'heroes'); career.save(true);
    for (const s of [...career.all].sort((a, b) => Number(b === career.me) - Number(a === career.me) || b.seen - a.seen)) list.append(this.hero(s));
    const say = el('p', 'career-note', this.note); say.setAttribute('role', 'status');

    const find = el('form', 'career-form') as HTMLFormElement, name = el('input') as HTMLInputElement, code = el('input') as HTMLInputElement, go = el('button', 'go', 'Reprendre') as HTMLButtonElement, add = el('button', 'link', 'Créer un nouveau perso') as HTMLButtonElement;
    name.maxLength = 16; name.placeholder = 'Nom du perso'; name.setAttribute('aria-label', 'Nom du perso'); code.maxLength = 24; code.placeholder = 'Code secret'; code.setAttribute('aria-label', 'Code secret'); code.autocomplete = name.autocomplete = 'off'; name.spellcheck = code.spellcheck = false;
    for (const i of [name, code]) i.onkeydown = e => e.stopPropagation();
    add.type = 'button'; go.type = 'submit'; find.append(name); if (cloud.ready) find.append(code); find.append(go, add);
    find.onsubmit = async e => {
      e.preventDefault(); const wanted = cleanName(name.value), here = name.value.trim() ? career.find(wanted) : undefined;
      if (!name.value.trim()) { this.tell('Écris le nom du perso à reprendre.'); return; }
      if (here && !code.value) { career.swap(here); this.tell(`${here.name} est de retour.`); return; }
      if (!cloud.ready) { this.tell(`Aucun perso nommé « ${wanted} » dans ce navigateur. S'il est sur un autre appareil, ouvre ici son lien de sauvegarde.`); return; }
      if (!code.value) { this.tell('Ce perso n\'est pas dans ce navigateur : ajoute son code secret pour le chercher en ligne.'); return; }
      go.disabled = true; const r = await cloud.load(wanted, code.value.trim()); go.disabled = false;
      if ('error' in r) this.tell(r.error); else { career.adopt({ ...r.save, code: code.value.trim() }); this.tell(`${r.save.name} est de retour.`); }
    };
    add.onclick = () => {
      this.onClick(); const n = cleanName(name.value);
      if (career.full) this.tell('Il y a déjà 12 persos ici : supprimes-en un d\'abord.');
      else if (!name.value.trim()) this.tell('Écris d\'abord le nom du nouveau perso.');
      else if (career.find(n)) this.tell(`Il y a déjà un perso nommé ${n} ici.`);
      else { career.create(n); this.tell(`${n} commence sa carrière. Habille-le dans « Mon skieur ».`); }
    };
    const named: HTMLElement[] = [];
    if (career.me.name === 'Skieur') {
      const form = el('form', 'career-form') as HTMLFormElement, field = el('input') as HTMLInputElement, ok = el('button', 'go', 'Enregistrer') as HTMLButtonElement; ok.type = 'submit';
      field.maxLength = 16; field.placeholder = 'Nom de ton perso'; field.setAttribute('aria-label', 'Nom de ton perso'); field.autocomplete = 'off'; field.onkeydown = e => e.stopPropagation(); form.append(field, ok);
      form.onsubmit = e => {
        e.preventDefault(); const n = cleanName(field.value);
        if (!field.value.trim() || n === 'Skieur') return;
        if (career.find(n)) this.tell(`Il y a déjà un perso nommé ${n} ici : reprends-le ou choisis un autre nom.`); else { career.rename(n); this.tell(`${n} est enregistré.`); }
      };
      named.push(el('h3', '', 'Donne un nom à ton perso'), form);
    }
    return [say, list, el('p', 'hint', 'Tout s\'enregistre au fur et à mesure dans ce navigateur.'), ...named, el('h3', '', 'Reprendre ou créer un perso'), find, el('h3', '', `Emporter ${career.me.name} ailleurs`), ...this.carry()];
  }
  private tell(text: string) { this.note = text; this.show('heroes'); $('career-body').scrollTop = 0; }

  private hero(s: Save) {
    const { career } = this, now = s === career.me, row = el('div', now ? 'hero now' : 'hero'), n = career.feats.filter(f => s.done[f.id]).length;
    row.append(el('b', '', s.name), el('small', '', `${GRADES[gradeOf(n)][1]}, ${n} succès, ${metres(s.stats.distance)} · ${now ? 'en piste' : `vu ${since(s.seen)}`}`));
    if (now) return row;
    const go = el('button', '', 'Jouer avec') as HTMLButtonElement, drop = el('button', 'link', 'Supprimer') as HTMLButtonElement; go.type = drop.type = 'button';
    go.onclick = () => { this.onClick(); career.swap(s); this.tell(`${s.name} est sur les pistes.`); };
    // second appui pour confirmer
    drop.onclick = () => { if (drop.dataset.sure) { career.remove(s); this.tell(`${s.name} est supprimé.`); } else { drop.dataset.sure = '1'; drop.textContent = 'Vraiment supprimer ?'; setTimeout(() => { delete drop.dataset.sure; drop.textContent = 'Supprimer'; }, 4000); } };
    row.append(go, drop); return row;
  }

  /** Lien qui contient toute la sauvegarde, et compte en ligne s'il est disponible. */
  private carry() {
    const { career } = this, out: HTMLElement[] = [];
    if (cloud.ready) {
      const form = el('form', 'career-form') as HTMLFormElement, code = el('input') as HTMLInputElement, go = el('button', 'go', career.me.code ? 'Changer le code' : 'Enregistrer en ligne') as HTMLButtonElement;
      code.maxLength = 24; code.minLength = 4; code.placeholder = 'Code secret, 4 caractères ou plus'; code.setAttribute('aria-label', 'Code secret'); code.autocomplete = 'off'; code.onkeydown = e => e.stopPropagation(); go.type = 'submit'; form.append(code, go);
      form.onsubmit = async e => {
        e.preventDefault(); const next = code.value.trim();
        if (career.me.name === 'Skieur') { this.tell('Donne d\'abord un nom à ton perso dans « Mon skieur ».'); return; }
        if (next.length < 4) { this.tell('Le code doit avoir au moins 4 caractères.'); return; }
        go.disabled = true; career.save(true); const r = await cloud.keep(career.me, next); go.disabled = false;
        if (r) this.tell(r); else { career.me.code = next; career.save(true); this.tell(`${career.me.name} est enregistré en ligne. Son nom et ce code suffisent pour le reprendre partout.`); }
      };
      out.push(el('p', 'hint', career.me.code ? 'Enregistré en ligne, mis à jour tout seul. Sur un autre appareil, reprends-le avec son nom et son code.' : 'Choisis un code : le nom et ce code suffiront pour le reprendre sur n\'importe quel appareil.'), form);
    }
    const box = el('div', 'carry'), qr = el('canvas') as HTMLCanvasElement, side = el('div'), copy = el('button', '', 'Copier le lien') as HTMLButtonElement, send = el('button', '', 'Partager') as HTMLButtonElement; copy.type = send.type = 'button';
    side.append(el('p', '', 'Ouvre ce lien sur l\'autre appareil : ton perso y arrive avec tous ses progrès. Il contient ce que tu as gagné jusqu\'ici, refais-en un plus tard pour la suite.'), copy); if ('share' in navigator) side.append(send);
    box.append(qr, side); out.push(box);
    void seal(career.me).then(line => {
      const link = `${location.origin}${location.pathname}#perso=${line}`;
      copy.onclick = async () => { this.onClick(); try { await navigator.clipboard.writeText(link); copy.textContent = 'Copié'; } catch { copy.textContent = 'Copie refusée'; } setTimeout(() => { copy.textContent = 'Copier le lien'; }, 1800); };
      send.onclick = () => { navigator.share({ title: `${career.me.name} à Orcières`, url: link }).catch(() => { }); };
      try {
        const q = qrcode(0, 'L'); q.addData(link); q.make(); const k = q.getModuleCount(); if (k > 101) throw 0; const px = Math.max(3, Math.floor(620 / (k + 8))), g = qr.getContext('2d')!; qr.width = qr.height = (k + 8) * px;
        g.fillStyle = '#fff'; g.fillRect(0, 0, qr.width, qr.height); g.fillStyle = '#0c1520'; for (let y = 0; y < k; y++) for (let x = 0; x < k; x++) if (q.isDark(y, x)) g.fillRect((x + 4) * px, (y + 4) * px, px, px);
      } catch { qr.remove(); }
    });
    return out;
  }

  /** Perso reçu par un lien. */
  async receive(hash: string) {
    if (!/^#perso=/.test(hash)) return false;
    const s = await unseal(hash); history.replaceState(null, '', location.pathname + location.search);
    if (s) this.career.adopt(s); this.note = s ? `${s.name} est arrivé avec ses progrès.` : 'Ce lien de sauvegarde est incomplet : copie-le à nouveau en entier.';
    this.show('heroes'); return true;
  }

  // ------------------------------------------------------------ annonces
  /** Annonce un succès, l'une après l'autre ; une rafale est résumée. */
  announce(n: News) { this.queue.push(n); if (!this.busy) this.next(); }
  private next() {
    // rien par-dessus un ralenti
    if ($('hud').classList.contains('staged')) { this.busy = true; setTimeout(() => this.next(), 500); return; }
    const box = $('feat'), all = this.queue.filter(n => n.kind === 'feat'); let n: News | undefined;
    if (all.length > 3) { this.queue = this.queue.filter(q => q.kind !== 'feat'); n = { title: `${all.length} succès`, sub: all.map(a => a.title).slice(0, 3).join(', ') + '…', kind: 'feat' }; } else n = this.queue.shift();
    this.busy = !!n; if (!n) return;
    if (n.kind === 'grade') { const i = gradeOf(this.career.done); n = { ...n, title: GRADES[i][1], sub: 'Nouveau grade' }; }
    box.dataset.kind = n.kind; box.replaceChildren(el('b', '', n.title), el('small', '', n.sub)); box.classList.add('show'); this.onShow(n);
    setTimeout(() => { box.classList.remove('show'); setTimeout(() => this.next(), 350); }, n.kind === 'feat' ? 2800 : 3600);
  }
  onShow: (n: News) => void = () => { };
}
export type { Stats };
