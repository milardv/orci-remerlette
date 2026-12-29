// Fait tourner le service en local, en mémoire : `node serveur/essai.mjs` contrôle les règles, `node serveur/essai.mjs 5191` le laisse ouvert.
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import app, { Perso, Salle, Tableau } from './persos.js';
import { PISTES } from './pistes.js';

const all = new Map();
const rooms = new Map();
const boards = new Map(), sql = () => { const db = new DatabaseSync(':memory:'); return { exec: (q, ...v) => { const s = db.prepare(q), rows = /^(SELECT|WITH)/.test(q) ? s.all(...v) : (s.run(...v), []); return { toArray: () => rows }; } }; };
const env = { TABLEAU: { idFromName: n => n, get: n => { if (!boards.has(n)) boards.set(n, new Tableau({ storage: { sql: sql() } })); return { fetch: (u, o) => boards.get(n).fetch(new Request(u, o)) }; } }, SALLE: { idFromName: n => n, get: n => { if (!rooms.has(n)) rooms.set(n, new Salle()); return { fetch: (u, o) => rooms.get(n).fetch(new Request(u, o)) }; } }, PERSOS: { idFromName: n => n, get: n => { if (!all.has(n)) { const m = new Map(); all.set(n, new Perso({ storage: { get: async k => structuredClone(m.get(k)), put: async (k, v) => { m.set(k, structuredClone(v)); }, delete: async k => m.delete(k) } })); } const o = all.get(n); return { fetch: (u, i) => o.fetch(new Request(u, i)) }; } } };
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
  // classements
  const pace = readFileSync(new URL('../src/player/story.ts', import.meta.url), 'utf8').match(/const PACE[^{]*\{([^}]*)\}/)[1], names = [...pace.matchAll(/(?:'([^']+)'|([\p{L}]+)): \[[\d.]+, ([\d.]+)\]/gu)].map(m => [m[1] ?? m[2], Math.round(m[3] * 6) / 10]);
  assert.deepEqual(PISTES, Object.fromEntries(names));
  const id = i => i.toString(16).padStart(12, '0'), rank = (i, more) => ask('/classement', { moi: id(i), nom: 'J' + i, tenue: 'a1', ...more }), day = Date.UTC(2026, 11, 1), run = 'piste:Lutins';
  assert.deepEqual((await rank(1, { voir: run }))[1], { total: 0, lignes: [] });
  for (let i = 1; i <= 120; i++) await rank(i, { records: [{ t: run, v: 20 + i / 10, le: day + i }, { t: 'saut:haut', v: i / 10, le: day }] });
  let r = (await rank(2, { voir: run }))[1];
  assert.deepEqual([r.total, r.lignes.length, r.moi, r.autour], [120, 50, 2, []]);
  assert.deepEqual(r.lignes.slice(0, 2), [{ rang: 1, nom: 'J1', v: 20.1, le: day + 1, tenue: 'a1' }, { rang: 2, nom: 'J2', v: 20.2, le: day + 2, moi: true, tenue: 'a1' }]);
  assert.equal(r.lignes[3].tenue, undefined);
  // la suite de la liste, et les voisins quand on est loin
  r = (await rank(100, { voir: run, de: 100 }))[1]; assert.deepEqual([r.lignes.map(l => l.rang).join(), r.autour.map(l => l.nom).join()], [Array.from({ length: 20 }, (_, i) => 101 + i).join(), 'J98,J99,J100,J101,J102']);
  // un meilleur temps remplace l'ancien et dit d'où l'on vient, un moins bon ne change rien
  r = (await rank(100, { voir: run, records: [{ t: run, v: 20.15, le: day }] }))[1]; assert.deepEqual([r.avant, r.moi], [100, 2]);
  r = (await rank(100, { voir: run, records: [{ t: run, v: 30, le: day }] }))[1]; assert.deepEqual([r.avant, r.moi, r.lignes[1].v], [2, 2, 20.15]);
  // égalité : même rang, le suivant est décalé
  r = (await rank(101, { voir: run, records: [{ t: run, v: 20.1, le: day + 500 }] }))[1]; assert.deepEqual(r.lignes.slice(0, 3).map(l => [l.rang, l.nom]), [[1, 'J1'], [1, 'J101'], [3, 'J100']]);
  // le plus grand saut gagne
  assert.deepEqual((await rank(1, { voir: 'saut:haut' }))[1].lignes[0], { rang: 1, nom: 'J120', v: 12, le: day, tenue: 'a1' });
  // total : barème de la Coupe du monde, toutes épreuves réunies
  r = (await rank(1, { voir: 'total' }))[1]; assert.equal(r.total, 120);
  assert.deepEqual(r.lignes.slice(0, 3).map(l => [l.rang, l.nom, l.v, l.titres, l.epreuves]), [[1, 'J101', 111, 1, 2], [2, 'J1', 100, 1, 2], [2, 'J120', 100, 1, 2]]);
  // résultats impossibles, tableaux inconnus, dates fausses
  const cheat = [{ t: run, v: 1 }, { t: run, v: 'x' }, { t: 'piste:toString', v: 90 }, { t: 'saut:haut', v: 999 }, { t: 'saut:long', v: -5 }, { t: 'autre', v: 5 }, null];
  await rank(500, { records: cheat }); assert.equal((await rank(500, { voir: 'total' }))[1].moi, undefined);
  for (const voir of ['piste:Nulle part', 'x', 4, 'saut:constructor']) assert.equal((await rank(1, { voir }))[0], 400);
  assert.equal((await ask('/classement', { moi: 'zz', voir: run }))[0], 400);
  r = (await rank(501, { nom: '<b>Moi</b>', records: [{ t: 'saut:long', v: 40, le: day * 9 }], voir: 'saut:long' }))[1]; assert.deepEqual(r.lignes, [{ rang: 1, nom: 'b Moi /b', v: 40, le: 0, moi: true, tenue: 'a1' }]);
  // on peut se retirer, et aucun identifiant ne sort
  assert.equal((await rank(501, { retirer: true, voir: 'saut:long' }))[1].total, 0);
  assert.ok(!JSON.stringify((await rank(1, { voir: run }))[1]).includes(id(1)));
  console.log('Service des persos : tout est bon');
}
