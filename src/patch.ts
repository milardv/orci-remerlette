import * as THREE from 'three';
import { fullCount } from './world/lighten';

// toNonIndexed() sur une géométrie déjà non indexée : la renvoyer telle quelle, sans avertissement
const orig = THREE.BufferGeometry.prototype.toNonIndexed;
THREE.BufferGeometry.prototype.toNonIndexed = function (this: THREE.BufferGeometry) {
  const own = fullCount(this), { index } = this;
  if (own === undefined) return index ? orig.call(this) : this;
  // sans les versions allégées rangées à la suite
  this.index = new THREE.BufferAttribute(index!.array.slice(0, own), 1);
  try { return orig.call(this); } finally { this.index = index; }
};

// données et sons demandés avec leur empreinte : gardés en cache, jamais périmés
const versioned = (url: string) => { const v = __VERSIONS__[url.replace(/^\.\//, '')]; return v ? `${url}?v=${v}` : url; };
THREE.DefaultLoadingManager.setURLModifier(versioned);

// gros fichiers du jeu : lus en entier, puis redemandés si la connexion est coupée en route
const request = window.fetch.bind(window);
window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : input, location.href);
  if (typeof input === 'string') input = versioned(input);
  if (url.origin !== location.origin || !/\/(data|audio)\//.test(url.pathname)) return request(input, init);
  for (let tries = 0; ; tries++) {
    try {
      const r = await request(input, init);
      if (r.status >= 500) throw new Error(`réponse ${r.status}`);
      return new Response(await r.arrayBuffer(), { status: r.status, statusText: r.statusText, headers: r.headers });
    } catch (e) {
      if (tries >= 4) throw new Error(`${url.pathname.split('/').pop()} (${(e as Error).message}). Vérifie ta connexion.`);
      await new Promise(next => setTimeout(next, 600 * 2 ** tries));
    }
  }
};
