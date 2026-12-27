import { timingSafeEqual } from 'node:crypto';
import { check } from '../server/check.js';
import { database, pushKeys } from '../server/db.js';
import { sender } from '../server/push.js';

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** La llama Vercel cada hora (vercel.json). Sin la clave correcta no hace nada. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) { console.error('Falta CRON_SECRET'); return Response.json({ error: 'Falta configurar CRON_SECRET' }, { status: 503 }); }
  if (!same(request.headers.get('authorization') ?? '', `Bearer ${secret}`)) return Response.json({ error: 'No autorizado' }, { status: 401 });
  try {
    const sql = await database(), result = await check(sql, sender(await pushKeys(sql)));
    console.log('Revisión', result);
    return Response.json(result, { status: result.failed ? 502 : 200 }); // 502 para que se note en el historial
  } catch (e) { console.error(e); return Response.json({ error: 'Falló la revisión' }, { status: 500 }); }
}
