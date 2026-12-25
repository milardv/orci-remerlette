/** Temps qu'il fait sur le domaine, relevé à la station ou choisi par le joueur. */
export interface Sky {
  cover: number;                     // cumulus 0..1 ; 0,3 : beau temps
  high: number;                      // voiles d'altitude 0..1
  grey: number;                      // couche uniforme 0..1
  fog: [number, number, number];     // brouillard à chaque palier de LEVELS 0..1
  banks: number;                     // bancs de brume épars 0..1
  fall: number;                      // précipitations 0..1
  line: number;                      // limite pluie-neige (m)
  wind: number; from: number;        // m/s, et d'où il vient (degrés)
  fresh: number;                     // neige fraîche 0..1
  temp: [number, number, number] | null;
}
export const LEVELS = [1850, 2250, 2650] as const;

const base: Sky = { cover: 0.3, high: 0.5, grey: 0, fog: [0, 0, 0], banks: 0, fall: 0, line: 0, wind: 2, from: 300, fresh: 0, temp: null };
export const SKIES = {
  sun: { ...base },
  cloudy: { ...base, cover: 0.85, high: 0.7, grey: 0.22, wind: 4 },
  grey: { ...base, cover: 1, high: 1, grey: 0.94, wind: 3 },
  mist: { ...base, cover: 0.6, grey: 0.4, banks: 1, fog: [0.3, 0.2, 0.1], wind: 1.5 },
  sea: { ...base, cover: 0.12, fog: [0.88, 0.45, 0], wind: 1 },
  fog: { ...base, cover: 1, grey: 1, banks: 0.4, fog: [0.86, 0.88, 0.9], wind: 2 },
  snow: { ...base, cover: 1, grey: 1, banks: 0.3, fall: 0.55, fresh: 0.75, wind: 3, fog: [0.4, 0.46, 0.54] },
  storm: { ...base, cover: 1, grey: 1, fall: 1, fresh: 1, wind: 14, fog: [0.62, 0.7, 0.76] },
} satisfies Record<string, Sky>;
export type SkyName = keyof typeof SKIES;
export const SKY_NAMES: Record<SkyName | 'real', string> = { real: 'Vraie météo', sun: 'Grand soleil', cloudy: 'Nuageux', grey: 'Couvert', mist: 'Brume', sea: 'Mer de nuages', fog: 'Brouillard', snow: 'Neige', storm: 'Tempête' };

/** Heure de référence : celle des ombres calculées à l'avance. */
export const NOON = 11.5;

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const step = (v: number, a: number, b: number) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
/** Valeur à une altitude, entre les paliers. */
export function atLevel(v: readonly number[], y: number) {
  if (y <= LEVELS[0]) return v[0]; if (y >= LEVELS[2]) return v[2];
  const i = y < LEVELS[1] ? 0 : 1; return v[i] + (v[i + 1] - v[i]) * (y - LEVELS[i]) / (LEVELS[i + 1] - LEVELS[i]);
}

const PRESSURE = [850, 800, 700];
const ASK = 'https://api.open-meteo.com/v1/forecast?' + new URLSearchParams({
  latitude: LEVELS.map(() => '44.70').join(), longitude: LEVELS.map(() => '6.31').join(), elevation: LEVELS.join(),
  timezone: 'Europe/Paris', timeformat: 'unixtime', wind_speed_unit: 'ms', forecast_days: '1', past_days: '2',
  current: 'temperature_2m,precipitation,snowfall,weather_code,cloud_cover_low,cloud_cover_mid,cloud_cover_high,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
  hourly: ['visibility', 'snowfall', ...PRESSURE.flatMap(p => [`cloud_cover_${p}hPa`, `geopotential_height_${p}hPa`])].join(),
});
export interface Reading { current: Record<string, number>; hourly: Record<string, (number | null)[]>; }

