import { PGlite } from '@electric-sql/pglite';
import { beforeEach, describe, expect, it } from 'vitest';
import * as webpush from 'web-push';
import { sampleWeather } from '../src/lib/sample';
import { notices } from '../src/lib/alerts';
import { check } from './check';
import { nearest } from './observation';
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
    expect(notices(f, city, at(0, 13))[0].body).toBe('Mendoza: hoy a las 20\u00a0h. Guardá el auto y evitá salir.');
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
  it('guarda la ubicación aproximada', () => expect(parse(ok)!.city).toEqual({ name: 'Mi ubicación', lat: -32.89, lon: -68.85 }));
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
  const add = (endpoint: string, c = city) => save(sql, { target: { endpoint, p256dh: 'p', auth: 'a' }, city: c });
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
  it('descarta las viejas, lejanas, incompletas o imposibles', () => {
    for (const bad of [{ ...same, obsTime: t - 7200 }, { ...same, lat: -34 }, { ...same, temp: null }, { ...same, temp: 99 }, { ...same, obsTime: undefined }]) expect(nearest([bad], me, now)).toBeNull();
    expect(nearest([{ ...same, dewp: 40 }], me, now)!.dew).toBeNull();
    expect(nearest([], me, now)).toBeNull();
  });
});
