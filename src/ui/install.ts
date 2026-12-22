interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }>; }

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

/** Met tout le jeu de côté, en réessayant ce qui manque : réseau instable, ou liste périmée juste après une mise en ligne. */
async function keep(r: ServiceWorkerRegistration) {
  for (let i = 0, pause = 5000; i < 10; i++, pause = Math.min(pause * 2, 300000)) {
    await r.update().catch(() => { /* réseau coupé : on garde la version en place */ });
    const worker = r.installing ?? r.waiting ?? r.active, { port1, port2 } = new MessageChannel();
    const missing = await Promise.race([
      new Promise<number>(done => { port1.onmessage = e => done(e.data); worker?.postMessage('garder', [port2]); }),
      sleep(360000),
    ]);
    port1.close();
    if (missing === 0 || missing === -1) return;
    await sleep(pause);
    if (!navigator.onLine) await new Promise(done => addEventListener('online', done, { once: true }));
  }
}

/** Installation sur l'écran d'accueil et jeu hors connexion. */
export function installable(button: HTMLButtonElement, how: HTMLElement) {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    // le reste du jeu est mis de côté pour skier sans réseau
    .then(r => { if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return keep(r); })
    .catch(e => console.warn('Hors connexion indisponible', e));
  if (matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone) return;
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (apple) {
    button.hidden = false;
    button.onclick = () => { how.hidden = !how.hidden; };
    return;
  }
  const offer = () => {
    const e = waiting.event; if (!e) return;
    button.hidden = false;
    button.onclick = async () => { await e.prompt(); await e.userChoice; button.hidden = true; waiting.event = null; };
  };
  waiting.ready = offer; offer();
  addEventListener('appinstalled', () => { button.hidden = true; });
}

// le navigateur peut proposer l'installation avant la fin du chargement
const waiting: { event: InstallEvent | null; ready: () => void } = { event: null, ready: () => { } };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); waiting.event = e as InstallEvent; waiting.ready(); });
