import type { City } from './weather';

export const HERE = 'Mi ubicación';
/** El nombre dentro de una frase: "en tu ubicación" */
export const placeText = (name: string) => (name === HERE ? 'tu ubicación' : name);

export interface Located { city: City; accuracy: number }
/** Pide la ubicación al dispositivo. Solo se usa para pedir el pronóstico de ese punto. */
export function locate(): Promise<Located> {
  return new Promise((ok, fail) => {
    if (!navigator.geolocation) return fail(new Error('Este navegador no permite obtener la ubicación. Buscá el lugar por su nombre.'));
    navigator.geolocation.getCurrentPosition(
      ({ coords: c }) => ok({ city: { name: HERE, lat: +c.latitude.toFixed(4), lon: +c.longitude.toFixed(4) }, accuracy: c.accuracy }),
      (e) => fail(new Error(e.code === e.PERMISSION_DENIED ? 'La ubicación está bloqueada. Permitila en los ajustes del navegador o buscá el lugar por su nombre.' : 'No pudimos obtener tu ubicación. Revisá que esté activada en el dispositivo y probá de nuevo.')),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}
