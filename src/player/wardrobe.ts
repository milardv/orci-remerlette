import * as THREE from 'three';
import { THROUGH_GLSL } from '../world/shading';
import { reflective } from '../world/gleam';
import { inherit } from '../world/lighten';
import { NOISE_GLSL, uGrit } from '../world/noise';
import { backing, buildOf, mould } from './build';
import { HAIRS, PALETTE, SKINS, TITINE, type Look } from './look';

/** Échelle des positions quantifiées du modèle, voir tools/skier.py. */
const UNIT = 1 / 8192;
const TOPS = ['TopVeste', 'TopDoudoune', 'TopAjuste', 'TopDebardeur'], BOTTOMS = ['BasLarge', 'BasFuseau', 'BasShort'];
const HAIRDOS = ['HairCourt', 'HairLong', 'HairQueue', 'HairNuque', 'HairTresses', ''], BEARDS = ['', 'BeardMoustache', 'BeardBarbe'];
const FACES = ['Head', 'HeadFemme', 'HeadEnfant'];
const HATS = ['HatCasque', 'HatBonnet', 'HatBob', 'HatBandeau', 'HatCasquette', '', 'HatBonnet'], EYES = ['EyesMasque', 'EyesSoleil', 'EyesRondes', ''];
const BOOTS = ['BootsModerne', 'BootsRetro', 'BootsCuir'], SKIS = ['SkisPiste', 'SkisFreeride', 'SkisDroits', 'SkisCourse'];

/** Pièces du modèle à porter, par emplacement. */
export function pieces(l: Look) {
  const bare = l.top === 3;
  return {
    suit: l.body === TITINE ? ['Titine', 'HeadTitine', 'Gloves', 'Socks', l.hair === 1 ? 'HairWaves' : HAIRDOS[l.hair], HATS[l.hat], EYES[l.eyes]].filter(Boolean) : [FACES[l.body] ?? 'Head', TOPS[l.top], BOTTOMS[l.bottom], ...(bare ? ['Arms', 'Hands'] : ['Gloves']), ...(l.bottom === 2 ? ['Legs', 'Socks'] : []),
      HAIRDOS[l.hair], l.body === 2 ? '' : BEARDS[l.beard], HATS[l.hat], EYES[l.eyes], l.back === 1 ? 'ExtraBanane' : '', ['', 'ExtraEcharpe', 'ExtraDossard'][l.neck]].filter(Boolean),
    pack: l.back === 0 ? ['Pack'] : [], boots: [BOOTS[l.boots]], skis: [SKIS[l.ski]], poles: ['Poles'],
  };
}

const COMMON = /* glsl */`
varying vec3 vRest, vRestN; varying vec4 vPaint;
uniform vec3 uA, uB, uC; uniform int uMotif; uniform float uShade, uCut; uniform int uCollar;
${NOISE_GLSL}
float line(float d, float w) { float f = fwidth(d) + 1e-5; return 1.0 - smoothstep(w - f, w + f, abs(d)); }
float over(float d) { float f = fwidth(d) + 1e-5; return smoothstep(-f, f, d); }
float grain(vec3 p) { return noise(p.xy * 90.0 + p.z * 70.0); }
// maille en V
float knit(vec2 g) { vec2 f = fract(g); return smoothstep(0.08, 0.3, abs(f.y - 0.5 - (0.5 - abs(f.x - 0.5)) * 0.7 + 0.18)); }
float h21(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
/** Motifs des récompenses. g : tissu à plat (m), rise : 0 en bas .. 1 en haut, bone : tracé des os. */
vec3 rare(int k, vec2 g, float rise, float bone, float glance, inout float rough, inout float glow) {
  if (k == 0) {
    vec2 q = g / 0.05 + 0.35 * vec2(noise(g * 40.0), noise(g * 40.0 + 9.0)), f = floor(q); float d = 9.0, id = 0.0;
    for (int i = -1; i < 2; i++) for (int j = -1; j < 2; j++) { vec2 n = f + vec2(i, j), o = n + 0.25 + 0.5 * vec2(h21(n), h21(n + 7.0)) - q; float l = length(o); if (l < d) { d = l; id = h21(n); } }
    float gap = noise(g * 95.0 + id * 9.0), ring = over(d - 0.2) * over(0.4 - d) * over(gap - 0.36);
    rough = 0.9; return mix(mix(uA, uC, over(0.2 - d) * 0.75), uB, ring);
  }
  if (k == 1) {
    float f = rise - 0.3 * noise(vec2(g.x * 26.0, g.y * 7.0)) - 0.16 * noise(vec2(g.x * 60.0, g.y * 16.0)); vec3 c = mix(uB, uA, over(f - 0.42)); c = mix(c, vec3(1.0, 0.42, 0.04), over(0.29 - f)); c = mix(c, uC, over(0.13 - f));
    glow = 0.3 * over(0.42 - f); rough = 0.5; return c;
  }
  if (k == 2) {
    vec2 q = g / 0.0135; q.x += 0.5 * step(1.0, mod(q.y, 2.0)); vec2 f = floor(q); float h = h21(f), flash = smoothstep(0.82, 1.0, fract(h * 7.0 + glance)); float disc = over(0.47 - length(fract(q) - 0.5));
    float far_ = clamp(1.5 - fwidth(q.y) * 1.6, 0.0, 1.0); vec3 c = mix(uA, uB, h) * mix(0.8, 0.4 + 0.75 * disc * (0.5 + 0.8 * h21(f + 3.0)), far_); glow = flash * disc * 0.9; rough = 0.22; return mix(c, vec3(1.0), flash * 0.7);
  }
  if (k == 3) { rough = 0.75; glow = bone * 0.12; return mix(uA * 0.6, vec3(0.93, 0.92, 0.86), bone); }
  if (k == 4) {
    float a = fbm(g * 7.0 + 3.0), b = fbm(g.yx * 9.0 + 20.0); vec3 c = uA * 0.35; c = mix(c, uB, smoothstep(0.42, 0.72, a)); c = mix(c, uC, 0.65 * smoothstep(0.5, 0.78, b) * smoothstep(0.35, 0.6, a));
    vec2 q = g / 0.028, f = floor(q); float h = h21(f), s = step(0.62, h) * (1.0 - smoothstep(0.02, 0.1 + 0.12 * h21(f + 5.0), length(fract(q) - 0.25 - 0.5 * vec2(h21(f + 1.0), h21(f + 2.0)))));
    glow = s * 0.9 + 0.12 * smoothstep(0.5, 0.8, a); rough = 0.4; return mix(c, vec3(1.0), s);
  }
  rough = 0.24; return uA * (0.86 + 0.2 * noise(g * vec2(16.0, 160.0)));
}
vec3 camo(vec3 p) { float a = fbm(p.xy * 13.0 + p.z * 11.0), b = fbm(p.yx * 15.0 - p.z * 9.0 + 40.0); return a > 0.56 ? uC : b > 0.52 ? uB : uA; }
`;

