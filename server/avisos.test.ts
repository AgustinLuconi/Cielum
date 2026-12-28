import { PGlite } from '@electric-sql/pglite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MODELS } from '../src/lib/blend';
import * as webpush from 'web-push';
import { sampleWeather } from '../src/lib/sample';
import { notices, summary } from '../src/lib/alerts';
import { check, loadForecast } from './check';
import { nearest, readings } from './observation';
import { createTables, pushKeys, type Sql } from './db';
import type { Message, Send } from './push';
import { parse, remove, save } from './subscriptions';

const { forecast: f } = sampleWeather(), city = { name: 'Mendoza', lat: -32.89, lon: -68.83 };
const at = (day: number, hour: number) => Date.parse(`${f.daily.time[day]}T${String(hour).padStart(2, '0')}:05:00Z`) - f.utc_offset_seconds * 1000;
const kinds = (day: number, hour: number, c = city) => notices(f, c, at(day, hour)).map((n) => n.kind);

describe('qué se avisa', () => {
  it('la tormenta de las 20 h se avisa desde las 8, no antes', () => {
    expect(kinds(0, 7)).toEqual([]);
    expect(kinds(0, 8)).toEqual(['granizo']);
    expect(summary(notices(f, city, at(0, 13))).body).toBe('Mendoza: hoy a las 20\u00a0h. Guardá el auto y evitá salir.');
  });
  it('el Zonda se avisa el día antes, pero no de madrugada', () => {
    expect(kinds(1, 12)).toEqual([]);
    expect(kinds(1, 13)).toEqual(['zonda']);
    expect(kinds(2, 2)).toEqual([]);
    expect(kinds(2, 7)).toEqual(['zonda']);
  });
  it('fuera de Cuyo, ese mismo viento se avisa como ráfagas', () => expect(kinds(2, 10, { name: 'Buenos Aires', lat: -34.6, lon: -58.4 })).toEqual(['rafagas']));
});

