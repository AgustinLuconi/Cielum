import { notices } from '../src/lib/alerts.js';
import { blend, fetchModels } from '../src/lib/blend.js';
import { json, type City, type Forecast } from '../src/lib/weather.js';
import type { Sql } from './db.js';
import type { Send, Target } from './push.js';
import { remove } from './subscriptions.js';

type Sub = Target & { city: string; lat: number; lon: number };
export type Load = (city: City) => Promise<Forecast>;

const FIELDS = 'temperature_2m,relative_humidity_2m,dew_point_2m,weather_code,wind_direction_10m,wind_gusts_10m';
/** El mismo pronóstico combinado que muestra la app */
export const loadForecast: Load = async ({ lat, lon }) => {
  const where = `latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=10`;
  const [f, models] = await Promise.all([json<Forecast>(`https://api.open-meteo.com/v1/forecast?${where}&hourly=${FIELDS}`), fetchModels(where, ['temperature_2m', 'relative_humidity_2m', 'dew_point_2m', 'wind_gusts_10m'])]);
  return { ...f, hourly: blend(f.hourly, models) };
};

/** Revisa el pronóstico de cada ciudad y avisa lo nuevo. Se puede repetir sin mandar dos veces lo mismo. */
export async function check(sql: Sql, send: Send, load: Load = loadForecast, now = Date.now()) {
  const result = { cities: 0, failed: 0, sent: 0, removed: 0 };
  await sql`delete from sent where sent_at < now() - interval '7 days'`;
  const groups = Map.groupBy((await sql`select endpoint, p256dh, auth, city, lat, lon from subscriptions`) as unknown as Sub[], (s) => `${s.lat},${s.lon}`);

  const deliver = async (s: Sub, f: Forecast) => {
    for (const n of notices(f, { name: s.city, lat: s.lat, lon: s.lon }, now)) {
      // Una tormenta ya avisada con granizo no se vuelve a avisar como tormenta común
      if (n.kind === 'tormenta' && (await sql`select 1 from sent where endpoint = ${s.endpoint} and key = ${n.key.replace('tormenta', 'granizo')}`).length) continue;
      // Se anota antes de enviar: si dos revisiones coinciden, solo una lo manda
      if (!(await sql`insert into sent (endpoint, key) values (${s.endpoint}, ${n.key}) on conflict do nothing returning key`).length) continue;
      const r = await send(s, { title: n.title, body: n.body, tag: n.key });
      if (r === 'ok') result.sent++;
      else if (r === 'gone') { await remove(sql, s.endpoint); result.removed++; return; }
      else await sql`delete from sent where endpoint = ${s.endpoint} and key = ${n.key}`; // se reintenta en la próxima revisión
    }
  };

  const queue = [...groups.values()];
  result.cities = queue.length;
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let g = queue.shift(); g; g = queue.shift()) {
      try {
        const f = await load({ name: g[0].city, lat: g[0].lat, lon: g[0].lon });
        for (const s of g) await deliver(s, f);
      } catch (e) { result.failed++; console.error(`No se pudo revisar ${g[0].lat},${g[0].lon}`, e); }
    }
  }));
  return result;
}
