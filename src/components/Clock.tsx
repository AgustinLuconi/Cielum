import { animate, motion, useReducedMotion } from 'motion/react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { CURVE_H, curvePath } from '../lib/curve';
import { useUnits } from '../lib/units';
import type { View } from '../lib/view';
import { has, num, type HourKey } from '../lib/weather';
import { Icon, Stat } from './ui';

const LAYERS: { id: HourKey; name: string; color: string; unit: string; lo?: number; hi?: number }[] = [
  { id: 'temperature_2m', name: 'Temp.', color: 'var(--temp)', unit: '' },
  { id: 'precipitation_probability', name: 'Lluvia', color: 'var(--lluvia)', unit: ' %', lo: 0, hi: 100 },
  { id: 'wind_speed_10m', name: 'Viento', color: 'var(--viento)', unit: '', lo: 0, hi: 30 },
  { id: 'uv_index', name: 'UV', color: 'var(--uv)', unit: '', lo: 0, hi: 11 },
];

function Curve({ values, hour, label, text, onHour }: { values: number[]; hour: number; label: string; text: string; onHour: (h: number) => void }) {
  const box = useRef<HTMLDivElement>(null), line = useRef<SVGPathElement>(null), area = useRef<SVGPathElement>(null), stem = useRef<SVGPathElement>(null), dot = useRef<SVGCircleElement>(null), tag = useRef<HTMLElement>(null);
  const shown = useRef({ values, hour }), still = useReducedMotion();
  const draw = useCallback(() => {
    const w = box.current?.clientWidth; if (!w) return;
    const p = curvePath(shown.current.values, shown.current.hour, w), t = tag.current!.offsetWidth;
    line.current!.setAttribute('d', p.line); area.current!.setAttribute('d', p.area); stem.current!.setAttribute('d', `M${p.x},${p.y}V${CURVE_H}`);
    dot.current!.setAttribute('cx', String(p.x)); dot.current!.setAttribute('cy', String(p.y));
    tag.current!.style.transform = `translate(${Math.min(w - t, Math.max(0, p.x - t / 2))}px,${p.y - 34}px)`;
  }, []);
  useEffect(() => { const o = new ResizeObserver(draw); o.observe(box.current!); return () => o.disconnect(); }, [draw]);
  const key = values.join();
  useEffect(() => {
    const from = shown.current;
    const run = animate(0, 1, { duration: still ? 0 : 0.4, ease: 'easeOut', onUpdate: (t) => { shown.current = { values: values.map((v, i) => from.values[i] + (v - from.values[i]) * t), hour: from.hour + (hour - from.hour) * t }; draw(); } });
    return () => run.stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key resume los valores
  }, [key, hour, still, draw]);
  return (
    <div>
      <div ref={box} className="relative h-32 rounded focus-within:outline-3 focus-within:outline-offset-4 focus-within:outline-azul">
        <svg aria-hidden="true" className="absolute inset-0 size-full overflow-visible" stroke="var(--strong)">
          <defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--strong)" stopOpacity=".42" /><stop offset="1" stopColor="var(--strong)" stopOpacity=".04" /></linearGradient></defs>
          <path ref={area} fill="url(#fade)" stroke="none" /><path ref={line} fill="none" strokeWidth="3" strokeLinejoin="round" />
          <path ref={stem} strokeWidth="1.5" strokeDasharray="2 4" /><circle ref={dot} r="8" fill="var(--color-fondo)" strokeWidth="4" />
        </svg>
        <b ref={tag} className="small absolute top-0 left-0 rounded-xl bg-(--strong) px-2.5 py-0.5 whitespace-nowrap text-fondo">{text}</b>
        <input type="range" min="0" max="23" value={hour} onChange={(e) => onHour(Number(e.target.value))} aria-label="Hora del día" aria-valuetext={`${hour} h, ${label}: ${text}`} className="slider absolute inset-0 m-0 size-full" />
      </div>
      <div className="note mt-1.5 flex justify-between"><span>0 h</span><span>6</span><span>12</span><span>18</span><span>23 h</span></div>
    </div>
  );
}

export function Clock({ view, alerts, onHour }: { view: View; alerts: string[]; onHour: (h: number) => void }) {
  const units = useUnits();
  const [id, setId] = useState<HourKey>('temperature_2m');
  const layer = LAYERS.find((l) => l.id === id)!, raw = view.values(id), real = raw.filter(has), { at, hour } = view;
  const lo = layer.lo ?? Math.min(...real) - 4, hi = Math.max(layer.hi ?? -99, ...real);
  return (
    <div className="flex flex-col gap-3.5 bg-fondo px-4 pt-3.5 pb-4" style={{ '--strong': layer.color } as CSSProperties}>
      <div className="grid grid-cols-4 border-b border-line">
        {LAYERS.map((l) => (
          <button key={l.id} type="button" aria-pressed={l.id === id} onClick={() => setId(l.id)} className="relative h-11 font-semibold text-mute transition-colors aria-pressed:text-ink">
            {l.name}{l.id === id && <motion.i layoutId="layer" className="absolute inset-x-0 -bottom-px h-[3px] bg-(--strong)" />}
          </button>
        ))}
      </div>
      <Curve values={raw.map((v) => (has(v) ? (v - lo) / (hi - lo || 1) : 0))} hour={hour} label={layer.name} text={id === 'temperature_2m' ? units.temp(raw[hour]) : id === 'wind_speed_10m' ? units.speedText(raw[hour]) : `${num(raw[hour])}${has(raw[hour]) ? layer.unit : ''}`} onHour={onHour} />
      <div className="grid grid-cols-4 gap-2">
        <Stat label="Humedad" value={num(at('relative_humidity_2m'))} unit="%" />
        <Stat label="Viento" value={units.speed(at('wind_speed_10m'))} unit={units.windUnit} />
        <Stat label="Lluvia" value={num(at('precipitation_probability'))} unit="%" />
        <Stat label="Índice UV" value={num(at('uv_index'))} />
      </div>
      {alerts.length > 0 && (
        <div className="flex items-center gap-3 rounded-lg bg-aviso px-3.5 py-2.5 font-semibold text-aviso-texto">
          <Icon name="alert" size={22} /><ul className="space-y-0.5">{alerts.map((text) => <li key={text}>{text}</li>)}</ul>
        </div>
      )}
    </div>
  );
}
