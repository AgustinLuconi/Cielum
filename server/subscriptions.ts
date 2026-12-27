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

export function parse(body: unknown): { target: Target; city: City } | null {
  const { subscription: s, city: c } = (body ?? {}) as { subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }; city?: Partial<Record<keyof City, unknown>> };
  if (!s || !c || !validEndpoint(s.endpoint) || !text(s.keys?.p256dh, 200) || !text(s.keys?.auth, 100) || !text(c.name, 80) || !within(c.lat, 90) || !within(c.lon, 180)) return null;
  const near = (v: number) => Math.round(v * 100) / 100; // alrededor de 1 km: alcanza para el clima y no guarda la ubicación exacta
  return { target: { endpoint: s.endpoint, p256dh: s.keys.p256dh, auth: s.keys.auth }, city: { name: c.name, lat: near(c.lat), lon: near(c.lon) } };
}

export async function save(sql: Sql, { target: t, city: c }: { target: Target; city: City }) {
  // Si cambió de ciudad, empieza de cero con los avisos ya enviados
  await sql`delete from sent where endpoint in (select endpoint from subscriptions where endpoint = ${t.endpoint} and (lat <> ${c.lat} or lon <> ${c.lon}))`;
  await sql`insert into subscriptions (endpoint, p256dh, auth, city, lat, lon) values (${t.endpoint}, ${t.p256dh}, ${t.auth}, ${c.name}, ${c.lat}, ${c.lon})
    on conflict (endpoint) do update set p256dh = excluded.p256dh, auth = excluded.auth, city = excluded.city, lat = excluded.lat, lon = excluded.lon`;
}
export const remove = (sql: Sql, endpoint: string) => sql`delete from subscriptions where endpoint = ${endpoint}`;
