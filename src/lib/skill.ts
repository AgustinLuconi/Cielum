import { MODELS, median, type Correction, type Model } from './blend.js';
import { has, json, type Num } from './weather.js';

/** Medición de la estación: segundos unix y temperatura */
export type Reading = [time: number, temp: number];
export interface Skill {
  days: number; samples: number;
  /** Error promedio, en grados, del pronóstico hecho un día antes */
  own: number; plain: number; models: { name: string; error: number }[];
  /** Cuánto sumar a cada hora UTC del día; vacío si no mejoraba */
  offsets: number[];
}
const HOUR = 3600, DAY = 24 * HOUR, WIDTH = 3, CAUTION = 3, MAX = 5, MIN_SAMPLES = 72;
const mean = (v: number[]) => v.reduce((a, x) => a + x, 0) / v.length;
const hourOf = (t: number) => (t % DAY) / HOUR;

/** Valor de una serie horaria en un momento cualquiera */
function at(times: number[], v: Num[], t: number): Num {
  const i = Math.floor((t - times[0]) / HOUR), a = v[i], b = v[i + 1], k = (t - times[i]) / HOUR;
  return has(a) && (k === 0 || has(b)) ? a + (k === 0 ? 0 : (b! - a) * k) : null;
}
/** Error habitual a una hora del día, con las horas vecinas. Con pocos datos se queda corto a propósito. */
function usual(errors: { t: number; e: number }[], hour: number) {
  let sum = 0, total = CAUTION;
  for (const { t, e } of errors) { const d = Math.abs(hourOf(t) - hour), w = 1 - Math.min(d, 24 - d) / WIDTH; if (w > 0) { sum += w * e; total += w; } }
  return Math.max(-MAX, Math.min(MAX, sum / total));
}

/** Compara lo pronosticado un día antes con lo medido */
export function measure(times: number[], forecasts: Partial<Record<Model, Num[]>>, readings: Reading[]): Skill | null {
  const series = (Object.keys(MODELS) as Model[]).flatMap((m) => (forecasts[m]?.some(has) ? [{ name: MODELS[m] as string, v: forecasts[m] }] : []));
  // Solo momentos en los que están todos: si no, la comparación no sería pareja
  const rows = readings.flatMap(([t, temp]) => { const f = series.map((s) => at(times, s.v, t)); return f.length >= 3 && f.every(has) ? [{ t, temp, f: f as number[] }] : []; });
  if (rows.length < MIN_SAMPLES) return null;
  const errors = rows.map((r) => ({ t: r.t, e: r.temp - median(r.f), day: Math.floor((r.t - rows[0].t) / DAY) })), days = new Set(errors.map((e) => e.day)).size;
  const plain = mean(errors.map((x) => Math.abs(x.e)));
  // Cada día se corrige con lo aprendido de los otros: así no se juzga con los mismos datos con los que aprendió
  const others = Map.groupBy(errors, (e) => e.day), learned = mean([...others].flatMap(([d, list]) => { const rest = errors.filter((e) => e.day !== d); return list.map((x) => Math.abs(x.e - usual(rest, hourOf(x.t)))); }));
  const useful = learned < plain * 0.97;
  return {
    days, samples: rows.length, own: useful ? learned : plain, plain, offsets: useful ? Array.from({ length: 24 }, (_, h) => usual(errors, h)) : [],
    models: series.map((s, k) => ({ name: s.name, error: mean(rows.map((r) => Math.abs(r.temp - r.f[k]))) })).toSorted((a, b) => a.error - b.error),
  };
}

const askHistory = (id: string, signal?: AbortSignal) => json<{ readings: Reading[] }>(`./api/history?id=${id}`, signal).then((r) => r.readings);
export async function fetchSkill(c: Pick<Correction, 'id' | 'lat' | 'lon' | 'elevation'>, signal?: AbortSignal, history = askHistory): Promise<Skill | null> {
  const ids = Object.keys(MODELS) as Model[], key = 'temperature_2m_previous_day1';
  const [readings, { hourly }] = await Promise.all([
    history(c.id!, signal),
    json<{ hourly: { time: number[] } & Record<string, Num[]> }>(`https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${c.lat}&longitude=${c.lon}&elevation=${c.elevation}&past_days=7&forecast_days=1&timeformat=unixtime&timezone=GMT&hourly=${key}&models=${ids}`, signal),
  ]);
  return measure(hourly.time, Object.fromEntries(ids.map((m) => [m, hourly[`${key}_${m}`]])), readings);
}
