import { useQuery } from '@tanstack/react-query';
import { motion, useReducedMotion } from 'motion/react';
import { useState, type ReactNode } from 'react';
import { CURVE_H, curvePath } from '../lib/curve';
import { useUnits } from '../lib/units';
import { fetchComparison, has, num, sameCity, type City, type Compared, type Num } from '../lib/weather';
import { Dialog } from './Dialogs';

const MAX = 4, WIDTH = 480;
// Además del color, cada ciudad tiene su propio trazo
const LOOK = [['var(--ciudad-1)', undefined], ['var(--ciudad-2)', '9 5'], ['var(--ciudad-3)', '2 5'], ['var(--ciudad-4)', '12 4 2 4']] as const;
const id = (c: City) => `${c.lat},${c.lon}`;
type Item = { city: City; data: Compared; look: (typeof LOOK)[number] };

function Lines({ items }: { items: Item[] }) {
  const units = useUnits(), still = useReducedMotion(), [layer, setLayer] = useState(0), [hour, setHour] = useState(() => Number(items[0].data.current.time.slice(11, 13)));
  const layers = [
    { name: 'Temperatura', key: 'temperature_2m', show: units.temp },
    { name: 'Lluvia', key: 'precipitation_probability', show: (v: Num) => (has(v) ? `${num(v)} %` : 's/d'), lo: 0, hi: 100 },
    { name: 'Viento', key: 'wind_speed_10m', show: units.speedText, lo: 0, hi: 30 },
  ] as const;
  const l = layers[layer], all = items.flatMap((i) => i.data.hourly[l.key].filter(has)), lo = 'lo' in l ? l.lo : Math.min(...all) - 2, hi = 'hi' in l ? Math.max(l.hi, ...all) : Math.max(...all) + 1;
  const left = `${((10 + (hour / 23) * (WIDTH - 20)) / WIDTH) * 100}%`;
  return (
    <section className="rounded-[20px] bg-(--presion-fondo) p-4">
      <div className="flex flex-wrap gap-x-5 border-b border-line">
        {layers.map((x, i) => <button key={x.key} type="button" aria-pressed={i === layer} onClick={() => setLayer(i)} className="min-h-11 border-b-[3px] border-transparent font-semibold text-mute aria-pressed:border-azul aria-pressed:text-ink">{x.name}</button>)}
      </div>
      <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 md:grid-cols-4">
        {items.map(({ city, data, look: [color, dash] }) => (
          <li key={id(city)} className="min-w-0">
            <span className="flex items-center gap-1.5"><svg width="22" height="6" className="shrink-0" aria-hidden="true"><path d="M0 3H22" stroke={color} strokeWidth="3.5" strokeDasharray={dash} /></svg><span className="note truncate">{city.name}</span></span>
            <b className="num text-xl">{l.show(data.hourly[l.key][hour] ?? null)}</b>
          </li>
        ))}
      </ul>
      <div className="relative mt-2 rounded focus-within:outline-3 focus-within:outline-azul">
        <svg viewBox={`0 0 ${WIDTH} ${CURVE_H}`} preserveAspectRatio="none" className="block h-40 w-full" aria-hidden="true">
          {items.map(({ city, data, look: [color, dash] }) => (
            <motion.path key={id(city)} fill="none" stroke={color} strokeWidth="3" strokeDasharray={dash} strokeLinejoin="round" vectorEffect="non-scaling-stroke" initial={false} transition={{ duration: still ? 0 : 0.45 }}
              animate={{ d: curvePath(Array.from({ length: 24 }, (_, h) => ((data.hourly[l.key][h] ?? lo) - lo) / (hi - lo || 1)), 0, WIDTH).line }} />
          ))}
        </svg>
        <i className="pointer-events-none absolute inset-y-0 w-0.5 -translate-x-1/2 bg-ink opacity-60" style={{ left }} />
        <input type="range" min="0" max="23" value={hour} onChange={(e) => setHour(Number(e.target.value))} aria-label="Hora para comparar" aria-valuetext={`${hour} h. ${items.map((i) => `${i.city.name}: ${l.show(i.data.hourly[l.key][hour] ?? null)}`).join(', ')}`} className="slider absolute inset-0 m-0 size-full" />
      </div>
      <div className="note mt-1 flex justify-between"><span>0 h</span><b className="text-ink">Hoy a las {hour} h</b><span>23 h</span></div>
      {new Set(items.map((i) => i.data.utc_offset_seconds)).size > 1 && <p className="note mt-2">Cada ciudad se muestra en su propia hora local.</p>}
    </section>
  );
}

function Rows({ title, items, children }: { title: string; items: Item[]; children: (i: Item) => { from?: number; to: number; text: string; dot?: number } }) {
  const still = useReducedMotion();
  return (
    <section>
      <h3 className="mb-1.5 font-bold">{title}</h3>
      {items.map((item) => {
        const { from = 0, to, text, dot } = children(item), pc = (v: number) => Math.min(100, Math.max(0, v * 100));
        return (
          <div key={id(item.city)} className="py-1">
            <div className="flex justify-between gap-3"><span className="note truncate">{item.city.name}</span><b className="shrink-0">{text}</b></div>
            <div className="relative mt-0.5 h-2 rounded-full bg-hueco">
              <motion.i className="absolute inset-y-0 rounded-full" style={{ background: item.look[0] }} initial={still ? false : { left: `${pc(from)}%`, width: '0%' }} animate={{ left: `${pc(from)}%`, width: `${Math.max(1.5, pc(to) - pc(from))}%` }} transition={{ duration: 0.5, ease: 'easeOut' }} />
              {dot !== undefined && <i className="absolute top-1/2 size-3.5 -translate-1/2 rounded-full border-[3px] border-fondo bg-ink" style={{ left: `${pc(dot)}%` }} />}
            </div>
          </div>
        );
      })}
    </section>
  );
}

