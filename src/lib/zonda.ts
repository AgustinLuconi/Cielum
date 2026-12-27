import { has, type City, type Forecast, type HourKey, type Num } from './weather.js'; // la extensión hace falta en el servidor

/*
 * Señales de viento Zonda en superficie, inspiradas en el "método de los tres puntos" que usan los
 * estudios de San Juan y Mendoza (Geoacta 40(1), 2015): viento desde la cordillera, con ráfagas,
 * junto con un aumento de temperatura y una caída de la humedad.
 * Los umbrales son propios y orientativos: no es el criterio del Servicio Meteorológico Nacional.
 */
const GUST = 40, HUMIDITY = 30, WARMER = 3, DRIER = 4, AHEAD = 72;

/** Cuyo y alrededores, al este de la cordillera */
export const zondaRegion = ({ lat, lon }: City) => lat > -38 && lat < -28 && lon > -70.1 && lon < -66;

const median = (v: number[]) => { const s = v.toSorted((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

export interface Zonda { start: string; end: string; hours: number; gust: number; humidity: number; temp: number; warmer: number }

/** Primer episodio posible en las próximas 72 horas */
export function findZonda({ hourly: h }: Forecast, city: City, now: string): Zonda | null {
  const start = h.time.findIndex((t) => t.slice(0, 13) >= now.slice(0, 13));
  if (!zondaRegion(city) || start < 0) return null;
  // Compara con la misma hora de los otros días del pronóstico
  const unusual = (key: HourKey, i: number) => {
    const v: Num = h[key][i], others = h.time.flatMap((t, j) => (j !== i && t.slice(11) === h.time[i].slice(11) && has(h[key][j]) ? [h[key][j] as number] : []));
    return has(v) && others.length > 3 ? v - median(others) : 0;
  };
  const sign = (i: number) => {
    const dir = h.wind_direction_10m[i], gust = h.wind_gusts_10m[i], hum = h.relative_humidity_2m[i];
    return has(dir) && dir >= 225 && dir <= 340 && has(gust) && gust >= GUST && has(hum) && hum <= HUMIDITY && unusual('temperature_2m', i) >= WARMER && unusual('dew_point_2m', i) <= -DRIER;
  };
  const last = Math.min(start + AHEAD, h.time.length);
  for (let i = start; i < last; i++) {
    if (!sign(i)) continue;
    let j = i; while (j + 1 < h.time.length && sign(j + 1)) j++;
    if (j === i) continue; // una hora suelta no alcanza
    const cut = (key: HourKey) => h[key].slice(i, j + 1).filter(has), temps = cut('temperature_2m'), hot = i + temps.indexOf(Math.max(...temps));
    return { start: h.time[i], end: h.time[j], hours: j - i + 1, gust: Math.max(...cut('wind_gusts_10m')), humidity: Math.min(...cut('relative_humidity_2m')), temp: h.temperature_2m[hot]!, warmer: unusual('temperature_2m', hot) };
  }
  return null;
}

/** "hoy de 14 a 20 h" o "desde mañana a las 18 h hasta el lunes a las 3 h" */
export function zondaWhen(z: Zonda, now: string) {
  const day = (iso: string) => Math.round((Date.parse(`${iso.slice(0, 10)}T00:00Z`) - Date.parse(`${now.slice(0, 10)}T00:00Z`)) / 864e5);
  const name = (iso: string) => ['hoy', 'mañana'][day(iso)] ?? `el ${new Intl.DateTimeFormat('es-AR', { weekday: 'long', timeZone: 'UTC' }).format(new Date(`${iso.slice(0, 10)}T12:00Z`))}`;
  const finish = new Date(Date.parse(`${z.end}Z`) + 36e5).toISOString(), from = Number(z.start.slice(11, 13)), to = Number(finish.slice(11, 13));
  return day(z.start) === day(finish) ? `${name(z.start)} de ${from} a ${to}\u00a0h` : to === 0 ? `${name(z.start)} de ${from} a 24\u00a0h` : `desde ${name(z.start)} a las ${from}\u00a0h hasta ${name(finish)} a las ${to}\u00a0h`;
}
