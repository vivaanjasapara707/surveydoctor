/** Tick positions for the hand-drawn forest plots: a "nice" step (…, 0.05, 0.1, 0.2, 0.25,
 *  0.5, 1, …) giving at most `maxTicks` ticks between lo and hi. Layout only. */
export function niceTicks(lo: number, hi: number, maxTicks = 6): number[] {
  const span = hi - lo
  if (!(span > 0)) return [lo]
  const raw = span / maxTicks
  const power = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power
  const first = Math.ceil(lo / step - 1e-9) * step
  const ticks: number[] = []
  // `+ 0` turns -0 into 0, so the zero tick is not shown as "-0.0".
  for (let t = first; t <= hi + 1e-9; t += step) ticks.push(Number(t.toFixed(10)) + 0)
  return ticks
}

/** Position of `value` between lo and hi as a CSS percentage, clamped to the axis. */
export function percentAlong(value: number, lo: number, hi: number): number {
  return Math.min(100, Math.max(0, ((value - lo) / (hi - lo)) * 100))
}