/** Couleur de chaque matière selon la position au repos (vRest), la part de bras et les zones peintes sur le modèle. */
const PAINT: Record<string, string> = {
  Haut: /* glsl */`
    float y = vRest.y, ax = abs(vRest.x), arm = over(vPaint.g - 0.5), t = 1.47 - y, front = step(0.0, vRest.z);
    float around = arm > 0.5 ? atan(vRest.x - sign(vRest.x) * 0.19, vRest.z) * 0.07 : atan(vRest.x, vRest.z) * 0.19;
    vec3 c = uA; rough = 0.78;
    float neck = uCollar == 0 ? over(1.0 - min(length((vRest - vec3(0.0, 1.545, -0.105)) / vec3(0.145, 0.085, 0.088)), length((vRest - vec3(0.0, 1.585, 0.0)) / vec3(0.12, 0.055, 0.12)))) : uCollar == 1 ? over(y - 1.488) * step(ax, 0.13) : uCollar == 2 ? over(y - 1.532) * step(ax, 0.12) : 0.0;
    float zip = front * (1.0 - arm) * step(neck, 0.5);
    if (uMotif == 0) {
      float yoke = mix(over(ax - 0.088 - (1.5 - y) * 0.62) * over(y - 1.3), over(0.2 - t), arm);
      c = mix(c, uB, yoke * (1.0 - neck));
      c = mix(c, uC, arm * max(line(t - 0.209, 0.0085), line(t - 0.452, 0.006)));
      c = mix(c, uC, zip * line(ax - 0.017, 0.0022) * step(y, 1.5));
      c = mix(c, uB, (1.0 - arm) * over(ax - 0.165) * over(1.12 - y + (ax - 0.165)) * 0.0);
    } else if (uMotif == 1) {
      c = mix(c, uB, max(neck, max(arm * over(t - 0.545), (1.0 - arm) * over(0.875 - y))));
      c = mix(c, uC, front * (1.0 - arm) * line(length(vec2(vRest.x - 0.095, y - 1.36)) - 0.012, 0.004));
    } else if (uMotif == 2) {
      float v = arm > 0.5 ? 1.47 - t * 0.9 : y - ax * 0.75 + 0.1;
      c = mix(mix(mix(uA, vec3(0.95), over(v - 1.235)), uC, over(v - 1.27)), uB, over(v - 1.335));
      c = mix(c, uB, arm * over(t - 0.5)); c = mix(c, uA, neck);
    } else if (uMotif == 3) {
      vec2 g = vec2(around, y) / 0.0088, k = floor(g); float row = arm > 0.5 ? mod(floor((t + 0.02) / 0.0088), 52.0) : 58.0 - floor((y - 0.9) / 0.0088), i = mod(k.x, 12.0);
      float dot_ = mod(k.x + k.y * 2.0, 6.0) < 1.0 && mod(k.y, 3.0) < 1.0 ? 1.0 : 0.0;
      if (row > 3.0 && row < 25.0) {
        float j = row - 14.0, m = abs(i - 6.0);
        dot_ = abs(j) > 9.0 ? step(mod(k.x, 2.0), 0.5) : abs(j) > 7.5 ? 1.0 : (abs(m - abs(j)) < 0.6 || (m < 0.6 && abs(j) < 5.0) || (abs(j) < 0.6 && m < 5.0)) ? 1.0 : 0.0;
        c = mix(uA, uC, step(abs(j), 7.5) * 0.85);
      }
      float far_ = clamp(1.6 - fwidth(g.x) * 1.4, 0.0, 1.0);
      c = mix(c, uB, mix(0.28, dot_, far_)); c *= mix(1.0, 0.72 + 0.28 * knit(g), far_); rough = 0.95;
      c = mix(c, uA * (0.86 + 0.14 * step(0.5, fract(around / 0.012))), max(neck, max(over(0.935 - y) * (1.0 - arm), arm * over(t - 0.535))));
    } else if (uMotif == 4) { c = mix(uA, uB, over(sin(y * 6.2832 / 0.062))); c = mix(c, uB, neck); }
    else if (uMotif == 5) {
      float wave = arm > 0.5 ? 0.02 + 0.05 * sin(t * 9.0) - vRest.z : ax - 0.115 - 0.035 * sin(y * 11.0);
      c = mix(c, uB, over(wave)); c = mix(c, uC, line(wave, 0.006)); rough = 0.42;
    } else if (uMotif == 6) {
      c = mix(c, uB, (1.0 - arm) * line(y - 1.27, 0.021) + arm * line(t - 0.2, 0.018));
      c = mix(c, uC, max(neck, max(arm * over(0.09 - t), (1.0 - arm) * over(y - 1.445 + ax * 0.12))));
    } else if (uMotif == 7) { vec2 k = vec2(around, y) / 0.062; c = mix(uA, uB, over(sin(k.x * 3.1416) * sin(k.y * 3.1416)) * over(y - 1.13 + 0.3 * arm)); c = mix(c, uC, neck); }
    else if (uMotif == 8) c = camo(vRest);
    else if (uMotif == 16) {
      // une manche et le bas du buste dans la deuxième couleur
      c = mix(uA, uB, max(arm * step(0.0, vRest.x), (1.0 - arm) * over(1.04 - y + 0.12 * vRest.x)) * (1.0 - neck));
      c = mix(c, uC, (1.0 - arm) * line(y - 1.055 - 0.12 * vRest.x, 0.015));
    } else if (uMotif > 9) {
      float back = 1.0 - front, rib = line(fract((y - 0.35 * ax + 0.02) / 0.052) - 0.5, 0.17) * over(0.155 - ax) * over(ax - 0.022) * over(y - 1.13 - 0.45 * max(ax - 0.05, 0.0)) * over(1.43 - y - 0.4 * ax);
      float spine = line(ax, 0.013) * max(back, over(y - 1.2)) * over(1.45 - y) * max(step(0.25, fract(y / 0.026)), front * over(y - 1.2)), hipb = line(length(vec2(ax - 0.075, y - 0.985)) - 0.045, 0.014);
      float collar = line(y - 1.445 + ax * 0.12, 0.011) * over(ax - 0.02), joint = exp(-pow((t - 0.27) / 0.03, 2.0)) + exp(-pow((t - 0.03) / 0.035, 2.0)) + exp(-pow((t - 0.52) / 0.025, 2.0));
      float limb = over(0.011 + 0.014 * joint - abs(vRest.z - 0.012)) * over(0.55 - t);
      c = rare(uMotif - 10, vec2(around, y), arm > 0.5 ? 1.0 - t / 0.55 : (y - 0.86) / 0.6, mix(max(max(rib, spine), max(hipb, collar)), limb, arm), dot(normalize(vViewPosition), vec3(9.0, 13.0, 5.0)) * 0.35 + dot(vNormal, vec3(1.7, 2.3, 0.9)), rough, glow);
      c = mix(c, uB * 0.8, neck);
    } else {
      float outer = arm * step(0.0, (vRest.x - sign(vRest.x) * 0.19) * sign(vRest.x));
      c = mix(c, uC, (1.0 - arm) * over(y - 1.3 - vRest.x * 0.35)); c = mix(c, uB, (1.0 - arm) * line(y - 1.3 - vRest.x * 0.35, 0.008));
      c = mix(c, uB, outer * max(line(vRest.z - 0.013, 0.006), line(vRest.z + 0.013, 0.006))); c = mix(c, uB, arm * over(t - 0.54)); rough = 0.5;
    }
    if (uZip > 0.5) c = mix(c, vec3(0.03), zip * line(ax, 0.0036));
    c *= 0.95 + 0.1 * grain(vRest);
    // toile et faux plis
    if (uMotif != 3) relief = 0.0022 * noise(vec2(vRest.x * 23.0 + vRest.z * 27.0, y * 21.0) + 3.0 * noise(vRest.xy * 9.0)) + 0.00012 * noise(vec2(vRest.x + vRest.z, y) * 900.0);`,
  Bas: /* glsl */`
    if (vRest.y > uCut) discard;
    float y = vRest.y, ax = abs(vRest.x), out_ = ax - 0.12, side = step(0.0, out_);
    vec3 c = uA; rough = 0.82;
    if (uMotif == 0) {
      float knee = over(0.066 - abs(ax - 0.12) - 0.1 * abs(y - 0.5)) * step(0.02, vRest.z) * line(y - 0.5, 0.115);
      c = mix(c, uB, max(knee * 0.75, over(0.2 - y - 0.25 * vRest.z)));
      c = mix(c, vec3(0.75), step(0.0, vRest.z) * line(y - 0.79 + 0.4 * (ax - 0.12), 0.0022) * line(ax - 0.125, 0.045));
      c = mix(c, uA * 0.55, side * line(vRest.z, 0.0022));
    } else if (uMotif == 2) { c = mix(c, uB, side * line(vRest.z, 0.021)); c = mix(c, uB * 0.4, side * line(abs(vRest.z) - 0.021, 0.0016)); }
    else if (uMotif == 3) c = mix(uA, uB, over(sin(atan(vRest.x - sign(vRest.x) * 0.12, vRest.z) * 5.0) * sin(y * 40.0)));
    else if (uMotif == 4) c = camo(vRest);
    else if (uMotif == 5) {
      float worn = smoothstep(0.45, 0.75, fbm(vRest.xy * 9.0) + 0.35 * smoothstep(0.02, 0.09, vRest.z) * (0.5 + 0.5 * sin(y * 13.0)));
      c = mix(uA * 0.62, uA * 0.62 + 0.22, worn) * (0.86 + 0.2 * noise(vec2(vRest.x + vRest.z, y) * vec2(900.0, 500.0)));
      c = mix(c, vec3(0.75, 0.5, 0.2), side * line(abs(vRest.z) - 0.005, 0.0011) + line(y - 0.615, 0.0012)); rough = 0.95;
    }
    else if (uMotif > 5) {
      float x = ax - 0.12, joint = exp(-pow((y - 0.5) / 0.045, 2.0)) + exp(-pow((y - 0.86) / 0.05, 2.0)) + exp(-pow((y - 0.2) / 0.04, 2.0)), bone = over(0.015 + 0.02 * joint - abs(x)) * (1.0 - 0.8 * line(y - 0.5, 0.004));
      c = rare(uMotif - 6, vec2(atan(x, vRest.z) * 0.09, y), y / 1.0, bone, dot(normalize(vViewPosition), vec3(9.0, 13.0, 5.0)) * 0.35 + dot(vNormal, vec3(1.7, 2.3, 0.9)), rough, glow);
    }
    c = mix(c, c * 0.6, line(y - 1.035, 0.004));
    c *= 0.95 + 0.1 * grain(vRest);`,
  Visage: /* glsl */`
    if (vRest.y > uCut) discard;
    vec3 c = uA * (2.0 * vPaint.gba);
    c = mix(c, uA, 0.18 * smoothstep(0.017, 0.05, abs(vRest.x)));
    float lip = exp(-pow(length(vec2(vRest.x, (vRest.y - 1.648) * 2.8)) / 0.024, 2.0)) * step(0.055, vRest.z);
    float pore = noise(vRest.xy * 760.0 + vRest.z * 338.0);
    rough = 0.57 - 0.26 * lip + 0.07 * pore;
    relief = 0.00004 * pore;`,
  Ondulations: /* glsl */`
    if (vRest.y > uCut + 0.24 * min(vRest.z, 0.0)) discard;
    float angle = atan(vRest.x, vRest.z + 0.028);
    float locks = noise(vec2(38.0 * angle + 1.4 * sin(vRest.y * 45.0), vRest.y * 8.0));
    float fibre = noise(vec2(168.0 * angle + 6.0 * locks, vRest.y * 20.0));
    float shine = smoothstep(0.45, 0.96, locks) * (0.25 + 0.75 * fibre);
    vec3 c = uA * (0.24 + 0.67 * vPaint.b + 0.48 * shine);
    c += vec3(0.024, 0.012, 0.006) * shine;
    rough = 0.47 + 0.17 * fibre;
    relief = 0.00023 * fibre;`,
  Bikini: /* glsl */`
    float edge = (vPaint.b - 0.5) * 0.2, cloth = over(edge);
    vec3 fabric = vRest.y > 1.15 ? uB : uC;
    // Dentelle florale sur doublure opaque, empiècement lisse et galon festonné.
    float ax = abs(vRest.x), y = vRest.y;
    vec2 cup = vec2(ax - 0.097, vRest.z - 0.137);
    vec2 uv = vec2(0.17 * atan(ax, vRest.z + 0.025), y);
    if (y > 1.20 && vRest.z > 0.085)
      uv = vec2(0.102 * atan(cup.x, cup.y), 0.116 * atan(y - 1.307, length(cup)));
    vec2 grid = uv / 0.038;
    float detail = 1.0 - smoothstep(0.12, 0.6, length(fwidth(grid)));
    grid.x += mod(floor(grid.y), 2.0) * 0.5;
    vec2 petal = fract(grid) - 0.5;
    float r = length(petal), a = atan(petal.y, petal.x);
    float flowers = line(r - 0.26 - 0.116 * cos(5.0 * a), 0.035) + line(r - 0.08, 0.027);
    float net = abs(sin(790.0 * (uv.x + uv.y)) * sin(790.0 * (uv.x - uv.y)));
    float panel = y < 1.15 ? 1.0 : over(edge - 0.029 + 0.003 * sin(uv.x * 355.0));
    float lace = cloth * panel * detail * (flowers * 0.79 + net * 0.34);
    float seam = line(edge - 0.004, 0.003) + 0.55 * line(edge - 0.009, 0.00085);
    float dart = line(ax - 0.004, 0.001) * vPaint.a * cloth;
    float wire = line(y - 1.231 - 0.014 * cos(32.0 * ax), 0.004) * vPaint.a * cloth;
    float stitch = line(edge - 0.008, 0.001) * over(sin(1200.0 * (vRest.x + y + vRest.z)));
    fabric *= 0.92 + 0.23 * lace - 0.08 * panel + 0.13 * seam - 0.22 * (stitch + dart + wire);
    fabric += vec3(0.075, 0.057, 0.051) * (lace + seam);
    float pore = noise(vec2(vRest.x + 0.6 * vRest.z, y - 0.3 * vRest.z) * 780.0);
    float shade = fbm(vRest.xy * 38.0 + vRest.z * 31.0);
    float warm = exp(-pow(abs(y - 0.52) / 0.06, 2.0)) + 0.55 * exp(-pow(abs(y - 1.44) / 0.055, 2.0));
    vec3 skin = uA * (1.0 + 0.12 * (shade - 0.5)) * mix(vec3(1.0), vec3(1.04, 0.86, 0.8), warm);
    float navel = vPaint.a * exp(-pow(length(vec2(ax, (y - 1.103) * 0.65)) / 0.006, 2.0));
    skin *= 1.0 - 0.37 * navel - 0.11 * line(edge + 0.002, 0.002);
    vec3 c = mix(skin, fabric, cloth);
    relief = 0.0008 * seam + 0.00035 * stitch + 0.00020 * (wire + lace + dart) - 0.0016 * navel
      + mix(0.000045 * pore, 0.000065 * knit(uv * 320.0), cloth);
    rough = mix(0.66 + 0.07 * pore, 0.59 - 0.14 * seam, cloth);`,
  Peau: /* glsl */`
    if (vRest.y > uCut) discard;
    float head = over(vRest.y - 1.5), ax = abs(vRest.x), ey = vRest.y - 1.7205, front = smoothstep(0.02, 0.05, vRest.z);
    // le sang affleure aux joues, au nez, aux oreilles
    float flush = head * (front * 0.8 * exp(-pow(length(vec2(ax - 0.047, (ey + 0.043) * 1.15)) / 0.026, 2.0)) + exp(-pow(length(vRest - vec3(0.0, 1.683, 0.108)) / 0.017, 2.0)) + 0.8 * smoothstep(0.079, 0.09, ax) * step(1.65, vRest.y));
    float mottle = fbm(vRest.xy * 38.0 + vRest.z * 31.0), pore = noise(vec2(vRest.x + 0.6 * vRest.z, vRest.y - 0.3 * vRest.z) * 780.0);
    vec3 c = mix(uA, uA * vec3(1.03, 0.7, 0.64), clamp(0.42 * flush + 0.22 * (mottle - 0.4), 0.0, 1.0));
    // ombre de barbe
    float jaw = uMotif == 1 ? head * smoothstep(-0.03, -0.062, ey) * smoothstep(-0.15, -0.115, ey) * smoothstep(-0.03, 0.03, vRest.z) * (1.0 - vPaint.b) : 0.0;
    c = mix(c, c * mix(vec3(0.72, 0.74, 0.78), vec3(0.5), step(0.62, pore)), 0.42 * jaw);
    c = mix(c, uA * vec3(0.86, 0.47, 0.46), vPaint.b * 0.82);
    // creux de la peau : l'ombre y reste chaude
    c *= mix(vec3(1.12, 0.72, 0.62), vec3(1.0), smoothstep(0.15, 0.75, vPaint.r));
    float lid = head * front * exp(-pow(length(vec2(ax - 0.0349, (ey - 0.002) * 1.5)) / 0.017, 2.0)); c *= mix(vec3(1.0), vec3(0.93, 0.84, 0.82), lid);
    // sourcils poil à poil, bord des cils
    float hair = noise(vec2(ax * 620.0 + ey * 330.0, ey * 700.0 - ax * 420.0));
    c = mix(c, uB * 0.75, head * smoothstep(0.18, 0.75, vPaint.a * 1.2 + 0.5 * (hair - 0.5)) * 0.86);
    c = mix(c, vec3(0.035, 0.022, 0.018), head * smoothstep(0.35, 0.8, vPaint.g));
    rough = mix(0.52 + 0.1 * pore - 0.07 * exp(-pow(ax / 0.02, 2.0)) * front, 0.34, vPaint.b); relief = head * (0.00004 * pore + 0.0003 * mottle);`,
  Oeil: /* glsl */`
    // rayon depuis l'axe du regard (mm)
    float r = vPaint.b * 12.7, a = atan(vRest.y - 1.7205, abs(vRest.x) - 0.0349), fibre = noise(vec2(a * 9.0, r * 0.9)) * 0.6 + 0.4 * noise(vec2(a * 22.0, r * 1.6));
    vec3 white = mix(vec3(0.84, 0.82, 0.8), vec3(0.8, 0.6, 0.55), smoothstep(6.5, 11.0, r));
    vec3 iris = uA * (0.3 + 0.75 * fibre); iris = mix(iris, uA * 0.9 + vec3(0.05, 0.03, 0.0), 0.5 * smoothstep(4.4, 2.4, r)); iris *= mix(0.25, 1.0, smoothstep(6.2, 5.0, r));
    vec3 c = mix(white, iris, smoothstep(6.4, 5.8, r)); c = mix(c, vec3(0.004), smoothstep(2.55, 2.15, r));
    if (uMotif == 1) c *= mix(0.72, 0.29, smoothstep(0.0, 0.006, vRest.y - 1.7205));
    float ex = vRest.x - sign(vRest.x) * 0.0349, spark = smoothstep(0.0012, 0.0007, length(vec2(ex - 0.0021, vRest.y - 1.7232)));
    c = mix(c, vec3(1.0), spark * 0.9); glow = spark * 0.6; rough = 0.08;`,
  Cheveux: /* glsl */`
    if (vRest.y > uCut + 0.24 * min(vRest.z, 0.0) + 0.1 * max(vRest.z, 0.0)) discard;
    // mèches fines, qui s'éclaircissent au bord de l'implantation
    float turn = atan(vRest.x, vRest.z + 0.03), wave = noise(vec2(turn * 6.0, vRest.y * 14.0)), lock = noise(vec2(turn * 44.0 + wave * 5.0, vRest.y * 11.0)), fine = clamp(1.7 - fwidth(vRest.y) * 1300.0, 0.0, 1.0), hairs = mix(0.5, noise(vec2(turn * 210.0 + wave * 16.0, vRest.y * 26.0)), fine);
    if (vPaint.b < 0.5 && hairs * 0.8 + 0.2 * lock > 0.3 + vPaint.b * 2.0) discard;
    vec3 c = uA * (0.5 + 0.55 * lock + 0.4 * hairs); c = mix(c, c * 1.5 + 0.012, 0.5 * smoothstep(0.55, 0.9, lock)); rough = 0.52 + 0.2 * hairs; relief = 0.0011 * lock + 0.0004 * hairs * fine;`,
  Gants: `vec3 c = mix(uA, uB, vPaint.b); c = mix(c, vec3(0.5), vPaint.a); rough = 0.72;`,
  Chaussettes: `vec3 c = mix(uA, uB, line(vRest.y - 0.41, 0.006) + line(vRest.y - 0.385, 0.006)); rough = 0.95; c *= 0.85 + 0.15 * step(0.4, fract(atan(vRest.x - sign(vRest.x) * 0.12, vRest.z) * 9.0));`,
  Casque: `float low = over(1.744 - vRest.y + 0.3 * max(vRest.z, 0.0)); vec3 c = mix(uA, uB, max(low, line(vRest.x, 0.0085) * step(1.8, vRest.y) * step(vRest.z, 0.05))); rough = mix(0.3, 0.75, low);`,
  Bonnet: /* glsl */`
    if (uMotif == 1 && vPaint.a > 0.5) discard;   // sans pompon
    vec2 g = vec2(atan(vRest.x, vRest.z) * 0.1, vRest.y) / 0.0075; float d = step(0.5, fract(g.x / 4.0)) * step(0.5, fract(g.y / 3.0));
    vec3 c = mix(mix(uA, uB, d * line(vRest.y - 1.825, 0.016)), uB, max(vPaint.b, vPaint.a)); c *= 0.78 + 0.22 * knit(g); rough = 0.96;`,
  Bob: `vec3 c = mix(uA, uB, line(vRest.y - 1.797, 0.008)); c *= 0.94 + 0.12 * grain(vRest); c = mix(c, uB, line(length(vRest.xz + vec2(0.0, 0.012)) - 0.15, 0.003)); rough = 0.9;`,
  Casquette: `vec3 c = mix(uA, uB, vPaint.b); c = mix(c, uB, line(length(vec2(vRest.x, vRest.y - 1.815)) - 0.012, 0.007) * step(0.05, vRest.z)); rough = 0.85;`,
  Monture: `vec3 c = uB; if (uMotif == 0) c = mix(c, uA, line(vRest.y - 1.738 - 0.12 * max(-vRest.z, 0.0), 0.0028) * step(vRest.z, 0.04)); rough = 0.4;`,
  Ecran: `float h = clamp((vRest.y - 1.684) / 0.08, 0.0, 1.0); vec3 c = mix(uA * 0.35, uA * 1.15 + 0.06, smoothstep(0.0, 0.9, h + 0.2 * sin(vRest.x * 30.0))); c = mix(c, vec3(0.8, 0.9, 1.0), 0.45 * line(vRest.y - 1.75 + vRest.x * 0.3, 0.005)); rough = 0.1;`,
  Verre: `float h = clamp((vRest.y - 1.7) / 0.045, 0.0, 1.0); vec3 c = mix(uA * 0.5, uA * 0.12, h); rough = 0.08;`,
  Sac: /* glsl */`
    vec3 c = mix(uB, uA, step(vRest.z, -0.315) * line(vRest.x, 0.1) * line(vRest.y - 1.17, 0.136)); c = mix(c, vec3(0.88), step(vRest.z, -0.25) * line(vRest.y - 1.327, 0.0075) * step(abs(vRest.x), 0.105));
    c = mix(c, uB * 0.45, step(vRest.z, -0.28) * line(vRest.y - 1.115, 0.019) * step(abs(vRest.x), 0.098)); float clip_ = max(line(abs(vRest.x) - 0.1, 0.017) * line(vRest.y - 1.41, 0.021), line(vRest.x, 0.026) * line(vRest.y - 1.115, 0.024)); c = mix(c, vec3(0.95, 0.62, 0.05), clip_ * step(vRest.z, -0.27)); c *= 0.93 + 0.14 * grain(vRest); rough = 0.75;`,
  Sangles: `vec3 c = uB * 0.8; rough = 0.8;`,
  Banane: `vec3 c = mix(uA, vec3(0.05), line(vRest.y - 1.032, 0.0016) * step(0.18, vRest.z)); c = mix(c, vec3(0.04), step(vRest.z, 0.155)); rough = 0.55;`,
  Echarpe: `vec2 g = vec2(atan(vRest.x, vRest.z) * 0.12 + vRest.z * 0.4, vRest.y) / 0.011; vec3 c = mix(uA, uA * 0.55, step(vRest.y, 1.42) * step(0.6, fract(vRest.y / 0.05))); c *= 0.7 + 0.3 * knit(g); rough = 0.97;`,
  Dossard: /* glsl */`
    vec3 c = vec3(0.93); c = mix(c, uA, line(vRest.y - 1.4, 0.02) + line(vRest.y - 1.115, 0.012));
    // numéro 74 au dos et sur la poitrine
    vec2 q = vec2(vRest.x * (vRest.z > 0.0 ? 1.0 : -1.0), vRest.y - 1.255) / 0.085; float ink = 0.0;
    vec2 a = q + vec2(0.62, 0.0), b = q - vec2(0.55, 0.0);
    ink = max(ink, line(a.y - 0.8, 0.13) * step(abs(a.x), 0.48)); ink = max(ink, line(a.x * 0.93 - a.y * 0.36 - 0.12, 0.14) * step(abs(a.y), 0.92));
    ink = max(ink, line(b.y + 0.3, 0.12) * step(abs(b.x), 0.52)); ink = max(ink, line(b.x - 0.22, 0.13) * step(abs(b.y), 0.92)); ink = max(ink, line(b.x * 0.87 - b.y * 0.49 + 0.31, 0.13) * step(-0.3, b.y) * step(b.y, 0.92));
    c = mix(c, vec3(0.04), ink); rough = 0.8;`,
  Chaussure: `if (vRest.y > uCut) discard; float sole = over(0.027 - vRest.y), lip = uMotif == 0 ? over(vRest.y - 0.306 - 0.35 * max(-vRest.z, 0.0)) : uMotif == 1 ? line(vRest.y - 0.325, 0.012) : 0.0; vec3 c = mix(uA, vec3(0.05), max(sole, lip)); if (uMotif == 2) { c *= 0.8 + 0.3 * noise(vRest.zy * 40.0); rough = 0.6; } else { c = mix(c, uA * 0.72, over(0.155 + 0.25 * vRest.z - vRest.y) * (1.0 - sole)); rough = 0.34; }`,
  Boucles: `if (vRest.y > uCut) discard; vec3 c = uA; rough = 0.35;`,
  Ski: /* glsl */`
    float l = vPaint.b, s = (vPaint.a - 0.5) * 2.0; vec3 c = uA; rough = 0.28;
    if (uMotif == 0) {
      c = mix(uA * 0.62, uA * 1.25 + 0.04, smoothstep(0.1, 0.95, l)); c = mix(c, uB, line(l - 0.8, 0.017) + line(l - 0.17, 0.022)); c = mix(c, vec3(0.93), line(l - 0.829, 0.005) + line(l - 0.137, 0.006));
      c = mix(c, uA * 0.4, line(s, 0.1) * (1.0 - smoothstep(0.2, 0.22, abs(l - 0.5))));
    } else if (uMotif == 1) { float v = fract(l * 9.0 + abs(s) * 0.7); c = v < 0.33 ? uA : v < 0.66 ? uB : vec3(0.95); }
    else if (uMotif == 2) { c = uA * (0.62 + 0.5 * noise(vec2(s * 14.0, l * 7.0)) + 0.18 * noise(vec2(s * 60.0, l * 20.0))); c = mix(c, uB, line(l - 0.72, 0.008) + line(l - 0.695, 0.003) + line(abs(s) - 0.05, 0.02) * step(l, 0.68)); rough = 0.45; }
    else if (uMotif == 3) { float f = l - 0.52 - 0.2 * noise(vec2(s * 3.4, l * 5.0)) - 0.13 * sin(s * 13.0); c = mix(uA, uB, over(f)); c = mix(c, vec3(1.0, 0.85, 0.2), over(f - 0.13)); c = mix(c, uB, over(-0.27 - (l - 0.52) + 0.08 * sin(s * 15.0))); }
    else if (uMotif == 4) c = mix(uA, mix(uA, uB, over(sin(s * 9.42) * sin(l * 110.0))), step(0.72, l) + step(l, 0.24));
    else if (uMotif > 5) c = rare(uMotif - 6, vec2(s * 0.05, l * 1.7), l, max(line(s, 0.16), line(fract(l * 16.0) - 0.5, 0.17) * over(0.75 - abs(s))) * over(0.9 - l) * over(l - 0.08), dot(normalize(vViewPosition), vec3(9.0, 13.0, 5.0)), rough, glow);
    else { float z = s * 0.35 + 0.35 * (abs(fract(l * 5.0) - 0.5) * 2.0 - 0.5); c = mix(uA, uB, line(z, 0.13)); c = mix(c, vec3(0.05), line(abs(z) - 0.13, 0.02)); }
    c = mix(vec3(0.07, 0.08, 0.1), c, smoothstep(0.35, 0.6, vRestN.y));`,
  Fixation: `vec3 c = mix(vec3(0.06, 0.07, 0.085), uB, vPaint.b); if (uMotif == 2) c = vec3(0.5, 0.52, 0.55); rough = 0.4;`,
  Baton: `vec3 c = mix(vec3(0.62, 0.68, 0.73), vec3(0.05, 0.07, 0.1), over(vRest.y - 0.55)); c = mix(c, uB, line(vRest.y - 0.36, 0.13)); rough = 0.3;`,
  Poignee: `vec3 c = vec3(0.045, 0.05, 0.06); rough = 0.7;`,
};

