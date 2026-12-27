import { useQuery } from '@tanstack/react-query';
import { MapLibreMap, Marker, NavigationControl, setWorkerUrl, type CanvasSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { motion, useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { atHour, CENTER, fetchFields, gradient, hourText, paint, rainGrid, rainText, RAMPS, sample, SIZE, type Fields, type Layer } from '../lib/fields';
import { useUnits } from '../lib/units';
import { clock, num, type City } from '../lib/weather';
import { Icon } from './ui';

setWorkerUrl(workerUrl);
const dark = window.matchMedia('(prefers-color-scheme: dark)');
const styleUrl = () => `https://tiles.openfreemap.org/styles/${dark.matches ? 'dark' : 'positron'}`;

function useMap(city: City, onFail: () => void) {
  const box = useRef<HTMLDivElement>(null), map = useRef<MapLibreMap | null>(null);
  const [canvas] = useState(() => Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }));
  const { lat, lon } = city;
  useEffect(() => {
    const { corners } = rainGrid({ name: '', lat, lon });
    const m = new MapLibreMap({ container: box.current!, style: styleUrl(), center: [lon, lat], zoom: 5.8, minZoom: 4.5, maxZoom: 9, dragRotate: false, pitchWithRotate: false, scrollZoom: !matchMedia('(min-width: 700px)').matches, attributionControl: { compact: true, customAttribution: 'Pronóstico: Open-Meteo' }, locale: { 'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar', 'AttributionControl.ToggleAttribution': 'Ver fuentes del mapa', 'Map.Title': 'Mapa del tiempo' } });
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const pin = document.createElement('div'); pin.className = 'city-pin';
    new Marker({ element: pin }).setLngLat([lon, lat]).addTo(m);
    m.on('style.load', () => {
      const layers = m.getStyle().layers;
      for (const l of layers) if (l.type === 'symbol' && l['source-layer'] === 'place') m.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:es'], ['get', 'name']]);
      m.addSource('fields', { type: 'canvas', canvas, animate: false, coordinates: corners });
      // Debajo de los nombres, para que se sigan leyendo
      m.addLayer({ id: 'fields', type: 'raster', source: 'fields', paint: { 'raster-fade-duration': 0 } }, layers.find((l) => l.type === 'symbol')?.id);
    });
    m.on('error', () => { if (!m.isStyleLoaded()) onFail(); });
    const theme = () => m.setStyle(styleUrl());
    dark.addEventListener('change', theme);
    return () => { dark.removeEventListener('change', theme); m.remove(); map.current = null; };
  }, [lat, lon, canvas, onFail]);
  return { box, map, canvas };
}

function Player({ times, offset, hour, setHour, value }: { times: number[]; offset: number; hour: number; setHour: (h: number | ((h: number) => number)) => void; value: string }) {
  const [playing, setPlaying] = useState(false), still = useReducedMotion(), last = times.length - 1;
  useEffect(() => {
    if (!playing) return;
    let id = 0, before = performance.now(), wait = 0;
    const step = (now: number) => {
      const dt = Math.max(0, Math.min(0.1, (now - before) / 1000)); // el primer cuadro puede traer una hora anterior a la del toque
      before = now; wait += dt;
      // Con movimiento reducido avanza de a una hora, sin transición
      if (still ? wait > 0.9 : true) { const by = still ? 1 : dt * 2.4; wait = 0; setHour((h) => (h >= last ? 0 : Math.min(last, h + by))); }
      id = requestAnimationFrame(step);
    };
    id = requestAnimationFrame(step);
    return () => cancelAnimationFrame(id);
  }, [playing, still, last, setHour]);
  const local = (i: number) => new Date((times[i] + offset) * 1000), at = local(Math.round(hour));
  const label = `${at.getUTCDate() === local(0).getUTCDate() ? 'Hoy' : 'Mañana'}, ${clock(at.getUTCHours())}`;
  return (
    <div className="flex items-center gap-3 px-1 pt-3">
      <button type="button" aria-label={playing ? 'Pausar' : 'Ver las próximas horas'} onClick={() => { if (!playing && hour >= last) setHour(0); setPlaying(!playing); }} className="grid size-12 shrink-0 place-items-center rounded-full bg-azul text-fondo transition-transform active:scale-95"><Icon name={playing ? 'pause' : 'play'} filled /></button>
      <div className="min-w-0 flex-1">
        <div className="flex justify-between"><b data-testid="map-time">{label}</b><b className="num" data-testid="map-value">{value}</b></div>
        <input type="range" min="0" max={last} step="0.25" value={hour} onChange={(e) => { setPlaying(false); setHour(Number(e.target.value)); }} aria-label="Hora del mapa" aria-valuetext={`${label}: ${value}`} className="mt-1 h-7 w-full accent-azul outline-offset-0" />
      </div>
    </div>
  );
}

