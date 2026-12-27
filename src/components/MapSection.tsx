import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import type { SavedPlaces } from '../lib/saved';
import type { City, Num } from '../lib/weather';

const WeatherMap = lazy(() => import('./WeatherMap'));

class Guard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? <p className="text-mute">El mapa no se pudo abrir. Necesita conexión y un navegador con gráficos 3D activados.</p> : this.props.children; }
}

/** El mapa pesa bastante: se descarga recién cuando está por verse */
export function MapSection({ city, saved, temps, onUse }: { city: City; saved: SavedPlaces; temps?: Num[]; onUse: (c: City) => void }) {
  const box = useRef<HTMLDivElement>(null), [seen, setSeen] = useState(false);
  useEffect(() => {
    const o = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); o.disconnect(); } }, { rootMargin: '200px' });
    o.observe(box.current!);
    return () => o.disconnect();
  }, []);
  return (
    <div ref={box} className="flex min-h-[430px] flex-1 flex-col">
      {seen && <Guard><Suspense fallback={<p className="text-mute">Abriendo el mapa…</p>}><WeatherMap city={city} saved={saved} temps={temps} onUse={onUse} /></Suspense></Guard>}
    </div>
  );
}
