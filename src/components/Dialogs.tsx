import { useQuery } from '@tanstack/react-query';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useUnits } from '../lib/units';
import { locate, placeText } from '../lib/location';
import { isApple, MAX_ALERTS, type Push } from '../lib/push';
import type { SavedPlaces } from '../lib/saved';
import { has, sameCity, searchCities, type City, type Num } from '../lib/weather';
import { StarButton } from './Places';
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
export function SavedList({ saved, current, temps, onPick }: { saved: SavedPlaces; current: City; temps?: Num[]; onPick: (c: City) => void }) {
  const units = useUnits();
  return (
    <section aria-label="Lugares guardados" className="mb-3">
      {saved.list.map((c, i) => (
        <div key={`${c.lat},${c.lon}`} className="flex items-center border-b border-line">
          <button type="button" onClick={() => onPick(c)} aria-current={sameCity(c, current) || undefined} className="flex min-h-13 min-w-0 flex-1 items-center justify-between gap-3 px-1 text-left hover:bg-celeste aria-[current]:text-azul">
            <b className="wrap-anywhere">{c.name}</b>{has(temps?.[i]) && <span className="num text-xl">{units.temp(temps[i])}</span>}
          </button>
          <button type="button" aria-label={`Cambiar el nombre de ${c.name}`} onClick={() => saved.rename(c)} className="grid size-11 shrink-0 place-items-center text-mute"><Icon name="edit" size={20} /></button>
          <StarButton on name={c.name} onClick={() => saved.toggle(c)} />
        </div>
      ))}
      {!saved.is(current) && <button type="button" onClick={() => saved.toggle(current)} className="flex min-h-12 w-full items-center gap-2.5 px-1 font-semibold text-azul"><Icon name="star" size={22} />Guardar {placeText(current.name)}</button>}
    </section>
  );
}

const PAGE = 10;
/** Campo de búsqueda, resultados y ubicación del dispositivo. Lo usan la app y el mapa. */
export function PlaceSearch({ label, autoFocus, near, onPick }: { near: City; label: string; autoFocus?: boolean; onPick: (c: City, accuracy?: number) => void }) {
  const [text, setText] = useState(''), [q, setQ] = useState(''), [place, setPlace] = useState(''), [shown, setShown] = useState(PAGE);
  useEffect(() => { const t = setTimeout(() => setQ(text.trim()), 300); return () => clearTimeout(t); }, [text]);
  const found = useQuery({ queryKey: ['cities', q, near.lat, near.lon], queryFn: ({ signal }) => searchCities(q, near, signal), enabled: q.length > 1, networkMode: 'always', retry: 0 });
  const here = () => { setPlace('Buscando tu ubicación…'); locate().then((l) => onPick(l.city, l.accuracy), (e: Error) => setPlace(e.message)); };
  const message = place || (found.isError ? 'No se pudo buscar. Revisá tu conexión.' : found.data?.length === 0 ? 'No encontramos ese lugar. Probá con otro nombre o tocá el punto en el mapa.' : '');
  return (
    <>
      <label htmlFor="q" className="note">{label}</label>
      <input id="q" type="search" autoFocus={autoFocus} autoComplete="off" placeholder="Cualquier ciudad del mundo" value={text} onChange={(e) => { setText(e.target.value); setPlace(''); setShown(PAGE); }} className="mt-1 h-12 w-full rounded-lg border-[1.5px] border-[#7a8ca0] px-3.5 text-base" />
      <button type="button" onClick={here} className={`${row} flex items-center gap-2.5 font-bold`}><Icon name="locate" size={22} />Usar mi ubicación</button>
      <div aria-live="polite">
        {found.data?.slice(0, shown).map((c) => <button key={`${c.lat},${c.lon}`} type="button" className={row} onClick={() => onPick({ name: c.name, lat: c.lat, lon: c.lon })}><b>{c.name}</b><span className="note block">{c.region}</span></button>)}
        {found.data && found.data.length > shown && <button type="button" onClick={() => setShown(shown + 3 * PAGE)} className="min-h-12 w-full font-bold text-azul">Ver más lugares ({found.data.length - shown})</button>}
        {found.data && found.data.length > 3 && !text.includes(',') && <p className="note mt-1">Para afinar, agregá la provincia o el país: «{found.data[0].name}, {found.data[0].region.split(', ').at(-1)}».</p>}
        {message && <p className="mt-3.5 text-mute">{message}</p>}
      </div>
    </>
  );
}

