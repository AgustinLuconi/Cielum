export const CURVE_H = 128;
const TOP = 30, PAD = 10;

/** Curva suave de 24 puntos (valores de 0 a 1) y la posición del marcador */
export function curvePath(values: number[], x: number, width: number) {
  const X = (i: number) => PAD + (i / 23) * (width - PAD * 2);
  const Y = (v: number) => CURVE_H - 5 - v * (CURVE_H - TOP - 5);
  const lim = (y: number) => Math.min(CURVE_H - 5, Math.max(TOP, y));
  const p = values.map((v, i) => [X(i), Y(v)] as const);
  let line = `M${p[0]}`;
  for (let i = 1; i < p.length; i++) {
    const a = p[Math.max(0, i - 2)], b = p[i - 1], c = p[i], d = p[Math.min(p.length - 1, i + 1)];
    line += `C${b[0] + (c[0] - a[0]) / 6},${lim(b[1] + (c[1] - a[1]) / 6)} ${c[0] - (d[0] - b[0]) / 6},${lim(c[1] - (d[1] - b[1]) / 6)} ${c}`;
  }
  const i = Math.min(22, Math.floor(x)), y = Y(values[i] + (values[i + 1] - values[i]) * (x - i));
  return { line, area: `${line}L${p[23][0]},${CURVE_H}L${p[0][0]},${CURVE_H}Z`, x: X(x), y };
}
