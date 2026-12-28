import { has, json, type City, type Forecast, type Num } from './weather.js';

/** Modelos mundiales que se suman al de base. Cada uno lo calcula un servicio meteorológico distinto. */
export const MODELS = { ecmwf_ifs025: 'Europa (ECMWF)', gfs_seamless: 'EE. UU. (GFS)', icon_seamless: 'Alemania (ICON)', gem_seamless: 'Canadá (GEM)', ukmo_seamless: 'Reino Unido (UKMO)', meteofrance_seamless: 'Francia (ARPEGE)' } as const;
export type Model = keyof typeof MODELS;
const IDS = Object.keys(MODELS) as Model[];
/** Lo que se combina. Dirección del viento, tipo de clima y probabilidad de lluvia quedan del modelo de base. */
export const BLENDED = ['temperature_2m', 'apparent_temperature', 'dew_point_2m', 'relative_humidity_2m', 'wind_speed_10m', 'wind_gusts_10m'] as const;
type Hourly = Record<string, Num[]>;
/** Temperatura y lluvia de cada modelo, para mostrar cuánto coinciden */
export interface Members { names: string[]; temp: Num[][]; rain: Num[][] }

export function median(v: number[]) { const s = v.toSorted((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }

/**
 * Valor central entre los modelos, hora por hora: uno que se aparta mucho no lo arrastra.
 * El pronóstico de base sale de alguno de estos mismos modelos, así que solo cuenta cuando hay menos de tres.
 */
export const middle = (base: Num[], others: (Num[] | undefined)[]): Num[] => base.map((b, i) => { const o = others.map((x) => x?.[i]).filter(has), v = o.length < 3 && has(b) ? [b, ...o] : o; return v.length ? median(v) : null; });
const members = (key: string, models: Hourly) => IDS.map((m) => models[`${key}_${m}`]);

const WET = 0.2; // mm en una hora: menos que eso casi no se nota
/**
 * Probabilidad de lluvia: mitad la del pronóstico de base y mitad cuántos modelos ven lluvia a esa hora.
 * Si un modelo la pone una hora antes o después cuenta la mitad, porque el horario exacto es lo más difícil de acertar.
 */
export function rainChance(base: Num[], rain: (Num[] | undefined)[]): Num[] {
  return base.map((b, i) => {
    const votes = rain.flatMap((r) => { if (!has(r?.[i])) return []; const wet = (j: number) => (r[j] ?? 0) >= WET; return [wet(i) ? 1 : wet(i - 1) || wet(i + 1) ? 0.5 : 0]; });
    if (votes.length < 3) return b;
    const share = (100 * votes.reduce<number>((a, v) => a + v, 0)) / votes.length;
    return Math.round(has(b) ? (b + share) / 2 : share);
  });
}

export function blend<T extends object>(base: T, models: Hourly | null, keys: readonly string[] = BLENDED): T {
  if (!models) return base;
  const b = base as Hourly, out: Hourly = { ...b };
  for (const k of keys) if (b[k]) out[k] = middle(b[k], members(k, models));
  if (b.precipitation_probability) out.precipitation_probability = rainChance(b.precipitation_probability, members('precipitation', models));
  if (out.wind_gusts_10m && out.wind_speed_10m) out.wind_gusts_10m = out.wind_gusts_10m.map((g, i) => { const w = out.wind_speed_10m[i]; return has(g) && has(w) ? Math.max(g, w) : g; });
  return { ...base, ...out };
}

export async function fetchModels(query: string, keys: readonly string[], signal?: AbortSignal): Promise<Hourly | null> {
  // Es una mejora: si falla, la app sigue con el pronóstico de base
  return fetchModelsFor(query, keys, signal).then((r) => r?.[0] ?? null);
}
/** Lo mismo para varias ciudades en un solo pedido */
export async function fetchModelsFor(query: string, keys: readonly string[], signal?: AbortSignal): Promise<Hourly[] | null> {
  type R = { hourly: Hourly };
  return json<R | R[]>(`https://api.open-meteo.com/v1/forecast?${query}&hourly=${keys}&models=${IDS}`, signal).then((r) => [r].flat().map((x) => x.hourly), () => null);
}

/** Máximas y mínimas a partir de las horas ya combinadas, para que coincidan con la curva */
export function withDaily(f: Forecast): Forecast {
  const day = (key: 'temperature_2m' | 'wind_speed_10m' | 'precipitation_probability', pick: (...v: number[]) => number, old: Num[]) => f.daily.time.map((d, i) => { const v = f.hourly[key].filter((x, j) => f.hourly.time[j].startsWith(d) && has(x)) as number[]; return v.length >= 23 ? pick(...v) : old[i]; });
  return { ...f, daily: { ...f.daily, temperature_2m_max: day('temperature_2m', Math.max, f.daily.temperature_2m_max), temperature_2m_min: day('temperature_2m', Math.min, f.daily.temperature_2m_min), wind_speed_10m_max: day('wind_speed_10m', Math.max, f.daily.wind_speed_10m_max), precipitation_probability_max: day('precipitation_probability', Math.max, f.daily.precipitation_probability_max) } };
}

export function combine(f: Forecast, models: Hourly | null): Forecast {
  if (!models) return f;
  const temp = members('temperature_2m', models), rain = members('precipitation', models), on = IDS.map((_, i) => temp[i]?.some(has) ?? false), keep = <T,>(v: T[]) => v.filter((_, i) => on[i]);
  if (!on.some(Boolean)) return f;
  const fill = (v: Num[] | undefined) => v ?? f.hourly.time.map(() => null);
  return withDaily({ ...f, hourly: blend(f.hourly, models), members: { names: keep(IDS.map((m) => MODELS[m])), temp: keep(temp).map(fill), rain: keep(rain).map(fill) } });
}

/** Milímetros del día según el modelo que menos y el que más lluvia prevé */
export function rainRange(f: Forecast, date: string): [number, number] | null {
  const at = f.hourly.time.flatMap((t, i) => (t.startsWith(date) ? [i] : [])), totals = (f.members?.rain ?? []).flatMap((r) => { const v = at.map((i) => r[i]).filter(has); return v.length >= 23 ? [v.reduce((a, x) => a + x, 0)] : []; });
  return totals.length < 3 ? null : [Math.min(...totals), Math.max(...totals)];
}

/** Temperatura de ahora en varias ciudades, combinada */
export async function fetchCurrent(cities: City[], signal?: AbortSignal): Promise<Num[]> {
  const where = `latitude=${cities.map((c) => c.lat)}&longitude=${cities.map((c) => c.lon)}&forecast_hours=1&hourly=temperature_2m`;
  type R = { hourly: Hourly };
  const get = (q: string) => json<R | R[]>(`https://api.open-meteo.com/v1/forecast?${q}`, signal).then((r) => [r].flat());
  const [base, models] = await Promise.all([get(where), get(`${where}&models=${IDS}`).catch(() => null)]);
  return base.map((b, i) => blend(b.hourly, models?.[i]?.hourly ?? null, ['temperature_2m']).temperature_2m[0] ?? null);
}

/* ---------- Corrección con una medición real ---------- */
export interface Observation { id?: string; name: string; lat: number; lon: number; elevation: number; time: number; temp: number; dew: number | null }
/** `offsets`: ajuste aprendido de la última semana para cada hora UTC del día (ver skill.ts) */
export interface Correction { id?: string; lat: number; lon: number; elevation: number; offsets?: number[]; station: string; km: number; time: number; measured: number; temp: number; dew: number }

const LIMIT = 7, FADE = 6; // grados como mucho, y horas que tarda en apagarse
export const kilometers = (a: Pick<City, 'lat' | 'lon'>, b: Pick<City, 'lat' | 'lon'>) => Math.hypot((a.lat - b.lat) * 111, (((((a.lon - b.lon + 180) % 360) + 360) % 360) - 180) * 111 * Math.cos((a.lat * Math.PI) / 180));

const askStation = ({ lat, lon }: Pick<City, 'lat' | 'lon'>, signal?: AbortSignal) => json<{ observation: Observation | null }>(`./api/observation?lat=${lat.toFixed(1)}&lon=${lon.toFixed(1)}`, signal).then((r) => r.observation);
/** Compara lo que midió la estación más cercana con lo que el pronóstico decía para esa estación y esa hora */
export async function fetchCorrection({ lat, lon }: Pick<City, 'lat' | 'lon'>, signal?: AbortSignal, station = askStation): Promise<Correction | null> {
  const o = await station({ lat, lon }, signal);
  if (!o) return null;
  const keys = ['temperature_2m', 'dew_point_2m'], where = `latitude=${o.lat}&longitude=${o.lon}&elevation=${o.elevation}&past_hours=3&forecast_hours=2&timeformat=unixtime&timezone=GMT`;
  const [base, models] = await Promise.all([json<{ hourly: Hourly & { time: number[] } }>(`https://api.open-meteo.com/v1/forecast?${where}&hourly=${keys}`, signal), fetchModels(where, keys, signal)]);
  const h = blend(base.hourly, models, keys), at = (v: Num[]) => { const i = h.time.findLastIndex((t) => t <= o.time), a = v[i], b = v[i + 1] ?? a; return has(a) && has(b) ? a + ((b - a) * (o.time - h.time[i])) / 3600 : null; };
  const temp = at(h.temperature_2m), dew = at(h.dew_point_2m);
  return has(temp) ? { id: o.id, lat: o.lat, lon: o.lon, elevation: o.elevation, station: o.name, km: kilometers({ lat, lon }, o), time: o.time, measured: o.temp, temp: o.temp - temp, dew: has(dew) && has(o.dew) ? o.dew - dew : 0 } : null;
}

/** Cuánto pesa la corrección: todo al momento de medir y en la estación, y cada vez menos con las horas y la distancia */
export const weight = (c: Correction, time: number) => Math.exp(-Math.abs(time - c.time) / 3600 / FADE) * Math.exp(-c.km / 50);
const humidity = (t: number, d: number) => { const e = (x: number) => Math.exp((17.625 * x) / (243.04 + x)); return Math.min(100, Math.max(1, (100 * e(d)) / e(t))); };
/** Ajuste aprendido para un momento, entre las dos horas más cercanas */
export function offsetAt(offsets: number[] | undefined, time: number) {
  if (!offsets?.length) return 0;
  const h = (time % 86400) / 3600, i = Math.floor(h);
  return offsets[i] + (offsets[(i + 1) % 24] - offsets[i]) * (h - i);
}
/** El error habitual de cada hora vale para todos los días; la diferencia de este momento, solo para las próximas horas */
export const shift = (c: Correction, time: number) => offsetAt(c.offsets, time) * Math.exp(-c.km / 50) + Math.max(-LIMIT, Math.min(LIMIT, c.temp - offsetAt(c.offsets, c.time))) * weight(c, time);

export function correct<T extends object>(hourly: T, times: number[], c: Correction | null | undefined): T {
  if (!c) return hourly;
  const h = hourly as Hourly, dewShift = Math.max(-LIMIT, Math.min(LIMIT, c.dew));
  const add = (v: Num[], by: (t: number) => number) => v.map((x, i) => (has(x) ? x + by(times[i]) : x));
  const temp = add(h.temperature_2m, (t) => shift(c, t)), out: Hourly = { temperature_2m: temp };
  if (h.apparent_temperature) out.apparent_temperature = add(h.apparent_temperature, (t) => shift(c, t));
  if (h.dew_point_2m && h.relative_humidity_2m) {
    const dew = add(h.dew_point_2m, (t) => dewShift * weight(c, t)).map((d, i) => { const t = temp[i]; return has(d) && has(t) ? Math.min(d, t) : d; });
    out.dew_point_2m = dew;
    // Lejos de la medición no hay nada que corregir: queda la humedad del pronóstico
    out.relative_humidity_2m = h.relative_humidity_2m.map((r, i) => { const t = temp[i], d = dew[i]; return (weight(c, times[i]) > 0.02 || Math.abs(shift(c, times[i])) > 0.1) && has(t) && has(d) ? humidity(t, d) : r; });
  }
  return { ...hourly, ...out };
}
export function correctForecast(f: Forecast, c: Correction | null | undefined): Forecast {
  return c ? withDaily({ ...f, hourly: correct(f.hourly, f.hourly.time.map((t) => Date.parse(`${t}Z`) / 1000 - f.utc_offset_seconds), c) }) : f;
}
