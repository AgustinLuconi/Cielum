import { measure, type Reading } from './skill';
import { plain, rankPlaces } from './weather';
import { describe as group, expect, it } from 'vitest';
import { findFrost } from './frost';
import { blend, combine, rainChance, rainRange, correct, correctForecast, kilometers, median, MODELS, weight, type Correction } from './blend';
import { curvePath } from './curve';
import { moonFlip, moonLight, moonName, moonPhase } from './moon';
import { goOut } from './outdoor';
import { atHour, colorAt, RAMPS, rainGrid, insideGrid, rainText, sample, SIDE } from './fields';
import { sampleWeather } from './sample';
import { makeUnits, METRIC } from './units';
import { makeView } from './view';
import { dayValues, describe, localNow, warning } from './weather';
import { findZonda, zondaWhen } from './zonda';

const city = { name: 'Mendoza', lat: -32.9, lon: -68.8 };

group('pronóstico', () => {
  it('ubica los valores por hora aunque falte una por cambio de horario', () => {
    const v = dayValues({ time: ['2026-01-01T00:00', '2026-01-01T02:00', '2026-01-02T00:00'], x: [1, 3, 9] }, 'x', '2026-01-01');
    expect(v.slice(0, 3)).toEqual([1, null, 3]);
    expect(v).toHaveLength(24);
  });
  it('usa la hora de la ciudad y no la del dispositivo', () => {
    const { forecast } = sampleWeather();
    expect(localNow({ ...forecast, utc_offset_seconds: -10800 }, Date.UTC(2026, 11, 27, 1)).slice(0, 13)).toBe('2026-12-26T22');
  });
  it('avisa el granizo antes que otros avisos y solo dentro de 24 horas', () => {
    const { forecast: f } = sampleWeather();
    expect(warning(f, `${f.daily.time[0]}T13:00`)).toBe('Tormenta y posible granizo hoy a las 20\u00a0h');
    expect(warning(f, `${f.daily.time[3]}T00:00`)).toBe('');
  });
  it('describe el cielo', () => {
    expect(describe(0, true)).toBe('Soleado');
    expect(describe(null)).toBe('s/d');
  });
  it('arma el cielo de día, de noche y con tormenta', () => {
    const w = sampleWeather();
    expect(makeView(w, city, 3, 13).sky.el).toBeGreaterThan(0.9);
    expect(makeView(w, city, 3, 1).sky.el).toBeLessThan(0);
    expect(makeView(w, city, 0, 20).sky).toMatchObject({ rain: 1, storm: 1 });
  });
  it('sigue andando sin datos de aire', () => {
    expect(makeView({ ...sampleWeather(), air: null }, city, 0, 13).hasAir).toBe(false);
  });
});

group('cuándo salir', () => {
  const view = (day: number) => makeView(sampleWeather(), city, day, 12);
  it('evita la tormenta y las horas que ya pasaron', () => {
    const g = goOut(view(0), 0);
    expect(g.best!.from).toBeGreaterThanOrEqual(7);
    expect(g.best!.to).toBeLessThanOrEqual(12);
    expect(goOut(view(3), 9).best!.from).toBeGreaterThanOrEqual(9);
    expect(g.take).toContain('Paraguas');
  });
  it('explica por qué no hay un rato ideal', () => {
    const g = goOut(view(0), 13);
    expect(g.best).toBeNull();
    expect(g.why).toEqual(['tormenta', 'calor', 'viento']);
  });
  it('no recomienda nada si el día es malo o ya terminó', () => {
    const v = view(0);
    expect(goOut({ ...v, values: (k) => (k === 'weather_code' ? Array(24).fill(95) : v.values(k)) }, 0).best).toBeNull();
    expect(goOut(v, 23).best).toBeNull();
  });
});

group('luna', () => {
  it('reconoce lunas conocidas', () => {
    expect(moonName(moonPhase(Date.UTC(2024, 3, 8, 18)))).toBe('Luna nueva'); // eclipse solar del 8/4/2024
    expect(moonLight(moonPhase(Date.UTC(2025, 2, 14, 7)))).toBeGreaterThan(97); // eclipse lunar del 14/3/2025
  });
  it('se invierte en el hemisferio sur', () => expect(moonFlip(0.2, -33)).toBe(-moonFlip(0.2, 40)));
});

