import { notices, placeName, summary, type Notice } from '../src/lib/alerts.js';
import { blend, correct, fetchCorrection, fetchModels, type Correction } from '../src/lib/blend.js';
import { json, type City, type Forecast } from '../src/lib/weather.js';
import { fetchSkill } from '../src/lib/skill.js';
import { lastWeek, stationNear } from './observation.js';
import type { Sql } from './db.js';
import type { Send, Target } from './push.js';
import { placeId, remove } from './subscriptions.js';

type Sub = Target & { frost: boolean; city: string; lat: number; lon: number };
export type Load = (city: City) => Promise<Forecast & { adjusted?: boolean }>;

const FIELDS = 'temperature_2m,relative_humidity_2m,dew_point_2m,weather_code,wind_direction_10m,wind_gusts_10m';
/** La misma corrección que aplica la app: la medición de ahora y el error habitual de la última semana. Es una mejora: si falla, se avisa con el pronóstico sin corregir. */
export async function correction(place: Pick<City, 'lat' | 'lon'>): Promise<Correction | null> {
  const failed = (e: unknown) => { console.warn(`Sin corrección para ${placeId(place)}:`, e instanceof Error ? e.message : e); return null; };
  const c = await fetchCorrection(place, undefined, stationNear).catch(failed);
  return c && { ...c, offsets: c.id ? (await fetchSkill(c, undefined, lastWeek).catch(failed))?.offsets : undefined };
}
/** El mismo pronóstico combinado y corregido que muestra la app */
export const loadForecast: Load = async ({ lat, lon }) => {
  const where = `latitude=${lat}&longitude=${lon}&timezone=auto&forecast_days=10`;
  const [f, models, fix] = await Promise.all([json<Forecast>(`https://api.open-meteo.com/v1/forecast?${where}&hourly=${FIELDS}`), fetchModels(where, ['temperature_2m', 'relative_humidity_2m', 'dew_point_2m', 'wind_gusts_10m']), correction({ lat, lon })]);
  return { ...f, adjusted: !!fix, hourly: correct(blend(f.hourly, models), f.hourly.time.map((t) => Date.parse(`${t}Z`) / 1000 - f.utc_offset_seconds), fix) };
};

/** Revisa el pronóstico de cada lugar y avisa lo nuevo. Se puede repetir sin mandar dos veces lo mismo. */
export async function check(sql: Sql, send: Send, load: Load = loadForecast, now = Date.now()) {
  const result = { cities: 0, adjusted: 0, failed: 0, sent: 0, removed: 0 };
  await sql`delete from sent where sent_at < now() - interval '7 days'`;
  const rows = (await sql`select s.endpoint, p256dh, auth, frost, p.city, p.lat, p.lon from subscriptions s join places p on p.endpoint = s.endpoint order by p.city`) as unknown as Sub[];
  const found = new Map<string, Notice[]>(); // lo que hay para avisar en cada lugar
  const inTurns = <T,>(items: T[], job: (item: T) => Promise<void>) => Promise.all(Array.from({ length: 5 }, async () => { for (let x = items.shift(); x !== undefined; x = items.shift()) await job(x); }));

  const places = [...new Map(rows.map((r) => [placeId(r), r])).values()];
  result.cities = places.length;
  await inTurns(places, async (p) => {
    const city = { name: p.city, lat: p.lat, lon: p.lon };
    try { const f = await load(city); found.set(placeId(p), notices(f, city, now)); if (f.adjusted) result.adjusted++; }
    catch (e) { result.failed++; console.error(`No se pudo revisar ${placeId(p)}`, e); }
  });

  await inTurns([...Map.groupBy(rows, (r) => r.endpoint).values()], async (mine) => {
    const s = mine[0], fresh: Notice[] = [];
    try {
      for (const r of mine) for (const n of found.get(placeId(r)) ?? []) {
        if (n.kind === 'helada' && !s.frost) continue;
        const key = `${n.key}@${placeId(r)}`;
        // Una tormenta ya avisada con granizo no se vuelve a avisar como tormenta común
        if (n.kind === 'tormenta' && (await sql`select 1 from sent where endpoint = ${s.endpoint} and key = ${key.replace('tormenta', 'granizo')}`).length) continue;
        // Se anota antes de enviar: si dos revisiones coinciden, solo una lo manda
        if (!(await sql`insert into sent (endpoint, key) values (${s.endpoint}, ${key}) on conflict do nothing returning key`).length) continue;
        fresh.push({ ...n, key, place: placeName(r.city) }); // cada dispositivo le puso su propio nombre
      }
      // El mismo episodio en varios lugares llega en un solo aviso
      for (const list of Map.groupBy(fresh, (n) => n.key.split('@')[0]).values()) {
        const r = await send(s, { ...summary(list), tag: list[0].key });
        if (r === 'ok') result.sent++;
        else if (r === 'gone') { await remove(sql, s.endpoint); result.removed++; return; }
        else for (const n of list) await sql`delete from sent where endpoint = ${s.endpoint} and key = ${n.key}`; // se reintenta en la próxima revisión
      }
    } catch (e) { result.failed++; console.error('No se pudo avisar a un dispositivo', e); }
  });
  return result;
}
