import type { View } from './view';
import { has, num, uvLevel, type Num } from './weather';

const FIRST = 7, LAST = 22, SPAN = 3; // busca un rato de 3 horas entre las 7 y las 23
const ramp = (v: number, good: number, bad: number, floor = 0) => Math.max(floor, Math.min(1, 1 - ((v - good) / (bad - good)) * (1 - floor)));

/** Qué tan agradable es estar afuera, de 0 a 1. Sin temperatura no opina. */
export function comfort(feels: Num, rain: Num, uv: Num, gust: Num, code: Num): number | null {
  if (!has(feels)) return null;
  if ((code ?? 0) >= 95) return 0;
  const temp = feels > 27 ? ramp(feels, 27, 40) : feels < 16 ? ramp(16 - feels, 0, 16) : 1;
  return temp * (1 - (rain ?? 0) / 110) * ramp(uv ?? 0, 5, 11, 0.5) * ramp(gust ?? 0, 35, 80, 0.2);
}

export function goOut({ values }: Pick<View, 'values'>, from: number, temp = (v: Num) => `${num(v)}°`) {
  const feels = values('apparent_temperature'), rain = values('precipitation_probability'), uv = values('uv_index'), gust = values('wind_gusts_10m'), code = values('weather_code');
  const score = feels.map((t, h) => comfort(t, rain[h], uv[h], gust[h], code[h]));
  let best: { from: number; to: number; text: string } | null = null, top = 0.45; // por debajo de esto no vale la pena recomendarlo
  for (let h = Math.max(FIRST, from); h + SPAN - 1 <= LAST; h++) {
    const part = score.slice(h, h + SPAN);
    if (!part.every(has)) continue;
    const s = Math.min(...part) * 0.6 + (part.reduce((a, b) => a + b, 0) / SPAN) * 0.4;
    if (s <= top) continue;
    top = s;
    const cut = (v: Num[]) => v.slice(h, h + SPAN).filter(has), wet = Math.max(0, ...cut(rain)), warm = cut(feels);
    best = { from: h, to: h + SPAN, text: `Sensación de ${temp(warm.reduce((a, b) => a + b, 0) / warm.length)}, ${wet < 20 ? 'sin lluvia' : `lluvia ${num(wet)} %`} y UV ${uvLevel(Math.max(0, ...cut(uv)))}` };
  }
  const rest = (v: Num[]) => v.slice(Math.max(FIRST, from), LAST + 1).filter(has), max = (v: Num[]) => Math.max(-99, ...rest(v));
  const take = [max(rain) >= 40 && 'Paraguas', max(uv) >= 3 && 'Protector solar', max(feels) >= 30 && 'Agua', Math.min(99, ...rest(feels)) < 14 && 'Abrigo', max(gust) >= 50 && 'Rompeviento'].filter((x) => x !== false);
  const why = [rest(code).some((c) => c >= 95) && 'tormenta', max(feels) >= 32 && 'calor', Math.min(99, ...rest(feels)) < 8 && 'frío', max(rain) >= 40 && !rest(code).some((c) => c >= 95) && 'lluvia', max(gust) >= 55 && 'viento'].filter((x) => x !== false);
  return { score, best, take, why };
}
