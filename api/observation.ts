import { nearest, type Metar } from '../server/observation.js';

/** Medición más reciente del aeropuerto cercano. Pasa por acá porque ese servicio no acepta pedidos desde el navegador. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams, lat = Number(q.get('lat') ?? NaN), lon = Number(q.get('lon') ?? NaN);
  if (!(Math.abs(lat) <= 85) || !(Math.abs(lon) <= 180)) return Response.json({ error: 'Datos inválidos' }, { status: 400 });
  const side = 0.45, wide = side / Math.cos((lat * Math.PI) / 180), box = [lat - side, Math.max(-180, lon - wide), lat + side, Math.min(180, lon + wide)].map((v) => v.toFixed(2));
  try {
    const r = await fetch(`https://aviationweather.gov/api/data/metar?bbox=${box}&format=json`, { headers: { 'user-agent': 'Cielum (https://github.com/AgustinLuconi/Cielum)' }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(`Error ${r.status}`);
    const list = r.status === 204 ? [] : ((await r.json()) as Metar[]);
    return Response.json({ observation: nearest(list, { lat, lon }) }, { headers: { 'cache-control': 'public, max-age=300, s-maxage=600, stale-while-revalidate=600' } });
  } catch (e) { console.error(e); return Response.json({ error: 'Medición no disponible' }, { status: 502 }); }
}
