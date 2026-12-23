import * as THREE from 'three';

const N = 256, fract = (x: number) => x - Math.floor(x);
function hash12(x: number, y: number) {
  const a = fract(x * 0.1031), b = fract(y * 0.1031), d = a * (b + 33.33) + b * (a + 33.33) + a * (a + 33.33);
  return fract((a + d + b + d) * (a + d));
}

/** Bruit tiré d'avance : chaque point porte les quatre coins de sa case, lus en une fois. */
function table() {
  const one = (x: number, y: number) => 255 * hash12(x % N, y % N), data = new Uint8Array(N * N * 4);
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) data.set([one(x, y), one(x + 1, y), one(x, y + 1), one(x + 1, y + 1)], o);
  const t = new THREE.DataTexture(data, N, N); t.needsUpdate = true;
  return t;
}
/** Texture à donner à tout matériau qui utilise NOISE_GLSL. */
export const uGrit = { value: table() };

export const NOISE_GLSL = /* glsl */`
uniform sampler2D uGrit;
float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f);
  vec4 c = texelFetch(uGrit, ivec2(i) & ${N - 1}, 0);
  c.xy = mix(c.xz, c.yw, u.x);
  return mix(c.x, c.y, u.y);
}
// valeur, puis pente selon x
vec2 noiseX(vec2 p) {
  vec2 i = floor(p), f = p - i, u = f * f * (3.0 - 2.0 * f);
  vec4 c = texelFetch(uGrit, ivec2(i) & ${N - 1}, 0);
  c.xz = mix(c.xy, c.zw, u.y).xy;
  return vec2(mix(c.x, c.z, u.x), (c.z - c.x) * 6.0 * f.x * (1.0 - f.x));
}
float fbm(vec2 p) { return 0.55 * noise(p) + 0.3 * noise(p * 2.03 + 17.1) + 0.15 * noise(p * 4.07 + 3.3); }
`;