describe('suscripciones', () => {
  const ok = { subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/a', keys: { p256dh: 'x', auth: 'y' } }, city: { name: 'Mi ubicación', lat: -32.88954, lon: -68.84512 } };
  it('guarda la ubicación aproximada', () => expect(parse(ok)).toMatchObject({ cities: [{ name: 'Mi ubicación', lat: -32.89, lon: -68.85 }], frost: true }));
  it('acepta varios lugares, sin repetir, hasta diez', () => {
    const many = (n: number) => ({ subscription: ok.subscription, frost: false, cities: Array.from({ length: n }, (_, i) => ({ name: `L${i}`, lat: -30 - i, lon: -68 })) });
    expect(parse(many(10))).toMatchObject({ frost: false }); expect(parse(many(10))!.cities).toHaveLength(10);
    expect(parse(many(11))).toBeNull(); expect(parse(many(0))).toBeNull();
    expect(parse({ subscription: ok.subscription, cities: [ok.city, { ...ok.city, name: 'Casa', lat: -32.8896 }] })!.cities).toHaveLength(1);
    expect(parse({ subscription: ok.subscription, cities: [null] })).toBeNull(); expect(parse({ ...many(1), frost: 'no' })).toBeNull();
  });
  it('rechaza datos inválidos y direcciones ajenas', () => {
    for (const endpoint of ['http://fcm.googleapis.com/a', 'https://localhost/a', 'https://fcm.googleapis.com.malo.com/a', 'https://malofcm.googleapis.com.ar/a', 'https://fcm.googleapis.com:8080/a', 'nada', 5]) expect(parse({ ...ok, subscription: { ...ok.subscription, endpoint } })).toBeNull();
    for (const endpoint of ['https://updates.push.services.mozilla.com/a', 'https://web.push.apple.com/a', 'https://db5p.notify.windows.com/a']) expect(parse({ ...ok, subscription: { ...ok.subscription, endpoint } })).not.toBeNull();
    expect(parse({ ...ok, city: { ...ok.city, lat: 91 } })).toBeNull();
    expect(parse(null)).toBeNull();
  });
});

describe('revisión, contra un Postgres real', () => {
  let sql: Sql, log: [string, Message][];
  const send: Send = async (to, m) => { log.push([to.endpoint, m]); return 'ok'; };
  const add = (endpoint: string, c = city, ...more: typeof city[]) => save(sql, { target: { endpoint, p256dh: 'p', auth: 'a' }, cities: [c, ...more], frost: true });
  const run = (s: Send, day: number, hour: number) => check(sql, s, async () => f, at(day, hour));
  beforeEach(async () => { const db = new PGlite(); sql = async (s, ...v) => (await db.sql(s, ...v)).rows as never; await createTables(sql); await createTables(sql); log = []; });

  it('avisa una sola vez a cada dispositivo, aunque dos revisiones coincidan', async () => {
    await add('a'); await add('b');
    await Promise.all([run(send, 0, 13), run(send, 0, 13)]);
    await run(send, 0, 14);
    expect(log.map(([e]) => e).toSorted()).toEqual(['a', 'b']);
    expect(log[0][1].title).toBe('Tormenta y posible granizo');
  });
  it('reintenta lo que falló y borra los dispositivos que ya no existen', async () => {
    await add('a');
    expect(await run(async () => 'error', 0, 13)).toMatchObject({ sent: 0 });
    expect(await run(send, 0, 14)).toMatchObject({ sent: 1 });
    expect(await run(async () => 'gone', 1, 14)).toMatchObject({ removed: 1 });
    expect(await sql`select * from subscriptions`).toEqual([]);
    expect(await sql`select * from sent`).toEqual([]);
  });
  it('si una ciudad falla, avisa igual a las demás', async () => {
    await add('a'); await add('b', { name: 'San Rafael', lat: -34.61, lon: -68.33 });
    const r = await check(sql, send, async (c) => { if (c.lat === -32.89) throw new Error('sin pronóstico'); return f; }, at(0, 13));
    expect(r).toMatchObject({ cities: 2, failed: 1, sent: 1 });
  });
  it('al cambiar de ciudad vuelve a avisar, y al desactivar deja de hacerlo', async () => {
    await add('a'); await run(send, 0, 13);
    await add('a', { name: 'San Rafael', lat: -34.61, lon: -68.33 }); await run(send, 0, 13);
    expect(log[1][1].body).toContain('San Rafael');
    await remove(sql, 'a');
    expect(await run(send, 0, 13)).toMatchObject({ cities: 0 });
  });
  it('no repite como tormenta algo ya avisado como granizo', async () => {
    await add('a'); await run(send, 0, 13);
    const mild = { ...f, hourly: { ...f.hourly, weather_code: f.hourly.weather_code.map((c) => (c === 96 ? 95 : c)) } };
    await check(sql, send, async () => mild, at(0, 14));
    expect(log).toHaveLength(1);
  });
  it('junta en un aviso el mismo episodio de varios lugares, con el nombre que puso cada uno', async () => {
    const casa = { name: 'Casa', lat: -32.95, lon: -68.8 }, finca = { name: 'Finca', lat: -33.77, lon: -69.04 };
    expect(await add('a', casa, finca)).toBe(true); await add('b', { ...casa, name: 'Trabajo' });
    expect(await run(send, 0, 13)).toMatchObject({ cities: 2, sent: 2 });
    const body = (e: string) => log.filter(([x]) => x === e).map(([, m]) => m.body);
    expect(body('a')).toEqual(['Casa y Finca: hoy a las 20\u00a0h. Guardá el auto y evitá salir.']);
    expect(body('b')[0]).toContain('Trabajo: hoy');
    // Al sumar un lugar solo avisa por el nuevo; al quitarlo, no queda nada guardado
    expect(await add('a', casa, finca, city)).toBe(false); await run(send, 0, 14);
    expect(body('a').slice(1)).toEqual(['Mendoza: hoy a las 20\u00a0h. Guardá el auto y evitá salir.']);
    await add('a', finca);
    expect((await sql`select city from places where endpoint = 'a'`)).toEqual([{ city: 'Finca' }]);
    expect(await sql`select key from sent where endpoint = 'a'`).toHaveLength(1);
  });
  it('si las horas no coinciden las separa por lugar', () => {
    const n = notices(f, city, at(0, 13))[0];
    expect(summary([n, { ...n, place: 'Finca', when: 'hoy a las 22 h' }]).body).toMatch(/^Mendoza: hoy a las 20\sh\. Finca: hoy a las 22 h\. Guardá/);
  });
  it('mantiene los avisos activados antes de poder elegir varios lugares', async () => {
    await sql`insert into subscriptions (endpoint, p256dh, auth, city, lat, lon) values ('viejo', 'p', 'a', 'Mendoza', -32.89, -68.83)`;
    await createTables(sql);
    expect(await run(send, 0, 13)).toMatchObject({ cities: 1, sent: 1 });
  });
  it('la helada se avisa a la tarde con la mínima, una vez, y solo a quien la quiere', async () => {
    const cold = { ...f, hourly: { ...f.hourly, weather_code: f.hourly.weather_code.map(() => 0), wind_gusts_10m: f.hourly.wind_gusts_10m.map(() => 10), temperature_2m: f.hourly.time.map((t) => { const h = Number(t.slice(11, 13)); return h === 6 ? -4 : h >= 4 && h <= 7 ? 1 : 15; }) } };
    const go = (d: number, h: number) => check(sql, send, async () => cold, at(d, h));
    await add('a'); await save(sql, { target: { endpoint: 'b', p256dh: 'p', auth: 'a' }, cities: [city], frost: false });
    await go(0, 10); expect(log).toHaveLength(0);
    await go(0, 14); await go(0, 20); await go(1, 4);
    expect(log.map(([e, m]) => [e, m.title, m.body])).toEqual([['a', 'Helada fuerte', 'Mendoza: mínima de -4° mañana a las 6\u00a0h. Cubrí las plantas y protegé los caños.']]);
    await go(1, 14); expect(log).toHaveLength(2);
  });
  it('crea las claves una sola vez y sirven para cifrar un aviso', async () => {
    const [a, b] = await Promise.all([pushKeys(sql), pushKeys(sql)]);
    expect(a).toEqual(b);
    const phone = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']) as CryptoKeyPair, p256dh = Buffer.from(await crypto.subtle.exportKey('raw', phone.publicKey)).toString('base64url');
    const r = webpush.generateRequestDetails({ endpoint: 'https://fcm.googleapis.com/x', keys: { p256dh, auth: Buffer.alloc(16, 1).toString('base64url') } }, 'hola', { vapidDetails: { subject: 'https://github.com/AgustinLuconi/Cielum', ...a } });
    expect(r.headers.Authorization).toContain(a.publicKey);
    expect(r.body!.length).toBeGreaterThan(50);
  });
});

describe('estación más cercana', () => {
  const now = Date.UTC(2026, 11, 27, 17, 40), t = Date.UTC(2026, 11, 27, 17) / 1000, me = { lat: -32.89, lon: -68.83 };
  // Formato real del servicio, tal como respondió para Mendoza
  const same = { icaoId: 'SAME', obsTime: t, temp: 31, dewp: 7, lat: -32.832, lon: -68.793, elev: 709, name: 'Mendoza/Plumerillo Arpt, M, AR' };
  it('elige la más cercana y limpia el nombre', () => expect(nearest([{ ...same, lat: -33.1, name: 'Lejos' }, same], me, now)).toMatchObject({ name: 'Mendoza/Plumerillo', temp: 31, dew: 7, elevation: 709 }));
  it('ordena el historial y descarta lo incompleto', () => expect(readings([{ obsTime: 20, temp: 5 }, { obsTime: 10, temp: 4 }, { obsTime: 20, temp: 5 }, { obsTime: 30, temp: null }, { temp: 3 }])).toEqual([[10, 4], [20, 5]]));
  it('descarta las viejas, lejanas, incompletas o imposibles', () => {
    for (const bad of [{ ...same, obsTime: t - 7200 }, { ...same, lat: -34 }, { ...same, temp: null }, { ...same, temp: 99 }, { ...same, obsTime: undefined }]) expect(nearest([bad], me, now)).toBeNull();
    expect(nearest([{ ...same, dewp: 40 }], me, now)!.dew).toBeNull();
    expect(nearest([], me, now)).toBeNull();
  });
});

describe('avisos con la temperatura corregida', () => {
  const now = Math.floor(Date.now() / 36e5) * 3600, times = Array.from({ length: 240 }, (_, i) => now + i * 3600), iso = times.map((t) => new Date(t * 1000).toISOString().slice(0, 16)), ids = Object.keys(MODELS);
  // El pronóstico da 4°; en la estación, los modelos siempre dan 3° de más y ahora también
  const serve = (down: (url: string) => boolean = () => false) => vi.stubGlobal('fetch', async (input: string) => {
    const url = String(input), q = new URL(url).searchParams;
    if (down(url)) return new Response('', { status: 502 });
    const series = (t: unknown[], key: string, v: number) => ({ time: t, ...Object.fromEntries((q.get('hourly') ?? '').split(',').flatMap((k) => (q.has('models') ? ids.map((m) => [`${k}_${m}`, t.map(() => (k.startsWith(key) ? v : 0))]) : [[k, t.map(() => (k.startsWith(key) ? v : 0))]]))) });
    if (url.includes('aviationweather')) { const m = (t: number) => ({ icaoId: 'SAME', obsTime: t, temp: 1, dewp: 0, lat: -32.89, lon: -68.85, elev: 709, name: 'Mendoza' }); return Response.json(q.has('hours') ? Array.from({ length: 168 }, (_, i) => m(now - i * 3600)) : [m(now)]); }
    if (url.includes('previous-runs')) return Response.json({ hourly: series(Array.from({ length: 192 }, (_, i) => now - (170 - i) * 3600), 'temperature', 4) });
    if (q.has('past_hours')) return Response.json({ hourly: series([-3, -2, -1, 0, 1].map((h) => now + h * 3600), 'temperature', 4) });
    return Response.json({ utc_offset_seconds: 0, hourly: series(iso, 'temperature', 4) });
  });
  const place = { name: 'Finca', lat: -32.89, lon: -68.85 };
  afterEach(() => vi.unstubAllGlobals());
  it('detecta una helada que el pronóstico sin corregir no veía, también para mañana', async () => {
    serve(); const f = await loadForecast(place);
    expect(f.adjusted).toBe(true); expect(f.hourly.temperature_2m[0]).toBeCloseTo(1); expect(f.hourly.temperature_2m[30]).toBeLessThan(2);
    expect(notices(f, place, now * 1000).map((n) => n.kind)).toContain('helada');
  });
  it('sin el historial usa solo la medición de ahora', async () => {
    serve((u) => u.includes('hours=168')); const f = await loadForecast(place);
    expect(f.hourly.temperature_2m[0]).toBeCloseTo(1); expect(f.hourly.temperature_2m[60]).toBeCloseTo(4, 1);
  });
  it('si la estación no responde, avisa igual con el pronóstico sin corregir', async () => {
    serve((u) => u.includes('aviationweather')); const f = await loadForecast(place);
    expect(f.adjusted).toBe(false); expect(f.hourly.temperature_2m[0]).toBe(4);
  });
});