it('la curva no se sale de su caja', () => {
  const p = curvePath(Array.from({ length: 24 }, (_, i) => i % 2), 23, 360);
  const ys = [...p.line.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]));
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(30);
  expect(Math.max(...ys)).toBeLessThanOrEqual(123);
});

group('mapa de lluvia', () => {
  it('pone la ciudad en el centro, también cerca de la línea de fecha', () => {
    const { points } = rainGrid(city), c = points[(SIDE * SIDE - 1) / 2];
    expect(c.lat).toBeCloseTo(city.lat, 5);
    expect(c.lon).toBeCloseTo(city.lon, 5);
    expect(rainGrid({ name: 'Fiyi', lat: -18, lon: 179 }).points.every((p) => Math.abs(p.lon) <= 180)).toBe(true);
  });
  it('resume cuándo llega la lluvia', () => {
    const say = (mm: number[], place: string, offset: number, near = false) => rainText(mm, mm.map((_, h) => h * 3600), near, place, offset);
    expect(say([0, 0, 3], 'Mendoza', 10 * 3600)).toBe('La lluvia llega a Mendoza cerca de las 12\u00a0h');
    expect(say([0, 0, 3], 'Mendoza', 22 * 3600)).toBe('La lluvia llega a Mendoza cerca de las 0\u00a0h de mañana');
    expect(say([1, 1, 0], 'Mi ubicación', 0)).toBe('Lluvia en tu ubicación hasta cerca de las 2\u00a0h');
    expect(say([0, 0], 'Mendoza', 0, true)).toBe('Lluvia en la zona, pero no se espera en Mendoza');
    expect(say([0, 0], 'Mendoza', 0)).toContain('Sin lluvia');
  });
  it('reutiliza la grilla para puntos cercanos y pide otra para los lejanos', () => {
    const at = (lat: number, lon: number) => insideGrid(city, { name: '', lat, lon });
    expect([at(-33.0, -68.9), at(-34.6, -68.3), at(-32.9, -65), at(40.4, -3.7)]).toEqual([true, true, false, false]);
    expect(insideGrid({ name: '', lat: -18, lon: 179.9 }, { name: '', lat: -18, lon: -179.9 })).toBe(true);
    expect(kilometers(city, { lat: -34.61, lon: -68.33 })).toBeCloseTo(195, -1);
  });
  it('interpola entre horas y entre puntos, sin salirse', () => {
    const a = new Float32Array(SIDE * SIDE).fill(10), b = new Float32Array(SIDE * SIDE).fill(20);
    expect([atHour([a, b], 0.5)[0], atHour([a, b], -3)[0], atHour([a, b], 9)[0]]).toEqual([15, 10, 20]);
    const slope = Float32Array.from({ length: SIDE * SIDE }, (_, i) => i % SIDE);
    expect(sample(slope, 0.55, 0.3)).toBeCloseTo(5.5);
    expect(sample(slope, 2, -1)).toBeCloseTo(SIDE - 1, 2);
  });
  it('no pinta nada donde no llueve', () => {
    expect(colorAt(RAMPS.rain, 0)[3]).toBe(0);
    expect(colorAt(RAMPS.rain, 50)[3]).toBeGreaterThan(0.8);
  });
});

