const EVERY = 15 * 60e3, SOON = 60e3, TRIED = 'om.maj';
const main = (html: string) => /assets\/index-[\w-]+\.js/.exec(html)?.[0] ?? '';

/**
 * Appli laissée ouverte ou rappelée de l'arrière-plan : repère une nouvelle mise en ligne.
 * Au menu le jeu se recharge tout seul ; en partie, un bouton le propose.
 */
export class Updates {
  private mine = main([...document.scripts].map(s => s.src).join(' ')); private next = ''; private at = 0;

  /** `idle` : rien à perdre en rechargeant ; `before` : ce qu'il faut enregistrer d'abord. */
  constructor(private buttons: HTMLButtonElement[], private idle: () => boolean, private before: () => void) {
    if (!this.mine) return;   // version de travail
    for (const b of buttons) b.onclick = () => this.go();
    const look = () => { if (!document.hidden) void this.check(); };
    document.addEventListener('visibilitychange', look); addEventListener('pageshow', look); addEventListener('online', look);
    setInterval(look, EVERY); look();
  }

  private async check() {
    if (this.next || performance.now() - this.at < SOON && this.at) return;
    this.at = performance.now();
    try {
      const r = await fetch('./', { cache: 'no-cache' }), there = r.ok ? main(await r.text()) : '';
      if (!there || there === this.mine) return;
      this.next = there; for (const b of this.buttons) b.hidden = false;
      this.settle();
    } catch { this.at = 0; /* sans réseau : on reste sur la version en place */ }
  }

  /** À appeler en arrivant au menu. Une même version n'est tentée seule qu'une fois : juste après une mise en ligne, l'ancienne page peut encore revenir. */
  settle() { if (this.next && this.idle() && sessionStorage.getItem(TRIED) !== this.next) this.go(); }
  private go() { sessionStorage.setItem(TRIED, this.next); this.before(); location.reload(); }
}
