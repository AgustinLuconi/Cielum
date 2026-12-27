import { num } from '../lib/weather';
import { useUnits } from '../lib/units';
import { zondaWhen, type Zonda } from '../lib/zonda';
import { Panel, Stat } from './ui';

export function ZondaPanel({ zonda, now }: { zonda: Zonda; now: string }) {
  const units = useUnits(), when = zondaWhen(zonda, now);
  return (
    <Panel title="Posible viento Zonda" tint="var(--color-aviso)" className="relative overflow-hidden">
      <svg viewBox="0 0 300 60" className="pointer-events-none absolute top-3 right-0 w-1/3 text-(--temp) opacity-35" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round">
        {['M0 14C60 0 110 28 170 14S260 4 300 14', 'M40 32C100 18 150 46 210 32S280 24 300 30', 'M0 50C60 38 110 60 170 50S260 42 300 50'].map((d, i) => <path key={d} d={d} className="gust" style={{ animationDuration: `${1.8 + i * 0.5}s` }} />)}
      </svg>
      <p className="num relative mt-2 text-2xl first-letter:uppercase">{when}</p>
      <div className="mt-3 grid grid-cols-3 gap-3">
        <Stat label="Ráfagas" value={units.speed(zonda.gust)} unit={units.windUnit} />
        <Stat label="Humedad mín." value={num(zonda.humidity)} unit="%" />
        <Stat label="Temperatura" value={units.temp(zonda.temp)} note={`${units.delta(zonda.warmer)} más que otros días`} />
      </div>
      <p className="mt-3"><b>Qué hacer:</b> cerrá puertas y ventanas, no prendas fuego, asegurá lo que se pueda volar y alejate de árboles y carteles.</p>
      <p className="note mt-2">Estimado con el pronóstico. Confirmalo en las <a className="font-semibold text-azul underline" href="https://www.smn.gob.ar/alertas" target="_blank" rel="noopener">alertas oficiales del SMN</a>.</p>
    </Panel>
  );
}
