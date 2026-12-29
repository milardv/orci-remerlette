import * as THREE from 'three';
import { Avatar } from '../player/avatar';
import { COLOR_NAMES, DEFAULT, HAIRS, PALETTE, SECTIONS, SKINS, STYLES, TITINE, TITINE_LOOK, cleanLook, decode, encode, type Look } from '../player/look';
import { PRIZES, RARE, gradeName } from '../player/prizes';
import { cleanName } from '../net/party';
import { mounted, RIDES, rideOf } from '../player/rides';
import { Canopy } from '../player/canopy';
import { buildOf, traits } from '../player/build';

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const el = (tag: string, cls = '', text = '') => { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; };
const store = (key: string, value?: string) => { try { if (value === undefined) return localStorage.getItem(key) ?? ''; localStorage.setItem(key, value); } catch { /* stockage refusé */ } return ''; };

export const TITINE_CODE = 'bimbo';

/** Tenue enregistrée sur cet appareil, vide tant qu'aucun choix n'a été fait. */
const firstTitine = encode({ ...TITINE_LOOK, skin: 1, hair: 2, hairColor: 4, hat: 3, hat1: 17, eyes: 1,
  top1: 17, top2: 0, bottom1: 17, boots2: 17, ski1: 17, ski2: 7 });
export const savedLook = () => {
  const saved = cleanLook(store('om.look'));
  return saved === firstTitine ? encode(TITINE_LOOK) : saved;
};
/** Réglage sans objet tant que la pièce n'est pas portée. */
const NEEDS: Record<string, [string, number]> = { hat1: ['hat', 5], hat2: ['hat', 5], eyes1: ['eyes', 3], back1: ['back', 2], neck1: ['neck', 0], beard: ['body', 2] };
/** Hauteur visée et recul, par onglet. */
const FRAMES: Record<string, [number, number]> = { styles: [0.94, 4.7], body: [1.02, 4.3], top: [1.28, 3], bottom: [0.7, 3], extras: [1.45, 2.3], boots: [0.24, 1.7], skis: [0.5, 5], ride: [0.72, 5.6] };

/** Écran « Mon skieur » : nom, tenue et matériel, avec le skieur en grand à côté. */
export class Profile {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(27, 1, 0.1, 60);
  look: Look = decode(savedLook());
  onLook: (look: Look) => void = () => { };
  onName: (name: string) => void = () => { };
  onClose: () => void = () => { };
  onClick: () => void = () => { };
  /** Succès qui manquent pour une récompense, 0 si elle est gagnée. */
  missing: (id: string) => number = () => 0;
  private avatar: Avatar | null = null;
  private tab = 'ride';
  private bodyTaps = 0;
  private lastTap = 0;
  private unlocked = store('om.titine') === '1' || this.look.body === TITINE;
  private turn = 0.45; private spin = 0; private tilt = 0.05; private zoom = 1; private held = false; private t = 0;
  private aim = { y: 0.94, r: 4.7 };

