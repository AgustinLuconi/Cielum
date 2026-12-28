import { motion, useReducedMotion } from 'motion/react';
import { useRef } from 'react';
import { moonLight, moonName } from '../lib/moon';
import { useUnits } from '../lib/units';
import type { View } from '../lib/view';
import { clock, describe, has, isHail, num, pick, uvLevel, type Num } from '../lib/weather';
import type { Zonda } from '../lib/zonda';
import { rainRange, type Correction } from '../lib/blend';
import type { Skill } from '../lib/skill';
import { SkillPanel } from './SkillPanel';
import type { Frost } from '../lib/frost';
import { FrostPanel } from './FrostPanel';
import { Confidence } from './Confidence';
import { GoOut } from './GoOut';
import { Panel, Scale, ScaleRow, Stat } from './ui';
import { ZondaPanel } from './ZondaPanel';

const HEAT = 'linear-gradient(90deg,#4C8FD6,#8FC7E8 30%,#F4D27A 58%,#EE8A3C 78%,#C2410C)';
const WET = 'linear-gradient(90deg,#CFE0F0,#1257A6)';
const AQI = 'linear-gradient(90deg,#3FA66B,#E9C94B 25%,#EE8A3C 45%,#C73E3A 62%,#7C3A8C 85%,#5A1F33)';
const UV = ['#D9C9EC', '#D0BBE8', '#C6ADE3', '#BB9EDD', '#B08FD7', '#A47FD0', '#986FC9', '#8C5FC1', '#814FB9', '#763FB1', '#6B2FA8'];
const DIRECTIONS = ['norte', 'noreste', 'este', 'sudeste', 'sur', 'sudoeste', 'oeste', 'noroeste'];
const heat = (t: number) => ((t + 10) / 55) * 100;
const useMove = () => (useReducedMotion() ? { duration: 0 } : ({ type: 'spring', stiffness: 160, damping: 20 } as const));

function Compass({ from, speed, name }: { from: Num; speed: number; name: string }) {
  const move = useMove(), angle = useRef<number | null>(null);
  // Gira siempre por el camino más corto
  if (has(from)) { const a = from + 180; angle.current = angle.current === null ? a : angle.current + ((((a - angle.current) % 360) + 540) % 360) - 180; }
  return (
    <svg width="116" height="116" viewBox="0 0 148 148" role="img" aria-label={name ? `Viento del ${name}` : 'Viento sin datos'} className="shrink-0">
      <circle cx="74" cy="74" r="52" fill="var(--viento-suave)" /><circle cx="74" cy="74" r="52" fill="none" stroke="var(--viento)" strokeWidth="7" strokeDasharray="1.2 7.876" />
      <g fontSize="13" fontWeight="700" fill="currentColor" textAnchor="middle"><text x="74" y="13">N</text><text x="140" y="79">E</text><text x="74" y="145">S</text><text x="8" y="79">O</text></g>
      {angle.current !== null && (
        <motion.g initial={false} animate={{ rotate: angle.current }} transition={move} style={{ transformBox: 'view-box', transformOrigin: '74px 74px' }}>
          <path className="gust" style={{ animationDuration: `${(60 / (12 + speed)).toFixed(1)}s` }} d="M56 122V28M92 122V28M74 126V24" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
          <g className="sway"><path d="M74 36L86 60H77V110H71V60H62z" fill="var(--viento)" /></g>
        </motion.g>
      )}
    </svg>
  );
}

function PressureLine({ values, hour }: { values: Num[]; hour: number }) {
  const move = useMove(), v = values.filter(has);
  if (v.length < 24) return null;
  const lo = Math.min(...v), span = Math.max(4, Math.max(...v) - lo), p = v.map((x, i) => [6 + (i / 23) * 288, 46 - ((x - lo) / span) * 38]);
  return (
    <svg viewBox="0 0 300 54" className="mt-3 w-full" aria-hidden="true">
      <path d={`M${p.join('L')}`} fill="none" stroke="var(--color-mute)" strokeWidth="2.5" strokeLinejoin="round" />
      <motion.circle r="6" fill="currentColor" stroke="var(--presion-fondo)" strokeWidth="2.5" initial={false} animate={{ cx: p[hour][0], cy: p[hour][1] }} transition={move} />
    </svg>
  );
}

