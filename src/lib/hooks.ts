import { useEffect, useState } from 'react';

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