export function SearchDialog({ saved, current, temps, onClose, onPick, onCompare }: { onCompare: () => void; saved: SavedPlaces; current: City; temps?: Num[]; onClose: () => void; onPick: (c: City) => void }) {
  return (
    <Dialog title="Lugares" onClose={onClose}>
      <SavedList saved={saved} current={current} temps={temps} onPick={onPick} />
      {saved.list.some((c) => !sameCity(c, current)) && <button type="button" onClick={onCompare} className="mb-4 flex min-h-12 w-full items-center justify-center gap-2.5 rounded-lg bg-celeste px-4 font-bold text-azul"><Icon name="compare" size={22} />Comparar ciudades</button>}
      <PlaceSearch label="Buscar otra ciudad" near={current} onPick={(c) => onPick(c)} />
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
const check = 'flex min-h-12 cursor-pointer items-center gap-3 border-b border-line has-disabled:cursor-default has-disabled:opacity-60';
const box = 'size-5 shrink-0 accent-azul';
/** Elegir de qué lugares avisar. `places`: el que se está viendo y los guardados. */
function AlertsForm({ push, places }: { push: Push; places: City[] }) {
  const { on, busy } = push, list = [...places, ...(on?.cities ?? []).filter((c) => !places.some((p) => sameCity(p, c)))];
  const [picked, setPicked] = useState(on?.cities ?? places.slice(0, 1)), [frost, setFrost] = useState(on?.frost ?? true);
  const has = (c: City) => picked.some((p) => sameCity(p, c)), cities = list.filter(has).map(({ name, lat, lon }) => ({ name, lat, lon }));
  const changed = !on || on.frost !== frost || cities.length !== on.cities.length || cities.some((c) => !on.cities.some((o) => sameCity(o, c) && o.name === c.name));
  return (
    <>
      {on && <p className="mt-3 flex items-center gap-2 font-semibold text-azul"><Icon name="bell" size={20} filled />{on.cities.length === 1 ? `Activos para ${placeText(on.cities[0].name)}` : `Activos en ${on.cities.length} lugares`}</p>}
      <fieldset className="mt-3" disabled={busy}>
        <legend className="note">Lugares</legend>
        {list.map((c) => <label key={`${c.lat},${c.lon}`} className={check}><input type="checkbox" className={box} checked={has(c)} disabled={!has(c) && picked.length >= MAX_ALERTS} onChange={() => setPicked(has(c) ? picked.filter((p) => !sameCity(p, c)) : [...picked, c])} /><span className="min-w-0 font-semibold wrap-anywhere">{c.name}</span></label>)}
      </fieldset>
      {places.length < 2 && <p className="note mt-1.5">Para sumar otros, guardalos con la estrella desde la lupa.</p>}
      {picked.length >= MAX_ALERTS && <p className="note mt-1.5">Hasta {MAX_ALERTS} lugares.</p>}
      <label className={`${check} mt-3`}><input type="checkbox" className={box} checked={frost} disabled={busy} onChange={() => setFrost(!frost)} /><span><b className="font-semibold">Avisar también si puede helar</b><span className="note block">En invierno puede llegar casi todos los días</span></span></label>
      {changed && <button type="button" disabled={busy || !cities.length} onClick={() => void push.enable({ cities, frost })} className={main}>{busy ? 'Guardando…' : on ? 'Guardar cambios' : 'Activar avisos'}</button>}
      {on && <button type="button" disabled={busy} onClick={() => void push.disable()} className="mt-2 min-h-12 w-full font-semibold text-mute">Desactivar avisos</button>}
    </>
  );
}

export function AlertsDialog({ push, places, onClose, onInstall }: { push: Push; places: City[]; onClose: () => void; onInstall?: () => void }) {
  return (
    <Dialog title="Avisos en este dispositivo" onClose={onClose}>
      <p>Te avisamos si se espera tormenta, granizo, ráfagas fuertes, Zonda o helada, aunque la app esté cerrada.</p>
      {!push.supported ? (isApple() && onInstall
        ? <><p className="mt-3 text-mute">En iPhone y iPad primero hay que instalar la app. Después abrila desde la pantalla de inicio y volvé a tocar la campana.</p><button type="button" onClick={onInstall} className={main}>Cómo instalarla</button></>
        : <p className="mt-3 text-mute">Este navegador no permite recibir avisos. Probá con Chrome, Edge o Firefox actualizados.</p>)
        : push.denied ? <p className="mt-3 text-mute">Los avisos están bloqueados para Cielum. Permitilos en los ajustes del navegador y volvé a abrir la app.</p>
          : <AlertsForm key={JSON.stringify(push.on)} push={push} places={places} />}
      {push.error && <p role="alert" className="mt-3 font-semibold text-(--temp)">{push.error}</p>}
      <p className="note mt-4">Guardamos los lugares elegidos y su nombre, con una precisión de 1 km, y el código que usa tu navegador para recibir avisos. Se borran al desactivarlos. No reemplazan las alertas oficiales.</p>
    </Dialog>
  );
}
