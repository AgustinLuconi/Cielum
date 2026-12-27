import type { UnitChoice } from '../lib/units';

function Pair<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (v: T) => void }) {
  return (
    <div role="group" aria-label={label} className="flex rounded-xl bg-celeste p-1">
      {options.map(([id, name]) => <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)} className="min-h-9 min-w-13 rounded-lg px-2.5 font-semibold text-mute transition-colors aria-pressed:bg-azul aria-pressed:text-fondo">{name}</button>)}
    </div>
  );
}

export function UnitPicker({ value, onChange }: { value: UnitChoice; onChange: (v: UnitChoice) => void }) {
  return (
    <div className="mb-5 flex flex-wrap gap-2">
      <Pair label="Unidad de temperatura" value={value.temp} options={[['c', '°C'], ['f', '°F']]} onChange={(temp) => onChange({ ...value, temp })} />
      <Pair label="Unidad de viento" value={value.wind} options={[['kmh', 'km/h'], ['ms', 'm/s']]} onChange={(wind) => onChange({ ...value, wind })} />
    </div>
  );
}
