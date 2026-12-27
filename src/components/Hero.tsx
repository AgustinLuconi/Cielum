import { useReducedMotion, useSpring, useTransform, motion } from 'motion/react';
import { useEffect, useState, type ReactNode } from 'react';
import { clock, dateText, describe, has, localNow, num } from '../lib/weather';
import { useUnits } from '../lib/units';
import type { View } from '../lib/view';
import { Sky } from '../sky/Sky';
import { IconButton } from './ui';

function Temperature({ value: celsius }: { value: number }) {
  const value = useUnits().toTemp(celsius);
  const still = useReducedMotion();
  const spring = useSpring(value, { stiffness: 140, damping: 24 });
  const text = useTransform(spring, (v) => `${num(Math.round(v) + 0)}°`);
  useEffect(() => { if (still) spring.jump(value); else spring.set(value); }, [value, still, spring]);
  return <motion.span>{text}</motion.span>;
}

interface Props { view: View; city: string; status: string; onRetry?: () => void; onSearch?: () => void; onInstall?: () => void; onAlerts?: () => void; alertsOn?: boolean; children?: ReactNode }
export function Hero({ view, city, status, onRetry, onSearch, onInstall, onAlerts, alertsOn, children }: Props) {
  const [ink, setInk] = useState('#0E2238');
  const units = useUnits();
  const { at, date, hour, daily } = view, temp = at('temperature_2m');
  const now = localNow(view.f).slice(0, 13) === `${date}T${clock(hour).slice(0, 2)}`;
  return (
    <header className="relative min-h-[400px] flex-auto overflow-hidden bg-[#97d0f4] transition-colors duration-400 md:min-h-0" style={{ color: ink }}>
      <Sky state={view.sky} onInk={setInk} />
      <div className="relative px-5 pt-[calc(18px+env(safe-area-inset-top))]">
        <div className="flex items-center gap-1">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl/[1.2] font-bold wrap-anywhere">{city}</h1>
            <div>{dateText(date, { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          </div>
          {onAlerts && <IconButton name="bell" label={alertsOn ? 'Avisos activados' : 'Activar avisos'} filled={alertsOn} onClick={onAlerts} />}
          {onInstall && <IconButton name="install" label="Instalar la app" onClick={onInstall} />}
          {onSearch && <IconButton name="search" label="Lugares" onClick={onSearch} />}
        </div>
        <div className="mt-3.5 flex flex-wrap items-end gap-x-4 gap-y-2.5">
          <div data-testid="temp" className="text-[clamp(6rem,32vw,8rem)]/[0.82] font-bold tracking-[-0.03em] md:text-[clamp(6rem,11vw,9rem)]/[0.82]" style={{ fontStretch: '78%' }}>
            {has(temp) ? <Temperature value={temp} /> : 's/d'}
          </div>
          <div>
            <b data-testid="when">{now && 'Ahora, '}{clock(hour)}</b>
            <div>{describe(at('weather_code'), view.isDay)}</div>
            <div>Sensación {units.temp(at('apparent_temperature'))}</div>
            <div>Máx. {units.temp(daily('temperature_2m_max') as number)} · Mín. {units.temp(daily('temperature_2m_min') as number)}</div>
          </div>
        </div>
      </div>
      {status && (
        <p role="status" className="relative mx-5 mt-3.5 flex items-center justify-between gap-3 rounded-lg bg-fondo px-3 py-2 text-sm text-ink">
          {status}{onRetry && <button type="button" onClick={onRetry} className="min-h-8 shrink-0 px-1 font-bold text-azul">Reintentar</button>}
        </p>
      )}
      {children}
    </header>
  );
}
