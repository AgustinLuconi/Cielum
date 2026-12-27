import { AnimatePresence, motion } from 'motion/react';
import { useUnits } from '../lib/units';
import { dayValues, describe, has, isSnow, localNow, num, type Forecast, type Num } from '../lib/weather';

function DayIcon({ code }: { code: Num }) {
  const c = code ?? 3, part = c === 2 || (c >= 80 && c <= 82);
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" role="img" aria-label={describe(code)}>
      {c <= 1 ? <><circle cx="14" cy="14" r="6" fill="#F2A900" /><g className="rays" stroke="#F2A900" strokeWidth="2.200" strokeLinecap="round">{[0, 45, 90, 135, 180, 225, 270, 315].map((a) => <path key={a} d="M14 4.500V2.300" transform={`rotate(${a} 14 14)`} />)}</g></> : <>{part && <circle cx="19" cy="9" r="7" fill="#F2A900" />}<path className="drift" d="M7 21a5 5 0 0 1 .6-10 7 7 0 0 1 13.2-1A5.600 5.600 0 0 1 21 21z" fill="#8FA5B8" /></>}
      {c >= 95 ? <path className="spark" d="M15 17l-4 6h4l-2 5 6-7h-4l2-4z" fill="#C2410C" /> : c >= 51 && <path className={isSnow(code) ? undefined : 'drip'} d="M9 23l-1.500 4M14 23l-1.500 4M19 23l-1.500 4" stroke="var(--color-azul)" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={isSnow(code) ? '.1 3.5' : undefined} />}
    </svg>
  );
}
const Detail = ({ label, children }: { label: string; children: string }) => <span className="note">{label}<b className="block text-[17px] text-ink">{children}</b></span>;

export function Days({ forecast: f, selected, onSelect }: { forecast: Forecast; selected: number; onSelect: (day: number) => void }) {
  const units = useUnits();
  const d = f.daily, lo = Math.min(...d.temperature_2m_min.filter(has)), span = Math.max(...d.temperature_2m_max.filter(has)) - lo || 1, today = localNow(f).slice(0, 10);
  return (
    <div className="enter">
      {d.time.map((date, i) => {
        const min = d.temperature_2m_min[i] ?? lo, max = d.temperature_2m_max[i] ?? lo, rain = d.precipitation_probability_max[i], on = i === selected, when = new Date(`${date}T12:00:00Z`);
        const hum = on ? dayValues(f.hourly, 'relative_humidity_2m', date).filter(has) : [];
        return (
          <button key={date} type="button" aria-pressed={on} onClick={() => onSelect(i)} className="day block w-full border-b border-line text-left transition-colors aria-pressed:rounded-[14px] aria-pressed:border-transparent aria-pressed:bg-celeste">
            <span className="grid min-h-[57px] grid-cols-[3.7rem_28px_2.7rem_2.2rem_minmax(20px,1fr)_2.2rem] items-center gap-1.5 px-1.5">
              <b>{date === today ? 'Hoy' : `${['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'][when.getUTCDay()]} ${when.getUTCDate()}`}</b>
              <DayIcon code={d.weather_code[i]} />
              <span className="text-right font-semibold text-azul">{rain ? `${num(rain)} %` : ''}</span>
              <span className="text-right text-mute">{units.temp(d.temperature_2m_min[i])}</span>
              <span className="relative h-2 rounded-full bg-hueco"><i className="grow absolute inset-y-0 rounded-full" style={{ left: `${((min - lo) / span) * 100}%`, width: `${Math.max(4, ((max - min) / span) * 100)}%`, background: max >= 33 ? '#C2410C' : max >= 25 ? '#E07B39' : max >= 15 ? '#E9AE7E' : '#6FA3D4', animationDelay: `${i * 45}ms` }} /></span>
              <b className="text-right">{units.temp(d.temperature_2m_max[i])}</b>
            </span>
            <AnimatePresence initial={false}>
              {on && (
                <motion.span key="more" className="block overflow-hidden px-1.5" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.25 }}>
                  <b>{describe(d.weather_code[i])}</b>
                  <span className="grid grid-cols-4 gap-2 pt-2 pb-3.5">
                    <Detail label="Lluvia">{`${num(d.precipitation_sum[i], 1)} mm`}</Detail><Detail label="Viento">{units.speedText(d.wind_speed_10m_max[i])}</Detail>
                    <Detail label="Humedad">{hum.length ? `${num(hum.reduce((a, b) => a + b) / hum.length)} %` : 's/d'}</Detail><Detail label="UV máx.">{num(d.uv_index_max[i])}</Detail>
                  </span>
                </motion.span>
              )}
            </AnimatePresence>
          </button>
        );
      })}
    </div>
  );
}
