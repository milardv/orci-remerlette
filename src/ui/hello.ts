import * as cloud from '../net/cloud';
import { GRADES, gradeOf } from '../player/feats';
import { begun, type Career, type Save } from '../player/career';
import { downIn } from '../player/story';
import { account, connect, linked, mine, orphan, register, type Answer } from './account';
import { crest } from './medals';
import { TOUCH } from './touch';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = <T extends HTMLElement = HTMLElement>(tag: string, cls = '', text = '') => { const e = document.createElement(tag) as T; if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const km = (m: number) => m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} km`;
const several = (n: number, one: string, many = `${one}s`) => `${n} ${n > 1 ? many : one}`;
const nameOf = (s: Save) => s.name === 'Skieur' ? 'Skieur sans nom' : s.name;
const tally = (s: Save) => [several(Object.keys(s.done).length, 'succès', 'succès'), km(s.stats.distance)].join(' · ');

type View = 'go' | 'new' | 'in';

/** À l'arrivée : avec quel profil on joue, reprendre le sien, ou créer son compte. */
export class Hello {
  onClick: () => void = () => { };
  onClose: () => void = () => { };
  shown = false;
  private view: View = 'go'; private drawn = ''; private note = ''; private busy = false; private name = '';

  constructor(private career: Career) { }

  open() { this.shown = true; this.note = this.name = ''; this.drawn = ''; this.view = this.first(); $('hello').classList.remove('hidden'); this.refresh(); }
  close() { this.shown = false; $('hello').classList.add('hidden'); (document.activeElement as HTMLElement | null)?.blur(); this.onClose(); }

  /** Ce qu'on propose d'abord : continuer, se reconnecter, ou mettre ses progrès à l'abri. */
  private first(): View { const { me } = this.career; return !cloud.ready || linked(me) ? 'go' : me.code ? 'in' : 'new'; }

  /** L'état du compte a changé. Un formulaire en cours de saisie n'est pas redessiné. */
  refresh() {
    if (!this.shown || this.busy) return;
    this.who();
    // le service vient de refuser le code : on propose aussitôt de se reconnecter
    if (this.view === 'go' && this.first() !== 'go') this.view = this.first();
    const key = `${this.view} ${this.career.me.id} ${this.career.me.name} ${linked(this.career.me)}`;
    if (key !== this.drawn) { this.drawn = key; this.act(); }
  }
  private go(view: View, note = '') { this.view = view; this.note = note; this.drawn = ''; this.refresh(); }

  private who() {
    const { career } = this, { me } = career, a = account(me), i = gradeOf(career.done), box = $('hello-who'), fresh = !me.code && me.name === 'Skieur' && !begun(me);
    box.dataset.tone = a.tone; box.innerHTML = crest(i, true);
    const state = el('small', 'hello-state', a.tone === 'ok' ? 'Connecté' : a.tone === 'wait' ? 'Connexion…' : a.tone === 'warn' ? cloud.state(me).link === 'refused' ? 'Non connecté' : 'Hors ligne' : fresh ? 'Première visite' : 'Sans compte');
    const facts = el('dl'), fact = (k: string, v: string) => { const d = el('div'); d.append(el('dd', '', v), el('dt', '', k)); facts.append(d); };
    fact('Grade', GRADES[i][1]); fact('Succès', String(career.done)); fact('Pistes', String(Math.max(downIn(me), Object.keys(me.runs).length))); fact('Distance', km(me.stats.distance));
    box.append(state, el('h2', '', fresh ? 'Bienvenue' : nameOf(me)), el('p', '', fresh ? cloud.ready ? 'Avec un compte, tes progrès sont sauvegardés et te suivent sur tous tes appareils.' : 'Tes progrès seront gardés sur cet appareil.' : a.tone === 'ok' ? `${a.sub.split(', ')[1].replace(/^s/, 'S')}.` : a.tone === 'warn' ? cloud.state(me).link === 'refused' ? 'Ce nom a un compte, mais le code enregistré ici est refusé. Tes progrès restent sur cet appareil.' : 'Tes progrès sont gardés ici et partiront au retour du réseau.' : a.tone === 'wait' ? 'On vérifie ton compte.' : cloud.ready ? 'Tes progrès ne sont que dans ce navigateur : effacer ses données les ferait disparaître.' : 'Tes progrès sont gardés sur cet appareil.'));
    if (!fresh) box.append(facts);
  }

  private act() {
    const box = $('hello-act'), { me } = this.career; box.className = `at-${this.view}`;
    box.replaceChildren(...this.view === 'go' ? this.ready() : this.form());
    if (this.note) { const p = el('p', 'hello-note', this.note); p.setAttribute('role', 'status'); box.querySelector('h3')!.after(p); }
    // le clavier du téléphone ne s'ouvre pas tout seul
    if (!TOUCH) (this.view === 'go' ? box.querySelector<HTMLElement>('.go') : box.querySelector<HTMLInputElement>(me.name === 'Skieur' && !this.name ? 'input' : 'input[name=code]'))?.focus();
  }
  private link(text: string, run: () => void) { const b = el<HTMLButtonElement>('button', 'link', text); b.type = 'button'; b.onclick = () => { this.onClick(); run(); }; return b; }

  private ready() {
    const { me, all } = this.career, go = el<HTMLButtonElement>('button', 'go', me.name === 'Skieur' ? 'Continuer' : `Continuer avec ${me.name}`), rest = el('div', 'hello-links');
    go.type = 'button'; go.onclick = () => { this.onClick(); this.close(); };
    if (cloud.ready || all.length > 1) rest.append(this.link('Ce n\'est pas moi : changer de profil', () => this.go('in')));
    if (cloud.ready) rest.append(this.link('Créer un autre compte', () => this.go('new')));
    return [el('h3', '', this.note ? 'C\'est prêt' : me.name === 'Skieur' ? 'Prêt à skier ?' : 'C\'est bien toi ?'), go, rest];
  }

  private form() {
    const { career } = this, { me } = career, making = this.view === 'new', safe = linked(me), out: HTMLElement[] = [];
    out.push(el('h3', '', making ? safe ? 'Créer un autre compte' : begun(me) ? 'Mets tes progrès à l\'abri' : 'Crée ton compte' : 'Reprends ton profil'));
    if (cloud.ready) {
      const tabs = el('nav', 'hello-tabs'); for (const [v, t] of [['new', 'Créer mon compte'], ['in', 'J\'ai déjà un compte']] as const) { const b = el<HTMLButtonElement>('button', v === this.view ? 'on' : '', t); b.type = 'button'; b.setAttribute('aria-pressed', String(v === this.view)); b.onclick = () => { this.onClick(); this.name = name.value; this.go(v); }; tabs.append(b); }
      out.push(tabs);
    }
    const form = el<HTMLFormElement>('form'), field = (label: string, key: string, most: number, value: string) => {
      const l = el('label', '', label), i = el<HTMLInputElement>('input'); i.type = 'text'; i.name = key; i.maxLength = most; i.value = value; i.autocomplete = 'off'; i.spellcheck = false; i.autocapitalize = key === 'code' ? 'none' : 'words'; i.enterKeyHint = key === 'code' ? 'go' : 'next';
      i.onkeydown = e => { if (e.key !== 'Escape') e.stopPropagation(); }; l.append(i); form.append(l); return i;
    };
    const known = me.name === 'Skieur' || safe ? '' : me.name, name = field('Nom de joueur', 'name', 16, this.name || known), code = field(making ? 'Code secret (4 caractères min.)' : 'Code secret', 'code', 24, '');
    // progrès faits ici sans compte : ils peuvent rejoindre celui qu'on reprend
    const join = el('label', 'hello-join'), box = el<HTMLInputElement>('input'), says = el('span'); box.type = 'checkbox'; join.append(box, says); let touched = false; box.onchange = () => { touched = true; };
    const offer = () => { const s = making ? null : orphan(career, name.value); join.hidden = !s || s.name !== 'Skieur' && mine(s, name.value); if (s) { says.textContent = s.name === 'Skieur' ? `Ajouter à ce compte les progrès faits ici (${tally(s)})` : `Ajouter à ce compte les progrès de ${s.name}, faits ici (${tally(s)})`; if (!touched) box.checked = mine(s, name.value); } return s; };
    name.oninput = offer; offer();
    const say = el('p', 'hello-error'); say.setAttribute('role', 'alert'); say.hidden = true;
    const go = el<HTMLButtonElement>('button', 'go', making ? 'Créer mon compte' : 'Me connecter'); go.type = 'submit';
    form.append(join, say, go); form.noValidate = true;
    form.onsubmit = async e => {
      e.preventDefault(); if (this.busy) return; this.onClick(); say.hidden = true;
      const lone = offer(), label = go.textContent; this.busy = go.disabled = true; go.textContent = making ? 'Création…' : 'Connexion…';
      let r: Answer; try { r = making ? await register(career, name.value, code.value) : await connect(career, name.value, code.value, lone && (join.hidden || box.checked) ? lone : null); } finally { this.busy = false; }
      if (!this.shown) return;
      if (!r.error) { this.name = ''; this.go('go', r.made ? `${r.text} Note bien ton code : il ne peut pas être retrouvé.` : r.text); return; }
      go.disabled = false; go.textContent = label; say.textContent = r.error; say.hidden = false;
      if (r.taken) { say.append(' ', this.link('Me connecter', () => { this.name = name.value; this.go('in'); })); }
      (!name.value.trim() || r.taken ? name : code).focus(); this.who();
    };
    if (cloud.ready) out.push(form);
    const others = career.all.filter(s => s !== me && (s.name !== 'Skieur' || begun(s))).sort((a, b) => b.seen - a.seen);
    if (!making && others.length) {
      const list = el('div', 'hello-here'); list.append(el('h4', '', 'Déjà sur cet appareil'));
      for (const s of others) { const b = el<HTMLButtonElement>('button'); b.type = 'button'; b.append(el('b', '', nameOf(s)), el('small', '', tally(s))); b.onclick = () => { this.onClick(); career.swap(s); this.go(this.first(), `Tu joues maintenant avec ${nameOf(s)}.`); }; list.append(b); }
      out.push(list);
    }
    const rest = el('div', 'hello-links');
    rest.append(safe ? this.link('Retour', () => this.go('go')) : this.link(me.code ? 'Jouer sans me connecter' : 'Jouer sans compte', () => this.close())); out.push(rest);
    return out;
  }
}
