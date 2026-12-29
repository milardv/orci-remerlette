import { settings } from './settings';

/** Sons ElevenLabs : boucles modulées par la vitesse et sons ponctuels, répartis en bus (effets, ambiance, musique). */
const FILES = ['wind', 'chairlift', 'pylon', 'draglift', 'resort', 'alpine', 'click', 'gate', 'menu',
  'ski-glide', 'ski-carve', 'ski-scrape', 'ski-powder', 'ski-chatter', 'bite-1', 'bite-2', 'bite-3', 'pole-1', 'pole-2', 'pole-3',
  'ski-stop', 'land-soft', 'land-hard', 'ski-pop', 'ski-step-1', 'ski-step-2', 'swing',
  'ski-drop', 'ski-in', 'ski-out', 'ski-lift', 'ski-plant', 'boot-snow', 'ski-grab', 'cheer', 'tow-grab', 'tow-release', 'bar-down', 'bar-up',
  'fall-hit-1', 'fall-hit-2', 'fall-hit-3', 'fall-ski', 'fall-slide', 'fall-deep', 'fall-oof', 'radio', 'joy-1', 'joy-2', 'joy-3'];
/** Bruits répétés : plusieurs prises, jamais la même deux fois de suite. */
const TAKES: Record<string, string[]> = { bite: ['bite-1', 'bite-2', 'bite-3'], pole: ['pole-1', 'pole-2', 'pole-3'], step: ['ski-step-1', 'ski-step-2'], slam: ['fall-hit-1', 'fall-hit-2'], joy: ['joy-1', 'joy-2', 'joy-3'], bark: ['bark-1', 'bark-2'], giggle: ['giggle-1', 'giggle-2'], firework: ['firework-1', 'firework-2'] };
const SKIS = ['ski-glide', 'ski-carve', 'ski-scrape', 'ski-powder', 'ski-chatter'];
type Bus = 'sfx' | 'ambience' | 'music' | 'fall';
const BUS_OF: Record<string, Bus> = { 'fall-hit-1': 'fall', 'fall-hit-2': 'fall', 'fall-hit-3': 'fall', 'fall-ski': 'fall', 'fall-deep': 'fall', 'fall-oof': 'fall', resort: 'ambience', alpine: 'ambience', menu: 'music' };

