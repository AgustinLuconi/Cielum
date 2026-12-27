import type { City } from '../src/lib/weather.js';
import type { Sql } from './db.js';
import type { Target } from './push.js';

// Solo los servicios de avisos de los navegadores: así nadie usa el servidor para llamar a otras direcciones
const SERVICES = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const within = (v: unknown, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;

export function validEndpoint(v: unknown): v is string {
  if (!text(v, 1000)) return false;
  try { const u = new URL(v); return u.protocol === 'https:' && !u.port && SERVICES.test(u.hostname); } catch { return false; }
}

const MAX = 10;
export interface Subscription { target: Target; cities: City[]; frost: boolean }
/** Identifica un lugar en los avisos ya enviados */
export const placeId = (c: Pick<City, 'lat' | 'lon'>) => `${c.lat},${c.lon}`;

export function parse(body: unknown): Subscription | null {
  // "city": versiones de la app que seguían un solo lugar
  const { subscription: s, city, cities = city ? [city] : [], frost = true } = (body ?? {}) as { subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }; city?: unknown; cities?: unknown; frost?: unknown };
  if (!s || !validEndpoint(s.endpoint) || !text(s.keys?.p256dh, 200) || !text(s.keys?.auth, 100) || typeof frost !== 'boolean' || !Array.isArray(cities) || !cities.length || cities.length > MAX) return null;
  const near = (v: number) => Math.round(v * 100) / 100; // alrededor de 1 km: alcanza para el clima y no guarda la ubicación exacta
  const found = new Map<string, City>();
  for (const c of cities as (Partial<Record<keyof City, unknown>> | null)[]) {
    if (!c || !text(c.name, 80) || !within(c.lat, 90) || !within(c.lon, 180)) return null;
    const p = { name: c.name, lat: near(c.lat), lon: near(c.lon) };
    if (!found.has(placeId(p))) found.set(placeId(p), p);
  }
  return { target: { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth }, cities: [...found.values()], frost };
}

/** Devuelve true si el dispositivo es nuevo */
export async function save(sql: Sql, { target: t, cities, frost }: Subscription): Promise<boolean> {
  const c = cities[0], list = JSON.stringify(cities), ids = JSON.stringify(cities.map(placeId));
  const [row] = await sql`insert into subscriptions (endpoint, p256dh, auth, city, lat, lon, frost) values (${t.endpoint}, ${t.p256dh}, ${t.auth}, ${c.name}, ${c.lat}, ${c.lon}, ${frost})
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, city = excluded.city, lat = excluded.lat, lon = excluded.lon, frost = excluded.frost returning (xmax = 0) as fresh`;
  await sql`insert into places (endpoint, lat, lon, city) select ${t.endpoint}::text, x.lat, x.lon, x.name from jsonb_to_recordset(${list}::jsonb) as x(name text, lat double precision, lon double precision)
    on conflict (endpoint, lat, lon) do update set city = excluded.city`;
  await sql`delete from places p where endpoint = ${t.endpoint} and not exists (select 1 from jsonb_to_recordset(${list}::jsonb) as x(lat double precision, lon double precision) where x.lat = p.lat and x.lon = p.lon)`;
  // Si se vuelve a agregar un lugar quitado, empieza de cero
  await sql`delete from sent where endpoint = ${t.endpoint} and split_part(key, '@', 2) not in (select jsonb_array_elements_text(${ids}::jsonb))`;
  return Boolean(row.fresh);
}
export const remove = (sql: Sql, endpoint: string) => sql`delete from subscriptions where endpoint = ${endpoint}`;
