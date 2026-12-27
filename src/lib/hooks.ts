import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { DEMO } from '../config';
import { fetchCorrection } from './blend';
import { fetchSkill } from './skill';
import type { City } from './weather';

/** Diferencia entre la medición de la estación cercana y el pronóstico. Sin servidor o sin estación, no corrige nada. */
const useObserved = (city: City) => useQuery({ queryKey: ['correction', city.lat.toFixed(1), city.lon.toFixed(1)], queryFn: ({ signal }) => fetchCorrection(city, signal), enabled: !DEMO, retry: 0, staleTime: 15 * 60_000, refetchInterval: 15 * 60_000 }).data;
/** Cuánto acertó el pronóstico en la estación cercana durante la última semana */
export function useSkill(city: City) {
  const c = useObserved(city);
  return useQuery({ queryKey: ['skill', c?.id], queryFn: ({ signal }) => fetchSkill(c!, signal), enabled: !!c?.id, retry: 0, staleTime: 3 * 3600_000 }).data;
}
export function useCorrection(city: City) {
  const c = useObserved(city), offsets = useSkill(city)?.offsets;
  return useMemo(() => c && { ...c, offsets }, [c, offsets]);
}

export function useStored<T>(key: string, initial: T) {
  const [value, setValue] = useState<T>(() => { try { return JSON.parse(localStorage.getItem(key) ?? 'null') ?? initial; } catch { return initial; } });
  const save = (v: T) => { setValue(v); try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* sin almacenamiento: queda en memoria */ } };
  return [value, save] as const;
}

/** Hora actual, renovada cada minuto */
export function useNow() {
  const [now, setNow] = useState(Date.now);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  return now;
}

interface InstallEvent extends Event { prompt: () => Promise<unknown> }
let saved: InstallEvent | null = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); saved = e as InstallEvent; });

/** Abre la instalación del sistema; si el navegador no la ofrece, avisa para mostrar los pasos */
export function useInstall(showSteps: () => void) {
  const [installed, setInstalled] = useState(() => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true || 'Capacitor' in window && location.hostname === 'localhost' && !location.port);
  useEffect(() => { const done = () => setInstalled(true); window.addEventListener('appinstalled', done); return () => window.removeEventListener('appinstalled', done); }, []);
  const install = () => { if (saved) { void saved.prompt(); saved = null; } else showSteps(); };
  return installed ? undefined : install;
}
