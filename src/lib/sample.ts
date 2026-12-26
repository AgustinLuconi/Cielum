import { AIR, clock, DAILY, HOURLY, type Forecast, type Num, type Weather } from './weather';

const T = [23, 22, 21, 20, 20, 19, 19, 21, 23, 25, 27, 29, 31, 31, 33, 34, 34, 33, 32, 30, 27, 25, 24, 23];
const HUM = [46, 49, 52, 55, 57, 59, 60, 55, 49, 43, 38, 34, 31, 28, 25, 23, 23, 25, 29, 38, 62, 70, 68, 64];
const WIND = [8, 7, 6, 6, 5, 5, 5, 6, 7, 9, 10, 12, 13, 14, 16, 18, 20, 22, 24, 29, 34, 26, 18, 13];
const RAIN = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 5, 10, 15, 20, 30, 45, 70, 60, 35, 15];
const UV = [0, 0, 0, 0, 0, 0, 0, 1, 2, 4, 7, 9, 11, 11, 11, 9, 7, 4, 2, 1, 0, 0, 0, 0];
const CLOUD = [5, 5, 5, 0, 0, 0, 5, 5, 5, 10, 10, 15, 15, 20, 25, 30, 40, 50, 60, 75, 95, 90, 70, 50];

/** Datos inventados: se usan solo si no hay conexión ni un pronóstico guardado, y la app lo avisa */
export function sampleWeather(): Weather {
  const offset = -new Date().getTimezoneOffset() * 60, base = Date.now() + offset * 1000;
  const empty = <K extends string>(keys: readonly K[]) => ({ time: [] as string[], ...(Object.fromEntries(keys.map((k) => [k, []])) as unknown as Record<K, Num[]>) });
  const hourly = empty(HOURLY), daily: Forecast['daily'] = { ...empty(DAILY), sunrise: [], sunset: [] }, air = empty(AIR);
  const shift = [0, -4, -3, 0, 2, 3, 1, -5, -4, -1], storm = [1, 0.7, 0.1, 0, 0.1, 0.4, 0.9, 0.7, 0.1, 0];
  shift.forEach((s, d) => {
    const date = new Date(base + d * 864e5).toISOString().slice(0, 10), m = storm[d];
    daily.time.push(date); daily.sunrise.push(`${date}T06:28`); daily.sunset.push(`${date}T20:35`);
    const day = { weather_code: m > 0.8 ? 96 : m > 0.5 ? 80 : m > 0.3 ? 2 : 0, temperature_2m_max: 34 + s + (d === 2 ? 8 : 0), temperature_2m_min: 19 + s, uv_index_max: 11, precipitation_sum: m > 0.8 ? 9 : m > 0.5 ? 2 : 0, precipitation_probability_max: Math.round(70 * m), wind_speed_10m_max: d === 2 ? 42 : 34 };
    DAILY.forEach((k) => daily[k].push(day[k]));
    for (let h = 0; h < 24; h++) {
      const r = Math.round(RAIN[h] * m), c = Math.round(CLOUD[h] * Math.max(0.15, m)), t = T[h] + s;
      const row: Record<(typeof HOURLY)[number], number> = { temperature_2m: t, relative_humidity_2m: HUM[h], dew_point_2m: Math.round(t - (100 - HUM[h]) / 4), apparent_temperature: t + (t > 30 ? 1 : 0), precipitation_probability: r, precipitation: r > 50 ? 4 : r > 35 ? 1 : 0, snowfall: 0, weather_code: r > 50 ? 96 : r > 35 ? 80 : c > 70 ? 3 : c > 35 ? 2 : c > 15 ? 1 : 0, pressure_msl: 1012 - Math.sin(h / 4) * 2 - h / 5, cloud_cover: c, visibility: r > 35 ? 8000 : 20000, wind_speed_10m: WIND[h], wind_direction_10m: h < 18 ? 135 : 200, wind_gusts_10m: Math.round(WIND[h] * 1.7), uv_index: UV[h] };
      const a = { us_aqi: 42, pm2_5: 8, pm10: 24, ozone: 61, nitrogen_dioxide: 12, sulphur_dioxide: 3, carbon_monoxide: 180 };
      // Un episodio de Zonda en el tercer día, para poder verlo en la vista previa
      if (d === 2 && h >= 13 && h <= 19) Object.assign(row, { temperature_2m: t + 8, apparent_temperature: t + 7, relative_humidity_2m: 9, dew_point_2m: 0, wind_speed_10m: 42, wind_gusts_10m: h === 16 ? 78 : 66, wind_direction_10m: 295, visibility: 6000 });
      const time = `${date}T${clock(h)}`;
      hourly.time.push(time); air.time.push(time);
      HOURLY.forEach((k) => hourly[k].push(row[k])); AIR.forEach((k) => air[k].push(a[k]));
    }
  });
  return { forecast: { utc_offset_seconds: offset, hourly, daily }, air: { hourly: air } };
}