group('Zonda', () => {
  const { forecast: f } = sampleWeather(), now = `${f.daily.time[0]}T13:00`;
  const change = (part: Partial<typeof f.hourly>) => ({ ...f, hourly: { ...f.hourly, ...part } });
  it('encuentra el episodio con su horario y sus datos', () => {
    const z = findZonda(f, city, now)!;
    expect(z).toMatchObject({ start: `${f.daily.time[2]}T13:00`, end: `${f.daily.time[2]}T19:00`, hours: 7, gust: 78, humidity: 9 });
    expect(z.warmer).toBeGreaterThan(3);
    expect(zondaWhen(z, `${f.daily.time[2]}T08:00`)).toBe('hoy de 13 a 20\u00a0h');
    expect(zondaWhen(z, `${f.daily.time[1]}T08:00`)).toBe('mañana de 13 a 20\u00a0h');
    expect(zondaWhen({ ...z, end: `${f.daily.time[3]}T02:00` }, `${f.daily.time[2]}T08:00`)).toBe('desde hoy a las 13\u00a0h hasta mañana a las 3\u00a0h');
  });
  it('no lo confunde con viento sur, aire húmedo, calor común ni otra región', () => {
    expect(findZonda(change({ wind_direction_10m: f.hourly.time.map(() => 180) }), city, now)).toBeNull();
    expect(findZonda(change({ relative_humidity_2m: f.hourly.time.map(() => 60) }), city, now)).toBeNull();
    expect(findZonda(change({ temperature_2m: f.hourly.time.map(() => 36) }), city, now)).toBeNull();
    expect(findZonda(f, { name: 'Buenos Aires', lat: -34.6, lon: -58.4 }, now)).toBeNull();
    expect(findZonda(f, { name: 'Santiago', lat: -33.45, lon: -70.67 }, now)).toBeNull();
  });
  it('ignora una hora suelta y lo que ya pasó', () => {
    const one = f.hourly.wind_direction_10m.map((d, i) => (i === 2 * 24 + 15 ? 295 : d === 295 ? 180 : d));
    expect(findZonda(change({ wind_direction_10m: one }), city, now)).toBeNull();
    expect(findZonda(f, city, `${f.daily.time[3]}T00:00`)).toBeNull();
  });
});

group('unidades', () => {
  const us = makeUnits({ temp: 'f', wind: 'ms' }), metric = makeUnits(METRIC);
  it('convierte temperaturas, diferencias y viento', () => {
    expect([us.temp(0), us.temp(100), us.temp(-40), us.delta(10)]).toEqual(['32°', '212°', '-40°', '18°']);
    expect(us.speedText(36)).toBe('10\u00a0m/s');
    expect(us.speed(14)).toBe('3,9');
  });
  it('no muestra -0 ni inventa valores que faltan', () => {
    expect(metric.temp(-0.3)).toBe('0°');
    expect([metric.temp(null), metric.speedText(undefined)]).toEqual(['s/d', 's/d']);
  });
});

group('pronóstico combinado', () => {
  const ids = Object.keys(MODELS), { forecast: f } = sampleWeather();
  it('usa el valor del medio, sin dejarse llevar por uno muy distinto ni por los que faltan', () => {
    expect([median([1, 9, 2]), median([4, 1, 2, 3])]).toEqual([2, 2.5]);
    const out = blend({ temperature_2m: [30, 30, null] }, { temperature_2m_gfs_seamless: [31, null, null], temperature_2m_icon_seamless: [55, null, 12] }, ['temperature_2m']);
    expect(out.temperature_2m).toEqual([31, 30, 12]);
    expect(blend({ temperature_2m: [30] }, null).temperature_2m).toEqual([30]);
  });
  it('las ráfagas nunca quedan por debajo del viento', () => {
    expect(blend({ wind_speed_10m: [10], wind_gusts_10m: [12] }, { wind_speed_10m_gfs_seamless: [30], wind_speed_10m_icon_seamless: [30], wind_gusts_10m_gfs_seamless: [12] }).wind_gusts_10m).toEqual([30]);
  });
  it('la máxima del día coincide con la curva, y sin modelos no cambia nada', () => {
    const models = Object.fromEntries(ids.map((m) => [`temperature_2m_${m}`, f.hourly.temperature_2m.map((t) => t! + 2)])), c = combine(f, models);
    expect(c.daily.temperature_2m_max[0]).toBe(Math.max(...(c.hourly.temperature_2m.slice(0, 24) as number[])));
    expect(c.daily.temperature_2m_max[0]).toBe(36);
    expect(c.members!.names).toHaveLength(6);
    expect(combine(f, null)).toBe(f);
    expect(combine(f, {})).toBe(f);
  });
});

