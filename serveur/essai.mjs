// Fait tourner le service en local, en mémoire : `node serveur/essai.mjs` contrôle les règles, `node serveur/essai.mjs 5191` le laisse ouvert.
import { createServer } from 'node:http';
import assert from 'node:assert/strict';
import app, { Perso, Salle } from './persos.js';

const all = new Map();
const rooms = new Map();
const env = { SALLE: { idFromName: n => n, get: n => { if (!rooms.has(n)) rooms.set(n, new Salle()); return { fetch: (u, o) => rooms.get(n).fetch(new Request(u, o)) }; } }, PERSOS: { idFromName: n => n, get: n => { if (!all.has(n)) { const m = new Map(); all.set(n, new Perso({ storage: { get: async k => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async k => m.delete(k) } })); } const o = all.get(n); return { fetch: (u, i) => o.fetch(new Request(u, i)) }; } } };
const ask = async (path, body) => { const r = await app.fetch(new Request('https://x' + path, { method: 'POST', headers: { origin: 'https://milardv.github.io' }, body: JSON.stringify(body) }), env); return [r.status, await r.json(), r.headers.get('access-control-allow-origin')]; };
const port = Number(process.argv[2]);
if (port) createServer(async (q, s) => {
  const parts = []; for await (const p of q) parts.push(p);
  const r = await app.fetch(new Request('http://localhost' + q.url, { method: q.method, headers: q.headers, body: parts.length ? Buffer.concat(parts) : undefined }), env);
  s.writeHead(r.status, Object.fromEntries(r.headers)); s.end(Buffer.from(await r.arrayBuffer()));
}).listen(port, '127.0.0.1');
else {
  const p = { id: 'aabbccddeeff', seen: 1, name: 'Zoé', stats: { best: 100, speed: 80 }, bestName: 'A', figures: { flip: 2 }, lifts: {}, runs: {}, done: {} };
  assert.equal((await ask('/ouvrir', { nom: 'zoe', code: 'neige' }))[0], 404);
  assert.deepEqual(await ask('/garder', { nom: 'zoe', code: 'neige', perso: p }), [200, {}, 'https://milardv.github.io']);
  assert.equal((await ask('/ouvrir', { nom: 'zoe', code: 'pluie' }))[0], 401);
  assert.equal((await ask('/ouvrir', { nom: 'zoe', code: 'neige' }))[1].perso.name, 'Zoé');
  // un appareil en retard n'efface rien
  await ask('/garder', { nom: 'zoe', code: 'neige', perso: { ...p, seen: 0, stats: { best: 50, speed: 95 }, bestName: 'B', figures: { spin: 1 } } });
  const { perso } = (await ask('/ouvrir', { nom: 'zoe', code: 'neige' }))[1];
  assert.deepEqual([perso.stats, perso.bestName, perso.figures, perso.seen], [{ best: 100, speed: 95 }, 'A', { flip: 2, spin: 1 }, 1]);
  assert.equal((await ask('/garder', { nom: 'zoe', code: 'neige', perso: { ...p, id: '000000000000' } }))[0], 409);
  assert.equal((await ask('/garder', { nom: 'zoe', code: 'neige', nouveau: 'soleil', perso: p }))[0], 200);
  assert.equal((await ask('/ouvrir', { nom: 'zoe', code: 'neige' }))[0], 401);
  assert.equal((await ask('/ouvrir', { nom: 'zoe', code: 'soleil' }))[0], 200);
  assert.equal((await ask('/garder', { nom: 'zoe', code: 'soleil', perso: { x: 'a'.repeat(30000) } }))[0], 413);
  for (let i = 0; i < 10; i++) await ask('/ouvrir', { nom: 'zoe', code: 'xxxx' + i });
  assert.equal((await ask('/ouvrir', { nom: 'zoe', code: 'soleil' }))[0], 429);
  assert.ok(!JSON.stringify([...all]).includes('soleil'));
  // joueurs et parties
  const here = (moi, more) => ask('/presence', { moi, ...more }).then(r => r[1]), a = 'a'.repeat(10), b = 'b'.repeat(10), c = 'c'.repeat(10);
  assert.deepEqual(await here(a), { joueurs: 1, parties: [] });
  assert.deepEqual(await here(b, { partie: { code: 'neige222', nom: '<b>Léa</b>', n: 1 } }), { joueurs: 2, parties: [{ code: 'neige222', nom: 'b Léa /b', n: 1, avec: [] }] });
  assert.equal((await here(c, { partie: { code: 'poudre33', nom: 'Tom', n: 3, avec: ['Zoé', '<i>', 'Trop'] } })).parties[0].nom, 'Tom');
  // une partie déjà annoncée n'est pas prise par un autre
  assert.deepEqual((await here(a, { partie: { code: 'poudre33', nom: 'Faux', n: 9 } })).parties.map(p => p.nom), ['Tom', 'b Léa /b']);
  assert.deepEqual((await here(a)).parties[0].avec, ['Zoé', 'i']);
  for (const partie of [{ code: 'x', nom: 'A', n: 1 }, { code: 'neige222', nom: 'A', n: 99 }]) assert.equal((await here(a, { partie })).parties.length, 2);
  assert.deepEqual((await here(c, { fin: true })), { joueurs: 2, parties: [{ code: 'neige222', nom: 'b Léa /b', n: 1, avec: [] }] });
  const clock = Date.now, t = clock(); Date.now = () => t + 101e3; assert.deepEqual(await here(a), { joueurs: 1, parties: [] }); Date.now = clock;
  assert.equal((await ask('/presence', { moi: 'court' }))[0], 400);
  console.log('Service des persos : tout est bon');
}
