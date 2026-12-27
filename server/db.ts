import { neon } from '@neondatabase/serverless';
import * as webpush from 'web-push';

export type Row = Record<string, unknown>;
export type Sql = (strings: TemplateStringsArray, ...values: unknown[]) => Promise<Row[]>;

let ready: Promise<Sql> | undefined;
/** Conexión a Neon. Crea las tablas la primera vez. */
export function database(): Promise<Sql> {
  const url = process.env.DATABASE_URL;
  if (!url) return Promise.reject(new Error('Falta DATABASE_URL'));
  ready ??= (async () => { const sql = neon(url) as unknown as Sql; await createTables(sql); return sql; })().catch((e: unknown) => { ready = undefined; throw e; });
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
