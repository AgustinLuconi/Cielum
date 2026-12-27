import { useQuery } from '@tanstack/react-query';
import { motion } from 'motion/react';
import { useMemo, useState } from 'react';
import { Clock } from './components/Clock';
import { comparable, CompareDialog } from './components/Compare';
import { Days } from './components/Days';
import { AlertsDialog, InstallDialog, SearchDialog } from './components/Dialogs';
import { Hero } from './components/Hero';
import { MapSection } from './components/MapSection';
import { NameDialog, PlaceChips } from './components/Places';
import { Panels } from './components/Panels';
import { Icon } from './components/ui';
import { APP_NAME, DEMO } from './config';
import { UnitPicker } from './components/UnitPicker';
import { correctForecast, fetchCurrent } from './lib/blend';
import { findFrost, frostTitle } from './lib/frost';
import { useCorrection, useSkill, useInstall, useNow, useStored } from './lib/hooks';
import { usePush } from './lib/push';
import { useSaved } from './lib/saved';
import { sampleWeather } from './lib/sample';
import { makeUnits, METRIC, UnitsContext } from './lib/units';
import { makeView } from './lib/view';
import { clock, dateText, dayValues, fetchWeather, localNow, sameCity, warning, whenText, type City } from './lib/weather';
import { findZonda, zondaWhen } from './lib/zonda';

const MENDOZA: City = { name: 'Mendoza', lat: -32.8908, lon: -68.8272 };
const TABS = [['hoy', 'Hoy'], ['datos', 'Datos'], ['dias', '10 días'], ['mapa', 'Mapa']] as const;
const SHOWN = TABS.filter(([id]) => !(DEMO && id === 'mapa')); // la vista previa no tiene conexión para el mapa

