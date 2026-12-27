import { has, isHail, localNow, num, whenText, type City, type Forecast, type HourKey } from './weather.js';
import { findZonda, zondaWhen } from './zonda.js';

export type Kind = 'granizo' | 'tormenta' | 'rafagas' | 'zonda';
/** `key` identifica el episodio: cada uno se avisa una sola vez */
export interface Notice { kind: Kind; key: string; title: string; body: string }

const STORM_AHEAD = 12, ZONDA_AHEAD = 24, NIGHT_AHEAD = 3, GUST = 70;

/** Lo que merece un aviso al celular. De 23 a 7 h solo avisa lo que empieza en menos de 3 horas. */
export function notices(f: Forecast, city: City, time = Date.now()): Notice[] {
  const h = f.hourly, now = localNow(f, time), start = h.time.findIndex((t) => t.slice(0, 13) >= now.slice(0, 13)), clock = Number(now.slice(11, 13));
  if (start < 0) return [];
  const night = clock >= 23 || clock < 7, reach = (hours: number) => start + (night ? NIGHT_AHEAD : hours);
  const find = (key: HourKey, test: (v: number) => boolean) => h[key].findIndex((v, i) => i >= start && i <= reach(STORM_AHEAD) && has(v) && test(v));
  const place = city.name === 'Mi ubicación' ? 'Tu zona' : city.name, out: Notice[] = [];
  const add = (kind: Kind, iso: string, title: string, body: string) => out.push({ kind, key: `${kind}:${iso.slice(0, 10)}`, title, body: `${place}: ${body}` });

  const hail = find('weather_code', (c) => isHail(c)), storm = find('weather_code', (c) => c >= 95);
  if (hail >= 0) add('granizo', h.time[hail], 'Tormenta y posible granizo', `${whenText(h.time[hail], now)}. Guardá el auto y evitá salir.`);
  else if (storm >= 0) add('tormenta', h.time[storm], 'Posible tormenta', `${whenText(h.time[storm], now)}. Alejate de árboles y espacios abiertos.`);

  const zonda = findZonda(f, city, now);
  if (zonda && h.time.indexOf(zonda.start) <= reach(ZONDA_AHEAD)) add('zonda', zonda.start, 'Posible viento Zonda', `${zondaWhen(zonda, now)}, ráfagas de ${num(zonda.gust)} km/h. Cerrá todo y no prendas fuego.`);

  const gust = find('wind_gusts_10m', (g) => g >= GUST);
  if (gust >= 0 && !out.length) add('rafagas', h.time[gust], `Ráfagas de ${num(h.wind_gusts_10m[gust])} km/h`, `${whenText(h.time[gust], now)}. Asegurá lo que se pueda volar.`);
  return out;
}
