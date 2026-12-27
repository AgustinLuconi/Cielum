import { blend, BLENDED, fetchModels } from './blend';
import { placeText } from './location';
import { json, type City, type Num } from './weather';

/** Grilla de puntos de pronóstico alrededor de la ciudad, que queda justo en el centro */
export const SIDE = 11;
const HALF = 3.5 / 360; // mitad del lado, en unidades Mercator (unos 330 km en Mendoza)
export const HOURS = 24;
const DRY = 0.2; // mm por hora: menos que esto casi no se nota

const toY = (lat: number) => 0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / (2 * Math.PI);
const toLat = (y: number) => (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90;
const wrap = (lon: number) => ((((lon + 180) % 360) + 360) % 360) - 180;

export function rainGrid({ lat, lon }: City) {
  const steps = Array.from({ length: SIDE }, (_, i) => (i / (SIDE - 1)) * 2 - 1), y = toY(Math.max(-75, Math.min(75, lat)));
  const lats = steps.map((s) => toLat(y + s * HALF)), lons = steps.map((s) => lon + s * HALF * 360);
  const [n, s, w, e] = [lats[0], lats[SIDE - 1], lons[0], lons[SIDE - 1]];
  return { points: lats.flatMap((a) => lons.map((b) => ({ lat: a, lon: wrap(b) }))), corners: [[w, n], [e, n], [e, s], [w, s]] as [[number, number], [number, number], [number, number], [number, number]] };
}

/** Una grilla por hora de cada dato. u y v: hacia dónde va el viento (este y norte), en km/h */
export interface Fields { times: number[]; rain: Float32Array[]; temp: Float32Array[]; wind: Float32Array[]; u: Float32Array[]; v: Float32Array[] }

export async function fetchFields(city: City, signal?: AbortSignal): Promise<Fields> {
  interface Point { hourly: { time: number[] } & Record<'precipitation' | 'temperature_2m' | 'wind_speed_10m' | 'wind_direction_10m', Num[]> }
  const { points } = rainGrid(city), list = (k: 'lat' | 'lon') => points.map((p) => p[k].toFixed(2)).join();
  const r = await json<Point[]>(`https://api.open-meteo.com/v1/forecast?latitude=${list('lat')}&longitude=${list('lon')}&hourly=precipitation,temperature_2m,wind_speed_10m,wind_direction_10m&forecast_hours=${HOURS}&timeformat=unixtime&timezone=GMT`, signal);
  if (r.length !== points.length) throw new Error('Grilla incompleta');
  const { time } = r[0].hourly, make = (get: (p: Point['hourly'], h: number) => number) => time.map((_, h) => Float32Array.from(r, (p) => get(p.hourly, h)));
  // La dirección que informa el pronóstico es de dónde viene el viento
  const push = (p: Point['hourly'], h: number, f: (a: number) => number) => -(p.wind_speed_10m[h] ?? 0) * f(((p.wind_direction_10m[h] ?? 0) * Math.PI) / 180);
  return { times: time, rain: make((p, h) => p.precipitation[h] ?? 0), temp: make((p, h) => p.temperature_2m[h] ?? 0), wind: make((p, h) => p.wind_speed_10m[h] ?? 0), u: make((p, h) => push(p, h, Math.sin)), v: make((p, h) => push(p, h, Math.cos)) };
}

export const CENTER = (SIDE * SIDE - 1) / 2;
/** "las 20 h" o "las 9 h de mañana" */
export function hourText(times: number[], i: number, offset: number) {
  const at = (k: number) => new Date((times[k] + offset) * 1000);
  return `las ${at(i).getUTCHours()}\u00a0h${at(i).getUTCDate() === at(0).getUTCDate() ? '' : ' de mañana'}`;
}
/** Resumen en una frase de lo que muestra el mapa */
export function rainText(mm: number[], times: number[], nearby: boolean, place: string, offset: number) {
  const here = placeText(place), wet = mm.map((v) => v >= DRY), start = wet.indexOf(true), hour = (i: number) => hourText(times, i, offset);
  if (start === 0) { const end = wet.indexOf(false); return end > 0 ? `Lluvia en ${here} hasta cerca de ${hour(end)}` : `Lluvia en ${here} durante las próximas ${HOURS} horas`; }
  if (start > 0) return `La lluvia llega a ${here} cerca de ${hour(start)}`;
  return nearby ? `Lluvia en la zona, pero no se espera en ${here}` : `Sin lluvia en la zona en las próximas ${HOURS} horas`;
}
export const rainNearby = (f: Pick<Fields, 'rain'>) => f.rain.some((g) => g.some((v) => v >= DRY));

const POINT = ['precipitation', 'precipitation_probability', 'temperature_2m', 'apparent_temperature', 'dew_point_2m', 'relative_humidity_2m', 'wind_speed_10m', 'wind_direction_10m', 'wind_gusts_10m'] as const;
export type Spot = { offset: number; times: number[] } & Record<(typeof POINT)[number], Num[]>;
/** Pronóstico de un punto exacto, sin promediar con los de alrededor */
export async function fetchSpot({ lat, lon }: City, signal?: AbortSignal): Promise<Spot> {
  const where = `latitude=${lat}&longitude=${lon}&forecast_hours=${HOURS}&timeformat=unixtime&timezone=auto`;
  const [r, models] = await Promise.all([json<{ utc_offset_seconds: number; hourly: { time: number[] } & Record<(typeof POINT)[number], Num[]> }>(`https://api.open-meteo.com/v1/forecast?${where}&hourly=${POINT}`, signal), fetchModels(where, [...BLENDED, 'precipitation'], signal)]);
  const { time, ...values } = blend(r.hourly, models);
  return { offset: r.utc_offset_seconds, times: time, ...values };
}
/** Si el punto cae bien adentro de la grilla ya cargada, no hace falta pedir otra */
export function insideGrid(center: City, p: City) {
  const lon = Math.abs(wrap(p.lon - center.lon)) / (HALF * 360), y = Math.abs(toY(p.lat) - toY(center.lat)) / HALF;
  return lon < 0.65 && y < 0.65;
}

type RGBA = [number, number, number, number];
type Ramp = [number, ...RGBA][];
// valor -> color y opacidad
export const RAMPS = {
  rain: [[0.1, 120, 190, 245, 0], [0.5, 96, 170, 240, 0.55], [2, 40, 110, 215, 0.72], [6, 92, 60, 190, 0.8], [15, 190, 40, 140, 0.88]],
  wind: [[0, 90, 170, 185, 0.1], [20, 60, 160, 170, 0.4], [40, 235, 190, 70, 0.55], [65, 235, 110, 50, 0.65], [95, 160, 45, 130, 0.75]],
  temp: [[-10, 70, 90, 200, 0.62], [5, 80, 165, 230, 0.58], [16, 130, 205, 170, 0.52], [25, 245, 205, 95, 0.56], [33, 238, 125, 50, 0.62], [42, 185, 35, 45, 0.7]],
} satisfies Record<string, Ramp>;
export type Layer = keyof typeof RAMPS;

export function colorAt(ramp: Ramp, v: number): RGBA {
  const i = ramp.findIndex(([limit]) => v < limit);
  if (i <= 0) return (i === 0 ? ramp[0] : ramp[ramp.length - 1]).slice(1) as RGBA;
  const [a, ...from] = ramp[i - 1], [b, ...to] = ramp[i], t = (v - a) / (b - a);
  return from.map((x, k) => x + (to[k] - x) * t) as RGBA;
}
export const gradient = (ramp: Ramp) => `linear-gradient(90deg,${ramp.map(([v, r, g, b]) => `rgb(${r},${g},${b}) ${((v - ramp[0][0]) / (ramp[ramp.length - 1][0] - ramp[0][0])) * 100}%`)})`;

/** Los valores de una hora; admite decimales, para animar entre horas */
export function atHour(frames: Float32Array[], at: number): Float32Array {
  const hour = Math.max(0, Math.min(frames.length - 1, at)), a = frames[Math.floor(hour)], b = frames[Math.min(frames.length - 1, Math.floor(hour) + 1)], t = hour % 1;
  return a.map((v, i) => v + (b[i] - v) * t);
}
/** Valor en un punto de la grilla, con x e y de 0 a 1 */
export function sample(grid: Float32Array, x: number, y: number) {
  const gx = Math.max(0, Math.min(0.9999, x)) * (SIDE - 1), gy = Math.max(0, Math.min(0.9999, y)) * (SIDE - 1), i = Math.floor(gx), j = Math.floor(gy), s = gx - i, t = gy - j, o = j * SIDE + i;
  return (grid[o] * (1 - s) + grid[o + 1] * s) * (1 - t) + (grid[o + SIDE] * (1 - s) + grid[o + SIDE + 1] * s) * t;
}

export const SIZE = 160;
// Interpolación Catmull-Rom: suave, y exacta en cada punto de la grilla
const WEIGHTS = Array.from({ length: SIZE }, (_, p) => {
  const x = (p / (SIZE - 1)) * (SIDE - 1), i = Math.min(SIDE - 2, Math.floor(x)), t = x - i, at = (k: number) => Math.max(0, Math.min(SIDE - 1, k));
  return [[at(i - 1), (-t + 2 * t * t - t ** 3) / 2], [i, (2 - 5 * t * t + 3 * t ** 3) / 2], [i + 1, (t + 4 * t * t - 3 * t ** 3) / 2], [at(i + 2), (t ** 3 - t * t) / 2]];
});

/** Pinta una grilla con sus colores, suavizada y con los bordes difuminados */
export function paint(ctx: CanvasRenderingContext2D, grid: Float32Array, ramp: Ramp) {
  const img = ctx.createImageData(SIZE, SIZE), edge = (p: number) => Math.min(1, Math.min(p, SIZE - 1 - p) / (SIZE * 0.08));
  for (let y = 0; y < SIZE; y++) {
    const row = Array.from({ length: SIDE }, (_, c) => WEIGHTS[y].reduce((s, [r, w]) => s + grid[r * SIDE + c] * w, 0));
    for (let x = 0; x < SIZE; x++) {
      const [r, g, b, alpha] = colorAt(ramp, WEIGHTS[x].reduce((s, [c, w]) => s + row[c] * w, 0)), o = (y * SIZE + x) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = b; img.data[o + 3] = alpha * 255 * Math.min(edge(x), edge(y));
    }
  }
  ctx.putImageData(img, 0, 0);
}
