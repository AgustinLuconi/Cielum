import { database, pushKeys } from '../server/db.js';

/** Clave pública para activar los avisos. La app usa esta respuesta para saber si hay servidor. */
export async function GET() {
  try { return Response.json({ key: (await pushKeys(await database())).publicKey }); }
  catch (e) { console.error(e); return Response.json({ error: 'Avisos no disponibles' }, { status: 503 }); }
}
