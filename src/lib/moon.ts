/** Fase de 0 a 1 (0 = nueva, 0,5 = llena), contada desde la luna nueva del 6/1/2000 */
export function moonPhase(utc: number) {
  return ((((utc - Date.UTC(2000, 0, 6, 18, 14)) / 864e5 / 29.530588853) % 1) + 1) % 1;
}
export const moonLight = (p: number) => Math.round(((1 - Math.cos(2 * Math.PI * p)) / 2) * 100);
/** En el hemisferio sur la luna se ve al revés que en el norte */
export const moonFlip = (p: number, lat: number) => ((p < 0.5) === (lat >= 0) ? 1 : -1);
export function moonName(p: number) {
  const names: [number, string][] = [[0.034, 'Luna nueva'], [0.216, 'Creciente'], [0.284, 'Cuarto creciente'], [0.466, 'Gibosa creciente'], [0.534, 'Luna llena'], [0.716, 'Gibosa menguante'], [0.784, 'Cuarto menguante'], [0.966, 'Menguante']];
  return names.find(([limit]) => p < limit)?.[1] ?? 'Luna nueva';
}
