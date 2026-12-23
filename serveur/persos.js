/**
 * Garde les persos en ligne : un nom, un code secret, une sauvegarde.
 * Chaque nom a son propre objet durable ; seul un hachage salé du code est conservé.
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
    if (request.method !== 'POST' || !['/ouvrir', '/garder'].includes(pathname)) return reply(404, {}, site);
    if (env.LIMITE && !(await env.LIMITE.limit({ key: request.headers.get('cf-connecting-ip') ?? '' })).success) return reply(429, {}, site);
    const text = await request.text(); if (text.length > MOST) return reply(413, {}, site);
    let m; try { m = JSON.parse(text); } catch { return reply(400, {}, site); }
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