export function App() {
  const [city, setCity] = useStored('cielum.city', MENDOZA);
  const saved = useSaved((c) => { if (sameCity(c, city)) setCity(c); });
  const [choice, setChoice] = useStored('cielum.units', METRIC);
  const units = useMemo(() => makeUnits(choice), [choice.temp, choice.wind]); // eslint-disable-line react-hooks/exhaustive-deps
  const [tab, setTab] = useState<(typeof TABS)[number][0]>('hoy');
  const [turn, setTurn] = useState(''); // de qué lado entra la pestaña
  const [chosen, setChosen] = useState<{ date: string; hour: number } | null>(null); // null = ahora
  const [dialog, setDialog] = useState<'' | 'search' | 'install' | 'alerts' | 'compare'>('');
  const now = useNow(), install = useInstall(() => setDialog('install')), push = usePush();

  const q = useQuery({ queryKey: ['weather', city.lat, city.lon], queryFn: ({ signal }) => fetchWeather(city, signal), enabled: !DEMO, staleTime: 15 * 60_000, refetchInterval: 15 * 60_000 });
  const correction = useCorrection(city), skill = useSkill(city);
  const now24 = useQuery({ queryKey: ['current', saved.list.map((c) => [c.lat, c.lon])], queryFn: ({ signal }) => fetchCurrent(saved.list, signal), enabled: !DEMO && saved.list.length > 0, staleTime: 10 * 60_000 });
  const failed = DEMO || q.isError || q.fetchStatus === 'paused';
  const sample = useMemo(() => (failed && !q.data ? sampleWeather() : null), [failed, q.data]);
  const weather = useMemo(() => (q.data ? { ...q.data, forecast: correctForecast(q.data.forecast, correction) } : sample), [q.data, correction, sample]);

  if (!weather) return <main className="grid min-h-dvh place-items-center bg-[#97d0f4] p-6 text-center text-[#0e2238]"><div role="status"><h1 className="num text-4xl">{APP_NAME}</h1><p className="mt-1">Cargando el pronóstico…</p></div></main>;

  const f = weather.forecast, local = localNow(f, now), dates = f.daily.time;
  const pick = chosen && dates.includes(chosen.date) ? chosen : { date: local.slice(0, 10), hour: Number(local.slice(11, 13)) };
  const day = Math.max(0, dates.indexOf(pick.date)), view = makeView(weather, city, day, pick.hour);
  // La ciudad que se está viendo muestra el mismo valor en la lista que en la pantalla principal
  const hereNow = dayValues(f.hourly, 'temperature_2m', local.slice(0, 10))[Number(local.slice(11, 13))], temps = now24.data?.map((t, i) => (saved.list[i] && sameCity(saved.list[i], city) ? hereNow : t));
  const choose = (c: City) => { setCity(c); setChosen(null); };
  const zonda = findZonda(f, city, local);
  const shown = `${pick.date}T${clock(pick.hour)}`;
  if (zonda && shown >= zonda.start && shown <= zonda.end) view.sky.dust = 1;
  const zondaText = zonda ? `Posible Zonda ${zondaWhen(zonda, local)}` : '', next = warning(f, local, units.speedText); // next: próximas 24 horas
  const frost = findFrost(f, local), frostText = frost ? `${frostTitle(frost)}: ${units.temp(frost.min)} ${whenText(frost.low, local)}` : '';
  const alerts = (zonda?.start.startsWith(local.slice(0, 10)) ? [zondaText, next] : [next, zondaText]).concat(frostText).filter(Boolean);
  const status = DEMO ? 'Vista previa con datos de ejemplo' : sample ? 'No se pudo conectar. Estos son datos de ejemplo.' : failed ? `Sin conexión. Último dato: ${new Date(q.dataUpdatedAt).toLocaleString('es-AR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
  const show = (t: string) => (tab === t ? turn : 'max-md:hidden');
  const go = (next: typeof tab) => { if (next === tab) return; const place = (t: string) => TABS.findIndex(([x]) => x === t); setTurn(place(next) > place(tab) ? 'from-right' : 'from-left'); setTab(next); scrollTo(0, 0); };

  return (
    <UnitsContext value={units}>
    <div className="min-h-dvh max-md:pb-[calc(63px+env(safe-area-inset-bottom))] md:grid md:grid-cols-[minmax(330px,5fr)_minmax(0,6fr)] md:grid-rows-[auto_auto_1fr] md:items-start xl:grid-cols-[minmax(380px,30fr)_minmax(0,42fr)_minmax(360px,28fr)] xl:grid-rows-[auto_1fr]">
      <main className={`flex min-h-[calc(100dvh-63px-env(safe-area-inset-bottom))] flex-col border-line md:sticky md:top-[min(0px,calc(100vh-760px))] md:row-span-3 md:h-[max(100vh,760px)] md:min-h-0 md:border-r xl:row-span-2 ${show('hoy')}`}>
        <Hero view={view} city={city.name} status={status} onRetry={failed && !DEMO ? () => void q.refetch() : undefined} onSearch={DEMO ? undefined : () => setDialog('search')} onInstall={DEMO ? undefined : install} onAlerts={push && (() => setDialog('alerts'))} alertsOn={!!push?.on}>
          <PlaceChips saved={saved.list} current={city} temps={temps} onPick={choose} />
        </Hero>
        <Clock view={view} alerts={alerts} onHour={(hour) => setChosen({ date: pick.date, hour })} />
      </main>
      <section className={`px-5 pt-[calc(20px+env(safe-area-inset-top))] pb-4 md:px-[clamp(20px,3vw,40px)] md:pt-7 xl:row-span-2 ${show('datos')}`}>
        <h2 className="num text-[28px]">Todos los datos</h2>
        <p className="mt-1 mb-3 text-mute">{city.name}, {dateText(view.date, { weekday: 'long', day: 'numeric' }).toLowerCase()} a las {clock(pick.hour)}</p>
        <UnitPicker value={choice} onChange={setChoice} />
        <Panels view={view} from={view.date === local.slice(0, 10) ? Number(local.slice(11, 13)) : 0} zonda={zonda} frost={frost} now={local} correction={correction} skill={skill} />
      </section>
      <section className={`px-5 pt-[calc(20px+env(safe-area-inset-top))] pb-7 md:px-[clamp(20px,3vw,40px)] md:pt-3 xl:pt-7 ${show('dias')}`}>
        <h2 className="num text-[28px]">Próximos 10 días</h2>
        <p className="mt-1 mb-5 text-mute">Tocá un día para verlo hora por hora</p>
        <Days forecast={f} selected={day} onSelect={(i) => setChosen({ date: dates[i], hour: pick.hour })} />
        <p className="note mt-5">Datos: <a className="text-azul underline" href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo</a> (CC BY 4.0). Los avisos salen del pronóstico y no reemplazan las alertas oficiales.</p>
      </section>
      {!DEMO && (
        <section className={`flex flex-col px-5 pt-[calc(20px+env(safe-area-inset-top))] pb-5 max-md:min-h-[calc(100dvh-63px-env(safe-area-inset-bottom))] md:px-[clamp(20px,3vw,40px)] md:pt-3 md:pb-8 ${show('mapa')}`}>
          <h2 className="num mb-1 text-[28px]">Mapa del tiempo</h2>
          <MapSection city={city} saved={saved} temps={temps} onUse={choose} />
        </section>
      )}
      <nav aria-label="Secciones" className="fixed inset-x-0 bottom-0 z-10 grid auto-cols-fr grid-flow-col border-t border-line bg-fondo px-3 pt-1.5 pb-[calc(6px+env(safe-area-inset-bottom))] md:hidden">
        {SHOWN.map(([id, name]) => (
          <button key={id} type="button" aria-current={tab === id ? 'page' : undefined} onClick={() => go(id)} className="small relative h-[50px] font-semibold text-mute transition-colors aria-[current]:font-bold aria-[current]:text-azul">
            {tab === id && <motion.i layoutId="tab" className="absolute inset-0 rounded-[14px] bg-celeste" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
            <span className="relative grid justify-items-center"><motion.span key={String(tab === id)} initial={tab === id ? { scale: 0.7, y: 3 } : false} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 500, damping: 14 }}><Icon name={id} size={22} /></motion.span>{name}</span>
          </button>
        ))}
      </nav>
      {dialog === 'search' && <SearchDialog onCompare={() => setDialog('compare')} saved={saved} current={city} temps={temps} onClose={() => setDialog('')} onPick={(c) => { choose(c); setDialog(''); }} />}
      {saved.naming && <NameDialog key={`${saved.naming.lat},${saved.naming.lon}`} city={saved.naming} onClose={saved.cancel} onSave={saved.confirm} />}
      {dialog === 'compare' && <CompareDialog cities={comparable(city, saved.list)} onClose={() => setDialog('')} />}
      {dialog === 'alerts' && push && <AlertsDialog push={push} places={saved.list.some((c) => sameCity(c, city)) ? saved.list : [city, ...saved.list]} onClose={() => setDialog('')} onInstall={install && (() => setDialog('install'))} />}
      {dialog === 'install' && <InstallDialog onClose={() => setDialog('')} />}
    </div>
    </UnitsContext>
  );
}