/** Corrientes de viento: partículas que siguen la dirección y la velocidad del pronóstico */
function useWind(canvas: RefObject<HTMLCanvasElement | null>, map: RefObject<MapLibreMap | null>, city: City, fields: Fields | undefined, hour: RefObject<number>, on: boolean) {
  const still = useReducedMotion(), { lat, lon } = city;
  useEffect(() => {
    const c = canvas.current, m = map.current;
    if (!c || !m || !on || !fields) return;
    const ctx = c.getContext('2d')!, [nw, , se] = rainGrid({ name: '', lat, lon }).corners, dpr = Math.min(2, devicePixelRatio || 1);
    let W = 0, H = 0, id = 0, before = performance.now(), visible = true, shown = -1, u = fields.u[0], v = fields.v[0];
    const born = () => ({ x: Math.random(), y: Math.random(), life: Math.random() * 3.5 });
    const parts = Array.from({ length: 420 }, born);
    const clear = () => ctx.clearRect(0, 0, W, H);
    const frame = (now: number) => {
      const dt = Math.max(0, Math.min(0.05, (now - before) / 1000)); before = now;
      if (hour.current !== shown) { shown = hour.current; u = atHour(fields.u, shown); v = atHour(fields.v, shown); if (still) clear(); }
      const a = m.project(nw), b = m.project(se), w = b.x - a.x, h = b.y - a.y;
      ctx.strokeStyle = dark.matches ? 'rgba(255,255,255,.85)' : 'rgba(14,34,56,.72)'; ctx.lineCap = 'round'; ctx.lineWidth = 1.5;
      if (still) { // con movimiento reducido, flechas quietas
        clear();
        for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
          const x = i / 12, y = j / 12, p = sample(u, x, y), q = -sample(v, x, y), s = Math.hypot(p, q) || 1, l = 7 + Math.min(12, s / 4), cx = a.x + x * w, cy = a.y + y * h, ex = (p / s) * l, ey = (q / s) * l;
          ctx.beginPath(); ctx.moveTo(cx - ex / 2, cy - ey / 2); ctx.lineTo(cx + ex / 2, cy + ey / 2); ctx.lineTo(cx + ex / 2 - ex * 0.35 - ey * 0.25, cy + ey / 2 - ey * 0.35 + ex * 0.25); ctx.stroke();
        }
      } else {
        ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = `rgba(0,0,0,${1 - Math.exp(-dt * 3.2)})`; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'source-over';
        ctx.beginPath();
        for (const p of parts) {
          p.life -= dt;
          if (p.life < 0 || p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1) Object.assign(p, born());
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

export default function WeatherMap({ city, offset }: { city: City; offset: number }) {
  const [broken, setBroken] = useState(false), [fail] = useState(() => () => setBroken(true));
  const { box, map, canvas } = useMap(city, fail), streams = useRef<HTMLCanvasElement>(null), units = useUnits();
  const [layer, setLayer] = useState<Layer>('rain'), [hour, setHour] = useState(0), at = useRef(0);
  const q = useQuery({ queryKey: ['fields', city.lat, city.lon], queryFn: ({ signal }) => fetchFields(city, signal), staleTime: 30 * 60_000, networkMode: 'always' });
  const fields = q.data;
  useEffect(() => {
    at.current = hour;
    const ctx = canvas.getContext('2d')!;
    if (fields) paint(ctx, atHour(fields[layer], hour), RAMPS[layer]); else ctx.clearRect(0, 0, SIZE, SIZE);
    const s = map.current?.getSource('fields') as CanvasSource | undefined;
    s?.play(); s?.pause(); // vuelve a leer el dibujo una sola vez
    map.current?.triggerRepaint();
  }, [fields, hour, layer, canvas, map]);
  useWind(streams, map, city, fields, at, layer === 'wind');

  const show = (v: number) => (layer === 'rain' ? `${num(v, 1)} mm/h` : layer === 'wind' ? units.speedText(v) : units.temp(v));
  const here = fields ? fields[layer].map((f) => f[CENTER]) : [], top = here.indexOf(Math.max(...here)), place = city.name === 'Mi ubicación' ? 'tu ubicación' : city.name;
  const text = !fields ? (q.isError ? '' : 'Cargando el mapa…') : layer === 'rain' ? rainText(fields, city.name, offset)
    : `${layer === 'wind' ? 'Viento más fuerte' : 'Más calor'} en ${place}: ${show(here[top])}, cerca de ${hourText(fields.times, top, offset)}`;
  const problem = q.isError ? 'No se pudo cargar el pronóstico del mapa.' : broken ? 'No se pudo cargar el mapa. Revisá tu conexión.' : '';
  const ramp = RAMPS[layer];
  return (
    <>
      <p className="mb-3 min-h-[2.8em] font-semibold md:min-h-[1.4em]" aria-live="polite">{text}</p>
      <div role="group" aria-label="Qué mostrar en el mapa" className="mb-3 grid grid-cols-3 rounded-xl bg-celeste p-1">
        {LAYERS.map(([id, name]) => (
          <button key={id} type="button" aria-pressed={layer === id} onClick={() => setLayer(id)} className="relative min-h-10 rounded-lg font-semibold text-mute transition-colors aria-pressed:text-fondo">
            {layer === id && <motion.i layoutId="map-layer" className="absolute inset-0 rounded-lg bg-azul" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}<span className="relative">{name}</span>
          </button>
        ))}
      </div>
      <div className="relative min-h-[280px] flex-1 overflow-hidden rounded-[20px] bg-hueco md:h-[380px] md:flex-none">
        <div ref={box} className="!absolute inset-0" />
        <canvas ref={streams} data-testid="streams" aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" />
        {problem && <p role="alert" className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-3 rounded-lg bg-fondo px-3 py-2">{problem}{q.isError && <button type="button" onClick={() => void q.refetch()} className="min-h-8 px-1 font-bold text-azul">Reintentar</button>}</p>}
      </div>
      {fields && <Player times={fields.times} offset={offset} hour={hour} setHour={setHour} value={show(atHour(fields[layer], hour)[CENTER])} />}
      <div className="note mt-1 flex items-center gap-2 px-1"><span>{layer === 'rain' ? 'Leve' : show(ramp[0][0])}</span><i className="h-2 flex-1 rounded-full" style={{ background: gradient(ramp) }} /><span>{layer === 'rain' ? 'Fuerte' : show(ramp[ramp.length - 1][0])}</span></div>
      <p className="note mt-2 px-1">Es un pronóstico, no un radar: hay un punto cada 70 km, más o menos, y una tormenta chica puede no aparecer.</p>
    </>
  );
}
