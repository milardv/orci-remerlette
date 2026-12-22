interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: string }>; }

/** Installation sur l'écran d'accueil et jeu hors connexion. */
export function installable(button: HTMLButtonElement, how: HTMLElement) {
  if (import.meta.env.PROD && 'serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js')
    .then(() => navigator.serviceWorker.ready)
    // le reste du jeu est mis de côté pour skier sans réseau
    .then(r => { if (!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData) r.active?.postMessage('garder'); })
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
