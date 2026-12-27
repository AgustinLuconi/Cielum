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
  const where = `latitude=${lat}&longitude=${lon}&timezone=auto`;
  const [forecast, air] = await Promise.all([
    json<Forecast>(`https://api.open-meteo.com/v1/forecast?${where}&forecast_days=10&hourly=${HOURLY}&daily=${DAILY},sunrise,sunset`, signal),
    // Si falla la calidad del aire, el resto de la app sigue andando
    json<Air>(`https://air-quality-api.open-meteo.com/v1/air-quality?${where}&forecast_days=5&hourly=${AIR}`, signal).catch(() => null),
  ]);
  return { forecast, air };
}

/** Temperatura actual de varias ciudades en un solo pedido */
export async function fetchCurrent(cities: City[], signal?: AbortSignal): Promise<Num[]> {
  interface Now { current: { temperature_2m: Num } }
  const r = await json<Now | Now[]>(`https://api.open-meteo.com/v1/forecast?latitude=${cities.map((c) => c.lat)}&longitude=${cities.map((c) => c.lon)}&current=temperature_2m`, signal);
  return [r].flat().map((x) => x.current.temperature_2m);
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
  const r = await json<Compared | Compared[]>(`https://api.open-meteo.com/v1/forecast?latitude=${cities.map((c) => c.lat)}&longitude=${cities.map((c) => c.lon)}&timezone=auto&forecast_days=1&current=temperature_2m&hourly=${COMPARED}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max,uv_index_max`, signal);
  const list = [r].flat();
  if (list.length !== cities.length) throw new Error('Comparación incompleta');
  return list;
}

export async function searchCities(q: string, signal?: AbortSignal): Promise<Place[]> {
  interface Hit { name: string; admin1?: string; country?: string; latitude: number; longitude: number }
  const { results = [] } = await json<{ results?: Hit[] }>(`https://geocoding-api.open-meteo.com/v1/search?count=8&language=es&name=${encodeURIComponent(q)}`, signal);
  return results.map((c) => ({ name: c.name, lat: c.latitude, lon: c.longitude, region: [c.admin1, c.country].filter(Boolean).join(', ') }));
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
  if ((i = find('temperature_2m', (t) => t <= 0)) >= 0) return `Posible helada ${when(i)}`;
  return '';
}
