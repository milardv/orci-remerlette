/**
 * Garde les persos en ligne : un nom, un code secret, une sauvegarde.
 * Chaque nom a son propre objet durable ; seul un hachage salé du code est conservé.
 * Tient aussi la liste des joueurs connectés et des parties ouvertes, en mémoire seulement.
 */
const SITE = /^(https:\/\/milardv\.github\.io|http:\/\/localhost:\d+)$/;
const MOST = 24000, TRIES = 10, HOUR = 3600e3;

const reply = (status, body, site) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json', vary: 'origin', ...(site && { 'access-control-allow-origin': site, 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST' }) },
});

export default {
  async fetch(request, env) {
    const origin = request.headers.get('origin'), site = SITE.test(origin ?? '') ? origin : '', { pathname } = new URL(request.url);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: reply(200, {}, site).headers });
    if (request.method !== 'POST' || !['/ouvrir', '/garder', '/presence'].includes(pathname)) return reply(404, {}, site);
    const ip = request.headers.get('cf-connecting-ip') ?? '', present = pathname === '/presence', limit = present ? env.LIMITE_SALLE : env.LIMITE;
    if (limit && !(await limit.limit({ key: ip })).success) return reply(429, {}, site);
    const text = await request.text(); if (text.length > MOST) return reply(413, {}, site);
    let m; try { m = JSON.parse(text); } catch { return reply(400, {}, site); }
    if (present) {
      // une salle par site : les essais en local n'y apparaissent pas
      const r = await env.SALLE.get(env.SALLE.idFromName(site || 'ailleurs')).fetch('https://salle/', { method: 'POST', body: JSON.stringify({ ...m, ip }) });
      return reply(r.status, await r.json(), site);
    }
    const nom = String(m?.nom ?? ''), code = String(m?.code ?? '');
    if (!nom || nom.length > 32 || code.length < 4 || code.length > 24) return reply(400, {}, site);
    const r = await env.PERSOS.get(env.PERSOS.idFromName(nom)).fetch('https://perso' + pathname, { method: 'POST', body: JSON.stringify({ code, nouveau: String(m.nouveau ?? code), perso: m.perso }) });
    return reply(r.status, await r.json(), site);
  },
};

const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
async function hash(code, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(code), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: 20000 }, key, 256));
}
const same = (a, b) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; };

/** Les compteurs ne font que monter : deux appareils ne s'effacent pas l'un l'autre. */
const most = (a, b) => { const out = { ...a }; for (const k in b) if (typeof b[k] === 'number') out[k] = Math.max(typeof out[k] === 'number' ? out[k] : 0, b[k]); return out; };
export function merge(old, now) {
  const last = now.seen >= old.seen ? now : old, out = { ...last };
  for (const k of ['stats', 'figures', 'lifts', 'runs', 'done']) out[k] = most(old[k], now[k]);
  if ((old.stats?.best ?? 0) > (now.stats?.best ?? 0)) out.bestName = old.bestName; else out.bestName = now.bestName;
  return out;
}

export class Perso {
  constructor(state) { this.store = state.storage; }

  async fetch(request) {
    const { code, nouveau, perso } = await request.json(), saving = new URL(request.url).pathname === '/garder', now = Date.now();
    const kept = await this.store.get('compte');
    if (kept) {
      const misses = (await this.store.get('essais') ?? []).filter(t => now - t < HOUR);
      if (misses.length >= TRIES) return Response.json({}, { status: 429 });
      const right = same(await hash(code, kept.salt), kept.hash) || (saving && nouveau !== code && same(await hash(nouveau, kept.salt), kept.hash));
      if (!right) { await this.store.put('essais', [...misses, now]); return Response.json({}, { status: 401 }); }
      if (misses.length) await this.store.delete('essais');
    }
    if (!saving) return kept ? Response.json({ perso: kept.perso }) : Response.json({}, { status: 404 });
    if (!perso || typeof perso !== 'object' || !/^[0-9a-f]{12}$/.test(perso.id) || nouveau.length < 4 || nouveau.length > 24) return Response.json({}, { status: 400 });
    if (kept && kept.perso.id !== perso.id) return Response.json({}, { status: 409 });
    const salt = kept?.salt ?? hex(crypto.getRandomValues(new Uint8Array(16)));
    await this.store.put('compte', { salt, hash: await hash(nouveau, salt), perso: kept ? merge(kept.perso, perso) : perso });
    return Response.json({});
  }
}

const SILENCE = 100e3, CROWD = 3000, SHOWN = 40, EACH = 40;   // sans nouvelles (ms), joueurs suivis, parties montrées, parties par adresse
const line = (v, most) => String(v ?? '').replace(/[\p{C}<>\s]+/gu, ' ').trim().slice(0, most);

/** Joueurs connectés et parties ouvertes : chacun se signale, puis disparaît s'il se tait. */
export class Salle {
  people = new Map();

  async fetch(request) {
    const { moi, fin, partie, ip } = await request.json(), now = Date.now(), { people } = this;
    if (!/^[a-z0-9]{10}$/.test(moi ?? '')) return Response.json({}, { status: 400 });
    for (const [k, p] of people) if (now - p.at > SILENCE) people.delete(k);
    const before = people.get(moi); people.delete(moi);
    if (!fin) {
      const n = Number(partie?.n), good = partie && /^[a-z0-9]{6,12}$/.test(partie.code ?? '') && Number.isInteger(n) && n > 0 && n <= 10
        && [...people.values()].filter(p => p.room && ip && p.ip === ip).length < EACH;
      const room = good ? { code: partie.code, nom: line(partie.nom, 16) || 'Skieur', n, avec: (Array.isArray(partie.avec) ? partie.avec : []).slice(0, n - 1).map(v => line(v, 16) || 'Skieur'), since: before?.room?.code === partie.code ? before.room.since : now } : null;
      if (people.size < CROWD) people.set(moi, { at: now, ip, room });
    }
    const rooms = new Map(); for (const { room } of people.values()) if (room && !(rooms.get(room.code)?.since <= room.since)) rooms.set(room.code, room);
    return Response.json({ joueurs: people.size, parties: [...rooms.values()].sort((a, b) => b.n - a.n || b.since - a.since).slice(0, SHOWN).map(({ code, nom, n, avec }) => ({ code, nom, n, avec })) });
  }
}
