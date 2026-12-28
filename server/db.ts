import { neon } from '@neondatabase/serverless';
import * as webpush from 'web-push';

export type Row = Record<string, unknown>;
export type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Row[]>;

let ready: Promise<Sql> | undefined;
/** Conexión a Neon. Crea las tablas la primera vez. */
export function database(): Promise<Sql> {
  const url = process.env.DATABASE_URL;
  if (!url) return Promise.reject(new Error('Falta DATABASE_URL'));
  ready ??= (async () => { const sql = neon(url) as unknown as Sql; await createTables(sql).catch(() => createTables(sql)); /* si dos pedidos las crean a la vez, uno falla: al repetir ya existen */ return sql; })().catch((e: unknown) => { ready = undefined; throw e; });
  return ready;
}

export async function createTables(sql: Sql) {
  await sql`create table if not exists subscriptions (
    endpoint text primary key, p256dh text not null, auth text not null,
    city text not null, lat double precision not null, lon double precision not null,
    created_at timestamptz not null default now())`;
  await sql`create table if not exists sent (
    endpoint text not null references subscriptions(endpoint) on delete cascade, key text not null,
    sent_at timestamptz not null default now(), primary key (endpoint, key))`;
  await sql`alter table subscriptions add column if not exists frost boolean not null default true`;
  // Un dispositivo puede seguir varios lugares. La ciudad de "subscriptions" es la primera, de cuando se guardaba una sola.
  await sql`create table if not exists places (
    endpoint text not null references subscriptions(endpoint) on delete cascade,
    lat double precision not null, lon double precision not null, city text not null, primary key (endpoint, lat, lon))`;
  await sql`insert into places (endpoint, lat, lon, city) select endpoint, lat, lon, city from subscriptions s
    where not exists (select 1 from places p where p.endpoint = s.endpoint) on conflict do nothing`;
  await sql`create table if not exists settings (name text primary key, value text not null)`;
}

export interface Keys { publicKey: string; privateKey: string }
/** Claves para firmar los avisos: se crean una sola vez y quedan en la base. Si cambian, todos tienen que volver a activarlos. */
export async function pushKeys(sql: Sql): Promise<Keys> {
  const read = async () => (await sql`select value from settings where name = 'vapid'`)[0]?.value as string | undefined;
  let value = await read();
  if (!value) {
    await sql`insert into settings (name, value) values ('vapid', ${JSON.stringify(webpush.generateVAPIDKeys())}) on conflict (name) do nothing`;
    value = await read(); // si dos pedidos llegan juntos, vale la que se guardó primero
  }
  return JSON.parse(value!) as Keys;
}
