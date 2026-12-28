import { readings, type Metar } from '../server/observation.js';

/** Temperaturas de la última semana en un aeropuerto, para medir cuánto acierta el pronóstico */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get('id') ?? '';
  if (!/^[A-Z][A-Z0-9]{3}$/.test(id)) return Response.json({ error: 'Datos inválidos' }, { status: 400 });
  try {
    const r = await fetch(`https://aviationweather.gov/api/data/metar?ids=${id}&format=json&hours=168`, { headers: { 'user-agent': 'Cielum (https://github.com/AgustinLuconi/Cielum)' }, signal: AbortSignal.timeout(9000) });
    if (!r.ok) throw new Error(`Error ${r.status}`);
    return Response.json({ readings: readings(r.status === 204 ? [] : ((await r.json()) as Metar[])) }, { headers: { 'cache-control': 'public, max-age=3600, s-maxage=10800, stale-while-revalidate=10800' } });
  } catch (e) { console.error(e); return Response.json({ error: 'Historial no disponible' }, { status: 502 }); }
}
