import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { searchCities, type City } from '../lib/weather';
import { IconButton } from './ui';

function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={onClose} onClick={(e) => e.target === ref.current && onClose()} className="mx-auto mt-4 max-h-[calc(100dvh-32px)] w-[min(440px,calc(100vw-32px))] overflow-auto rounded-2xl p-5 text-ink backdrop:bg-ink/55">
      <div className="mb-2 flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><IconButton name="close" label="Cerrar" onClick={onClose} /></div>
      {children}
    </dialog>
  );
}

const row = 'block min-h-12 w-full border-b border-line px-1 py-2 text-left hover:bg-[#f1f6fa]';
export function SearchDialog({ onClose, onPick }: { onClose: () => void; onPick: (c: City) => void }) {
  const [text, setText] = useState(''), [q, setQ] = useState(''), [place, setPlace] = useState<'' | 'busy' | 'fail'>('');
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const found = useQuery({ queryKey: ['cities', q], queryFn: ({ signal }) => searchCities(q, signal), enabled: q.length > 1, networkMode: 'always', retry: 0 });
  const locate = () => {
    if (!navigator.geolocation) return setPlace('fail');
    setPlace('busy');
    navigator.geolocation.getCurrentPosition((p) => onPick({ name: 'Mi ubicación', lat: +p.coords.latitude.toFixed(3), lon: +p.coords.longitude.toFixed(3) }), () => setPlace('fail'), { timeout: 12_000, maximumAge: 600_000 });
  };
  const message = place === 'busy' ? 'Buscando tu ubicación…' : place === 'fail' ? 'No pudimos obtener tu ubicación. Revisá el permiso o buscá la ciudad.' : found.isError ? 'No se pudo buscar. Revisá tu conexión.' : found.data?.length === 0 ? 'No encontramos esa ciudad. Probá con otro nombre.' : '';
  return (
    <Dialog title="Buscar ciudad" onClose={onClose}>
      <label htmlFor="q" className="note">Nombre de la ciudad</label>
      <input id="q" type="search" autoFocus autoComplete="off" placeholder="Ej.: San Rafael" value={text} onChange={(e) => { setText(e.target.value); setPlace(''); }} className="mt-1 h-12 w-full rounded-lg border-[1.5px] border-[#7a8ca0] px-3.5 text-base" />
      <button type="button" onClick={locate} className={`${row} font-bold`}>Usar mi ubicación</button>
      <div aria-live="polite">
        {found.data?.map((c) => <button key={`${c.lat},${c.lon}`} type="button" className={row} onClick={() => onPick({ name: c.name, lat: c.lat, lon: c.lon })}><b>{c.name}</b><span className="note block">{c.region}</span></button>)}
        {message && <p className="mt-3.5 text-mute">{message}</p>}
      </div>
    </Dialog>
  );
}

export function InstallDialog({ onClose }: { onClose: () => void }) {
  const ua = navigator.userAgent, ios = /iPhone|iPad|iPod/.test(ua) || (/Mac/.test(ua) && navigator.maxTouchPoints > 1);
  return (
    <Dialog title="Instalar Cielum" onClose={onClose}>
      {ios ? <ol className="list-decimal space-y-1 pl-5"><li>Tocá el botón Compartir del navegador.</li><li>Elegí «Agregar a inicio».</li><li>Confirmá con «Agregar».</li></ol>
        : /Android/.test(ua) ? <ol className="list-decimal space-y-1 pl-5"><li>Abrí el menú del navegador (los tres puntos).</li><li>Elegí «Instalar app» o «Agregar a la pantalla principal».</li></ol>
          : <div className="space-y-2"><p><b>Chrome o Edge:</b> hacé clic en el ícono de instalar, a la derecha de la barra de direcciones.</p><p><b>Safari en Mac:</b> menú Archivo, «Agregar al Dock».</p></div>}
    </Dialog>
  );
}
