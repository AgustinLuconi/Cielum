import { createContext, useContext } from 'react';
import { has, num, type Num } from './weather';

export interface UnitChoice { temp: 'c' | 'f'; wind: 'kmh' | 'ms' }
export const METRIC: UnitChoice = { temp: 'c', wind: 'kmh' };

/** Los datos llegan y se calculan siempre en °C y km/h: esto solo cambia cómo se muestran */
export function makeUnits({ temp, wind }: UnitChoice) {
  const toTemp = (c: number) => (temp === 'f' ? (c * 9) / 5 + 32 : c), windUnit = wind === 'ms' ? 'm/s' : 'km/h';
  const degrees = (v: number) => `${num(Math.round(v) + 0)}°`; // "+ 0" evita mostrar "-0"
  const speed = (v: Num | undefined) => (has(v) ? (wind === 'ms' ? num(v / 3.6, 1) : num(v)) : 's/d');
  return {
    windUnit, speed, toTemp,
    temp: (v: Num | undefined) => (has(v) ? degrees(toTemp(v)) : 's/d'),
    /** Una diferencia de temperatura no lleva el +32 */
    gap: (v: number) => (temp === 'f' ? (v * 9) / 5 : v),
    delta: (v: number) => degrees(temp === 'f' ? (v * 9) / 5 : v),
    speedText: (v: Num | undefined) => (has(v) ? `${speed(v)}\u00a0${windUnit}` : 's/d'),
  };
}
export type Units = ReturnType<typeof makeUnits>;

export const UnitsContext = createContext(makeUnits(METRIC));
export const useUnits = () => useContext(UnitsContext);
