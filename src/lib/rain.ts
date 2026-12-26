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

export interface Rain { times: number[]; frames: Float32Array[] }

export async function fetchRain(city: City, signal?: AbortSignal): Promise<Rain> {
  interface Point { hourly: { time: number[]; precipitation: Num[] } }
  const { points } = rainGrid(city), list = (k: 'lat' | 'lon') => points.map((p) => p[k].toFixed(2)).join();
  const r = await json<Point[]>(`https://api.open-meteo.com/v1/forecast?latitude=${list('lat')}&longitude=${list('lon')}&hourly=precipitation&forecast_hours=${HOURS}&timeformat=unixtime&timezone=GMT`, signal);
  if (r.length !== points.length) throw new Error('Grilla incompleta');
  const { time } = r[0].hourly;
  return { times: time, frames: time.map((_, h) => Float32Array.from(r, (p) => p.hourly.precipitation[h] ?? 0)) };
}

const CENTER = (SIDE * SIDE - 1) / 2;
/** Resumen en una frase de lo que muestra el mapa */
export function rainText({ frames, times }: Rain, city: string, offset: number) {
  const here = city === 'Mi ubicación' ? 'tu ubicación' : city, hour = (i: number) => `las ${new Date((times[i] + offset) * 1000).getUTCHours()}\u00a0h`;
  const wet = frames.map((f) => f[CENTER] >= DRY), start = wet.indexOf(true);
  if (start === 0) { const end = wet.indexOf(false); return end > 0 ? `Lluvia en ${here} hasta cerca de ${hour(end)}` : `Lluvia en ${here} durante las próximas ${HOURS} horas`; }
  if (start > 0) return `La lluvia llega a ${here} cerca de ${hour(start)}`;
  return frames.some((f) => f.some((v) => v >= DRY)) ? `Lluvia en la zona, pero no se espera en ${here}` : `Sin lluvia en la zona en las próximas ${HOURS} horas`;
}

// mm por hora -> color y opacidad
export const RAMP: [number, number, number, number, number][] = [[0.1, 120, 190, 245, 0], [0.5, 96, 170, 240, 0.55], [2, 40, 110, 215, 0.72], [6, 92, 60, 190, 0.8], [15, 190, 40, 140, 0.88]];
export function rainColor(v: number): [number, number, number, number] {
  if (v <= RAMP[0][0]) return [120, 190, 245, 0];
  const i = RAMP.findIndex(([limit]) => v < limit);
  if (i < 0) return RAMP[RAMP.length - 1].slice(1) as [number, number, number, number];
  const [a, ...from] = RAMP[i - 1], [b, ...to] = RAMP[i], t = (v - a) / (b - a);
  return from.map((x, k) => x + (to[k] - x) * t) as [number, number, number, number];
}

export const SIZE = 160;
// Interpolación Catmull-Rom: suave, y exacta en cada punto de la grilla
const WEIGHTS = Array.from({ length: SIZE }, (_, p) => {
  const x = (p / (SIZE - 1)) * (SIDE - 1), i = Math.min(SIDE - 2, Math.floor(x)), t = x - i, at = (k: number) => Math.max(0, Math.min(SIDE - 1, k));
  return [[at(i - 1), (-t + 2 * t * t - t ** 3) / 2], [i, (2 - 5 * t * t + 3 * t ** 3) / 2], [i + 1, (t + 4 * t * t - 3 * t ** 3) / 2], [at(i + 2), (t ** 3 - t * t) / 2]];
});

/** Pinta la lluvia de una hora (admite decimales, para animar entre horas) */
export function paintRain(ctx: CanvasRenderingContext2D, { frames }: Rain, at: number) {
  const hour = Math.max(0, Math.min(frames.length - 1, at));
  const a = frames[Math.floor(hour)], b = frames[Math.min(frames.length - 1, Math.floor(hour) + 1)], t = hour % 1;
  const mix = a.map((v, i) => v + (b[i] - v) * t), img = ctx.createImageData(SIZE, SIZE);
  const edge = (p: number) => Math.min(1, Math.min(p, SIZE - 1 - p) / (SIZE * 0.08));
  for (let y = 0; y < SIZE; y++) {
    const row = Array.from({ length: SIDE }, (_, c) => WEIGHTS[y].reduce((s, [r, w]) => s + mix[r * SIDE + c] * w, 0));
    for (let x = 0; x < SIZE; x++) {
      const [r, g, bl, alpha] = rainColor(WEIGHTS[x].reduce((s, [c, w]) => s + row[c] * w, 0)), o = (y * SIZE + x) * 4;
      img.data[o] = r; img.data[o + 1] = g; img.data[o + 2] = bl; img.data[o + 3] = alpha * 255 * Math.min(edge(x), edge(y));
    }
  }
  ctx.putImageData(img, 0, 0);
}
