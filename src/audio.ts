import { settings } from './settings';

/** Sons ElevenLabs : boucles modulées par la vitesse et sons ponctuels, répartis en bus (effets, ambiance, musique). */
const FILES = ['wind', 'carve', 'powder', 'skid', 'glide', 'chairlift', 'pylon', 'draglift', 'crash', 'land', 'resort', 'alpine', 'pole', 'click', 'whoosh', 'gate', 'menu'];
type Bus = 'sfx' | 'ambience' | 'music';
const BUS_OF: Record<string, Bus> = { resort: 'ambience', alpine: 'ambience', menu: 'music' };

export class Audio {
  ctx: AudioContext | null = null;
  private buf = new Map<string, AudioBuffer>();
  private loops = new Map<string, { src: AudioBufferSourceNode; gain: GainNode }>();
  private master!: GainNode;
  private game!: GainNode;        // effets et ambiance : coupés pendant la pause
  private buses = {} as Record<Bus, GainNode>;
  private initing: Promise<void> | null = null;

  init() {
    if (!this.initing) this.initing = this.doInit();
    return this.initing;
  }

  private async doInit() {
    this.ctx = new AudioContext();
    this.master = this.ctx.createGain();
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp); comp.connect(this.ctx.destination);
    this.game = this.ctx.createGain(); this.game.connect(this.master);
    for (const b of ['sfx', 'ambience', 'music'] as Bus[]) { this.buses[b] = this.ctx.createGain(); this.buses[b].connect(b === 'music' ? this.master : this.game); }
    this.applyVolumes();
    await Promise.all(FILES.map(async f => {
      try {
        const r = await fetch(`audio/${f}.mp3`);
        this.buf.set(f, await this.ctx!.decodeAudioData(await r.arrayBuffer()));
      } catch { /* son absent */ }
    }));
    for (const f of ['wind', 'carve', 'powder', 'glide', 'chairlift', 'draglift', 'resort', 'alpine', 'menu']) this.loop(f);
  }

  applyVolumes() {
    if (!this.ctx) return;
    this.master.gain.value = settings.master;
    this.buses.sfx.gain.value = settings.sfx;
    this.buses.ambience.gain.value = settings.ambience;
    this.buses.music.gain.value = settings.music;
  }

  setPaused(p: boolean) {
    if (!this.ctx) return;
    this.game.gain.setTargetAtTime(p ? 0 : 1, this.ctx.currentTime, 0.06);
  }

  private bus(name: string) { return this.buses[BUS_OF[name] ?? 'sfx']; }

  private loop(name: string) {
    const b = this.buf.get(name); if (!b || !this.ctx) return;
    const src = this.ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const gain = this.ctx.createGain(); gain.gain.value = 0;
    src.connect(gain); gain.connect(this.bus(name)); src.start(0, Math.random() * b.duration);
    this.loops.set(name, { src, gain });
  }

  set(name: string, vol: number, rate = 1, smooth = 0.12) {
    const l = this.loops.get(name); if (!l || !this.ctx) return;
    const t = this.ctx.currentTime;
    l.gain.gain.setTargetAtTime(Math.max(0, vol), t, smooth);
    l.src.playbackRate.setTargetAtTime(rate, t, smooth);
  }

  play(name: string, vol = 1, rate = 1) {
    const b = this.buf.get(name); if (!b || !this.ctx) return;
    const src = this.ctx.createBufferSource(); src.buffer = b; src.playbackRate.value = rate;
    const g = this.ctx.createGain(); g.gain.value = vol;
    src.connect(g); g.connect(this.bus(name)); src.start();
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
  step(on: 'neige' | 'bois') {
    if (on === 'neige') { this.burst(0, 0.1, 'bandpass', 2100, 900, 0.9, 0.16); this.burst(0.05, 0.13, 'bandpass', 3400, 1700, 1.6, 0.1); }
    else { this.burst(0, 0.07, 'lowpass', 420, 120, 1, 0.5); this.tone(0, 92 + Math.random() * 22, 0.09, 0.14, 'triangle'); }
  }
  clack() { for (const d of [0, 0.24]) { this.burst(d, 0.05, 'bandpass', 1900, 700, 2, 0.5); this.tone(d, 190, 0.07, 0.2, 'square'); } }
  clink() { for (const [f, v] of [[2630, 0.09], [4110, 0.05], [5890, 0.025]]) this.tone(0, f, 0.55, v); this.burst(0, 0.03, 'highpass', 3000, 2500, 1, 0.1); }
  pour(length: number) { this.burst(0, length, 'bandpass', 620, 1750, 3.2, 0.3); this.burst(0, length, 'highpass', 5200, 6800, 0.7, 0.04); }
  gulp() { for (const d of [0, 0.34]) { this.tone(d, 210, 0.11, 0.12); this.burst(d, 0.1, 'bandpass', 420, 240, 4, 0.2); } }
}