export class Audio {
  ctx: AudioContext | null = null;
  private buf = new Map<string, AudioBuffer>();
  private starts = new Map<string, number>();
  private taken = new Map<string, string>();
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; tone: BiquadFilterNode | null }>();
  private master!: GainNode;
  private game!: GainNode;        // effets et ambiance : coupés pendant la pause
  private veil!: BiquadFilterNode; // étouffe tout sauf les chocs pendant un ralenti
  private buses = {} as Record<Bus, GainNode>;
  private initing: Promise<void> | null = null;

  init() {
    if (!this.initing) this.initing = this.doInit();
    return this.initing;
  }

  private async doInit() {
    this.ctx = new AudioContext({ latencyHint: 'interactive' });
    this.master = this.ctx.createGain();
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(this.ctx.destination);
    this.game = this.ctx.createGain(); this.game.connect(this.master);
    this.veil = this.ctx.createBiquadFilter(); this.veil.type = 'lowpass'; this.veil.frequency.value = 20000; this.veil.connect(this.game);
    for (const b of ['sfx', 'ambience', 'music', 'fall'] as Bus[]) { this.buses[b] = this.ctx.createGain(); this.buses[b].connect(b === 'music' ? this.master : b === 'fall' ? this.game : this.veil); }
    this.applyVolumes();
    await Promise.all(FILES.map(async f => {
      try {
        const r = await fetch(`audio/${f}.mp3`);
        const b = await this.ctx!.decodeAudioData(await r.arrayBuffer());
        this.starts.set(f, this.attack(b)); this.buf.set(f, b);
      } catch { /* son absent */ }
    }));
    for (const f of [...SKIS, 'wind', 'chairlift', 'draglift', 'resort', 'alpine', 'menu', 'fall-slide']) this.loop(f);
    this.make('slide', 6, (d, rate) => {
      // grondement : bruit très grave, parcouru de craquements
      let low = 0, deep = 0, crack = 0;
      for (let i = 0; i < d.length; i++) { const n = Math.random() * 2 - 1; low += (n - low) * 0.012; deep += (low - deep) * 0.02; if (Math.random() < 14 / rate) crack = Math.random(); crack *= 0.9992; d[i] = deep * 26 + low * 3 + n * (0.018 + crack * 0.05); }
    });
    // trois cylindres quatre temps : un tour de table = un cycle moteur, trois explosions presque égales à 96 Hz
    const cycle = new Float32Array(4096), even = [1, 0.62, 0.44, 0.3, 0.2, 0.13, 0.085, 0.055, 0.035, 0.02], odd = [[1, 0.2, 1.1], [2, 0.14, 2.3], [4, 0.1, 0.4], [5, 0.07, 1.9], [7, 0.04, 2.8]];
    for (let i = 0; i < 4096; i++) { const p = i / 4096 * Math.PI * 2; let v = 0; even.forEach((a, k) => v += a * Math.sin(p * 3 * (k + 1) + k * k * 0.55)); for (const [k, a, o] of odd) v += a * Math.sin(p * k + o); cycle[i] = v; }
    this.make('sled-engine', 4, (d, rate) => {
      // chaque cycle pousse un peu plus ou un peu moins : ronronnement vivant, jamais un bourdon
      let push = 1, aim = 1, breath = 0, last = -1;
      for (let i = 0; i < d.length; i++) { const at = i / rate * 32, turn = Math.floor(at), p = at - turn; if (turn !== last) { last = turn; aim = 0.93 + Math.random() * 0.14; } push += (aim - push) * 0.002; breath += ((Math.random() * 2 - 1) - breath) * 0.09; const w = cycle[Math.floor(p * 4096)]; d[i] = Math.tanh((w * push + breath * (0.25 + 0.2 * w)) * 0.55) * 0.42; }
    });
    this.make('sled-track', 5, (d, rate) => {
      // chenille : neige brassée, souffle doux sans sifflement
      let a = 0, b = 0, low = 0, swell = 0; for (let i = 0; i < d.length; i++) { const n = Math.random() * 2 - 1; a += (n - a) * 0.11; b += (a - b) * 0.11; low += (b - low) * 0.012; swell += (Math.random() * 2 - 1 - swell) * 3 / rate; d[i] = (b - low) * (1.5 + 14 * swell); }
    });
    this.make('canopy', 5, (d, rate) => {
      // tissu tendu : souffle dans les suspentes et bord de fuite qui claque doucement
      let a = 0, b = 0, low = 0, snap = 0, next = 0; for (let i = 0; i < d.length; i++) { const n = Math.random() * 2 - 1; a += (n - a) * 0.16; b += (a - b) * 0.16; low += (b - low) * 0.02; if (i >= next) { snap = 0.5 + Math.random() * 0.5; next = i + rate * (0.035 + Math.random() * 0.05); } snap *= 1 - 60 / rate; d[i] = (b - low) * (1.1 + 1.9 * snap); }
    });
    this.make('rotor', 0.96, (d, rate) => {
      // douze passages de pale par boucle : claquement sourd et souffle
      let soft = 0;
      for (let i = 0; i < d.length; i++) { const t = (i / d.length * 12) % 1, hit = Math.exp(-t * 7) * (1 - Math.exp(-t * 90)); soft += ((Math.random() * 2 - 1) - soft) * 0.12; d[i] = Math.sin(6.283 * 74 * (i / rate)) * hit * 0.5 + soft * (0.25 + 1.5 * hit); }
    });
  }

  private late: Promise<unknown> | null = null;
  /** Sons des activités, chargés à la première sortie. */
  more() {
    return this.late ??= this.init().then(() => Promise.all(['zip-line', 'zip-stop', 'dogs-run', 'bark-1', 'bark-2', 'giggle-1', 'giggle-2', 'firework-1', 'firework-2', 'diesel', 'stake'].map(async f => {
      try { const b = await this.ctx!.decodeAudioData(await (await fetch(`audio/${f}.mp3`)).arrayBuffer()); this.starts.set(f, this.attack(b)); this.buf.set(f, b); if (f === 'zip-line' || f === 'dogs-run' || f === 'diesel') this.loop(f); } catch { /* son absent */ }
    })));
  }

  /** Boucle calculée, raccordée sans clic. */
  private make(name: string, seconds: number, fill: (d: Float32Array, rate: number) => void) {
    const c = this.ctx!, n = Math.round(seconds * c.sampleRate), fadeIn = Math.round(0.05 * c.sampleRate), raw = new Float32Array(n + fadeIn), b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); fill(raw, c.sampleRate);
    for (let i = 0; i < n; i++) d[i] = i < fadeIn ? raw[i] * (i / fadeIn) + raw[n + i] * (1 - i / fadeIn) : raw[i];
    this.buf.set(name, b); this.loop(name);
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.master;
    this.buses.sfx.gain.value = this.buses.fall.gain.value = settings.sfx;
    this.buses.ambience.gain.value = settings.ambience;
    this.buses.music.gain.value = settings.music;
  }

  /** Ralenti : 0 normal .. 1 tout est lointain. */
  muffle(k: number) { if (this.ctx) this.veil.frequency.setTargetAtTime(20000 * (450 / 20000) ** k, this.ctx.currentTime, 0.05); }

  setPaused(p: boolean) {
    if (!this.ctx) return;
    this.game.gain.setTargetAtTime(p ? 0 : 1, this.ctx.currentTime, 0.06);
  }

  /** Début réel du son : le MP3 et certains enregistrements commencent par un silence. */
  private attack(b: AudioBuffer) {
    const d = b.getChannelData(0); let peak = 0;
    for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
    const at = d.findIndex(x => Math.abs(x) > peak * 0.08);
    return Math.max(0, at / b.sampleRate - 0.002);
  }

  /** Avance à donner à un bruit pour qu'il s'entende quand l'image s'affiche (casque sans fil compris). */
  get lead() { const c = this.ctx; return c ? Math.min(0.25, Math.max(0, (c.outputLatency || c.baseLatency || 0) - 1 / 60)) : 0; }

  private bus(name: string) { return this.buses[BUS_OF[name] ?? 'sfx']; }

  private loop(name: string) {
    const b = this.buf.get(name); if (!b || !this.ctx) return;
    const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true;
    if (SKIS.includes(name)) { src.loopStart = 0.06; src.loopEnd = b.duration - 0.06; }
    const gain = this.ctx.createGain(); gain.gain.value = 0;
    const tone = SKIS.includes(name) || name.startsWith('sled-') ? this.ctx.createBiquadFilter() : null;
    if (tone) { tone.type = 'lowpass'; tone.frequency.value = 16000; tone.Q.value = 0.3; src.connect(tone); tone.connect(gain); } else src.connect(gain);
    gain.connect(this.bus(name)); src.start(0, Math.random() * b.duration);
    this.loops.set(name, { src, gain, tone });
  }

  set(name: string, vol: number, rate = 1, smooth = 0.12, tone = 0) {
    const l = this.loops.get(name); if (!l || !this.ctx) return;
    const t = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(Math.max(0, vol), t, smooth);
    l.src.playbackRate.setTargetAtTime(rate, t, smooth);
    if (tone && l.tone) l.tone.frequency.setTargetAtTime(tone, t, smooth);
  }

  /** `pan` : -1 gauche .. 1 droite ; `after` : délai avant l'attaque du son (s). */
  play(name: string, vol = 1, rate = 1, pan = 0, after = 0) {
    const takes = TAKES[name];
    if (takes) {
      const others = takes.filter(t => t !== this.taken.get(name)), pick = others[Math.floor(Math.random() * others.length)];
      this.taken.set(name, pick); name = pick;
    }
    const b = this.buf.get(name); if (!b || !this.ctx) return;
    const src = this.ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(g);
    if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; g.connect(p); p.connect(this.bus(name)); } else g.connect(this.bus(name));
    src.start(this.ctx.currentTime + after, this.starts.get(name) ?? 0);
  }

  // ---- sons de synthèse : pas, verre, service
  private hiss: AudioBuffer | null = null;
  private burst(delay: number, length: number, type: BiquadFilterType, f0: number, f1: number, q: number, vol: number) {
    const c = this.ctx; if (!c) return;
    if (!this.hiss) {
      this.hiss = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
      const d = this.hiss.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    const t = c.currentTime + delay, src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    src.buffer = this.hiss; src.loop = true;
    f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + length);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + Math.min(0.02, length * 0.2)); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    src.connect(f); f.connect(g); g.connect(this.buses.sfx); src.start(t, Math.random()); src.stop(t + length + 0.05);
  }
  private tone(delay: number, freq: number, length: number, vol: number, type: OscillatorType = 'sine') {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    o.connect(g); g.connect(this.buses.sfx); o.start(t); o.stop(t + length);
  }
  /** Compte à rebours, puis départ. */
  beep(go: boolean) { this.tone(0, go ? 1175 : 588, go ? 0.7 : 0.22, 0.22, 'triangle'); this.tone(0, go ? 2350 : 1176, go ? 0.5 : 0.16, 0.06); }
  step() { this.burst(0, 0.07, 'lowpass', 420, 120, 1, 0.5); this.tone(0, 92 + Math.random() * 22, 0.09, 0.14, 'triangle'); }
  /** Réception : le choc sourd passe par les jambes. */
  thud(force: number) { this.tone(0, 54, 0.26, 0.3 * force); this.burst(0, 0.16, 'lowpass', 260, 70, 0.8, 0.5 * force); }
  /** Souffle dans le masque : prise d'air à l'impulsion, air chassé par le choc. */
  breathe(gasp: boolean, force: number, after = 0) {
    if (gasp) this.burst(after, 0.34, 'bandpass', 700, 1700, 1.4, 0.07 * force);
    else { this.burst(after, 0.42, 'bandpass', 1300, 480, 1.1, 0.13 * force); this.burst(after, 0.2, 'lowpass', 420, 160, 1, 0.12 * force); }
  }
  /** Battements de cœur, le temps d'un grand vol. */
  heart(length: number) { for (let t = 0.35; t < length - 0.2; t += 0.52) { this.tone(t, 48, 0.13, 0.2); this.tone(t + 0.15, 42, 0.11, 0.13); } }
  /** Cri d'alarme de la marmotte : un sifflet bref qui retombe, et son écho sur la montagne. */
  whistle(vol: number, pan: number) {
    const c = this.ctx; if (!c) return;
    for (const [delay, k] of [[0, 1], [0.42, 0.16], [0.71, 0.07]]) for (const [m, v] of [[1, 0.3], [2, 0.05]]) {
      const t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner(); p.pan.value = pan * (delay ? -0.6 : 1);
      o.frequency.setValueAtTime(2350 * m, t); o.frequency.exponentialRampToValueAtTime(3150 * m, t + 0.045); o.frequency.setValueAtTime(3150 * m, t + 0.1); o.frequency.exponentialRampToValueAtTime(2050 * m, t + 0.24);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v * k * vol, t + 0.02); g.gain.setValueAtTime(v * k * vol, t + 0.13); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      o.connect(g); g.connect(p); p.connect(this.buses.sfx); o.start(t); o.stop(t + 0.28);
    }
  }
  /** Avertisseur de la motoneige : deux notes. */
  horn() { for (const [at, f] of [[0, 440], [0.17, 587]]) { this.tone(at, f, 0.24, 0.1, 'square'); this.tone(at, f * 1.5, 0.22, 0.05, 'square'); } }
  /** Sifflet de détresse au loin, roulé par la bille. */
  pipe(vol: number, pan: number) {
    const c = this.ctx; if (!c) return;
    for (const at of [0, 0.42, 0.84]) {
      const t = c.currentTime + at, o = c.createOscillator(), roll = c.createOscillator(), deep = c.createGain(), g = c.createGain(), p = c.createStereoPanner(); p.pan.value = pan; o.type = 'triangle'; o.frequency.value = 2780; roll.frequency.value = 38; deep.gain.value = 190;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.32 * vol, t + 0.03); g.gain.setValueAtTime(0.32 * vol, t + 0.22); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);
      roll.connect(deep); deep.connect(o.frequency); o.connect(g); g.connect(p); p.connect(this.buses.sfx); o.start(t); roll.start(t); o.stop(t + 0.34); roll.stop(t + 0.34);
    }
  }
  /** Craquement de la plaque qui se détache. */
  crack() { this.burst(0, 0.12, 'highpass', 1800, 700, 0.8, 0.7); this.burst(0.03, 1.6, 'lowpass', 520, 60, 0.8, 1.1); this.tone(0, 58, 1.1, 0.5); }
  clink() { for (const [f, v] of [[2630, 0.09], [4110, 0.05], [5890, 0.025]]) this.tone(0, f, 0.55, v); this.burst(0, 0.03, 'highpass', 3000, 2500, 1, 0.1); }
  pour(length: number) { this.burst(0, length, 'bandpass', 620, 1750, 3.2, 0.3); this.burst(0, length, 'highpass', 5200, 6800, 0.7, 0.04); }
  /** Friteuse, puis croustillant sous la dent. */
  sizzle(length: number) { this.burst(0, length, 'highpass', 4200, 6400, 0.6, 0.09); this.burst(0, length, 'bandpass', 2600, 3400, 1.2, 0.07); }
  crunch() { for (let i = 0; i < 4; i++) this.burst(i * 0.075 + Math.random() * 0.02, 0.05, 'bandpass', 2900 - i * 350, 1300, 1.6, 0.26 - i * 0.045); }
  /** Hoquet : une prise d'air coupée net. */
  hiccup() {
    const c = this.ctx; if (!c) return;
    const t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; f.type = 'bandpass'; f.Q.value = 2.2; f.frequency.setValueAtTime(700, t); f.frequency.exponentialRampToValueAtTime(1500, t + 0.1);
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(330, t + 0.09); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.34, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.13);
    o.connect(f); f.connect(g); g.connect(this.buses.sfx); o.start(t); o.stop(t + 0.15);
  }
  gulp() { for (const d of [0, 0.34]) { this.tone(d, 210, 0.11, 0.12); this.burst(d, 0.1, 'bandpass', 420, 240, 4, 0.2); } }
}
