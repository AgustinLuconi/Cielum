import { frostTitle, FROST, type Frost } from '../lib/frost';
import { useUnits } from '../lib/units';
import { whenText } from '../lib/weather';
import { Panel, Stat } from './ui';

export function FrostPanel({ frost, now }: { frost: Frost; now: string }) {
  const units = useUnits();
  return (
    <Panel title={frostTitle(frost)} tint="var(--color-celeste)">
      <p className="num mt-2 text-2xl first-letter:uppercase">Lo más frío, {whenText(frost.low, now)}</p>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Stat label="Mínima" value={units.temp(frost.min)} />
        <Stat label={`A ${units.temp(FROST)} o menos`} value={frost.hours} unit={frost.hours === 1 ? 'hora' : 'horas'} />
      </div>
      <p className="mt-3"><b>Qué hacer:</b> cubrí las plantas antes de que anochezca, entrá macetas y mascotas, y protegé los caños al aire libre.</p>
      <p className="note mt-2">A ras del suelo suele hacer más frío que esta mínima, sobre todo en zonas bajas. Para defender un cultivo, confirmalo con un termómetro en el lugar.</p>
    </Panel>
  );
}
