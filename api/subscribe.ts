import { database, pushKeys } from '../server/db.js';
import { sender } from '../server/push.js';
import { parse, remove, save, validEndpoint } from '../server/subscriptions.js';

const body = async (r: Request): Promise<unknown> => { try { const t = await r.text(); return t.length > 4000 ? null : JSON.parse(t); } catch { return null; } };
const bad = () => Response.json({ error: 'Datos inválidos' }, { status: 400 });
const down = (e: unknown) => { console.error(e); return Response.json({ error: 'No se pudo guardar' }, { status: 503 }); };

export async function POST(request: Request) {
  const data = parse(await body(request));
  if (!data) return bad();
  try {
    const sql = await database(), place = data.city.name === 'Mi ubicación' ? 'tu zona' : data.city.name;
    await save(sql, data);
    // Un aviso de prueba, para confirmar que llegan
    const result = await sender(await pushKeys(sql))(data.target, { title: 'Avisos activados', body: `Te vamos a avisar si se espera tormenta, granizo, ráfagas fuertes o Zonda en ${place}.`, tag: 'activados' });
    if (result === 'ok') return Response.json({ ok: true });
    await remove(sql, data.target.endpoint);
    return Response.json({ error: 'No se pudo enviar el aviso de prueba' }, { status: 502 });
  } catch (e) { return down(e); }
}

export async function DELETE(request: Request) {
  const endpoint = ((await body(request)) as { endpoint?: unknown } | null)?.endpoint;
  if (!validEndpoint(endpoint)) return bad();
  try { await remove(await database(), endpoint); return Response.json({ ok: true }); } catch (e) { return down(e); }
}
