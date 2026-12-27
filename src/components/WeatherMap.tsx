import { useQuery } from '@tanstack/react-query';
import { MapLibreMap, Marker, NavigationControl, setWorkerUrl, type CanvasSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { atHour, fetchFields, fetchSpot, gradient, hourText, insideGrid, paint, rainGrid, rainNearby, rainText, RAMPS, sample, SIZE, type Fields, type Layer, type Spot } from '../lib/fields';
import { correct, kilometers } from '../lib/blend';
import { useCorrection, useStored } from '../lib/hooks';
import { locate, placeText, type Located } from '../lib/location';
import type { SavedPlaces } from '../lib/saved';
import { useUnits } from '../lib/units';
import { clock, has, num, sameCity, type City, type Num } from '../lib/weather';
import { Dialog, PlaceSearch, SavedList } from './Dialogs';
import { StarButton } from './Places';
import { Icon, Stat } from './ui';

setWorkerUrl(workerUrl);
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const styleUrl = () => `https://tiles.openfreemap.org/styles/${dark.matches ? 'dark' : 'positron'}`;

type Target = { place: City; from: 'app' | 'busqueda' | 'dispositivo' | 'mapa' };

function useMap(center: City, target: Target, me: Located | null, saved: City[], onTap: (c: City, from: Target['from']) => void, onFail: () => void) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MapLibreMap | null>(null), pin = useRef<Marker | null>(null);
  const [canvas] = useState(() => Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }));
  const corners = useRef(rainGrid(center).corners), tap = useRef(onTap), first = useRef(target);
  useEffect(() => { tap.current = onTap; });
  useEffect(() => {
    const start: [number, number] = [first.current.place.lon, first.current.place.lat];
    const m = new MapLibreMap({ container: box.current!, style: styleUrl(), center: start, zoom: 5.8, minZoom: 4.5, maxZoom: 12, dragRotate: false, pitchWithRotate: false, scrollZoom: !matchMedia('(min-width: 700px)').matches, attributionControl: { compact: true, customAttribution: 'Pronóstico: Open-Meteo' }, locale: { 'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar', 'AttributionControl.ToggleAttribution': 'Ver fuentes del mapa', 'Map.Title': 'Mapa del tiempo' } });
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    pin.current = new Marker({ element: Object.assign(document.createElement('div'), { className: 'city-pin' }) }).setLngLat(start).addTo(m);
    m.on('style.load', () => {
      const layers = m.getStyle().layers;
      for (const l of layers) if (l.type === 'symbol' && l['source-layer'] === 'place') m.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:es'], ['get', 'name']]);
      m.addSource('fields', { type: 'canvas', canvas, animate: false, coordinates: corners.current });
      // Debajo de los nombres, para que se sigan leyendo
      m.addLayer({ id: 'fields', type: 'raster', source: 'fields', paint: { 'raster-fade-duration': 0 } }, layers.find((l) => l.type === 'symbol')?.id);
    });
    m.on('click', (e) => { const p = e.lngLat.wrap(); tap.current({ name: nearby(m, p.lat, p.lng), lat: +p.lat.toFixed(4), lon: +p.lng.toFixed(4) }, 'mapa'); });
    m.on('error', () => { if (!m.isStyleLoaded()) onFail(); });
    const theme = () => m.setStyle(styleUrl());
    dark.addEventListener('change', theme);
    return () => { dark.removeEventListener('change', theme); m.remove(); map.current = null; };
  }, [canvas, onFail]);
  useEffect(() => { corners.current = rainGrid(center).corners; (map.current?.getSource('fields') as CanvasSource | undefined)?.setCoordinates(corners.current); }, [center]);
  useEffect(() => {
    const { place, from } = target;
    pin.current?.setLngLat([place.lon, place.lat]);
    // Al tocar el mapa no se mueve: el punto ya está a la vista
    if (target !== first.current && from !== 'mapa') map.current?.flyTo({ center: [place.lon, place.lat], zoom: from === 'dispositivo' ? 9.5 : from === 'busqueda' ? 7.5 : 5.8, duration: 1600 });
  }, [target]);
  useEffect(() => {
    if (!me || !map.current) return;
    const dot = new Marker({ element: Object.assign(document.createElement('div'), { className: 'me-pin' }) }).setLngLat([me.city.lon, me.city.lat]).addTo(map.current);
    return () => { dot.remove(); };
  }, [me]);
  // Una estrella en cada lugar guardado; al tocarla se abre
  useEffect(() => {
    const m = map.current; if (!m) return;
    const marks = saved.map((c) => {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'saved-pin', textContent: c.name });
      b.setAttribute('aria-label', `Ver ${c.name} en el mapa`);
      b.addEventListener('click', (e) => { e.stopPropagation(); tap.current(c, 'mapa'); });
      return new Marker({ element: b, anchor: 'bottom', offset: [0, -12] }).setLngLat([c.lon, c.lat]).addTo(m);
    });
    return () => marks.forEach((x) => x.remove());
  }, [saved]);
  return { box, map, canvas };
}