function SunMoon({ view: { rise, set, hour, moon, flip, daily } }: { view: View }) {
  const move = useMove(), m = hour * 60, t = Math.min(1, Math.max(0, (m - rise) / (set - rise))), up = m >= rise && m <= set;
  const x = 20 + 310 * t, y = 92 - 288 * t * (1 - t), light = set - rise, e = moon < 0.5 ? moon : 1 - moon;
  return (
    <Panel title="Sol y luna" tint="var(--color-noche)" className="text-white">
      <svg viewBox="0 0 350 104" className="w-full" role="img" aria-label="Recorrido del sol en el día">
        <path d="M20 92Q175 -52 330 92" fill="none" stroke="#6C80A3" strokeWidth="2" strokeDasharray="2 6" strokeLinecap="round" />
        {t > 0 && <path d={`M20 92Q${20 + 155 * t} ${92 - 144 * t} ${x} ${y}`} fill="none" stroke="#FFD23F" strokeWidth="3" strokeLinecap="round" />}
        <path d="M0 92H350" stroke="#6C80A3" strokeWidth="1.5" />
        <g className="halo" fill="#fff">{[[38, 14], [92, 60], [262, 10], [318, 34], [214, 58]].map(([a, b]) => <circle key={a} cx={a} cy={b} r="1.4" />)}</g>
        <motion.g initial={false} animate={{ x, y, opacity: up ? 1 : 0 }} transition={move}><circle className="halo" r="19" fill="#FFD23F" opacity=".25" /><circle r="11" fill="#FFD23F" /></motion.g>
      </svg>
      <div className="mt-1 flex flex-wrap justify-between gap-x-3"><span>Sale <b>{String(daily('sunrise')).slice(11, 16)}</b></span><span>Se pone <b>{String(daily('sunset')).slice(11, 16)}</b></span></div>
      <p className="text-[#c4d0e3]">{Math.floor(light / 60)} h {light % 60} min de luz</p>
      <div className="mt-4 flex items-center gap-4 border-t border-[#3a4d70] pt-4">
        <svg width="52" height="52" viewBox="-26 -26 52 52" aria-hidden="true"><circle r="24" fill="#2B3E60" /><path transform={`scale(${flip} 1)`} d={`M0 -24A24 24 0 0 1 0 24A${Math.max(0.01, Math.abs(Math.cos(2 * Math.PI * moon)) * 24)} 24 0 0 ${e > 0.25 ? 1 : 0} 0 -24z`} fill="#E6ECF5" /></svg>
        <div><b>{moonName(moon)}</b><div className="text-[#c4d0e3]">Iluminada al {moonLight(moon)} %</div></div>
      </div>
    </Panel>
  );
}

