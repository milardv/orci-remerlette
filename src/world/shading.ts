import * as THREE from 'three';

const chunk = THREE.ShaderChunk as Record<string, string>;
function patch(name: string, from: string | RegExp, to: string) {
  const old = chunk[name], next = old.replace(from, () => to); if (next === old) console.warn('Éclairage : passage introuvable dans', name); chunk[name] = next;
}

/** Portée de la lumière du soleil (m), du plan proche au plan lointain de sa carte d'ombre. */
export const SUN_DEPTH = 899;

/**
 * Réglages communs à toutes les matières, à poser avant la première.
 * `level` : 0 légère, 1 équilibrée, 2 élevée.
 */
export function prepareShading(level: number) {
  // le ciel ne sert qu'aux reflets : la lumière diffuse vient déjà du dôme
  patch('lights_fragment_maps', 'irradiance += getIBLIrradiance( geometryNormal );', '');
  // matières mates : le dôme les éclaire déjà, un reflet bleu les délaverait
  patch('lights_fragment_maps', 'radiance += iblRadiance;', 'radiance += iblRadiance * (1.0 - 0.85 * smoothstep(0.3, 0.85, material.roughness));');
  if (!level) return;
  // ombres douces : nettes au contact, de plus en plus floues quand ce qui les porte est haut
  const taps = level > 1 ? 9 : 6, wide = level > 1 ? 13 : 6.5, far = (3.2 / SUN_DEPTH).toFixed(6);
  patch('shadowmap_pars_fragment', /shadow = \(\s*texture\( shadowMap, vec3\( shadowCoord\.xy \+ vogelDiskSample\( 0[\s\S]*?\) \* 0\.2;/, `
    #ifdef USE_REVERSED_DEPTH_BUFFER
      float above = shadowCoord.z + ${far};
    #else
      float above = shadowCoord.z - ${far};
    #endif
    float tall = 0.0;
    for (int i = 0; i < 4; i++) tall += 0.25 - 0.25 * texture(shadowMap, vec3(shadowCoord.xy + vogelDiskSample(i, 4, phi) * texelSize * ${(wide * 1.4).toFixed(1)}, above));
    radius = texelSize * mix(shadowRadius * 0.7, ${wide.toFixed(1)}, tall);
    shadow = 0.0;
    for (int i = 0; i < ${taps}; i++) shadow += texture(shadowMap, vec3(shadowCoord.xy + vogelDiskSample(i, ${taps}, phi) * radius, shadowCoord.z));
    shadow /= ${taps.toFixed(1)};`);
}

/** Lumière qui traverse : la neige, la peau et les toiles fines laissent passer un peu de soleil, teinté par la matière. */
export const THROUGH_GLSL = /* glsl */`
vec3 seep(vec3 n, vec3 sun, vec3 eye, float wrap, vec3 tint, float thin) {
  float nl = dot(n, sun), over = max(0.0, (nl + wrap) / (1.0 + wrap)) - max(nl, 0.0), back = max(dot(-eye, sun), 0.0);
  return tint * (over + thin * back * back * back);
}
`;

/** Relief tiré d'une hauteur calculée au point : sans texture de normales à charger. */
export const EMBOSS_GLSL = /* glsl */`
vec3 emboss(vec3 n, vec3 p, float h) {
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, n), r2 = cross(n, sx); float det = dot(sx, r1);
  return normalize(abs(det) * n - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
}
`;
