import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useUnits } from '../lib/units';
import { locate, placeText } from '../lib/location';
import { isApple, type Push } from '../lib/push';
import { fetchCurrent, has, sameCity, searchCities, type City } from '../lib/weather';
import { Icon, IconButton } from './ui';

export function Dialog({ title, wide, onClose, children }: { title: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onCancel={onClose} onClick={(e) => e.target === ref.current && onClose()} className={`mx-auto mt-4 max-h-[calc(100dvh-32px)] overflow-auto rounded-2xl bg-fondo p-5 text-ink backdrop:bg-black/55 ${wide ? 'w-[min(840px,calc(100vw-24px))] max-w-none' : 'w-[min(440px,calc(100vw-32px))]'}`}>
      <div className="mb-2 flex items-center justify-between"><h2 className="text-lg font-bold">{title}</h2><IconButton name="close" label="Cerrar" onClick={onClose} /></div>
      {children}
    </dialog>
  );
}

const row = 'block min-h-12 w-full border-b border-line px-1 py-2 text-left hover:bg-celeste';
function Saved({ cities, current, onPick, onToggle, onCompare }: { onCompare: () => void; cities: City[]; current: City; onPick: (c: City) => void; onToggle: (c: City) => void }) {
  const temps = useQuery({ queryKey: ['current', cities.map((c) => [c.lat, c.lon])], queryFn: ({ signal }) => fetchCurrent(cities, signal), enabled: cities.length > 0, staleTime: 10 * 60_000 });
  const units = useUnits(), kept = cities.some((c) => sameCity(c, current));
  return (
    <section aria-label="Ciudades guardadas" className="mb-4">
      {cities.map((c, i) => (
        <div key={`${c.lat},${c.lon}`} className="flex items-center border-b border-line">
          <button type="button" onClick={() => onPick(c)} aria-current={sameCity(c, current) || undefined} className="flex min-h-13 min-w-0 flex-1 items-center justify-between gap-3 px-1 text-left hover:bg-celeste aria-[current]:text-azul">
            <b className="wrap-anywhere">{c.name}</b>{has(temps.data?.[i]) && <span className="num text-xl">{units.temp(temps.data[i])}</span>}
          </button>
          <button type="button" aria-label={`Quitar ${c.name} de guardadas`} onClick={() => onToggle(c)} className="grid size-11 shrink-0 place-items-center text-[#d99400]"><Icon name="star" size={22} filled /></button>
        </div>
      ))}
      {cities.length + (kept ? 0 : 1) > 1 && <button type="button" onClick={onCompare} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2.5 rounded-lg bg-celeste px-4 font-bold text-azul"><Icon name="compare" size={22} />Comparar ciudades</button>}
      {!kept && <button type="button" onClick={() => onToggle(current)} className="flex min-h-12 w-full items-center gap-2.5 px-1 font-semibold text-azul"><Icon name="star" size={22} />Guardar {current.name}</button>}
    </section>
  );
}

/** Campo de búsqueda, resultados y ubicación del dispositivo. Lo usan la app y el mapa. */
export function PlaceSearch({ label, autoFocus, onPick }: { label: string; autoFocus?: boolean; onPick: (c: City, accuracy?: number) => void }) {
  const [text, setText] = useState(''), [q, setQ] = useState(''), [place, setPlace] = useState('');
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const found = useQuery({ queryKey: ['cities', q], queryFn: ({ signal }) => searchCities(q, signal), enabled: q.length > 1, networkMode: 'always', retry: 0 });
  const here = () => { setPlace('Buscando tu ubicación…'); locate().then((l) => onPick(l.city, l.accuracy), (e: Error) => setPlace(e.message)); };
  const message = place || (found.isError ? 'No se pudo buscar. Revisá tu conexión.' : found.data?.length === 0 ? 'No encontramos ese lugar. Probá con otro nombre.' : '');
  return (
    <>
      <label htmlFor="q" className="note">{label}</label>
      <input id="q" type="search" autoFocus={autoFocus} autoComplete="off" placeholder="Ej.: San Rafael" value={text} onChange={(e) => { setText(e.target.value); setPlace(''); }} className="mt-1 h-12 w-full rounded-lg border-[1.5px] border-[#7a8ca0] px-3.5 text-base" />
      <button type="button" onClick={here} className={`${row} flex items-center gap-2.5 font-bold`}><Icon name="locate" size={22} />Usar mi ubicación</button>
      <div aria-live="polite">
        {found.data?.map((c) => <button key={`${c.lat},${c.lon}`} type="button" className={row} onClick={() => onPick({ name: c.name, lat: c.lat, lon: c.lon })}><b>{c.name}</b><span className="note block">{c.region}</span></button>)}
        {message && <p className="mt-3.5 text-mute">{message}</p>}
      </div>
    </>
  );
}

export function SearchDialog({ saved, current, onClose, onPick, onToggle, onCompare }: { onCompare: () => void; saved: City[]; current: City; onClose: () => void; onPick: (c: City) => void; onToggle: (c: City) => void }) {
  return (
    <Dialog title="Ciudades" onClose={onClose}>
      <Saved cities={saved} current={current} onPick={onPick} onToggle={onToggle} onCompare={onCompare} />
      <PlaceSearch label="Buscar otra ciudad" onPick={(c) => onPick(c)} />
    </Dialog>
  );
}

export function InstallDialog({ onClose }: { onClose: () => void }) {
  const ua = navigator.userAgent, ios = isApple();
  return (
    <Dialog title="Instalar Cielum" onClose={onClose}>
      {ios ? <ol className="list-decimal space-y-1 pl-5"><li>Tocá el botón Compartir del navegador.</li><li>Elegí «Agregar a inicio».</li><li>Confirmá con «Agregar».</li></ol>
        : /Android/.test(ua) ? <ol className="list-decimal space-y-1 pl-5"><li>Abrí el menú del navegador (los tres puntos).</li><li>Elegí «Instalar app» o «Agregar a la pantalla principal».</li></ol>
          : <div className="space-y-2"><p><b>Chrome o Edge:</b> hacé clic en el ícono de instalar, a la derecha de la barra de direcciones.</p><p><b>Safari en Mac:</b> menú Archivo, «Agregar al Dock».</p></div>}
    </Dialog>
  );
}

const main = 'mt-4 min-h-12 w-full rounded-lg bg-azul px-4 font-bold text-fondo disabled:opacity-60';
export function AlertsDialog({ push, city, onClose, onInstall }: { push: Push; city: City; onClose: () => void; onInstall?: () => void }) {
  const place = (c: City) => placeText(c.name);
  return (
    <Dialog title="Avisos en este dispositivo" onClose={onClose}>
      <p>Te avisamos si se espera tormenta, granizo, ráfagas fuertes o Zonda, aunque la app esté cerrada.</p>
      {!push.supported ? (isApple() && onInstall
        ? <><p className="mt-3 text-mute">En iPhone y iPad primero hay que instalar la app. Después abrila desde la pantalla de inicio y volvé a tocar la campana.</p><button type="button" onClick={onInstall} className={main}>Cómo instalarla</button></>
        : <p className="mt-3 text-mute">Este navegador no permite recibir avisos. Probá con Chrome, Edge o Firefox actualizados.</p>)
        : push.denied ? <p className="mt-3 text-mute">Los avisos están bloqueados para Cielum. Permitilos en los ajustes del navegador y volvé a abrir la app.</p>
          : push.city ? <>
            <p className="mt-3 flex items-center gap-2 font-semibold text-azul"><Icon name="bell" size={20} filled />Activos para {place(push.city)}</p>
            {!sameCity(push.city, city) && <button type="button" disabled={push.busy} onClick={() => void push.enable(city)} className={main}>Cambiar a {place(city)}</button>}
            <button type="button" disabled={push.busy} onClick={() => void push.disable()} className="mt-2 min-h-12 w-full font-semibold text-mute">Desactivar avisos</button>
          </> : <button type="button" disabled={push.busy} onClick={() => void push.enable(city)} className={main}>{push.busy ? 'Activando…' : `Activar para ${place(city)}`}</button>}
      {push.error && <p role="alert" className="mt-3 font-semibold text-(--temp)">{push.error}</p>}
      <p className="note mt-4">Guardamos la ciudad, con una precisión de 1 km, y el código que usa tu navegador para recibir avisos. Se borran al desactivarlos. No reemplazan las alertas oficiales.</p>
    </Dialog>
  );
}