group('corrección con la estación', () => {
  const c: Correction = { lat: -32.8, lon: -68.8, elevation: 700, station: 'El Plumerillo', km: 0, time: 0, measured: 33, temp: 4, dew: -2 }, series = { temperature_2m: [30, 30, 30], apparent_temperature: [31, 31, 31], dew_point_2m: [10, 10, 10], relative_humidity_2m: [29, 29, 29] };
  it('corrige del todo al medir y se va apagando con las horas y la distancia', () => {
    const t = correct(series, [0, 6 * 3600, 72 * 3600], c).temperature_2m as number[];
    expect(t[0]).toBeCloseTo(34); expect(t[1]).toBeCloseTo(30 + 4 / Math.E); expect(t[2]).toBeCloseTo(30, 2);
    expect(weight({ ...c, km: 50 }, 0)).toBeCloseTo(1 / Math.E);
  });
  it('no corrige más de 7 grados y mantiene una humedad posible', () => {
    const out = correct(series, [0, 0, 0], { ...c, temp: 25, dew: 60 });
    expect(out.temperature_2m[0]).toBe(37);
    expect(out.relative_humidity_2m[0]).toBeGreaterThan(0); expect(out.relative_humidity_2m[0]).toBeLessThanOrEqual(100);
    expect(out.dew_point_2m[0]).toBeLessThanOrEqual(out.temperature_2m[0]);
  });
  it('sin medición deja el pronóstico igual', () => expect(correctForecast(f0, null)).toBe(f0));
  const f0 = sampleWeather().forecast;
});

group('búsqueda de lugares', () => {
  const near = { name: 'Mendoza', lat: -32.89, lon: -68.84 };
  const hit = (admin1: string, country: string, latitude: number, longitude: number, population: number, name = 'San Carlos') => ({ name, admin1, country, latitude, longitude, population });
  // Coordenadas y población tal como las devuelve el servicio para los tres de Argentina
  const all = [hit('Western Visayas', 'Filipinas', 10.49, 123.41, 130_000), hit('Cojedes', 'Venezuela', 9.66, -68.58, 77_000), hit('California', 'Estados Unidos', 37.5, -122.26, 29_000), hit('Provincia de Salta', 'Argentina', -25.89317, -65.92906, 3051), hit('Provincia de Corrientes', 'Argentina', -27.74706, -55.89639, 3350), hit('Provincia de Mendoza', 'Argentina', -33.77464, -69.04299, 13_678)];
  it('pone primero el cercano, y sin referencia el más poblado', () => {
    expect(rankPlaces(all, 'san carlos', near)[0].region).toBe('Provincia de Mendoza, Argentina');
    expect(rankPlaces(all, 'san carlos')[0].region).toContain('Filipinas');
  });
  it('una capital lejana le gana a un pueblo cercano de nombre parecido', () => {
    const paris = [hit('Provincia de San Juan', 'Argentina', -31.5, -68.5, 0, 'Parisina'), hit('Isla de Francia', 'Francia', 48.85, 2.35, 2_138_551, 'París')];
    expect(rankPlaces(paris, 'paris', near)[0].name).toBe('París');
  });
  it('no repite el mismo pueblo', () => expect(rankPlaces([all[5], { ...all[5], latitude: -33.78 }], 'san carlos', near)).toHaveLength(1));
  it('compara sin acentos', () => expect(plain('Tunuyán,  MENDOZA')).toBe('tunuyan mendoza'));
});

group('lluvia combinada', () => {
  const wet = [0, 0, 5, 0, 0], late = [0, 0, 0, 5, 0], dry = [0, 0, 0, 0, 0];
  it('sube cuando todos la prevén y baja cuando ninguno lo hace', () => {
    expect(rainChance([40, 40, 40, 40, 40], [wet, wet, wet])[2]).toBe(70);
    expect(rainChance([40, 40, 40, 40, 40], [dry, dry, dry])[2]).toBe(20);
  });
  it('una hora de diferencia cuenta la mitad', () => expect(rainChance([0, 0, 0, 0, 0], [wet, late, dry, dry])).toEqual([0, 6, 19, 19, 6]));
  it('con menos de tres modelos deja la de base', () => expect(rainChance([40, null], [[5, 5], [5, 5], undefined, [null, null]])).toEqual([40, null]));
  it('la máxima del día coincide con las horas y da el rango en milímetros', () => {
    const { forecast: f } = sampleWeather(), ids = Object.keys(MODELS), models = Object.fromEntries(ids.flatMap((m, i) => [[`temperature_2m_${m}`, f.hourly.temperature_2m], [`precipitation_${m}`, f.hourly.time.map((t) => (t.endsWith('20:00') ? i : 0))]])), c = combine(f, models);
    expect(c.daily.precipitation_probability_max[0]).toBe(Math.max(...(c.hourly.precipitation_probability.slice(0, 24) as number[])));
    expect(rainRange(c, f.daily.time[0])).toEqual([0, 5]); expect(rainRange(f, f.daily.time[0])).toBeNull();
  });
});

