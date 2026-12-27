import { useEffect, useRef, useState } from 'react';
import { HERE, placeText } from '../lib/location';
import { useUnits } from '../lib/units';
import { has, sameCity, type City, type Num } from '../lib/weather';
import { Dialog } from './Dialogs';
import { Icon } from './ui';

export const MAX_SAVED = 20;
/** Lugares sin nombre propio: al guardarlos conviene ponerles uno */
export const generic = (name: string) => name === HERE || name === 'Punto elegido' || name.startsWith('Cerca de ');

/** Acceso rápido a los lugares guardados, sobre el cielo */
export function PlaceChips({ saved, current, temps, onPick }: { saved: City[]; current: City; temps?: Num[]; onPick: (c: City) => void }) {
  const units = useUnits(), box = useRef<HTMLDivElement>(null);
  useEffect(() => { const el = box.current?.querySelector<HTMLElement>('[aria-current]'); if (el && box.current) box.current.scrollTo({ left: el.offsetLeft - 20 }); }, [current]);
  if (!saved.some((c) => !sameCity(c, current))) return null;
  return (
    <div ref={box} role="group" aria-label="Lugares guardados" className="absolute inset-x-0 bottom-3 flex gap-2 overflow-x-auto px-5 [scrollbar-width:none]">
      {saved.map((c, i) => (
        <button key={`${c.lat},${c.lon}`} type="button" aria-current={sameCity(c, current) || undefined} onClick={() => onPick(c)} className="flex min-h-11 max-w-[200px] shrink-0 items-center gap-2 rounded-full bg-fondo/90 px-4 font-semibold text-ink shadow-sm transition-colors aria-[current]:bg-azul aria-[current]:text-fondo">
          <span className="truncate">{c.name}</span>{has(temps?.[i]) && <span className="num">{units.temp(temps[i])}</span>}
        </button>
      ))}
    </div>
  );
}

export function NameDialog({ city, onClose, onSave }: { city: City; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState(generic(city.name) ? '' : city.name), clean = name.trim();
  return (
    <Dialog title="Nombre del lugar" onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); if (clean) onSave(clean); }}>
        <label htmlFor="name" className="note">{generic(city.name) ? `Ponele un nombre a ${placeText(city.name)} para reconocerlo` : 'Cambiar el nombre'}</label>
        <input id="name" autoFocus maxLength={40} autoComplete="off" placeholder="Ej.: Casa" value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-12 w-full rounded-lg border-[1.5px] border-[#7a8ca0] px-3.5 text-base" />
        <div className="mt-3 flex flex-wrap gap-2">{['Casa', 'Trabajo', 'Finca', 'Familia'].map((n) => <button key={n} type="button" onClick={() => setName(n)} className="min-h-10 rounded-full bg-celeste px-3.5 font-semibold text-azul">{n}</button>)}</div>
        <button type="submit" disabled={!clean} className="mt-4 min-h-12 w-full rounded-lg bg-azul px-4 font-bold text-fondo disabled:opacity-60">Guardar</button>
      </form>
    </Dialog>
  );
}

export function StarButton({ on, name, onClick }: { on: boolean; name: string; onClick: () => void }) {
  return <button type="button" aria-pressed={on} aria-label={on ? `Quitar ${name} de guardados` : `Guardar ${name}`} onClick={onClick} className="grid size-11 shrink-0 place-items-center text-[#b87900] dark:text-[#f2b632]"><Icon name="star" size={24} filled={on} /></button>;
}
