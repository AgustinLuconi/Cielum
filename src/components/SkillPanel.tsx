import type { Skill } from '../lib/skill';
import { useUnits } from '../lib/units';
import { num } from '../lib/weather';
import { Panel } from './ui';

/** Error medido en la estación cercana. Muestra el resultado aunque algún modelo le gane a Cielum. */
export function SkillPanel({ skill, station, km }: { skill: Skill; station: string; km: number }) {
  const units = useUnits(), rows = [{ name: 'Cielum', error: skill.own }, ...skill.models].toSorted((a, b) => a.error - b.error), top = Math.max(...rows.map((r) => r.error)), degrees = (v: number) => `${num(units.gap(v), 1)}°`;
  return (
    <Panel title="Cuánto acierta" tint="var(--viento-fondo)">
      <p className="num mt-2 text-2xl">Le erra por {degrees(skill.own)} en promedio</p>
      <p className="mt-1">Temperatura pronosticada un día antes contra la que midió {station}, a {num(km)} km, en los últimos {skill.days} días.</p>
      <ul className="mt-3.5 grid gap-2">
        {rows.map((r) => { const own = r.name === 'Cielum'; return (
          <li key={r.name} className={`grid grid-cols-[minmax(0,9.5rem)_1fr_2.75rem] items-center gap-2.5 ${own ? 'font-bold' : ''}`}>
            <span className="truncate">{r.name}</span>
            <span className="h-2.5 rounded-full bg-hueco" aria-hidden="true"><i className={`block h-full rounded-full ${own ? 'bg-azul' : 'bg-mute opacity-45'}`} style={{ width: `${(r.error / top) * 100}%` }} /></span>
            <span className="num text-right">{degrees(r.error)}</span>
          </li>
        ); })}
      </ul>
      <p className="note mt-3">Más corto es mejor. {skill.offsets.length ? `Cielum combina los modelos y les resta su error habitual a cada hora: sin ese ajuste sería ${degrees(skill.plain)}.` : 'Cielum usa el valor del medio de los modelos.'}</p>
    </Panel>
  );
}