const color = (i: number) => new THREE.Color(PALETTE[i]);
/** Couleurs et motif d'une matière pour une apparence donnée. */
function dyes(kind: string, l: Look): [THREE.Color, THREE.Color, THREE.Color, number] {
  const c = color, none = c(3);
  switch (kind) {
    case 'Haut': return [c(l.top1), c(l.top2), c(l.top3), l.topMotif];
    case 'Bas': return [c(l.bottom1), c(l.bottom2), c(l.top3), l.bottomMotif];
    case 'Visage':
    case 'Bikini': return [new THREE.Color(l.skin === 2 ? '#c1845e' : SKINS[l.skin]), c(l.top1), c(l.bottom1), 0];
    case 'Peau': return [new THREE.Color(SKINS[l.skin]), new THREE.Color(HAIRS[l.hairColor]), none, l.body === 0 && l.beard < 2 ? 1 : 0];
    case 'Oeil': return [new THREE.Color(l.body === TITINE ? '#432619' : ['#5b7f95', '#4d6b3c', '#4a2f1c'][(l.skin + l.hairColor) % 3]), new THREE.Color(SKINS[l.skin]), none, Number(l.body === TITINE)];
    case 'Ondulations':
    case 'Cheveux': return [new THREE.Color(HAIRS[l.hairColor]), none, none, 0];
    case 'Gants': return [c(2).multiplyScalar(0.6), c(l.top2), none, 0];
    case 'Chaussettes': return [c(0), c(l.top2), none, 0];
    case 'Bonnet': return [c(l.hat1), c(l.hat2), none, l.hat === 6 ? 1 : 0];
    case 'Casque': case 'Bob': case 'Casquette': return [c(l.hat1), c(l.hat2), none, 0];
    case 'Monture': return [c(l.eyes1), l.eyes === 2 ? c(22) : c(3), none, l.eyes];
    case 'Ecran': case 'Verre': return [c(l.eyes1), none, none, 0];
    case 'Sac': case 'Sangles': return [c(l.back1), c(l.back1 === 4 ? 2 : 4), none, 0];
    case 'Banane': return [c(l.back1), none, none, 0];
    case 'Echarpe': case 'Dossard': return [c(l.neck1), none, none, 0];
    case 'Chaussure': return [c(l.boots1), none, none, l.boots];
    case 'Boucles': return [c(l.boots2), none, none, 0];
    default: return [c(l.ski1), c(l.ski2), none, kind === 'Fixation' ? l.ski : l.skiMotif];
  }
}