/** Nombra un punto por el lugar más cercano que figura en el mapa */
function nearby(m: MapLibreMap, lat: number, lon: number) {
  let best = 20, name = ''; // hasta 20 km
  for (const [id, s] of Object.entries(m.getStyle().sources)) {
    if (s.type !== 'vector') continue;
    for (const f of m.querySourceFeatures(id, { sourceLayer: 'place' })) {
      if (f.geometry.type !== 'Point' || !['city', 'town', 'village', 'suburb', 'hamlet'].includes(String(f.properties.class))) continue;
      const [x, y] = f.geometry.coordinates, d = kilometers({ lat, lon }, { lat: y, lon: x }), label = f.properties['name:es'] ?? f.properties.name;
      if (d < best && label) { best = d; name = String(label); }
    }
  }
  return name ? (best < 3 ? name : `Cerca de ${name}`) : 'Punto elegido';
}

const SPEEDS = [0.5, 1, 2];

function Player({ times, offset, hour, setHour, value }: { times: number[]; offset: number; hour: number; setHour: (h: number | ((h: number) => number)) => void; value: string }) {
  const [playing, setPlaying] = useState(false), [speed, setSpeed] = useStored('cielum.mapSpeed', 1), still = useReducedMotion(), last = times.length - 1, held = useRef(false);
  useEffect(() => {
    if (!playing) return;
    let id = 0, before = performance.now(), wait = 0;
    const step = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - before) / 1000)); // el primer cuadro puede traer una hora anterior a la del toque
      before = now; wait += dt;
      // Mientras se arrastra la barra espera, y después sigue desde ahí. Con movimiento reducido avanza de a una hora.
      if (!held.current && (!still || wait > 0.9 / speed)) { const by = still ? 1 : dt * 2.4 * speed; wait = 0; setHour((h) => (h >= last ? 0 : Math.min(last, h + by))); }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing, still, last, speed, setHour]);
  const hold = () => { held.current = true; const free = () => { held.current = false; removeEventListener('pointerup', free); removeEventListener('pointercancel', free); }; addEventListener('pointerup', free); addEventListener('pointercancel', free); };
  const local = (i: number) => new Date((times[i] + offset) * 1000), day = (i: number) => (local(i).getUTCDate() === local(0).getUTCDate() ? 'Hoy' : 'Mañana'), now = Math.round(hour), label = `${day(now)}, ${clock(local(now).getUTCHours())}`;
  return (
    <div className="px-1 pt-3">
      <div className="flex items-center gap-3">
        <button type="button" aria-label={playing ? 'Pausar' : 'Ver las próximas horas'} onClick={() => { if (!playing && hour >= last) setHour(0); setPlaying(!playing); }} className="grid size-12 shrink-0 place-items-center rounded-full bg-azul text-fondo"><Icon name={playing ? 'pause' : 'play'} filled /></button>
        <div className="min-w-0 flex-1">
          <b data-testid="map-time" className="block">{label}</b><b className="num" data-testid="map-value">{value}</b>
        </div>
        <div role="group" aria-label="Velocidad" className="flex shrink-0 rounded-xl bg-celeste p-1">
          {SPEEDS.map((v) => <button key={v} type="button" aria-pressed={speed === v} aria-label={`Velocidad ${num(v, 1)}`} onClick={() => setSpeed(v)} className="min-h-9 min-w-10 rounded-lg px-1.5 font-semibold text-mute transition-colors aria-pressed:bg-azul aria-pressed:text-fondo">{num(v, 1)}×</button>)}
        </div>
      </div>
      <input type="range" min="0" max={last} step="any" value={hour} onPointerDown={hold} onChange={(e) => setHour(Number(e.target.value))}
        onKeyDown={(e) => { const by = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key]; if (by) { e.preventDefault(); setHour(Math.max(0, Math.min(last, Math.round(hour) + by))); } }}
        aria-label="Hora del mapa" aria-valuetext={`${label}: ${value}`} className="timeline mt-1 w-full" style={{ '--p': `${(hour / last) * 100}%` } as CSSProperties} />
      <div className="note flex justify-between">{[0, Math.round(last / 2), last].map((i) => <span key={i}>{day(i)} {local(i).getUTCHours()} h</span>)}</div>
    </div>
  );
}

