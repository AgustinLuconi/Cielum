import { useState } from 'react';
import { generic, MAX_SAVED } from '../components/Places';
import { useStored } from './hooks';
import { sameCity, type City } from './weather';

/** Lista de lugares guardados. `naming` es el lugar que está esperando un nombre. */
export function useSaved(onRename: (c: City) => void) {
  const [list, setList] = useStored<City[]>('cielum.saved', []), [naming, setNaming] = useState<City | null>(null);
  const is = (c: City) => list.some((s) => sameCity(s, c));
  const put = (c: City) => setList(is(c) ? list.map((s) => (sameCity(s, c) ? c : s)) : [...list, c].slice(-MAX_SAVED));
  return {
    list, is, naming, rename: setNaming, cancel: () => setNaming(null),
    toggle: (c: City) => { if (is(c)) setList(list.filter((s) => !sameCity(s, c))); else if (generic(c.name)) setNaming(c); else put({ name: c.name, lat: c.lat, lon: c.lon }); },
    confirm: (name: string) => { if (!naming) return; const c = { name, lat: naming.lat, lon: naming.lon }; put(c); setNaming(null); onRename(c); },
  };
}
export type SavedPlaces = ReturnType<typeof useSaved>;
