import { goOut } from '../lib/outdoor';
import { useUnits } from '../lib/units';
import type { View } from '../lib/view';
import { Panel } from './ui';

export function GoOut({ view, from }: { view: View; from: number }) {
  const { score, best, take, why } = goOut(view, from, useUnits().temp);
  return (
    <Panel title="Cuándo conviene salir" tint="var(--salir-fondo)">
      <p className="num mt-2 text-2xl">{best ? `De ${best.from} a ${best.to} h` : from > 20 ? 'Queda poco del día' : 'Sin un rato ideal'}</p>
      <p className="text-mute">{best ? best.text : from > 20 ? 'Mirá mañana en los próximos 10 días.' : `${from ? 'Lo que queda del día' : 'El día'} viene con ${why.length ? new Intl.ListFormat('es').format(why) : 'clima cambiante'}.`}</p>
      <div className="mt-3.5 grid grid-cols-24 gap-0.5" aria-hidden="true">
        {score.map((s, h) => {
          const on = best && h >= best.from && h < best.to;
          return <i key={h} className={`rounded-sm bg-(--salir) transition-all duration-500 ${on ? 'h-7' : 'mt-2 h-5'}`} style={{ opacity: h < from ? 0.08 : on ? 1 : 0.12 + (s ?? 0) * 0.45 }} />;
        })}
      </div>
      <div className="note mt-1.5 flex justify-between"><span>0 h</span><span>Más intenso, más agradable</span><span>23 h</span></div>
      {take.length > 0 && <p className="mt-3"><b>Llevá:</b> {take.join(', ').toLowerCase()}</p>}
    </Panel>
  );
}