/** Mapa ampliado. Se cierra con el botón, con Escape o con "atrás" del celular. */
function useFull() {
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    history.pushState({ mapa: true }, '');
    const back = () => setFull(false), key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) history.back(); };
    addEventListener('popstate', back); addEventListener('keydown', key);
    document.documentElement.style.overflow = 'hidden';
    return () => { removeEventListener('popstate', back); removeEventListener('keydown', key); document.documentElement.style.overflow = ''; };
  }, [full]);
  return [full, () => (full ? history.back() : setFull(true))] as const;
}

/** Corrientes de viento: partículas que siguen la dirección y la velocidad del pronóstico */
function useWind(canvas: RefObject<HTMLCanvasElement | null>, map: RefObject<MapLibreMap | null>, city: City, fields: Fields | undefined, hour: RefObject<number>, on: boolean) {
  const still = useReducedMotion(), { lat, lon } = city;
  useEffect(() => {
    const c = canvas.current, m = map.current;
    if (!c || !m || !on || !fields) return;
    const ctx = c.getContext('2d')!, [nw, , se] = rainGrid({ name: '', lat, lon }).corners, dpr = Math.min(2, devicePixelRatio || 1);
    let W = 0, H = 0, id = 0, before = performance.now(), visible = true, shown = -1, u = fields.u[0], v = fields.v[0];
    // Nacen solo en la parte de la grilla que se ve, así al acercar no quedan pocas
    let x0 = 0, x1 = 1, y0 = 0, y1 = 1;
    const born = () => ({ x: x0 + Math.random() * (x1 - x0), y: y0 + Math.random() * (y1 - y0), life: Math.random() * 3.5 });
    const parts = Array.from({ length: 420 }, born);
    const clear = () => ctx.clearRect(0, 0, W, H);
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - before) / 1000)); before = now;
      if (hour.current !== shown) { shown = hour.current; u = atHour(fields.u, shown); v = atHour(fields.v, shown); if (still) clear(); }
      const a = m.project(nw), b = m.project(se), w = b.x - a.x, h = b.y - a.y, unit = (v: number) => Math.max(0, Math.min(1, v));
      x0 = unit(-a.x / w); x1 = unit((W - a.x) / w); y0 = unit(-a.y / h); y1 = unit((H - a.y) / h);
      ctx.strokeStyle = dark.matches ? 'rgba(255,255,255,.85)' : 'rgba(14,34,56,.72)'; ctx.lineCap = 'round'; ctx.lineWidth = 1.5;
      if (still) { // con movimiento reducido, flechas quietas
        clear();
        for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
          const x = x0 + ((x1 - x0) * i) / 12, y = y0 + ((y1 - y0) * j) / 12, p = sample(u, x, y), q = -sample(v, x, y), s = Math.hypot(p, q) || 1, l = 7 + Math.min(12, s / 4), cx = a.x + x * w, cy = a.y + y * h, ex = (p / s) * l, ey = (q / s) * l;
          ctx.beginPath(); ctx.moveTo(cx - ex / 2, cy - ey / 2); ctx.lineTo(cx + ex / 2, cy + ey / 2); ctx.lineTo(cx + ex / 2 - ex * 0.35 - ey * 0.25, cy + ey / 2 - ey * 0.35 + ex * 0.25); ctx.stroke();
        }
      } else {
        ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt * 3.2)})`; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath();
        for (const p of parts) {
          p.life -= dt;
          if (p.life < 0 || p.x < x0 || p.x > x1 || p.y < y0 || p.y > y1) Object.assign(p, born());
          const x = a.x + p.x * w, y = a.y + p.y * h, dx = (sample(u, p.x, p.y) * 1.5 + 0.01) * dt, dy = -sample(v, p.x, p.y) * 1.5 * dt;
          ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy); p.x += dx / w; p.y += dy / h;
        }
        ctx.stroke();
      }
      id = visible ? requestAnimationFrame(frame) : 0;
    };
    const size = new ResizeObserver(() => { W = c.clientWidth; H = c.clientHeight; c.width = W * dpr; c.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); });
    const seen = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !id) { before = performance.now(); id = requestAnimationFrame(frame); } });
    size.observe(c); seen.observe(c); m.on('move', clear); id = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(id); size.disconnect(); seen.disconnect(); m.off('move', clear); clear(); };
  }, [canvas, map, lat, lon, fields, hour, on, still]);
}

const LAYERS: [Layer, string][] = [['rain', 'Lluvia'], ['wind', 'Viento'], ['temp', 'Temperatura']];

const SIDES = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
const between = (v: Num[], at: number) => { const i = Math.floor(at), a = v[i], b = v[Math.min(v.length - 1, i + 1)]; return has(a) && has(b) ? a + (b - a) * (at - i) : (a ?? null); };

export default function WeatherMap({ city, saved, temps, onUse }: { city: City; saved: SavedPlaces; temps?: Num[]; onUse: (c: City) => void }) {
  const [broken, setBroken] = useState(false), [fail] = useState(() => () => setBroken(true)), units = useUnits();
  const [target, setTarget] = useState<Target>({ place: city, from: 'app' }), [center, setCenter] = useState(city);
  const [me, setMe] = useState<Located | null>(null), [locating, setLocating] = useState(false), [problem, setProblem] = useState(''), [searching, setSearching] = useState(false);
  const go = (place: City, from: Target['from']) => { setProblem(''); setTarget({ place, from }); if (!insideGrid(center, place)) setCenter(place); };
  // Si cambia la ciudad de la app, el mapa la acompaña
  const [known, setKnown] = useState(city);
  if (!sameCity(known, city)) { setKnown(city); if (!sameCity(target.place, city)) go(city, 'app'); }
  // Al ponerle nombre a un lugar, mostrarlo enseguida
  const named = saved.list.find((c) => sameCity(c, target.place));
  if (named && named.name !== target.place.name) setTarget({ place: named, from: 'mapa' });
  const { box, map, canvas } = useMap(center, target, me, saved.list, (c, from) => go(c, from), fail), streams = useRef<HTMLCanvasElement>(null);
  const [layer, setLayer] = useState<Layer>('rain'), [hour, setHour] = useState(0), at = useRef(0), { place } = target;
  const findMe = () => { setLocating(true); setProblem(''); locate().then((l) => { setMe(l); go(l.city, 'dispositivo'); }, (e: Error) => setProblem(e.message)).finally(() => setLocating(false)); };

  const q = useQuery({ queryKey: ['fields', center.lat, center.lon], queryFn: ({ signal }) => fetchFields(center, signal), staleTime: 30 * 60_000, networkMode: 'always' }), fields = q.data;
  const p = useQuery({ queryKey: ['spot', place.lat, place.lon], queryFn: ({ signal }) => fetchSpot(place, signal), staleTime: 15 * 60_000, networkMode: 'always' });
  const fix = useCorrection(place), spot = p.data && correct(p.data, p.data.times, fix);
  useEffect(() => {
    at.current = hour;
    const ctx = canvas.getContext('2d')!;
    if (fields) paint(ctx, atHour(fields[layer], hour), RAMPS[layer]); else ctx.clearRect(0, 0, SIZE, SIZE);
    const s = map.current?.getSource('fields') as CanvasSource | undefined;
    s?.play(); s?.pause(); // vuelve a leer el dibujo una sola vez
    map.current?.triggerRepaint();
  }, [fields, hour, layer, canvas, map]);
  useWind(streams, map, center, fields, at, layer === 'wind');

  const show = (v: number) => (layer === 'rain' ? `${num(v, 1)} mm/h` : layer === 'wind' ? units.speedText(v) : units.temp(v));
  const here = spot ? { rain: spot.precipitation, wind: spot.wind_speed_10m, temp: spot.temperature_2m }[layer].map((v) => v ?? 0) : [], top = here.indexOf(Math.max(...here));
  const text = !spot ? (p.isError ? '' : 'Cargando el pronóstico del lugar…') : layer === 'rain' ? rainText(here, spot.times, !!fields && rainNearby(fields), place.name, spot.offset)
    : `${layer === 'wind' ? 'Viento más fuerte' : 'Más calor'} en ${placeText(place.name)}: ${show(here[top])}, cerca de ${hourText(spot.times, top, spot.offset)}`;
  const failed = q.isError || p.isError, warning = problem || (failed ? 'No se pudo cargar el pronóstico.' : broken ? 'No se pudo cargar el mapa. Revisá tu conexión.' : '');
  const ramp = RAMPS[layer], read = (k: Exclude<keyof Spot, 'offset' | 'times'>) => (spot ? between(spot[k], hour) : null), dir = spot?.wind_direction_10m[Math.round(hour)], own = sameCity(place, city), [full, toggleFull] = useFull();
  return (
    <div className={full ? 'fixed inset-0 z-50 flex flex-col bg-fondo pt-[env(safe-area-inset-top)] pb-[max(10px,env(safe-area-inset-bottom))]' : 'contents'}>
      <p className={full ? 'sr-only' : 'mb-3 min-h-[2.8em] font-semibold md:min-h-[1.4em]'} aria-live="polite">{text}</p>
      <div role="group" aria-label="Qué mostrar en el mapa" className={`grid grid-cols-3 rounded-xl bg-celeste p-1 ${full ? 'mx-2.5 my-2 md:w-[420px]' : 'mb-3'}`}>
        {LAYERS.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={layer === id} onClick={() => setLayer(id)} className="relative min-h-10 rounded-lg font-semibold text-mute transition-colors aria-pressed:text-fondo">
            {layer === id && <motion.i layoutId="map-layer" className="absolute inset-0 rounded-lg bg-azul" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<span className="relative">{name}</span>
          </button>
        ))}
      </div>
      <div className={`relative flex-1 overflow-hidden bg-hueco ${full ? 'min-h-0' : 'min-h-[340px] rounded-[20px] md:h-[400px] md:flex-none'}`}>
        <div ref={box} className="!absolute inset-0" />
        <canvas ref={streams} data-testid="streams" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
        <div className="absolute top-2.5 right-[60px] left-2.5 z-10 flex gap-2">
          <button type="button" onClick={() => setSearching(true)} aria-label={`Buscar un lugar en el mapa. Ahora: ${place.name}`} className="flex h-11 max-w-[360px] min-w-0 flex-1 items-center gap-2 rounded-xl bg-fondo px-3 font-semibold shadow-md"><Icon name="search" size={20} /><span className="truncate">{place.name}</span></button>
          <button type="button" onClick={findMe} disabled={locating} aria-label="Ir a mi ubicación" className="grid size-11 shrink-0 place-items-center rounded-xl bg-fondo text-azul shadow-md"><span className={locating ? 'animate-spin' : ''}><Icon name="locate" size={22} /></span></button>
        </div>
        <button type="button" onClick={toggleFull} aria-label={full ? 'Salir de pantalla completa' : 'Ver en pantalla completa'} className="absolute top-16 left-2.5 z-10 grid size-11 place-items-center rounded-xl bg-fondo shadow-md"><Icon name={full ? 'shrink' : 'expand'} size={20} /></button>
        {warning && <p role="alert" className="absolute top-16 right-[60px] left-16 z-10 flex items-center justify-between gap-3 rounded-lg bg-fondo px-3 py-2 shadow-md">{warning}{failed && !problem && <button type="button" onClick={() => { if (q.isError) void q.refetch(); if (p.isError) void p.refetch(); }} className="min-h-8 px-1 font-bold text-azul">Reintentar</button>}</p>}
      </div>
      <div className={full ? 'mx-auto w-full max-w-[900px] px-3' : 'contents'}>
      {spot && <Player times={spot.times} offset={spot.offset} hour={hour} setHour={setHour} value={show(between(here, hour) ?? 0)} />}
      <div className="note mt-1 flex items-center gap-2 px-1"><span>{layer === 'rain' ? 'Leve' : show(ramp[0][0])}</span><i className="h-2 flex-1 rounded-full" style={{ background: gradient(ramp) }} /><span>{layer === 'rain' ? 'Fuerte' : show(ramp[ramp.length - 1][0])}</span></div>
      </div>
      {full && spot && <p className="note mx-auto mt-1 w-full max-w-[900px] truncate px-4 [@media(max-height:500px)]:hidden">{placeText(place.name)}: {units.temp(read('temperature_2m'))}, lluvia {num(read('precipitation_probability'))} %, viento {units.speedText(read('wind_speed_10m'))}</p>}
      <section aria-label="Datos del lugar elegido" hidden={full} className="mt-3.5 rounded-[20px] bg-(--presion-fondo) p-4">
        <div className="-mt-2 -mr-2 flex items-center justify-between gap-2"><h3 className="text-lg/[1.25] font-bold wrap-anywhere">{place.name}</h3><StarButton on={saved.is(place)} name={place.name} onClick={() => saved.toggle(place)} /></div>
        <p className="note">{me && sameCity(me.city, place) ? `Precisión de ${me.accuracy < 1000 ? `${num(me.accuracy)} m` : `${num(me.accuracy / 1000, 1)} km`}` : 'Tocá el mapa para ver los datos de otro punto'}</p>
        <div className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-3 min-[380px]:grid-cols-4">
          <Stat label="Temp." value={units.temp(read('temperature_2m'))} note={`Sens. ${units.temp(read('apparent_temperature'))}`} />
          <Stat label="Lluvia" value={num(read('precipitation_probability'))} unit="%" note={`${num(read('precipitation'), 1)} mm`} />
          <Stat label="Viento" value={units.speed(read('wind_speed_10m'))} unit={units.windUnit} note={has(dir) ? `Del ${SIDES[Math.round(dir / 45) % 8]}` : ''} />
          <Stat label="Humedad" value={num(read('relative_humidity_2m'))} unit="%" />
        </div>
        {!own && (
          <div className="mt-3.5 flex flex-wrap gap-2">
            <button type="button" onClick={() => onUse(place)} className="min-h-11 flex-auto rounded-lg bg-azul px-4 font-bold text-fondo">Usar en toda la app</button>
            <button type="button" onClick={() => go(city, 'app')} className="min-h-11 flex-auto rounded-lg px-4 font-bold text-azul">Volver a {placeText(city.name)}</button>
          </div>
        )}
      </section>
      <p hidden={full} className="note mt-2 px-1">Los datos del lugar se calculan para ese punto. Los colores son un pronóstico, no un radar: hay un punto cada 70 km, más o menos, y una tormenta chica puede no aparecer.</p>
      {searching && <Dialog title="Buscar en el mapa" onClose={() => setSearching(false)}><SavedList saved={saved} current={place} temps={temps} onPick={(c) => { setSearching(false); go(c, 'busqueda'); }} /><PlaceSearch label="Nombre del lugar" near={place} onPick={(c, accuracy) => { setSearching(false); if (accuracy !== undefined) setMe({ city: c, accuracy }); go(c, accuracy === undefined ? 'busqueda' : 'dispositivo'); }} /></Dialog>}
    </div>
  );
}
