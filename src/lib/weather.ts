import { blend, BLENDED, combine, fetchModels, fetchModelsFor, kilometers, type Members } from './blend.js';

export const HOURLY = ['temperature_2m', 'relative_humidity_2m', 'dew_point_2m', 'apparent_temperature', 'precipitation_probability', 'precipitation', 'snowfall', 'weather_code', 'pressure_msl', 'cloud_cover', 'visibility', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m', 'uv_index'] as const;
export const DAILY = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'uv_index_max', 'precipitation_sum', 'precipitation_probability_max', 'wind_speed_10m_max'] as const;
export const AIR = ['us_aqi', 'pm2_5', 'pm10', 'ozone', 'nitrogen_dioxide', 'sulphur_dioxide', 'carbon_monoxide'] as const;

export type Num = number | null;
export type HourKey = (typeof HOURLY)[number];
export type AirKey = (typeof AIR)[number];
type Series<K extends string> = { time: string[] } & Record<K, Num[]>;

export interface Forecast {
  utc_offset_seconds: number;
  hourly: Series<HourKey>;
  daily: Series<(typeof DAILY)[number]> & { sunrise: string[]; sunset: string[] };
  members?: Members;
}
export interface Air { hourly: Series<AirKey> }
export interface Weather { forecast: Forecast; air: Air | null }
export interface City { name: string; lat: number; lon: number }
export const sameCity = (a: City, b: City) => a.lat === b.lat && a.lon === b.lon;
export interface Place extends City { region: string }

export async function json<T>(url: string, signal?: AbortSignal): Promise<T> {
  const limit = AbortSignal.timeout(12_000);
  const r = await fetch(url, { signal: signal ? AbortSignal.any([signal, limit]) : limit });
  if (!r.ok) throw new Error(`Error ${r.status}`);
  return r.json() as Promise<T>;
}

export async function fetchWeather({ lat, lon }: City, signal?: AbortSignal): Promise<Weather> {
  const where = `latitude=${lat}&longitude=${lon}&timezone=auto`, days = `${where}&forecast_days=10`;
  const [base, models, air] = await Promise.all([
    json<Forecast>(`https://api.open-meteo.com/v1/forecast?${days}&hourly=${HOURLY}&daily=${DAILY},sunrise,sunset`, signal),
    fetchModels(days, [...BLENDED, 'precipitation'], signal),
    // Si falla la calidad del aire, el resto de la app sigue andando
    json<Air>(`https://air-quality-api.open-meteo.com/v1/air-quality?${where}&forecast_days=5&hourly=${AIR}`, signal).catch(() => null),
  ]);
  return { forecast: combine(base, models), air };
}

const COMPARED = ['temperature_2m', 'precipitation_probability', 'wind_speed_10m'] as const;
export interface Compared {
  utc_offset_seconds: number;
  current: { time: string; temperature_2m: Num };
  hourly: Series<(typeof COMPARED)[number]>;
  daily: Record<'temperature_2m_max' | 'temperature_2m_min' | 'precipitation_probability_max' | 'wind_speed_10m_max' | 'uv_index_max', Num[]>;
}
/** El día de hoy de varias ciudades, cada una en su hora local */
export async function fetchComparison(cities: City[], signal?: AbortSignal): Promise<Compared[]> {
  const where = `latitude=${cities.map((c) => c.lat)}&longitude=${cities.map((c) => c.lon)}&timezone=auto&forecast_days=1`;
  const [r, models] = await Promise.all([
    json<Compared | Compared[]>(`https://api.open-meteo.com/v1/forecast?${where}&current=temperature_2m&hourly=${COMPARED}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max`, signal),
    fetchModelsFor(where, ['temperature_2m', 'wind_speed_10m', 'precipitation'], signal),
  ]);
  const list = [r].flat();
  if (list.length !== cities.length) throw new Error('Comparación incompleta');
  // Los mismos valores combinados que muestra la pantalla principal
  return list.map((c, i) => {
    const m = models?.[i]; if (!m) return c;
    const hourly = blend(c.hourly, m, ['temperature_2m', 'wind_speed_10m']), top = (k: (typeof COMPARED)[number], pick = Math.max) => { const v = hourly[k].filter(has); return [v.length ? pick(...v) : null]; };
    return { ...c, hourly, current: { ...c.current, temperature_2m: hourly.temperature_2m[hourly.time.findIndex((t) => t.slice(0, 13) === c.current.time.slice(0, 13))] ?? c.current.temperature_2m },
      daily: { ...c.daily, temperature_2m_max: top('temperature_2m'), temperature_2m_min: top('temperature_2m', Math.min), precipitation_probability_max: top('precipitation_probability'), wind_speed_10m_max: top('wind_speed_10m') } };
  });
}

