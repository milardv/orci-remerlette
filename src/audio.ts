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
}
