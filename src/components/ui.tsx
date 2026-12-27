import { motion, useReducedMotion } from 'motion/react';
import type { CSSProperties, ReactNode } from 'react';
import { has, num, type Num } from '../lib/weather';

export function Stat({ label, value, unit, note }: { label: ReactNode; value: ReactNode; unit?: string; note?: string }) {
  return (
    <div className="min-w-0">
      <div className="note">{label}</div>
      <div className="num text-[22px]">{value}{unit && value !== 's/d' && <span className="small font-medium"> {unit}</span>}</div>
      {note && <div className="note">{note}</div>}
    </div>
  );
}

export function Panel({ title, tint, aside, className = '', children }: { title: string; tint: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`mb-3.5 break-inside-avoid rounded-[20px] p-[18px] ${className}`} style={{ background: tint } as CSSProperties}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className="text-lg/[1.25] font-bold">{title}</h3>
        {aside && <span className="num text-xl">{aside}</span>}
      </div>
      {children}
    </section>
  );
}

const spring = { type: 'spring', stiffness: 220, damping: 26 } as const;

/** Escala de color con un marcador que se desliza hasta el valor */
export function Scale({ gradient, percent }: { gradient: string; percent: number | null }) {
  const still = useReducedMotion();
  return (
    <div className="relative mt-2 h-2 rounded-full" style={{ background: gradient }}>
      {percent !== null && <motion.i className="absolute top-1/2 -mt-[9px] -ml-[9px] size-[18px] rounded-full border-4 border-fondo bg-ink shadow-md" initial={false} animate={{ left: `${Math.min(97, Math.max(3, percent))}%` }} transition={still ? { duration: 0 } : spring} />}
    </div>
  );
}

export function ScaleRow({ name, value, unit, percent, gradient, text }: { name: string; value: Num; unit?: string; text?: string; percent: (v: number) => number; gradient: string }) {
  return (
    <div className="pt-3.5">
      <div className="flex items-baseline justify-between"><span>{name}</span><span className="num text-xl">{text ?? <>{num(value)}{has(value) && unit}</>}</span></div>
      <Scale gradient={gradient} percent={has(value) ? percent(value) : null} />
    </div>
  );
}

const ICONS = {
  install: 'M12 3v12M7 10l5 5 5-5M4 20h16',
  search: 'M4 10.5a6.5 6.5 0 1 0 13 0a6.5 6.5 0 1 0-13 0M15.5 15.5L21 21',
  close: 'M6 6l12 12M18 6L6 18',
  star: 'M12 3.5l2.6 5.400 5.900.800-4.300 4.100 1.050 5.900L12 16.900l-5.250 2.800 1.050-5.900L3.500 9.700l5.900-.800z',
  locate: 'M12 2v4M12 18v4M2 12h4M18 12h4M5.500 12a6.500 6.500 0 1 0 13 0a6.500 6.500 0 1 0-13 0',
  expand: 'M9 4H4v5M15 4h5v5M9 20H4v-5M15 20h5v-5',
  shrink: 'M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  compare: 'M4 20V10M10 20V4M16 20v-8M22 20H2',
  bell: 'M6 10a6 6 0 0 1 12 0c0 5 2 6.500 2 6.500H4S6 15 6 10zM10 20a2.200 2.200 0 0 0 4 0',
  alert: 'M12 3L2 20h20zM12 10v4M12 17v.01',
  hoy: 'M7.5 12a4.5 4.5 0 1 0 9 0a4.5 4.5 0 1 0-9 0M12 2.5v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400',
  datos: 'M4 18a8.500 8.500 0 1 1 16 0M12 15l4-5',
  mapa: 'M9 4L3 6.5V20l6-2.5 6 2.5 6-2.5V4l-6 2.5zM9 4v13.5M15 6.5V20',
  play: 'M8 5.500v13l10.500-6.500z',
  pause: 'M8.500 6v12M15.500 6v12',
  dias: 'M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4',
};
export function Icon({ name, size = 24, filled = false }: { name: keyof typeof ICONS; size?: number; filled?: boolean }) {
  return <svg className="shrink-0" width={size} height={size} viewBox="0 0 24 24" fill={filled ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[name]} /></svg>;
}
export function IconButton({ name, label, onClick, filled }: { name: keyof typeof ICONS; label: string; onClick: () => void; filled?: boolean }) {
  return <button type="button" aria-label={label} onClick={onClick} className="grid size-11 shrink-0 place-items-center focus-visible:outline-current"><Icon name={name} filled={filled} /></button>;
}