interface Hit { name: string; admin1?: string; admin2?: string; country?: string; latitude: number; longitude: number; population?: number }
/** Sin acentos ni mayúsculas, para comparar nombres */
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const regionOf = (h: Hit) => [h.admin2, h.admin1, h.country].filter((x, i, all): x is string => !!x && x !== h.name && all.indexOf(x) === i).join(', ');

/** Ordena por parecido del nombre, población y cercanía al lugar que se está viendo */
export function rankPlaces(hits: Hit[], q: string, near?: City): Place[] {
  const wanted = plain(q);
  const score = (h: Hit) => {
    const name = plain(h.name), km = near ? kilometers(near, { lat: h.latitude, lon: h.longitude }) : Infinity;
    return (name === wanted ? 3 : name.startsWith(wanted) ? 1.5 : 0) + Math.log10((h.population ?? 0) + 100) + 2.5 * Math.exp(-km / 600);
  };
  const out: Place[] = [];
  for (const h of hits.map((x) => ({ x, s: score(x) })).toSorted((a, b) => b.s - a.s).map((y) => y.x)) {
    const p = { name: h.name, lat: h.latitude, lon: h.longitude, region: regionOf(h) };
    // La base a veces repite un mismo pueblo con pocas cuadras de diferencia
    if (!out.some((o) => o.name === p.name && kilometers(o, p) < 8)) out.push(p);
  }
  return out;
}

/** Busca en todo el mundo. Acepta «San Carlos», «San Carlos, Mendoza» y «San Carlos Mendoza». */
export async function searchCities(q: string, near?: City, signal?: AbortSignal): Promise<Place[]> {
  const find = async (name: string, region = '') => {
    if (name.trim().length < 2) return [];
    const { results = [] } = await json<{ results?: Hit[] }>(`https://geocoding-api.open-meteo.com/v1/search?count=100&language=es&name=${encodeURIComponent(name.trim())}`, signal);
    const parts = plain(region).split(' ').filter(Boolean);
    return rankPlaces(results.filter((h) => { const where = plain([h.admin1, h.admin2, h.country].join(' ')); return parts.every((p) => where.includes(p)); }), name, near);
  };
  const comma = q.indexOf(',');
  if (comma > 0) return find(q.slice(0, comma), q.slice(comma + 1));
  const all = await find(q);
  if (all.length) return all;
  // Sin coma: probar si las últimas palabras son la provincia o el país
  const words = q.split(/\s+/);
  for (let i = words.length - 1; i > 0 && i >= words.length - 3; i--) { const some = await find(words.slice(0, i).join(' '), words.slice(i).join(' ')); if (some.length) return some; }
  return [];
}

