import { useQuery } from '@tanstack/react-query';
import { MapLibreMap, Marker, NavigationControl, setWorkerUrl, type CanvasSource } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import { useReducedMotion } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { fetchRain, HOURS, paintRain, rainGrid, rainText, SIZE, type Rain } from '../lib/rain';
import { clock, type City } from '../lib/weather';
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
    const m = new MapLibreMap({ container: box.current!, style: styleUrl(), center: [lon, lat], zoom: 5.8, minZoom: 4.5, maxZoom: 9, dragRotate: false, pitchWithRotate: false, scrollZoom: !matchMedia('(min-width: 700px)').matches, attributionControl: { compact: true, customAttribution: 'Lluvia: Open-Meteo' }, locale: { 'NavigationControl.ZoomIn': 'Acercar', 'NavigationControl.ZoomOut': 'Alejar', 'AttributionControl.ToggleAttribution': 'Ver fuentes del mapa', 'Map.Title': 'Mapa de lluvia' } });
    map.current = m;
    m.touchZoomRotate.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
    const pin = document.createElement('div'); pin.className = 'city-pin';
    new Marker({ element: pin }).setLngLat([lon, lat]).addTo(m);
    m.on('style.load', () => {
      const layers = m.getStyle().layers;
      for (const l of layers) if (l.type === 'symbol' && l['source-layer'] === 'place') m.setLayoutProperty(l.id, 'text-field', ['coalesce', ['get', 'name:es'], ['get', 'name']]);
      m.addSource('rain', { type: 'canvas', canvas, animate: false, coordinates: corners });
      // Debajo de los nombres, para que se sigan leyendo
      m.addLayer({ id: 'rain', type: 'raster', source: 'rain', paint: { 'raster-fade-duration': 0 } }, layers.find((l) => l.type === 'symbol')?.id);
    });
    m.on('error', () => { if (!m.isStyleLoaded()) onFail(); });
    const theme = () => m.setStyle(styleUrl());
    dark.addEventListener('change', theme);
    return () => { dark.removeEventListener('change', theme); m.remove(); map.current = null; };
  }, [lat, lon, canvas, onFail]);
  return { box, map, canvas };
}

function Player({ rain, offset, onHour }: { rain: Rain; offset: number; onHour: (h: number) => void }) {
  const [hour, setHour] = useState(0), [playing, setPlaying] = useState(false), still = useReducedMotion(), last = rain.frames.length - 1;
  useEffect(() => onHour(hour), [hour, onHour]);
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
  }, [playing, still, last]);
  const local = (i: number) => new Date((rain.times[i] + offset) * 1000), at = local(Math.round(hour));
  const label = `${at.getUTCDate() === local(0).getUTCDate() ? 'Hoy' : 'Mañana'}, ${clock(at.getUTCHours())}`;
  return (
    <div className="flex items-center gap-3 px-1 pt-3">
      <button type="button" aria-label={playing ? 'Pausar' : 'Ver cómo avanza la lluvia'} onClick={() => { if (!playing && hour >= last) setHour(0); setPlaying(!playing); }} className="grid size-12 shrink-0 place-items-center rounded-full bg-azul text-fondo transition-transform active:scale-95"><Icon name={playing ? 'pause' : 'play'} filled /></button>
      <div className="min-w-0 flex-1">
        <div className="flex justify-between"><b data-testid="rain-time">{label}</b><span className="note">{HOURS} horas</span></div>
        <input type="range" min="0" max={last} step="0.25" value={hour} onChange={(e) => { setPlaying(false); setHour(Number(e.target.value)); }} aria-label="Hora del mapa" aria-valuetext={label} className="mt-1 h-7 w-full accent-azul outline-offset-0" />
      </div>
    </div>
  );
}

export default function RainMap({ city, offset }: { city: City; offset: number }) {
  const [broken, setBroken] = useState(false), [fail] = useState(() => () => setBroken(true));
  const { box, map, canvas } = useMap(city, fail);
  const q = useQuery({ queryKey: ['rain', city.lat, city.lon], queryFn: ({ signal }) => fetchRain(city, signal), staleTime: 30 * 60_000, networkMode: 'always' });
  const rain = q.data, hour = useRef(0);
  const [paint] = useState(() => (r: Rain | undefined, h: number) => {
    const ctx = canvas.getContext('2d')!; hour.current = h;
    if (r) paintRain(ctx, r, h); else ctx.clearRect(0, 0, SIZE, SIZE);
    const s = map.current?.getSource('rain') as CanvasSource | undefined;
    s?.play(); s?.pause(); // vuelve a leer el dibujo una sola vez
    map.current?.triggerRepaint();
  });
  const [onHour, setOnHour] = useState<(h: number) => void>(() => () => {});
  useEffect(() => { paint(rain, 0); setOnHour(() => (h: number) => paint(rain, h)); }, [rain, paint]);
  const problem = q.isError ? 'No se pudo cargar la lluvia.' : broken ? 'No se pudo cargar el mapa. Revisá tu conexión.' : '';
  return (
    <>
      <p className="mb-3 min-h-[1.4em] font-semibold" aria-live="polite">{rain ? rainText(rain, city.name, offset) : q.isError ? '' : 'Buscando lluvia en la zona…'}</p>
      <div className="relative min-h-[300px] flex-1 overflow-hidden rounded-[20px] bg-hueco md:h-[380px] md:flex-none">
        <div ref={box} className="!absolute inset-0" />
        {problem && <p role="alert" className="absolute inset-x-3 top-3 z-10 flex items-center justify-between gap-3 rounded-lg bg-fondo px-3 py-2">{problem}{q.isError && <button type="button" onClick={() => void q.refetch()} className="min-h-8 px-1 font-bold text-azul">Reintentar</button>}</p>}
      </div>
      {rain && <Player key={rain.times[0]} rain={rain} offset={offset} onHour={onHour} />}
      <div className="note mt-1 flex items-center gap-2 px-1"><span>Leve</span><i className="h-2 flex-1 rounded-full" style={{ background: 'linear-gradient(90deg,#78bef5,#286ed7 40%,#5c3cbe 70%,#be288c)' }} /><span>Fuerte</span></div>
      <p className="note mt-2 px-1">Es un pronóstico, no un radar: hay un punto cada 70 km, más o menos, y una tormenta chica puede no aparecer.</p>
    </>
  );
}