  constructor(sun: THREE.Vector3) {
    this.scene.background = new THREE.Color(0xb9cfe4); this.scene.fog = new THREE.Fog(0xb9cfe4, 9, 26);
    this.scene.add(new THREE.HemisphereLight(0xb4ceff, 0xe6ebf4, 1.7));
    const key = new THREE.DirectionalLight(0xfff0dc, 4.3), c = key.shadow.camera;
    key.position.set(4 * Math.sign(sun.x || 1), 5.5, 6); key.castShadow = true; key.shadow.mapSize.set(2048, 2048);
    c.left = c.bottom = -2.4; c.right = c.top = 2.4; c.near = 1; c.far = 16; key.shadow.normalBias = 0.012; key.shadow.bias = -0.0006;
    const ground = new THREE.Mesh(new THREE.CircleGeometry(40, 48).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xe8eef6, roughness: 0.95 }));
    ground.receiveShadow = true;
    this.scene.add(key, key.target, ground);
    const name = $<HTMLInputElement>('look-name');
    name.value = store('om.name');
    name.oninput = () => {
      if (name.value.trim().toLowerCase() !== TITINE_CODE || !Avatar.hasTitine) return;
      name.value = store('om.name'); this.unlock();
    };
    name.onchange = () => { if (name.value === store('om.name')) return; name.value = cleanName(name.value); store('om.name', name.value); this.onName(name.value); };
    name.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') name.blur(); };
    $('look-done').onclick = $('look-close').onclick = () => { this.onClick(); this.onClose(); };
    $('look-random').onclick = () => { this.onClick(); this.shuffle(); };
    for (const [id, label] of [['ride', 'Engin'], ['styles', 'Styles'], ...SECTIONS.filter(s => s.id !== 'ride' && s.id !== 'build').map(s => [s.id, s.label])]) {
      const b = el('button', '', label) as HTMLButtonElement; b.type = 'button'; b.dataset.tab = id;
      b.onclick = e => {
        if (id === 'body' && !this.unlocked && Avatar.hasTitine) {
          this.bodyTaps = e.timeStamp - this.lastTap < 800 ? this.bodyTaps + 1 : 1;
          this.lastTap = e.timeStamp;
          if (this.bodyTaps === 5) { this.unlock(); return; }
        } else this.bodyTaps = 0;
        this.selectTab(b);
      };
      $('look-tabs').append(b);
    }
    this.bindView();
  }

  private selectTab(button: HTMLButtonElement) {
    this.onClick(); this.tab = button.dataset.tab!; this.build(); $('look-body').scrollTop = 0;
    // Garder l'onglet sous le doigt pendant les appuis successifs.
    button.scrollIntoView({ block: 'nearest', inline: this.tab === 'body' ? 'nearest' : 'center' });
  }

  unlock() {
    this.unlocked = true; store('om.titine', '1');
    this.selectTab(document.querySelector<HTMLButtonElement>('#look-tabs [data-tab=body]')!);
    $('look-body').querySelector<HTMLButtonElement>(`[data-k=body${TITINE}]`)?.focus();
  }

  open() {
    this.bodyTaps = 0;
    this.unlocked ||= this.look.body === TITINE;
    if (!this.avatar) { this.avatar = new Avatar(this.look); this.scene.add(this.avatar.root); }
    $<HTMLInputElement>('look-name').value = store('om.name');
    this.held = false; this.zoom = 1; this.build();
  }

  /** Reprend la tenue enregistrée d'un autre perso. */
  wear() { this.look = decode(savedLook()); this.avatar?.dress(this.look); this.onLook(this.look); }

  /** Enfile une tenue gagnée. */
  put(set: Look) { this.apply(this.look.body === TITINE ? { body: 1, ...set } : set); }

  /** Tourner le skieur en glissant, rapprocher à la molette ou à deux doigts. */
  private bindView() {
    const view = $('look-view'), fingers = new Map<number, { x: number; y: number }>();
    const gap = () => { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    view.onpointerdown = e => { view.setPointerCapture(e.pointerId); fingers.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.held = true; this.spin = 0; };
    view.onpointermove = e => {
      const f = fingers.get(e.pointerId); if (!f) return;
      const before = fingers.size === 2 ? gap() : 0;
      if (fingers.size === 1) { this.spin = (e.clientX - f.x) * 0.0095; this.turn += this.spin; this.tilt = THREE.MathUtils.clamp(this.tilt + (e.clientY - f.y) * 0.004, 0.0, 0.7); }
      f.x = e.clientX; f.y = e.clientY;
      if (before) this.reach(before / gap());
    };
    view.onpointerup = view.onpointercancel = e => { fingers.delete(e.pointerId); };
    view.onwheel = e => { e.preventDefault(); this.reach(Math.exp(e.deltaY * 0.0011)); };
  }
  private reach(k: number) { this.zoom = THREE.MathUtils.clamp(this.zoom * k, 0.45, 1.5); }

  private apply(change: Look) {
    this.look = { ...this.look, ...change };
    store('om.look', encode(this.look));
    this.avatar?.dress(this.look); this.onLook(this.look);
    this.build();
  }

  private shuffle() {
    const any = (n: number) => Math.floor(Math.random() * n), style = STYLES[any(STYLES.length)].set, next: Look = { ...DEFAULT, ...style, body: any(3), build: any(5), skin: any(SKINS.length), hair: any(5), hairColor: any(HAIRS.length) };
    // trois couleurs accordées sur toute la tenue, pas une par pièce
    const [a, b, c] = [any(PALETTE.length), any(PALETTE.length), any(5)];
    this.apply({ ...next, ride: this.look.ride, topMotif: any(10), top1: a, top2: b, top3: c, bottom1: Math.random() < 0.5 ? b : c, bottom2: a, hat1: a, hat2: b, back1: b, neck1: c, boots1: c, boots2: a, ski1: a, ski2: b, skiMotif: any(6), ski: any(4) });
  }

  /** Personne et corpulence, avec leur effet sur la glisse. */
  private frame(into: HTMLElement, button: (key: string, on: boolean, cls: string, run: () => void) => HTMLButtonElement) {
    const { look } = this, b = buildOf(look), card = el('div', 'frame');
    for (const slot of [SECTIONS.find(s => s.id === 'body')!.slots[0], SECTIONS.find(s => s.id === 'build')!.slots[0]]) {
      if (slot.id === 'build' && look.body === TITINE) continue;
      const row = el('div', 'look-row'), set = el('div', 'look-chips');
      row.setAttribute('role', 'group'); row.setAttribute('aria-label', slot.label);
      slot.options!.forEach((v, i) => {
        const special = slot.id === 'body' && i === TITINE;
        if (special && (!this.unlocked || !Avatar.hasTitine)) return;
        const c = button(slot.id + i, i === look[slot.id], '', () => {
          if (special) { this.zoom = 1; this.turn = .38; this.held = false; this.apply(TITINE_LOOK); }
          else this.apply({ [slot.id]: i });
        });
        c.textContent = v; set.append(c);
      });
      row.append(el('span', '', slot.label), set); into.append(row);
    }
    const marks = el('div', 'traits'), size = `${b.height.toFixed(2).replace('.', ',')} m · ${b.weight} kg`;
    for (const [label, v] of traits(look)) { const m = el('span', '', label), bar = el('i'); bar.style.setProperty('--v', v.toFixed(3)); m.setAttribute('aria-label', `${label} : ${Math.round(v * 10)} sur 10`); m.append(bar); marks.append(m); }
    card.append(el('b', '', size), el('small', '', 'Le gabarit compte sur la neige : poids, prise au vent, jambes.'), marks); into.append(card);
  }

  private build() {
    const body = $('look-body'), at = body.scrollTop, focus = (document.activeElement as HTMLElement | null)?.dataset.k;
    document.querySelectorAll<HTMLElement>('#look-tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === this.tab); b.setAttribute('aria-pressed', String(b.dataset.tab === this.tab)); });
    body.replaceChildren();
    const button = (key: string, on: boolean, cls: string, run: () => void) => {
      const b = el('button', cls) as HTMLButtonElement; b.type = 'button'; b.dataset.k = key; b.setAttribute('aria-pressed', String(on));
      b.onclick = () => { this.onClick(); run(); }; return b;
    };
    const special = this.look.body === TITINE;
    // les skis ne se règlent que si on en porte ; un engin prend leurs couleurs
    document.querySelector<HTMLElement>('#look-tabs [data-tab=skis]')!.hidden = mounted(this.look);
    if (this.tab === 'ride') {
      const list = el('div', 'engins');
      RIDES.forEach((r, i) => {
        const b = button('ride' + i, (this.look.ride ?? 0) === i, 'engin', () => this.apply({ ride: i })), marks = el('span', 'marks');
        ['Vitesse', 'Virage', 'Saut', 'Poudreuse'].forEach((label, k) => { const m = el('span', '', label), bar = el('i'); bar.style.setProperty('--v', String(r.marks[k] / 5)); m.setAttribute('aria-label', `${label} ${r.marks[k]} sur 5`); m.append(bar); marks.append(m); });
        b.append(el('b', '', r.name), el('small', '', r.note), marks); list.append(b);
      });
      body.append(list);
    }
    const slots = this.tab === 'ride' ? mounted(this.look) || rideOf(this.look).sail ? SECTIONS.find(s => s.id === 'skis')!.slots.filter(s => s.kind === 'color') : [] : SECTIONS.find(s => s.id === this.tab)?.slots ?? [];
    if (this.tab === 'body') this.frame(body, button);
    if (this.tab === 'styles') {
      const list = el('div', 'look-styles');
      const won = PRIZES.flatMap(p => p.set ? [{ name: p.name, note: this.missing(p.id) ? `Grade ${gradeName(p)}, encore ${this.missing(p.id)} succès` : p.note, set: p.set, left: this.missing(p.id) }] : []);
      [...STYLES.map(s => ({ ...s, left: 0 })), ...won.sort((a, b) => a.left - b.left)].forEach((s, i) => {
        const on = !special && Object.entries(s.set).every(([k, v]) => this.look[k] === v), b = button('s' + i, on, 'look-style', () => this.put(s.set)); (b as HTMLButtonElement).disabled = s.left > 0;
        const dots = el('i');
        for (const k of ['top1', 'bottom1', 'hat1', 'ski1']) { const d = el('u'); d.style.background = PALETTE[s.set[k] ?? 0]; dots.append(d); }
        b.append(el('b', '', s.name), el('small', '', s.note), dots); list.append(b);
      });
      body.append(list, el('p', 'hint', 'Un style habille tout le skieur ; chaque pièce se change ensuite dans les autres onglets.'));
    } else for (const slot of slots) {
      if (slot.id === 'body') continue;
      if (special && ['beard', 'top', 'topMotif', 'top3', 'bottom', 'bottomMotif', 'bottom2', 'neck', 'neck1', 'back', 'back1'].includes(slot.id)) continue;
      if (slot.id === 'boots' && mounted(this.look)) continue;
      const need = NEEDS[slot.id]; if (need && this.look[need[0]] === need[1]) continue;
      const row = el('div', 'look-row'), set = el('div', slot.kind === 'choice' ? 'look-chips' : 'look-dots'), now = this.look[slot.id];
      const values = slot.options ?? (slot.kind === 'skin' ? SKINS : slot.kind === 'hair' ? HAIRS : PALETTE);
      row.setAttribute('role', 'group'); row.setAttribute('aria-label', slot.label);
      row.append(el('span', '', slot.label), set);
      values.forEach((v, i) => {
        // les motifs des récompenses n'apparaissent qu'une fois gagnés
        const rare = i - (RARE[slot.id] ?? 1e3), prize = rare < 0 ? undefined : PRIZES.filter(p => p.set)[rare]; if (prize && i !== now && this.missing(prize.id)) return;
        const b = button(slot.id + i, i === now, '', () => this.apply({ [slot.id]: i }));
        if (slot.kind === 'choice') b.textContent = v;
        else { b.style.setProperty('--c', v); b.title = slot.kind === 'color' ? COLOR_NAMES[i] : `${slot.label} ${i + 1}`; b.setAttribute('aria-label', b.title); }
        set.append(b);
      });
      body.append(row);
    }
    body.scrollTop = at;
    if (focus) body.querySelector<HTMLElement>(`[data-k="${focus}"]`)?.focus({ preventScroll: true });
  }

  private canopy: Canopy | null = null;
  /** Voile gonflée au-dessus du skieur, dans l'onglet des engins. */
  private fly(on: boolean, carve: number) {
    const a = this.avatar!, fog = this.scene.fog as THREE.Fog; fog.near = on ? 26 : 9; fog.far = on ? 48 : 26; if (!on) { if (this.canopy) this.canopy.group.visible = false; return; }
    if (!this.canopy) { this.canopy = new Canopy(this.look); this.scene.add(this.canopy.group); }
    const c = this.canopy; c.dress(this.look); c.group.visible = true; a.root.updateMatrixWorld(true);
    const spots = [0, 1].map(i => a.strap(i, new THREE.Vector3())), hands = [0, 1].map(i => new THREE.Vector3().setFromMatrixPosition(a.grip(i)));
    c.update(this.t, { straps: spots, hands, up: new THREE.Vector3(-0.5 * carve, 1, -0.06).normalize(), forward: new THREE.Vector3(0, 0, 1), fill: 1, right: Math.max(0, carve), left: Math.max(0, -carve) });
  }

  update(dt: number, width: number, height: number) {
    const a = this.avatar!, cam = this.camera, ease = 1 - Math.exp(-dt * 6), box = $('look-view').getBoundingClientRect();
    this.t += dt;
    if (!this.held) this.turn += dt * 0.28;
    const breath = 0.5 + 0.5 * Math.sin(this.t * 1.5);
    a.root.visible = true;
    const shift = this.look.body === TITINE && !mounted(this.look) && !this.held ? Math.sin(this.t * 2.35) : 0;
    const sail = this.tab === 'ride' && !!rideOf(this.look).sail, carve = this.look.ride && this.tab === 'ride' ? 0.42 * Math.sin(this.t * 1.25) : 0.27 * shift;
    const crouch = mounted(this.look) || sail ? 0.2 + Math.abs(carve) * 0.5 : 0.07 + 0.14 * shift * shift;
    a.pose({ mode: 'ski', crouch: crouch + 0.012 * breath, lean: carve, tuck: 0, pole: 0, t: this.t, handles: sail ? { k: 1, right: Math.max(0, carve), left: Math.max(0, -carve) } : undefined });
    this.fly(sail, carve);
    const [y, r] = this.look.ride === 4 && (this.tab === 'ride' || this.tab === 'styles') ? [0.3, 5] : sail ? [3.65, 19] : FRAMES[this.tab], tall = Math.max(1, 0.72 * box.height / Math.max(1, box.width) * (r > 4 ? 1.35 : 1));
    this.aim.y += (y * a.tall - this.aim.y) * ease; this.aim.r += (r * this.zoom * tall - this.aim.r) * ease;
    const { r: d } = this.aim;
    cam.aspect = width / height;
    // le skieur reste au milieu de la partie libre de l'écran
    cam.setViewOffset(width, height, width / 2 - (box.left + box.width / 2), height / 2 - (box.top + box.height / 2), width, height);
    cam.position.set(Math.sin(-this.turn) * Math.cos(this.tilt) * d, Math.max(0.12, this.aim.y + Math.sin(this.tilt) * d), Math.cos(this.turn) * Math.cos(this.tilt) * d);
    cam.lookAt(0, this.aim.y, 0);
  }
}
