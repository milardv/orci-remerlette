// Hors connexion : page demandée au réseau d'abord, fichiers versionnés gardés tels quels.
const FILES = new Set(__FILES__);
const CACHE = 'orcieres-ski';
const root = new URL('./', self.location).href;

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.add(new Request(root, { cache: 'reload' })))));
self.addEventListener('activate', e => e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  for (const r of await cache.keys()) if (r.url !== root && !FILES.has(r.url.slice(root.length))) await cache.delete(r);
  await self.clients.claim();
})()));

// une fois le jeu lancé, complète le cache fichier par fichier ; répond le nombre de fichiers manquants (-1 : stockage plein)
let filling = null;
const fill = async () => {
  const cache = await caches.open(CACHE);
  let missing = 0;
  for (const f of FILES) {
    if (f.endsWith('.woff') || await cache.match(root + f)) continue;
    try { await cache.add(new Request(root + f, { signal: AbortSignal.timeout(120000) })); } catch (err) {
      if (err.name === 'QuotaExceededError') return -1;
      missing++;
    }
  }
  return missing;
};
self.addEventListener('message', e => {
  if (e.data !== 'garder') return;
  filling ??= fill().finally(() => { filling = null; });
  e.waitUntil(filling.then(n => e.ports[0]?.postMessage(n)));
});

self.addEventListener('fetch', e => {
  const { request } = e, url = new URL(request.url);
  if (request.method !== 'GET' || !request.url.startsWith(root)) return;
  if (request.mode === 'navigate') {
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        // sans passer par la copie du navigateur, gardée dix minutes
        const r = await fetch(request, { cache: 'no-cache' });
        if (r.ok) e.waitUntil(cache.put(root, r.clone()));
        return r;
      } catch { return await cache.match(root) ?? Response.error(); }
    })());
    return;
  }
  // le nom ou ?v= change avec le contenu : une copie en cache est toujours la bonne
  if (!url.pathname.includes('/assets/') && !url.searchParams.has('v')) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE), found = await cache.match(url.href);
    if (found) return found;
    const r = await fetch(request);
    if (r.status === 200) e.waitUntil(cache.put(url.href, r.clone()).catch(() => { /* stockage plein */ }));
    return r;
  })());
});