/** Hauteur où un couvre-chef coupe les cheveux. */
const CUT = [1.706, 1.757, 1.784, 9, 1.772, 9, 1.757];

/** Au-dessus, le crâne est sous le couvre-chef. */
const SCALP = [1.79, 1.8, 1.81, 9, 1.8, 9, 1.8];

/** Pièces que l'œil frôle sous le masque : elles se dissolvent au ras du regard au lieu d'être tranchées. */
const BRUSHED = /^(Haut|Bikini|Sac|Sangles|Dossard|Echarpe)$/;
const MELT = 'if (length(vViewPosition) < mix(0.11, 0.23, fract(52.98 * fract(dot(gl_FragCoord.xy, vec2(0.0671, 0.00584)))))) discard;';

/** Petits reliefs calculés au pixel, tant qu'on est assez près pour les voir. */
const RELIEF = /* glsl */`{ float close = 1.0 - smoothstep(4.0, 9.0, length(vViewPosition)); if (close > 0.0 && relief != 0.0) {
  vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition), r1 = cross(sy, normal), r2 = cross(normal, sx); float det = dot(sx, r1) * faceDirection;
  vec3 g = sign(det) * (dFdx(relief) * r1 + dFdy(relief) * r2) * close; normal = normalize(abs(det) * normal - g); } }`;

