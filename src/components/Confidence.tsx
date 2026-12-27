import { motion, useReducedMotion } from 'motion/react';
import { shift, type Correction } from '../lib/blend';
import { useUnits } from '../lib/units';
import { clock, has, num, type Forecast } from '../lib/weather';
import { Panel } from './ui';

/** Muestra cuánto coinciden los modelos: si todos dicen lo mismo, el pronóstico es más confiable */
export function Confidence({ forecast: f, iso, correction }: { forecast: Forecast; iso: string; correction?: Correction | null }) {
  const units = useUnits(), still = useReducedMotion(), i = f.hourly.time.indexOf(iso), m = f.members;
  const by = correction ? shift(correction, Date.parse(`${iso}Z`) / 1000 - f.utc_offset_seconds) : 0;
  const temps = (m?.temp ?? []).flatMap((v, k) => (has(v[i]) ? [{ name: m!.names[k], v: v[i]! + by }] : [])), rain = (m?.rain ?? []).map((v) => v[i]).filter(has), wet = rain.filter((v) => v >= 0.1).length;
  // Avisar en vez de desaparecer: así se sabe que el dato falta
  if (temps.length < 3) return <Panel title="Confianza del pronóstico" tint="var(--presion-fondo)"><p className="mt-1">Ahora no podemos comparar los modelos. Mostramos el pronóstico de uno solo.</p></Panel>;
  const all = temps.map((t) => t.v), lo = Math.min(...all), hi = Math.max(...all), range = hi - lo, split = Math.min(wet, rain.length - wet) / Math.max(1, rain.length);
  const level = range <= 3 && split < 0.25 ? 'Alta' : range <= 6 && split < 0.45 ? 'Media' : 'Baja', center = (lo + hi) / 2, half = Math.max(4, range / 2 + 0.5), at = (v: number) => ((v - center + half) / (half * 2)) * 100;
  const value = f.hourly.temperature_2m[i], hour = correction && new Date((correction.time + f.utc_offset_seconds) * 1000);
  return (
    <Panel title="Confianza del pronóstico" tint="var(--presion-fondo)" aside={level}>
      <div className="relative mt-5 mb-1.5 h-2 rounded-full bg-hueco" role="img" aria-label={`Los modelos dan entre ${units.temp(lo)} y ${units.temp(hi)}`}>
        <motion.i className="absolute inset-y-0 rounded-full bg-(--temp) opacity-35" initial={false} animate={{ left: `${at(lo)}%`, width: `${at(hi) - at(lo)}%` }} transition={{ duration: still ? 0 : 0.4 }} />
        {temps.map((t) => <motion.i key={t.name} title={`${t.name}: ${units.temp(t.v)}`} className="absolute top-1/2 -mt-[5px] -ml-[5px] size-2.5 rounded-full bg-(--temp) opacity-80" initial={false} animate={{ left: `${at(t.v)}%` }} transition={{ duration: still ? 0 : 0.4 }} />)}
        {has(value) && <motion.i className="absolute top-1/2 -mt-[9px] -ml-[9px] size-[18px] rounded-full border-4 border-fondo bg-ink shadow-md" initial={false} animate={{ left: `${Math.min(97, Math.max(3, at(value)))}%` }} transition={{ duration: still ? 0 : 0.4 }} />}
      </div>
      <div className="mt-3 flex justify-between"><span>Entre {units.temp(lo)} y {units.temp(hi)}</span><b>{temps.length} pronósticos</b></div>
      <p className="mt-1">{wet === 0 ? 'Ninguno prevé lluvia a esta hora.' : wet === rain.length ? 'Todos prevén lluvia a esta hora.' : `${wet} de ${rain.length} ${wet === 1 ? 'prevé' : 'prevén'} lluvia a esta hora.`}</p>
      {correction && hour && <p className="note mt-2">Las próximas horas están ajustadas con la medición de {correction.station}, a {num(correction.km)} km: {units.temp(correction.measured)} a las {clock(hour.getUTCHours()).slice(0, 3)}{String(hour.getUTCMinutes()).padStart(2, '0')}.</p>}
      <p className="note mt-2">Cada punto es el cálculo de un servicio meteorológico. Usamos el valor del medio.</p>
    </Panel>
  );
}