group('helada', () => {
  const { forecast: f } = sampleWeather(), day = f.daily.time, make = (t: (h: number) => number) => ({ ...f, hourly: { ...f.hourly, temperature_2m: f.hourly.time.map((x) => t(Number(x.slice(11, 13)))) } });
  it('da la mínima, su hora y cuánto dura', () => expect(findFrost(make((h) => (h === 6 ? -1 : h > 3 && h < 9 ? 2 : 12)), `${day[0]}T15:00`)).toEqual({ start: `${day[1]}T04:00`, low: `${day[1]}T06:00`, min: -1, hours: 5 }));
  it('no la inventa con calor ni se pasa de 24 horas con frío continuo', () => {
    expect(findFrost(f, `${day[0]}T15:00`)).toBeNull();
    expect(findFrost(make(() => -8), `${day[0]}T15:00`)!.hours).toBe(24);
  });
});

group('acierto medido', () => {
  const t0 = Date.UTC(2026, 11, 20) / 1000, times = Array.from({ length: 169 }, (_, i) => t0 + i * 3600), real = (t: number) => 25 + 8 * Math.sin((t / 86400) * 2 * Math.PI);
  const noise = (i: number, k: number) => Math.sin(i * 12.9898 + k * 78.233) * 1.5, hour = (t: number) => (t % 86400) / 3600;
  const readings = times.slice(0, 168).map((t): Reading => [t, real(t)]);
  // Todos los modelos pronostican 3° de más a la tarde y a la noche aciertan
  const make = (bias: (t: number) => number) => Object.fromEntries(['ecmwf_ifs025', 'gfs_seamless', 'icon_seamless', 'gem_seamless'].map((m, k) => [m, times.map((t, i) => real(t) + bias(t) + noise(i, k))]));
  it('aprende el error de cada hora y mejora en días que no usó para aprender', () => {
    const s = measure(times, make((t) => (hour(t) >= 12 && hour(t) < 20 ? 3 : 0)), readings)!;
    expect(s).toMatchObject({ days: 7, samples: 168 });
    expect(s.own).toBeLessThan(s.plain * 0.75);
    expect(s.offsets[16]).toBeLessThan(-2); expect(s.offsets[16]).toBeGreaterThan(-3.3); expect(Math.abs(s.offsets[4])).toBeLessThan(0.5);
    expect(s.models).toHaveLength(4);
  });
  it('si no hay un error que se repita, no toca nada', () => {
    const s = measure(times, make((t) => (Math.floor((t - t0) / 86400) % 2 ? 2 : -2)), readings)!;
    expect(s.offsets).toEqual([]); expect(s.own).toBe(s.plain);
  });
  it('con pocos datos o pocos modelos no opina', () => {
    const f = make(() => 0);
    expect(measure(times, f, readings.slice(0, 40))).toBeNull();
    expect(measure(times, { gfs_seamless: f.gfs_seamless, icon_seamless: f.icon_seamless }, readings)).toBeNull();
  });
  it('el ajuste vale para otros días y no se suma dos veces con la medición de ahora', () => {
    const base = { lat: 0, lon: 0, elevation: 0, station: 'X', km: 0, time: 0, measured: 30, temp: -2, dew: 0, offsets: Array<number>(24).fill(-2) };
    const t = correct({ temperature_2m: [30, 30] }, [0, 5 * 86400], base).temperature_2m;
    expect(t[0]).toBeCloseTo(28); expect(t[1]).toBeCloseTo(28);
  });
});