export function material(kind: string, l: Look, shade: THREE.IUniform<number>, own?: THREE.Color) {
  const m = new THREE.MeshStandardMaterial({ name: kind }), [a, b, c, motif] = dyes(kind, l);
  if (kind === 'Ecran' || kind === 'Verre') m.metalness = 0.35;
  if ((kind === 'Haut' && l.topMotif === 15) || (kind === 'Bas' && l.bottomMotif === 11) || (kind === 'Ski' && l.skiMotif === 11)) m.metalness = 0.55;
  if (own && kind === 'Haut') a.copy(own);
  m.onBeforeCompile = sh => {
    Object.assign(sh.uniforms, {
      uGrit, uA: { value: a }, uB: { value: b }, uC: { value: c }, uMotif: { value: motif }, uShade: shade, uCut: { value: kind === 'Cheveux' || kind === 'Ondulations' ? CUT[l.hat] : kind === 'Peau' || kind === 'Visage' ? SCALP[l.hat] : kind === 'Bas' ? [0.89, 0.89, 0.945, 0.955][l.top] : l.bottom === 0 && (kind === 'Chaussure' || kind === 'Boucles') ? 0.18 : 9 }, uCollar: { value: l.top }, uZip: { value: l.top < 2 || l.topMotif === 9 || l.topMotif === 5 ? 1 : 0 },
    });
    sh.vertexShader = sh.vertexShader.replace('void main() {', `attribute vec4 color; attribute vec3 rest; varying vec3 vRest, vRestN; varying vec4 vPaint;
void main() { vRest = rest * ${UNIT}; vRestN = normal; vPaint = color;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${RELIEF}`).replace('void main() {', `${COMMON}\n${THROUGH_GLSL}\nuniform float uZip;\nvoid main() { ${BRUSHED.test(kind) ? MELT : ''}`)
      .replace('#include <map_fragment>', `float rough = 0.7, glow = 0.0, relief = 0.0; { ${PAINT[kind]}
        diffuseColor.rgb = c * mix(0.42, 1.0, vPaint.r) * uShade; }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = rough;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * glow;');
    // peau : le passage à l'ombre tire sur le rouge, le bord des oreilles et du nez s'allume à contre-jour
    if (kind === 'Peau' || kind === 'Visage') sh.fragmentShader = sh.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      reflectedLight.directDiffuse += directLight.color * diffuseColor.rgb * 0.31831 * seep(normal, directLight.direction, geometryViewDir, 0.4, vec3(1.0, 0.34, 0.2), 0.7 * pow(1.0 - max(dot(normal, geometryViewDir), 0.0), 2.0));`);
  };
  reflective(m);
  m.customProgramCacheKey = () => 'tenue-' + kind;
  return m;
}

