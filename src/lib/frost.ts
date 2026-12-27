import { has, type Forecast } from './weather.js';

/** Umbrales propios, sobre la temperatura a 2 m del pronóstico: a ras del suelo suele hacer más frío. */
export const FROST = 2, HARD = -3;
const AHEAD = 24;
export interface Frost { start: string; low: string; min: number; hours: number }

/** Primera helada posible en las próximas 24 horas, con la mínima y su hora */
export function findFrost({ hourly: h }: Forecast, now: string): Frost | null {
  const from = h.time.findIndex((t) => t.slice(0, 13) >= now.slice(0, 13)), v = h.temperature_2m;
  if (from < 0) return null;
  const end = Math.min(from + AHEAD, h.time.length), cold = (i: number) => { const t = v[i]; return has(t) && t <= FROST; };
  let start = from; while (start < end && !cold(start)) start++;
  if (start >= end) return null;
  let last = start, low = start;
  for (let i = start; i < end && cold(i); i++) { last = i; if (v[i]! < v[low]!) low = i; }
  return { start: h.time[start], low: h.time[low], min: v[low]!, hours: last - start + 1 };
}
export const frostTitle = (f: Frost) => (f.min <= HARD ? 'Helada fuerte' : 'Posible helada');
