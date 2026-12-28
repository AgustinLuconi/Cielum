import { kilometers, type Observation } from '../src/lib/blend.js';
import type { Reading } from '../src/lib/skill.js';

export interface Metar { icaoId?: string; obsTime?: number; temp?: number | null; dewp?: number | null; lat?: number; lon?: number; elev?: number; name?: string }
const MAX_KM = 45, MAX_AGE = 100 * 60;

/** La estación más cercana con una medición reciente. Se descartan valores imposibles. */
export function nearest(list: Metar[], at: { lat: number; lon: number }, now = Date.now()): Observation | null {
  const usable = list.flatMap((m) => {
    if (typeof m.temp !== 'number' || Math.abs(m.temp) > 60 || typeof m.lat !== 'number' || typeof m.lon !== 'number' || typeof m.obsTime !== 'number') return [];
    const age = now / 1000 - m.obsTime, km = kilometers(at, { lat: m.lat, lon: m.lon });
    if (age > MAX_AGE || age < -600 || km > MAX_KM) return [];
    // "Mendoza/Plumerillo Arpt, M, AR" -> "Mendoza/Plumerillo"
    return [{ km, o: { id: m.icaoId, name: (m.name ?? 'Estación').split(',')[0].replace(/ (Arpt|Airport|Intl|Aero)\b.*/, ''), lat: m.lat, lon: m.lon, elevation: m.elev ?? 0, time: m.obsTime, temp: m.temp, dew: typeof m.dewp === 'number' && m.dewp <= m.temp ? m.dewp : null } }];
  });
  return usable.toSorted((a, b) => a.km - b.km)[0]?.o ?? null;
}

/** Temperaturas en orden, sin repetidas ni valores imposibles */
export const readings = (list: Metar[]): Reading[] => [...new Map(list.flatMap((m) => (typeof m.obsTime === 'number' && typeof m.temp === 'number' && Math.abs(m.temp) <= 60 ? [[m.obsTime, m.temp] as Reading] : [])))].toSorted((a, b) => a[0] - b[0]);

async function metar(query: string): Promise<Metar[]> {
  const r = await fetch(`https://aviationweather.gov/api/data/metar?${query}&format=json`, { headers: { 'user-agent': 'Cielum (https://github.com/AgustinLuconi/Cielum)' }, signal: AbortSignal.timeout(9000) });
  if (!r.ok) throw new Error(`Error ${r.status}`);
  return r.status === 204 ? [] : ((await r.json()) as Metar[]);
}
export async function stationNear({ lat, lon }: { lat: number; lon: number }): Promise<Observation | null> {
  const side = 0.45, wide = side / Math.cos((lat * Math.PI) / 180), box = [lat - side, Math.max(-180, lon - wide), lat + side, Math.min(180, lon + wide)].map((v) => v.toFixed(2));
  return nearest(await metar(`bbox=${box}`), { lat, lon });
}
export const lastWeek = async (id: string) => readings(await metar(`ids=${id}&hours=168`));