const WMO: Record<number, string> = { 0: 'Despejado', 1: 'Casi despejado', 2: 'Parcialmente nublado', 3: 'Nublado', 45: 'Niebla', 48: 'Niebla con escarcha', 51: 'Llovizna leve', 53: 'Llovizna', 55: 'Llovizna intensa', 56: 'Llovizna helada', 57: 'Llovizna helada', 61: 'Lluvia leve', 63: 'Lluvia', 65: 'Lluvia fuerte', 66: 'Lluvia helada', 67: 'Lluvia helada', 71: 'Nevada leve', 73: 'Nevada', 75: 'Nevada fuerte', 77: 'Granos de nieve', 80: 'Chaparrones leves', 81: 'Chaparrones', 82: 'Chaparrones fuertes', 85: 'Chaparrones de nieve', 86: 'Chaparrones de nieve', 95: 'Tormenta', 96: 'Tormenta con granizo', 99: 'Tormenta con granizo' };
export const describe = (code: Num, day = false) => (code === 0 && day ? 'Soleado' : (WMO[code ?? -1] ?? 's/d'));
export const isSnow = (c: Num) => c !== null && ((c >= 71 && c <= 77) || c === 85 || c === 86);
export const isHail = (c: Num) => c === 96 || c === 99;

export const has = (v: Num | undefined): v is number => v !== null && v !== undefined && !Number.isNaN(v);
export const num = (v: Num | undefined, digits = 0) => (has(v) ? v.toLocaleString('es-AR', { maximumFractionDigits: digits }) : 's/d');
export const pick = (v: number, steps: [number, string][], last: string) => steps.find(([limit]) => v < limit)?.[1] ?? last;
export const uvLevel = (v: number) => pick(v, [[2.5, 'bajo'], [5.5, 'moderado'], [7.5, 'alto'], [10.5, 'muy alto']], 'extremo');
export const clock = (h: number) => `${String(h).padStart(2, '0')}:00`;
export const minutes = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
export function dateText(date: string, options: Intl.DateTimeFormatOptions) {
  const s = new Intl.DateTimeFormat('es-AR', { timeZone: 'UTC', ...options }).format(new Date(`${date}T12:00:00Z`));
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/** Hora local de la ciudad, no la del dispositivo: "2026-12-26T13:05…" */
export const localNow = (f: Forecast, now = Date.now()) => new Date(now + f.utc_offset_seconds * 1000).toISOString();

/** Las 24 horas de un día. Se ubican por hora, así un cambio de horario no corre los datos. */
export function dayValues<K extends string>(s: Series<K>, key: K, date: string): Num[] {
  const out: Num[] = Array(24).fill(null);
  s.time.forEach((t, i) => { if (t.startsWith(date)) out[Number(t.slice(11, 13))] = s[key]?.[i] ?? null; });
  return out;
}

/** "hoy a las 20 h" */
export const whenText = (iso: string, now: string) => `${iso.slice(0, 10) === now.slice(0, 10) ? 'hoy' : 'mañana'} a las ${Number(iso.slice(11, 13))}\u00a0h`;

/** El aviso más importante de las próximas 24 horas */
export function warning({ hourly: h }: Forecast, now: string, speedText = (v: Num) => `${num(v)} km/h`): string {
  const start = h.time.findIndex((t) => t.slice(0, 13) >= now.slice(0, 13));
  if (start < 0) return '';
  const find = (key: HourKey, test: (v: number) => boolean) => {
    for (let i = start; i < Math.min(start + 24, h.time.length); i++) { const v = h[key][i]; if (has(v) && test(v)) return i; }
    return -1;
  };
  const when = (i: number) => whenText(h.time[i], now);
  let i: number;
  if ((i = find('weather_code', isHail)) >= 0) return `Tormenta y posible granizo ${when(i)}`;
  if ((i = find('weather_code', (c) => c === 95)) >= 0) return `Posible tormenta ${when(i)}`;
  if ((i = find('wind_gusts_10m', (g) => g >= 70)) >= 0) return `Ráfagas de ${speedText(h.wind_gusts_10m[i])} ${when(i)}`;
  if ((i = find('temperature_2m', (t) => t >= 38)) >= 0) return `Calor extremo ${when(i)}`;
  return '';
}