export function Panels({ view, from: start, zonda, frost, now, correction, skill }: { skill?: Skill | null; frost: Frost | null; correction?: Correction | null; view: View; from: number; zonda: Zonda | null; now: string }) {
  const { at, airAt, values, daily, hour } = view;
  const units = useUnits(), range = rainRange(view.f, view.date);
  const wind = at('wind_speed_10m'), from = at('wind_direction_10m'), side = has(from) ? DIRECTIONS[Math.round(from / 45) % 8] : '';
  const gusts = values('wind_gusts_10m'), known = gusts.filter(has), top = known.length ? Math.max(...known) : null;
  const pressure = values('pressure_msl'), p = pressure[hour], before = pressure[Math.max(0, hour - 3)], trend = has(p) && has(before) ? p - before : 0;
  const seen = at('visibility'), uv = at('uv_index'), aqi = airAt('us_aqi'), codes = values('weather_code'), hail = codes.some(isHail), bolt = hail || codes.includes(95);
  return (
    <div className="enter xl:columns-[300px] xl:gap-3.5">
      {zonda && <ZondaPanel zonda={zonda} now={now} />}
      {frost && <FrostPanel frost={frost} now={now} />}
      <GoOut view={view} from={start} />
      <Confidence forecast={view.f} iso={`${view.date}T${clock(hour)}`} correction={correction} />
      {skill && correction && <SkillPanel skill={skill} station={correction.station} km={correction.km} />}
      <Panel title="Temperatura y humedad" tint="var(--temp-fondo)">
        <ScaleRow name="Temperatura" value={at('temperature_2m')} text={units.temp(at('temperature_2m'))} percent={heat} gradient={HEAT} />
        <ScaleRow name="Sensación térmica" value={at('apparent_temperature')} text={units.temp(at('apparent_temperature'))} percent={heat} gradient={HEAT} />
        <ScaleRow name="Humedad relativa" value={at('relative_humidity_2m')} unit=" %" percent={(v) => v} gradient={WET} />
        <ScaleRow name="Punto de rocío" value={at('dew_point_2m')} text={units.temp(at('dew_point_2m'))} percent={heat} gradient={HEAT} />
      </Panel>
      <Panel title="Viento" tint="var(--viento-fondo)">
        <div className="mt-3 flex flex-wrap items-center gap-4">
          <Compass from={from} speed={wind ?? 0} name={side} />
          <div className="flex-[1_1_165px] space-y-1.5">
            <p className="num text-4xl/none">{units.speed(wind)} <span className="text-base font-medium">{units.windUnit}</span></p>
            {side && <p className="note">Sopla del {side} ({num(from)}°)</p>}
            <p>Ráfagas: <b>{units.speedText(at('wind_gusts_10m'))}</b></p>
            {has(top) && <p>Más fuerte: <b>{units.speedText(top)}, {gusts.indexOf(top)}&nbsp;h</b></p>}
          </div>
        </div>
      </Panel>
      <Panel title="Lluvia y tormentas" tint="var(--lluvia-fondo)">
        <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-4">
          <Stat label="Probabilidad" value={num(at('precipitation_probability'))} unit="%" />
          <Stat label="Máx. del día" value={num(daily('precipitation_probability_max') as Num)} unit="%" />
          <Stat label="Total del día" value={num(daily('precipitation_sum') as Num, 1)} unit="mm" />
          <Stat label="Granizo" value={hail ? 'Posible' : 'No'} /><Stat label="Rayos" value={bolt ? 'Posibles' : 'No'} /><Stat label="Nieve" value={num(at('snowfall'), 1)} unit="cm" />
        </div>
        <div className="mt-3.5 grid h-13 grid-cols-24 grid-rows-[100%] items-end gap-0.5" aria-hidden="true">
          {values('precipitation_probability').map((v, i) => <i key={i} className={`min-h-[3px] rounded-xs transition-all duration-500 ${i === hour ? 'bg-azul' : 'bg-(--lluvia-suave)'}`} style={{ height: `${v ?? 0}%` }} />)}
        </div>
        <p className="note mt-1.5">Probabilidad hora por hora</p>
        {range && <p className="mt-2">{range[1] < 0.2 ? 'Ningún modelo prevé lluvia en el día.' : num(range[0], 1) === num(range[1], 1) ? <>Todos los modelos prevén <b>{num(range[0], 1)} mm</b> en el día.</> : <>Según el modelo, en el día caen entre <b>{num(range[0], 1)} y {num(range[1], 1)} mm</b>.</>}</p>}
      </Panel>
      <Panel title="Presión y visibilidad" tint="var(--presion-fondo)">
        <div className="mt-3 grid grid-cols-3 gap-3">
          <Stat label="Presión" value={has(p) ? Math.round(p) : 's/d'} unit="hPa" note={trend > 1 ? 'En ascenso' : trend < -1 ? 'En descenso' : 'Estable'} />
          <Stat label="Visibilidad" value={has(seen) ? num(seen / 1000, seen < 10000 ? 1 : 0) : 's/d'} unit="km" note={has(seen) ? pick(seen, [[1000, 'Muy baja'], [4000, 'Reducida'], [10000, 'Buena']], 'Excelente') : ''} />
          <Stat label="Nubosidad" value={num(at('cloud_cover'))} unit="%" note={describe(at('weather_code'))} />
        </div>
        <PressureLine values={pressure} hour={hour} /><p className="note">Presión durante el día</p>
      </Panel>
      <Panel title="Índice UV" tint="var(--uv-fondo)" aside={<span className="text-(--uv)">{num(uv)}{has(uv) && `, ${uvLevel(uv)}`}</span>}>
        <div className="mt-3.5 mb-2.5 grid grid-cols-11 gap-[3px]" aria-hidden="true">{UV.map((c, i) => <i key={c} className="h-5 rounded transition-colors duration-300" style={{ background: has(uv) && i < Math.round(uv) ? c : 'var(--color-hueco)' }} />)}</div>
        <p className="note">{!has(uv) ? 'Sin datos para esta hora.' : uv < 2.5 ? 'No hace falta protección especial.' : uv < 7.5 ? 'Usá protector, gorra y anteojos.' : 'Evitá el sol directo. Usá protector, gorra y anteojos.'}</p>
      </Panel>
      <Panel title="Calidad del aire" tint="var(--aire-fondo)" aside={view.hasAir ? `${num(aqi)}, ${pick(aqi!, [[51, 'buena'], [101, 'moderada'], [151, 'mala para grupos sensibles'], [201, 'mala'], [301, 'muy mala']], 'peligrosa')}` : undefined}>
        {view.hasAir ? <>
          <div className="pt-1.5 pb-4"><Scale gradient={AQI} percent={aqi! / 3} /></div>
          <div className="grid grid-cols-3 gap-x-3 gap-y-4">
            <Stat label="PM2.5" value={num(airAt('pm2_5'))} /><Stat label="PM10" value={num(airAt('pm10'))} /><Stat label="Ozono" value={num(airAt('ozone'))} />
            <Stat label={<>NO<sub>2</sub></>} value={num(airAt('nitrogen_dioxide'))} /><Stat label={<>SO<sub>2</sub></>} value={num(airAt('sulphur_dioxide'))} /><Stat label="CO" value={num(airAt('carbon_monoxide'))} />
          </div>
          <p className="note mt-2">Índice de EE. UU. Contaminantes en µg/m³</p>
        </> : <p className="note mt-1">Sin datos para esta fecha. El pronóstico del aire llega a 5 días.</p>}
      </Panel>
      <SunMoon view={view} />
    </div>
  );
}