const cuts = new WeakMap<THREE.BufferGeometry, Map<string, THREE.BufferGeometry>>();
const MOULDED = /^(Haut|Bas|Chaussettes|Sangles|Banane|Dossard|Echarpe|Sac)$/, SKIN = /^(Head|HeadFemme|HeadEnfant|Arms|Legs|BeardMoustache|BeardBarbe)$/;

/** Ajuste une pièce au gabarit ; la ceinture se resserre sur un haut près du corps. */
export function reshape(g: THREE.BufferGeometry, kind: string, part: string, l: Look) {
  const b = buildOf(l), tight = l.top > 1 && (kind === 'Banane' || kind === 'Sangles' || kind === 'Dossard'), face = SKIN.test(part) && !/^(Arms|Legs)$/.test(part);
  const body = (b.woman || b.child || b.fat || b.brawn || b.thin) && (MOULDED.test(kind) || SKIN.test(part) && kind !== 'Oeil');
  if (!body && !tight) return g;
  const known = cuts.get(g) ?? cuts.set(g, new Map()).get(g)!, key = `${body ? `${b.height} ${b.weight}` : ''}${tight}`;
  let out = known.get(key);
  if (out) { known.delete(key); known.set(key, out); return out; }
  // tout est partagé avec la pièce d'origine, sauf la place et l'orientation des points
  out = new THREE.BufferGeometry(); out.setIndex(g.index); for (const k in g.attributes) out.setAttribute(k, g.attributes[k]); inherit(out, g);
  const p = g.attributes.position, n = g.attributes.normal, c = g.attributes.color, q = p.clone() as THREE.BufferAttribute, m = n.clone() as THREE.BufferAttribute;
  const at = (x: number, y: number, z: number, arm: number, to: number[]) => {
    if (tight) { const k = kind === 'Dossard' ? 0.91 : THREE.MathUtils.lerp(0.88, 1, THREE.MathUtils.smoothstep(y, 1.12, 1.3)); if (z < 0.17 || kind === 'Dossard') { x *= k; z *= k; } else z -= 0.018; }
    if (!body) { to[0] = x; to[1] = y; to[2] = z; } else if (kind === 'Sac') { to[0] = x; to[1] = y; to[2] = z + backing(b); } else mould(b, x, y, z, arm, face, to);
  };
  const E = 0.004, o = [0, 0, 0], X = [0, 0, 0], Y = [0, 0, 0], Z = [0, 0, 0], N = new THREE.Vector3(), M = new THREE.Matrix3();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * UNIT, y = p.getY(i) * UNIT, z = p.getZ(i) * UNIT, arm = face ? 0 : c.getY(i);
    at(x, y, z, arm, o); at(x + E, y, z, arm, X); at(x, y + E, z, arm, Y); at(x, y, z + E, arm, Z);
    // l'orientation suit la déformation
    M.set(X[0] - o[0], Y[0] - o[0], Z[0] - o[0], X[1] - o[1], Y[1] - o[1], Z[1] - o[1], X[2] - o[2], Y[2] - o[2], Z[2] - o[2]).invert().transpose();
    N.set(n.getX(i), n.getY(i), n.getZ(i)); const flat = N.lengthSq(); N.applyMatrix3(M).normalize(); if (flat > 0 && N.lengthSq() > 0.5) m.setXYZ(i, N.x, N.y, N.z);
    q.setXYZ(i, Math.round(o[0] / UNIT), Math.round(o[1] / UNIT), Math.round(o[2] / UNIT));
  }
  out.setAttribute('position', q); out.setAttribute('normal', m); known.set(key, out);
  // les gabarits croisés sur les pistes ne s'accumulent pas
  if (known.size > 6) { const [old, gone] = known.entries().next().value!; known.delete(old); void gone; }
  return out;
}
