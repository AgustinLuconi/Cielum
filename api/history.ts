import { lastWeek } from '../server/observation.js';

/** Temperaturas de la última semana en un aeropuerto, para medir cuánto acierta el pronóstico */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[A-Z][A-Z0-9]{3}$/.test(id)) return Response.json({ error: 'Datos inválidos' }, { status: 400 });
  try {
    return Response.json({ readings: await lastWeek(id) }, { headers: { 'cache-control': 'public, max-age=3600, s-maxage=10800, stale-while-revalidate=10800' } });
  } catch (e) { console.error(e); return Response.json({ error: 'Historial no disponible' }, { status: 502 }); }
}
