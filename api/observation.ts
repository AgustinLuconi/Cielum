import { stationNear } from '../server/observation.js';

/** Medición más reciente del aeropuerto cercano. Pasa por acá porque ese servicio no acepta pedidos desde el navegador. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, lat = Number(q.get('lat') ?? NaN), lon = Number(q.get('lon') ?? NaN);
  if (!(Math.abs(lat) <= 85) || !(Math.abs(lon) <= 180)) return Response.json({ error: 'Datos inválidos' }, { status: 400 });
  try {
    return Response.json({ observation: await stationNear({ lat, lon }) }, { headers: { 'cache-control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=600' } });
  } catch (e) { console.error(e); return Response.json({ error: 'Medición no disponible' }, { status: 502 }); }
}
