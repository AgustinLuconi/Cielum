import type { SkyState } from '../sky/scene';
import { moonFlip, moonPhase } from './moon';
import { dayValues, has, isSnow, minutes, type AirKey, type City, type HourKey, type Weather } from './weather';

/** Todo lo que la pantalla necesita para un día y una hora */
export function makeView({ forecast: f, air }: Weather, city: City, day: number, hour: number) {
  const date = f.daily.time[day];
  const at = (key: HourKey) => dayValues(f.hourly, key, date)[hour];
  const airAt = (key: AirKey) => (air ? dayValues(air.hourly, key, date)[hour] : null);
  const rise = minutes(f.daily.sunrise[day]), set = minutes(f.daily.sunset[day]), m = hour * 60 + 30, isDay = m > rise && m < set;
  const moon = moonPhase(Date.parse(`${date}T00:00:00Z`) + hour * 36e5 - f.utc_offset_seconds * 1000), flip = moonFlip(moon, city.lat);

  const code = at('weather_code') ?? 0, cloud = (at('cloud_cover') ?? 0) / 100, snow = isSnow(code), wet = code >= 51 && !snow;
  const rain = !wet ? 0 : code >= 95 || (at('precipitation') ?? 0) >= 2.5 ? 1 : code < 60 ? 0.35 : 0.65;
  const x = isDay ? (m - rise) / (set - rise) : ((m - set + 1440) % 1440) / Math.max(1, 1440 - set + rise);
  const sky: SkyState = {
    el: (isDay ? 1 : -1) * Math.sin(Math.PI * x), x, cloud: Math.max(cloud, wet || snow ? 0.7 : 0), rain, snow: snow ? 0.8 : 0,
    storm: code >= 95 ? 1 : 0, fog: code === 45 || code === 48 ? 1 : 0, wind: at('wind_speed_10m') ?? 0, moon, flip, dust: 0,
  };
  const daily = <K extends keyof typeof f.daily>(key: K) => f.daily[key][day];
  return { f, date, day, hour, at, airAt, values: (key: HourKey) => dayValues(f.hourly, key, date), daily, rise, set, isDay, moon, flip, sky, hasAir: has(airAt('us_aqi')) };
}
export type View = ReturnType<typeof makeView>;
