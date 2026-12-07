/**
 * Design tokens for chart code. Recharts draws SVG and needs colour values rather than
 * Tailwind classes, so the chart colours are repeated here from src/styles/global.css
 * (docs/design.md §2 and §11). tokens.test.ts fails if the two ever differ.
 */
export const COLORS = {
  ink: '#18212b',
  graphite: '#4a5562',
  slate: '#67717c',
  paper: '#ffffff',
  rule: '#d5d9dd',
  signal: '#1f5f99',
  copper: '#c2581f',
  'signal-soft': '#e8f0f8',
  night: '#0e1a2b',
  sky: '#9cc8f2',
} as const

export const CHART_FONT_SIZE = 12

/** `color` laid over Paper at the given opacity, as a hex colour. */
function over(color: string, alpha: number): string {
  const channel = (i: number) => {
    const value = parseInt(color.slice(1 + 2 * i, 3 + 2 * i), 16)
    return Math.round(value * alpha + 255 * (1 - alpha))
      .toString(16)
      .padStart(2, '0')
  }
  return `#${channel(0)}${channel(1)}${channel(2)}`
}

/** Heatmap shades (design.md §11): Signal at 8–48% for positive loadings, Copper at 12–36%
 *  for negative ones. Ink text keeps at least 7.36:1 on every shade. */
export const HEAT_POSITIVE = [0.08, 0.16, 0.24, 0.32, 0.4, 0.48].map((a) => over(COLORS.signal, a))
export const HEAT_NEGATIVE = [0.12, 0.24, 0.36].map((a) => over(COLORS.copper, a))
/** Neutral shade for the middle answer in the answer-share bars (Ink on it: 13.14:1). */
export const HEAT_NEUTRAL = over(COLORS.graphite, 0.14)

/** Upper bounds of |loading| for each positive shade; the last shade has no bound. */
const POSITIVE_STEPS = [0.2, 0.3, 0.45, 0.6, 0.75]
const NEGATIVE_STEPS = [0.3, 0.5]

/** The shade for a loading: none below 0.10 in size, darker as the loading grows. This is a
 *  visual encoding only; the value is always printed in the cell. */
export function heatColor(loading: number | null): string | undefined {
  if (loading === null || !Number.isFinite(loading) || Math.abs(loading) < 0.1) return undefined
  const size = Math.abs(loading)
  if (loading < 0) {
    const step = NEGATIVE_STEPS.findIndex((bound) => size < bound)
    return HEAT_NEGATIVE[step === -1 ? HEAT_NEGATIVE.length - 1 : step]
  }
  const step = POSITIVE_STEPS.findIndex((bound) => size < bound)
  return HEAT_POSITIVE[step === -1 ? HEAT_POSITIVE.length - 1 : step]
}