function Results({ items }: { items: Item[] }) {
  const units = useUnits(), day = (i: Item, k: keyof Compared['daily']) => (i.data.daily[k][0] as Num) ?? null;
  const temps = items.flatMap((i) => [day(i, 'temperature_2m_min'), day(i, 'temperature_2m_max'), i.data.current.temperature_2m]).filter(has), lo = Math.min(...temps) - 1, span = Math.max(...temps) + 1 - lo;
  const at = (v: Num) => ((v ?? lo) - lo) / span, wind = Math.max(40, ...items.map((i) => day(i, 'wind_speed_10m_max') ?? 0));
  return (
    <>
      <Lines items={items} />
      <div className="mt-5 grid gap-x-8 gap-y-5 md:grid-cols-2">
        <Rows title="Mínima, ahora y máxima" items={items}>{(i) => ({ from: at(day(i, 'temperature_2m_min')), to: at(day(i, 'temperature_2m_max')), dot: at(i.data.current.temperature_2m), text: `${units.temp(day(i, 'temperature_2m_min'))} · ${units.temp(i.data.current.temperature_2m)} · ${units.temp(day(i, 'temperature_2m_max'))}` })}</Rows>
        <Rows title="Probabilidad de lluvia hoy" items={items}>{(i) => { const v = day(i, 'precipitation_probability_max'); return { to: (v ?? 0) / 100, text: has(v) ? `${num(v)} %` : 's/d' }; }}</Rows>
        <Rows title="Viento máximo" items={items}>{(i) => { const v = day(i, 'wind_speed_10m_max'); return { to: (v ?? 0) / wind, text: units.speedText(v) }; }}</Rows>
        <Rows title="Índice UV máximo" items={items}>{(i) => { const v = day(i, 'uv_index_max'); return { to: (v ?? 0) / 12, text: num(v) }; }}</Rows>
      </div>
    </>
  );
}

const Note = ({ children }: { children: ReactNode }) => <p role="status" className="py-8 text-center text-mute">{children}</p>;

export function CompareDialog({ cities, onClose }: { cities: City[]; onClose: () => void }) {
  const [chosen, setChosen] = useState(() => cities.slice(0, MAX).map(id));
  const q = useQuery({ queryKey: ['compare', cities.map(id)], queryFn: ({ signal }) => fetchComparison(cities, signal), staleTime: 15 * 60_000, networkMode: 'always', retry: 1 });
  // El color queda atado al lugar que ocupa, así no cambia al sacar otra ciudad
  const [slots, setSlots] = useState<(string | null)[]>(() => Array.from({ length: MAX }, (_, i) => (cities[i] ? id(cities[i]) : null)));
  const toggle = (key: string) => {
    if (chosen.includes(key)) { if (chosen.length > 1) { setChosen(chosen.filter((k) => k !== key)); setSlots(slots.map((s) => (s === key ? null : s))); } }
    else if (chosen.length < MAX) { setChosen([...chosen, key]); setSlots(slots.with(slots.indexOf(null), key)); }
  };
  const items: Item[] = q.data ? cities.flatMap((city, i) => { const slot = slots.indexOf(id(city)); return slot < 0 ? [] : [{ city, data: q.data[i], look: LOOK[slot] }]; }) : [];
  return (
    <Dialog title="Comparar ciudades" wide onClose={onClose}>
      {cities.length > 2 && (
        <div role="group" aria-label={`Ciudades para comparar, hasta ${MAX}`} className="mb-3 flex flex-wrap gap-2">
          {cities.map((c) => { const on = chosen.includes(id(c)); return <button key={id(c)} type="button" aria-pressed={on} disabled={!on && chosen.length >= MAX} onClick={() => toggle(id(c))} className="min-h-10 rounded-full border-[1.5px] border-line px-3.5 font-semibold text-mute transition-colors aria-pressed:border-azul aria-pressed:bg-celeste aria-pressed:text-ink disabled:opacity-50">{c.name}</button>; })}
        </div>
      )}
      {cities.length > MAX && <p className="note mb-3">Podés comparar hasta {MAX} a la vez.</p>}
      {items.length > 0 ? <Results items={items} /> : q.isError ? <Note>No se pudo cargar la comparación. <button type="button" onClick={() => void q.refetch()} className="min-h-11 px-1 font-bold text-azul">Reintentar</button></Note> : <Note>Cargando las ciudades…</Note>}
    </Dialog>
  );
}

/** La ciudad que se está viendo, seguida de las guardadas */
export const comparable = (current: City, saved: City[]) => [current, ...saved.filter((c) => !sameCity(c, current))];
