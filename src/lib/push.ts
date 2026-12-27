import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { DEMO } from '../config';
import { useStored } from './hooks';
import { json, type City } from './weather';

const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
export const isApple = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const call = async (method: 'POST' | 'DELETE', body: unknown) => {
  const r = await fetch('./api/subscribe', { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
  if (!r.ok) throw new Error(`Error ${r.status}`);
};
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;

/** Lugares elegidos y si además se quiere el aviso de helada */
export interface Choice { cities: City[]; frost: boolean }
export const MAX_ALERTS = 10;

/** Avisos al celular. Devuelve undefined si esta copia de la app no tiene servidor de avisos. */
export function usePush() {
  const key = useQuery({ queryKey: ['push-key'], queryFn: ({ signal }) => json<{ key: string }>('./api/key', signal), enabled: !DEMO, retry: 0, staleTime: Infinity }).data?.key;
  const [stored, setOn] = useStored<Choice | City | null>('cielum.push', null), [busy, setBusy] = useState(false), [error, setError] = useState('');
  const on: Choice | null = stored && !('cities' in stored) ? { cities: [stored], frost: true } : stored; // antes se guardaba una sola ciudad
  // Si el navegador borró la suscripción o se quitó el permiso, no mostrar que siguen activos
  useEffect(() => { if (on && supported()) void current().then((s) => { if (!s || Notification.permission !== 'granted') setOn(null); }); /* solo al abrir */ }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const run = async (job: () => Promise<void>, message: string) => { setBusy(true); setError(''); try { await job(); } catch (e) { console.error(e); setError(message); } finally { setBusy(false); } };
  const enable = (to: Choice) => run(async () => {
    if ((await Notification.requestPermission()) !== 'granted') return;
    const registration = await Promise.race([navigator.serviceWorker.ready, new Promise<never>((_, no) => setTimeout(() => no(new Error('Sin service worker')), 10_000))]);
    const subscription = (await registration.pushManager.getSubscription()) ?? (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key! }));
    await call('POST', { subscription: subscription.toJSON(), cities: to.cities, frost: to.frost });
    setOn(to);
  }, 'No se pudieron activar. Revisá tu conexión y probá de nuevo.');
  const disable = () => run(async () => {
    const s = await current();
    if (s) { await call('DELETE', { endpoint: s.endpoint }); await s.unsubscribe(); }
    setOn(null);
  }, 'No se pudieron desactivar. Revisá tu conexión y probá de nuevo.');
  return key ? { on, busy, error, enable, disable, supported: supported(), denied: supported() && Notification.permission === 'denied' } : undefined;
}
export type Push = NonNullable<ReturnType<typeof usePush>>;