/** Relevés aux trois altitudes traduits en ciel. */
export function readSky(all: Reading[]): Sky {
  const mid = all[1], c = mid.current, hour = all.map(r => Math.max(0, r.hourly.time.filter(t => t! <= r.current.time).length - 1));
  const now = (i: number, key: string, or = 0) => all[i].hourly[key]?.[hour[i]] ?? or;
  const temp = all.map(r => r.current.temperature_2m) as [number, number, number];
  // la couche nuageuse à hauteur des skis, c'est du brouillard
  const pts = PRESSURE.map((p, k) => [now(1, `geopotential_height_${p}hPa`, [1500, 1990, 3060][k]), now(1, `cloud_cover_${p}hPa`) / 100]);
  const inside = LEVELS.map(y => { const k = y < pts[1][0] ? 0 : 1, a = pts[k], b = pts[k + 1]; return a[1] + (b[1] - a[1]) * clamp((y - a[0]) / (b[0] - a[0])); });
  const fog = all.map((r, i) => {
    const seen = now(i, 'visibility', 30000), code = r.current.weather_code, low = code === 45 || code === 48 ? 0.85 : 0;
    return Math.min(0.9, Math.max(low, 0.88 * step(inside[i], 0.6, 0.98), seen < 6000 ? 0.9 - 0.4 * step(seen, 300, 6000) : 0));
  }) as Sky['fog'];
  const low = c.cloud_cover_low / 100, middle = c.cloud_cover_mid / 100, high = c.cloud_cover_high / 100, thick = Math.max(low, middle);
  // quantités relevées sur un quart d'heure
  const wet = Math.max(...all.map(r => r.current.precipitation)) * 4, falling = Math.max(...all.map(r => r.current.weather_code)) >= 51;
  const cold = temp.map(t => t <= 1.3), melt = cold[0] ? 0 : cold.includes(true) ? LEVELS[cold.indexOf(true)] - 200 : 9999;
  const fallen = Math.max(...[1, 2].map(i => { let sum = 0; for (let n = hour[i], k = Math.max(0, n - 47); k <= n; k++) sum += (all[i].hourly.snowfall?.[k] ?? 0) * (1 - 0.5 * (n - k) / 47); return sum; }));
  return {
    cover: clamp(0.95 * thick + (thick > 0.05 ? 0.08 : 0)), high: clamp(0.15 + high), grey: Math.max(0.96 * step(thick, 0.62, 0.98), 0.55 * step(high, 0.75, 1)),
    fog, banks: clamp(Math.max(...inside.map((v, i) => step(v, 0.12, 0.5) * (1 - 0.6 * fog[i])))),
    fall: wet > 0 || falling ? clamp(Math.max(0.22, Math.sqrt(wet / 4))) : 0, line: melt,
    wind: c.wind_gusts_10m * 0.55 + c.wind_speed_10m * 0.45, from: c.wind_direction_10m,
    fresh: clamp(fallen / 14) * (temp[1] > 3 ? 0.4 : 1), temp,
  };
}

const KEY = 'om.meteo', FRESH = 20 * 60e3, OLD = 8 * 3600e3;
/** Dernier relevé de la station, gardé pour les descentes sans réseau. */
export class Meteo {
  sky: Sky | null = null;
  private at = 0; private tried = 0; private busy = false;
  constructor(private changed: () => void) {
    try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); if (s && Date.now() - s.at < OLD && s.sky?.fog?.length === 3) { this.sky = s.sky; this.at = s.at; } } catch { /* relevé illisible */ }
    void this.refresh();
  }
  async refresh() {
    const now = Date.now(); if (this.busy || now - this.at < FRESH || now - this.tried < 120e3) return;
    this.busy = true; this.tried = now;
    try {
      // seules les coordonnées de la station partent, rien sur le joueur
      const r = await fetch(ASK, { signal: AbortSignal.timeout(9000), referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) throw new Error(String(r.status));
      this.sky = readSky(await r.json()); this.at = Date.now(); localStorage.setItem(KEY, JSON.stringify({ at: this.at, sky: this.sky })); this.changed();
    } catch { if (this.sky && Date.now() - this.at > OLD) { this.sky = null; this.changed(); } }
    this.busy = false;
  }
}

/** Heure à la station, ramenée aux heures d'ouverture. */
export function stationHour(date = new Date()) {
  const part = (type: string) => +(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).find(p => p.type === type)?.value ?? 12);
  return clamp(Math.round((part('hour') + part('minute') / 60) * 4) / 4, 9.25, 16);
}
export const clock = (h: number) => `${Math.floor(h)} h${h % 1 ? ` ${String(Math.round(h % 1 * 60)).padStart(2, '0')}` : ''}`;

/** Le temps en deux mots, à une altitude donnée. */
export function wording(s: Sky, y: number = LEVELS[1]) {
  const fog = atLevel(s.fog, y);
  if (s.fall > 0) return y < s.line ? 'Pluie' : s.fall > 0.8 && s.wind > 9 ? 'Tempête de neige' : s.fall < 0.35 ? 'Quelques flocons' : 'Il neige';
  if (fog > 0.65) return 'Brouillard'; if (s.fog[0] > 0.6 && s.fog[2] < 0.35) return 'Mer de nuages'; if (s.banks > 0.4 || fog > 0.4) return 'Bancs de brume';
  if (s.grey > 0.7) return 'Couvert'; if (s.cover > 0.65 || s.grey > 0.3) return 'Nuageux'; return s.cover > 0.4 ? 'Éclaircies' : 'Grand soleil';
}
/** Ce qui change en montant, et la neige au sol. */
export function detail(s: Sky) {
  const out: string[] = [], t = s.temp;
  if (t) out.push(`${Math.round(t[0])} °C en bas, ${Math.round(t[2])} °C en haut`);
  if (s.fall > 0 && s.line > LEVELS[0] && s.line < LEVELS[2]) out.push(`neige au-dessus de ${Math.round(s.line / 50) * 50} m`);
  else if (s.fog[2] > 0.65 && s.fog[0] < 0.4) out.push('sommets dans les nuages');
  if (s.fresh > 0.45) out.push('poudreuse partout'); else if (s.fresh > 0.12) out.push('un peu de neige fraîche');
  if (s.wind > 10) out.push('vent fort');
  return out.join(', ');
}
